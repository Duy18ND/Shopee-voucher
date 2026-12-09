// Generates public/icon/{16,32,48,128}.png (stopwatch on a dark tile) for the extension and opaque
// pwa/public/icon-{180,192,512}.png for the iPhone web app (iOS fills transparency with black). No dependencies.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

const INK = [16, 33, 43];
const AMBER = [245, 184, 61];
const WHITE = [240, 245, 247];

/** Colour of a point in unit coordinates (0..1), or null for transparent. */
function shade(x, y, opaque = false) {
  const r = opaque ? 0 : 0.2; // tile corner radius (iOS rounds home-screen icons itself)
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) return null;
  const dx = x - 0.5;
  const dy = y - 0.55;
  const d = Math.hypot(dx, dy);
  if (Math.abs(x - 0.5) < 0.06 && y > 0.12 && y < 0.24) return AMBER; // crown
  if (d > 0.27 && d < 0.35) return AMBER; // ring
  if (d < 0.05) return WHITE; // hub
  // hand pointing to 12 and slightly right (≈ "almost 0:00")
  const t = Math.atan2(dx, -dy);
  if (d < 0.24 && Math.abs(t - 0.35) < 0.18 / Math.max(d * 10, 1)) return WHITE;
  return INK;
}

function png(size, opaque = false) {
  const ss = 4;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const c = shade((x + (sx + 0.5) / ss) / size, (y + (sy + 0.5) / ss) / size, opaque);
          if (c) { r += c[0]; g += c[1]; b += c[2]; a += 1; }
        }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = a ? r / a : 0;
      raw[o + 1] = a ? g / a : 0;
      raw[o + 2] = a ? b / a : 0;
      raw[o + 3] = Math.round((a / (ss * ss)) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icon', { recursive: true });
for (const size of [16, 32, 48, 128]) writeFileSync(`public/icon/${size}.png`, png(size));
mkdirSync('pwa/public', { recursive: true });
for (const size of [180, 192, 512]) writeFileSync(`pwa/public/icon-${size}.png`, png(size, true));
console.log('icons written to public/icon/ and pwa/public/');
