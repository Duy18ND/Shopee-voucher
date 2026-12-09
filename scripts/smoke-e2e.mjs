// End-to-end smoke test: loads the built extension in Playwright's Chromium, against MOCK Shopee pages
// (requests to shopee.vn are intercepted; nothing reaches the real site from pages).
// Also serves the iPhone web app (pwa/dist) locally and imports the side panel's QR codes into it.
// Usage: npm run build && npm run build:pwa && node scripts/smoke-e2e.mjs [screenshotDir]

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import jsQR from 'jsqr';
import { chromium } from 'playwright';

const EXT = path.resolve('.output/chrome-mv3');
const OUT = path.resolve(process.argv[2] ?? 'smoke-shots');
mkdirSync(OUT, { recursive: true });
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` – ${detail}` : ''}`);
};

const MOCK_PAGE = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Mock voucher page</title></head>
<body style="font-family:sans-serif;padding:40px;background:#f5f5f5">
<h1>Trang mã giả lập (không phải Shopee)</h1>
<div style="background:#fff;padding:16px;width:360px;border-radius:8px">
  <b>Giảm 100k – Đơn từ 500k</b><br><br>
  <button id="save" style="padding:8px 24px">Sắp mở</button>
</div></body></html>`;

const ctx = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  viewport: { width: 1280, height: 800 },
});
const pageErrors = [];
ctx.on('page', (p) => {
  p.on('pageerror', (e) => pageErrors.push(`${p.url()}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && pageErrors.push(`${p.url()}: ${m.text()}`));
});
// Mock only page loads. The clock sync's HEAD request goes to the real shopee.vn so its Date header is real time.
await ctx.route('https://shopee.vn/**', (route) =>
  route.request().method() === 'HEAD' ? route.continue() : route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: MOCK_PAGE, headers: { date: new Date().toUTCString() } }),
);

let [sw] = ctx.serviceWorkers();
sw ??= await ctx.waitForEvent('serviceworker');
const id = new URL(sw.url()).host;
check('extension loaded', Boolean(id), id);

// ---------- side panel ----------
const panel = await ctx.newPage();
await panel.setViewportSize({ width: 400, height: 900 });
await panel.goto(`chrome-extension://${id}/sidepanel.html`);
await panel.waitForFunction(() => document.body.innerText.includes('±') || document.body.innerText.includes('Chưa đồng bộ'), null, { timeout: 20_000 });
const clock = await panel.evaluate(() => chrome.storage.local.get('clock').then((r) => r.clock));
check('clock synced', clock && clock.source !== 'local', clock ? `${clock.source} offset ${clock.offsetMs}ms ±${clock.uncertaintyMs}ms, shopee ${clock.shopeeCheck}` : 'none');

// add a hunt through the form (default time = next 0:00)
await panel.fill('input[placeholder="Shopee giảm 100k đơn 500k"]', 'Hunt từ form');
await panel.click('text=+ Thêm vào lịch săn');
await panel.waitForSelector('text=Hunt từ form');
check('add hunt via form', true);
await shot(panel, '1-sidepanel-hunts');

// optimizer with Appendix A
await panel.click('text=🧮 Tính mã');
await panel.click('text=Nạp ví dụ');
await panel.waitForSelector('text=PHƯƠNG ÁN TỐT NHẤT', { timeout: 20_000 }).catch(async (e) => {
  await shot(panel, '2-sidepanel-optimizer-FAILED');
  console.log(`Page errors:\n${pageErrors.join('\n') || '(none)'}\nPanel text:\n${(await panel.innerText('body')).slice(0, 600)}`);
  throw e;
});
const bestText = await panel.locator('.big-number').first().innerText();
check('optimizer shows 730.000đ for Appendix A', bestText.replace(/\s/g, '') === '730.000đ', bestText);
const pageText = await panel.innerText('body');
check('suggests socks at 22.600đ', pageText.includes('22.600đ'));
await shot(panel, '2-sidepanel-optimizer');

// sale plan built from the same cart (default: every cart item, sale at next 0:00)
await panel.click('text=📋 Kế hoạch');
await panel.waitForSelector('text=Đặt đơn 2', { timeout: 20_000 });
const planText = await panel.innerText('body');
check('plan tab shows timeline and 730.000đ', planText.includes('Đặt đơn 1') && planText.includes('730.000đ') && planText.includes('Hunt từ form'));
await shot(panel, '2b-sidepanel-plan');

// hand-off to the phone: the .json file and every QR code, decoded from pixels with the same decoder the PWA uses
const jsonHref = await panel.locator('a[download$=".json"]').getAttribute('href');
const bundleJson = await panel.evaluate((u) => fetch(u).then((r) => r.text()), jsonHref);
await panel.click('text=Tạo mã QR');
const qr = panel.locator('svg[data-qr]');
await qr.waitFor();
const auto = panel.locator('label:has-text("tự chuyển") input');
if (await auto.count()) await auto.uncheck();
const partCount = Number(((await panel.locator('[data-qr-index]').innerText().catch(() => 'Mã 1/1')).match(/\/(\d+)/) ?? [])[1] ?? 1);
const decoder = await ctx.newPage();
const qrParts = [];
for (let i = 0; i < partCount; i++) {
  const png = (await qr.screenshot()).toString('base64');
  const img = await decoder.evaluate(async (b64) => {
    const el = new Image();
    el.src = `data:image/png;base64,${b64}`;
    await el.decode();
    const c = Object.assign(document.createElement('canvas'), { width: el.width, height: el.height });
    const g = c.getContext('2d');
    g.drawImage(el, 0, 0);
    return { w: c.width, h: c.height, data: Array.from(g.getImageData(0, 0, c.width, c.height).data) };
  }, png);
  qrParts.push(jsQR(Uint8ClampedArray.from(img.data), img.w, img.h)?.data);
  if (partCount > 1) await panel.click('button:has-text("▶")');
}
await decoder.close();
check('QR codes decode to SHP1 parts', qrParts.length > 0 && qrParts.every((p) => p?.startsWith('SHP1:')), `${qrParts.length} code(s), ${bundleJson.length} B json`);
await shot(panel, '2d-sidepanel-handoff');

// ---------- iPhone web app (pwa/dist), served locally ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const PWA_DIR = path.resolve('pwa/dist');
const server = createServer((req, res) => {
  const file = path.join(PWA_DIR, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!file.startsWith(PWA_DIR) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const phone = await ctx.newPage();
await phone.setViewportSize({ width: 390, height: 844 });
await phone.goto(`http://127.0.0.1:${server.address().port}/`);
await phone.waitForSelector('text=Quét mã QR');
await phone.waitForFunction(() => document.body.innerText.includes('±') || document.body.innerText.includes('Không đồng bộ'), null, { timeout: 20_000 });
check('PWA clock synced', (await phone.innerText('header')).includes('±'), (await phone.innerText('header')).split('\n').slice(-1)[0]);
await phone.fill('textarea', qrParts.join('\n'));
await phone.click('button:has-text("Nhận dữ liệu đã dán")');
await phone.waitForSelector('[data-testid=countdown]', { timeout: 10_000 });
const phoneText = await phone.innerText('body');
check('PWA imports the QR parts and counts down', phoneText.includes('Hunt từ form') && /-\d/.test(await phone.innerText('[data-testid=countdown]')));
const icsHref = await phone.locator('a[download="shoppiii.ics"]').getAttribute('href');
const icsText = await phone.evaluate((u) => fetch(u).then((r) => r.text()), icsHref);
check('PWA calendar file has alarms', icsText.includes('BEGIN:VALARM') && icsText.includes('TRIGGER:-PT5M'));
await shot(phone, '10-pwa-hunt');
await phone.click('button[role=tab]:has-text("Tính mã")');
await phone.waitForFunction(() => document.querySelector('.card.highlight .big-number')?.textContent?.includes('đ'), null, { timeout: 20_000 });
const phoneBest = (await phone.locator('.card.highlight .big-number').innerText()).replace(/\s/g, '');
check('PWA optimizer agrees with the PC (730.000đ)', phoneBest === '730.000đ', phoneBest);
await shot(phone, '11-pwa-optimizer');
await phone.click('button[role=tab]:has-text("Nhận")');
await phone.setInputFiles('input[type=file]', { name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(bundleJson) });
await phone.waitForSelector('[data-testid=countdown]', { timeout: 10_000 });
check('PWA imports the .json file', true);
await phone.close();
server.close();

// price tracking: add a product through the form, then seed a raised-then-"discounted" history
await panel.click('text=📈 Giá');
await panel.fill('input[placeholder="Tai nghe X"]', 'Tai nghe smoke');
await panel.click('button:has-text("Thêm")');
await panel.waitForSelector('text=Tai nghe smoke');
await panel.evaluate(async () => {
  const day = 86_400_000;
  const { prices } = await chrome.storage.local.get('prices');
  const now = Date.now();
  const points = [[40, 300_000], [30, 300_000], [10, 390_000], [5, 390_000]].map(([d, price]) => ({ at: now - d * day, price, source: 'MANUAL' }));
  await chrome.storage.local.set({ prices: prices.map((p) => ({ ...p, points })) });
});
await panel.fill('[data-product] input[placeholder="Giá đang thấy (nghìn đ)"]', '299');
await panel.click('text=Ghi giá');
await panel.waitForSelector('text=Giảm giá ảo', { timeout: 10_000 });
check('price tab flags a fake discount', (await panel.innerText('body')).includes('Nên chờ'));
await shot(panel, '2c-sidepanel-prices');
await panel.click('text=⚙ Cài đặt');
await shot(panel, '3-sidepanel-settings');

// ---------- hunt mode overlay on a mock Shopee page ----------
const offset = clock?.offsetMs ?? 0;
const T0 = Date.now() + offset + 30_000;
const stageAt = Date.now() + offset + 95_000; // T-60 alarm fires ~35 s from now
await panel.evaluate(
  async ({ T0, stageAt }) => {
    const { hunts = [] } = await chrome.storage.local.get('hunts');
    hunts.push(
      { id: 'live', name: 'Mã test 100k', url: 'https://shopee.vn/mock-voucher', at: T0, priority: 1, raceType: 'A', appOnly: false, createdAt: Date.now() },
      { id: 'stage', name: 'Mã test mở trang', url: 'https://shopee.vn/mock-stage', at: stageAt, priority: 2, raceType: 'A', appOnly: false, createdAt: Date.now() },
    );
    await chrome.storage.local.set({ hunts });
  },
  { T0, stageAt },
);

const shop = await ctx.newPage();
await shop.goto('https://shopee.vn/mock-voucher');
await shop.waitForSelector('#shoppiii-overlay-host', { state: 'attached', timeout: 10_000 });
const overlayText = () => shop.locator('#shoppiii-overlay-host .box').innerText();
const untilT = async (msBefore) => {
  const wait = T0 - msBefore - (Date.now() + offset);
  if (wait > 0) await sleep(wait);
};

await untilT(15_000);
let text = await overlayText();
check('overlay visible in AIMING with target page detected', text.includes('Ngắm mục tiêu') && text.includes('đúng trang'), text.split('\n')[0]);
await shot(shop, '4-overlay-aiming');

await untilT(2_000);
text = await overlayText();
check('overlay FINAL phase', text.includes('Nước rút'));
await shot(shop, '5-overlay-final');

await untilT(-300);
const clickedAt = Date.now() + offset - T0; // harness-side offset just before the click
await shop.click('#save'); // the USER's click on the page (simulated by the test harness, not by the extension)
const clickedDone = Date.now() + offset - T0;
await untilT(-2_000);
text = await overlayText();
check('overlay LIVE with F5 hint and result buttons', text.includes('F5') && text.includes('Lấy được'));
await shot(shop, '6-overlay-live');

await shop.locator('#shoppiii-overlay-host button.won').click();
await sleep(500);
const live = await panel.evaluate(() => chrome.storage.local.get('hunts').then((r) => r.hunts.find((h) => h.id === 'live')));
check('result recorded', live?.result === 'WON');
check(
  'user click offset observed',
  typeof live?.clickOffsetMs === 'number' && live.clickOffsetMs >= clickedAt - 50 && live.clickOffsetMs <= clickedDone + 50,
  `${live?.clickOffsetMs} ms (click issued between ${clickedAt} and ${clickedDone} ms)`,
);

// ---------- T-60 s stage alarm opens the page once ----------
const opened = await ctx
  .waitForEvent('page', { predicate: (p) => p.url().includes('mock-stage'), timeout: 70_000 })
  .then(() => true)
  .catch(() => false);
check('background opens hunt page at T-60s', opened);

// ---------- stats panel (seeded history) ----------
await panel.evaluate(async () => {
  const { hunts = [] } = await chrome.storage.local.get('hunts');
  const base = new Date();
  base.setHours(0, 0, 0, 0);
  const mk = (i, result, kind, valueK, hour) => ({
    id: `seed${i}`, name: `Seed ${i}`, at: base.getTime() - (i + 1) * 86_400_000 + hour * 3_600_000,
    priority: 1, raceType: 'A', appOnly: false, createdAt: 0, kind, valueK, result, clickOffsetMs: 650,
  });
  const seeded = [
    mk(1, 'WON', 'SHOPEE', 100, 0), mk(2, 'LOST', 'SHOPEE', 100, 0), mk(3, 'LOST', 'SHOPEE', 100, 0), mk(4, 'LOST', 'SHOPEE', 100, 0),
    mk(5, 'WON', 'FREESHIP', 15, 12), mk(6, 'WON', 'FREESHIP', 15, 12), mk(7, 'WON', 'FREESHIP', 15, 12),
  ];
  await chrome.storage.local.set({ hunts: [...hunts, ...seeded] });
});
await panel.click('text=⏱ Săn mã');
await panel.waitForSelector('text=Thống kê & độ khó');
const statsText = await panel.innerText('body');
check('stats panel shows difficulty and tips', statsText.includes('★★★★☆') && statsText.includes('Tập phản xạ'));
await shot(panel, '8-sidepanel-stats');

// ---------- reflex trainer ----------
const trainer = await ctx.newPage();
await trainer.setViewportSize({ width: 700, height: 900 });
await trainer.goto(`chrome-extension://${id}/trainer.html`);
await trainer.click('#start');
const t0 = await trainer.evaluate(() => new Promise((resolve) => {
  const tick = () => (document.querySelector('#fake').textContent === 'Lưu' ? resolve(Date.now()) : requestAnimationFrame(tick));
  tick();
}));
await sleep(150);
await trainer.click('#fake'); // the USER's click on our own practice page
await trainer.waitForFunction(() => document.querySelector('#result').textContent.includes('giây'));
const trainerResult = await trainer.innerText('#result');
const attempts = await trainer.evaluate(() => chrome.storage.local.get('trainer').then((r) => r.trainer ?? []));
check(
  'trainer records a click after T-0',
  attempts.length === 1 && attempts[0].offsetMs >= 100 && attempts[0].offsetMs < 1200,
  `${trainerResult} (button opened at ${t0})`,
);
await shot(trainer, '9-trainer');

// ---------- popup ----------
const popup = await ctx.newPage();
await popup.setViewportSize({ width: 320, height: 420 });
await popup.goto(`chrome-extension://${id}/popup.html`);
await popup.waitForSelector('text=Mở bảng điều khiển');
await shot(popup, '7-popup');
check('popup renders', true);

check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 5).join(' | '));
await ctx.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed. Screenshots: ${OUT}`);
process.exit(failed ? 1 : 0);
