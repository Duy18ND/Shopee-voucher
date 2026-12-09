import { describe, expect, it } from 'vitest';
import { APPENDIX_A } from '../core/examples';
import {
  BundleError,
  QrCollector,
  decodeBundle,
  encodeBundle,
  parseQrPart,
  splitForQr,
  validateBundle,
  type PhoneBundle,
} from '../core/bundle';
import { buildIcs, bundleEvents, foldLine, icsDate, icsText } from '../core/ics';
import { bestTotal } from '../core/optimizer';

const T0 = Date.UTC(2026, 11, 11, 17, 0, 0); // 12/12 0:00 in Vietnam (UTC+7)

const bundle: PhoneBundle = {
  v: 1,
  createdAt: T0 - 3_600_000,
  name: 'Sale 12.12',
  saleAt: T0,
  hunts: [
    { id: 'h1', name: 'Shopee 100k, đơn 500k', at: T0, priority: 1, raceType: 'A', appOnly: true, valueK: 100, kind: 'SHOPEE' },
    { id: 'h2', name: 'Freeship', at: T0 + 12 * 3_600_000, priority: 2, raceType: 'A', appOnly: false, url: 'https://shopee.vn/m/freeship' },
  ],
  timeline: [
    { at: T0 - 600_000, kind: 'PRECHECK', text: 'Kiểm tra đăng nhập' },
    { at: T0, kind: 'HUNT', text: 'Săn Shopee 100k' },
    { at: T0 + 120_000, kind: 'CHECKOUT', text: 'Đặt đơn 1: Shop A + Shop B – dự kiến 570.000đ' },
  ],
  draft: { shops: APPENDIX_A.shops, items: APPENDIX_A.items, vouchers: APPENDIX_A.vouchers, coins: 0 },
};

describe('bundle encoding', () => {
  it('round-trips through deflate + base64url', async () => {
    const encoded = await encodeBundle(bundle);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(encoded.length).toBeLessThan(JSON.stringify(bundle).length);
    expect(await decodeBundle(encoded)).toEqual(validateBundle(bundle));
  });

  it('rejects garbage and other versions', async () => {
    await expect(decodeBundle('not-a-bundle')).rejects.toBeInstanceOf(BundleError);
    expect(() => validateBundle({ ...bundle, v: 2 })).toThrow(BundleError);
  });

  it('drops non-Shopee URLs and unknown fields', () => {
    const b = validateBundle({
      ...bundle,
      hunts: [{ ...bundle.hunts[1]!, url: 'javascript:alert(1)', cookie: 'x' }],
    });
    expect(b.hunts[0]!.url).toBeUndefined();
    expect(Object.keys(b.hunts[0]!)).not.toContain('cookie');
  });

  it('keeps the Appendix A draft intact and the optimizer gives the same answer', () => {
    const draft = validateBundle(bundle).draft!;
    expect(draft.items).toEqual(APPENDIX_A.items);
    expect(draft.vouchers.map((v) => v.id)).toEqual(APPENDIX_A.vouchers.map((v) => v.id));
    const input = { shops: draft.shops, items: draft.items, vouchers: draft.vouchers };
    expect(bestTotal(input)).toBe(bestTotal({ shops: APPENDIX_A.shops, items: APPENDIX_A.items, vouchers: APPENDIX_A.vouchers }));
  });

  it('drops malformed draft entries so the phone optimizer cannot break', () => {
    const shop = APPENDIX_A.shops[0]!;
    const draft = validateBundle({
      ...bundle,
      draft: {
        shops: [shop, { name: 'no id' }],
        items: [
          { id: 'i1', name: 'ok', shopId: shop.id, price: 100_000, qty: 2 },
          { id: 'i2', name: 'bad price', shopId: shop.id, price: 'free', qty: -3 },
          { id: 'i3', name: 'unknown shop', shopId: 'nope', price: 1, qty: 1 },
        ],
        vouchers: [
          { id: 'v1', name: 'ok', type: 'SHOPEE', discount: { kind: 'PERCENT', pct: 10, cap: 30_000 }, minSpend: 0 },
          { id: 'v2', name: 'bad pct', type: 'SHOPEE', discount: { kind: 'PERCENT', pct: 500 }, minSpend: 0 },
          { id: 'v3', name: 'bad type', type: 'MAGIC', discount: { kind: 'AMOUNT', value: 1 }, minSpend: 0 },
          { id: 'v4', name: 'orphan shop voucher', type: 'SHOP', shopId: 'nope', discount: { kind: 'AMOUNT', value: 1 }, minSpend: 0 },
        ],
        rules: { coinMaxPct: 'lots', xuFactor: 0.5, evil: true },
      },
    }).draft!;
    expect(draft.shops.map((s) => s.id)).toEqual([shop.id]);
    expect(draft.items.map((i) => i.id)).toEqual(['i1', 'i2']);
    expect(draft.items[1]).toMatchObject({ price: 0, qty: 1 });
    expect(draft.vouchers.map((v) => v.id)).toEqual(['v1']);
    expect(draft.rules).toEqual({ xuFactor: 0.5 });
  });
});

describe('QR parts', () => {
  it('splits and reassembles in any order, ignoring repeats', async () => {
    const encoded = await encodeBundle(bundle);
    const parts = splitForQr(encoded, 200);
    expect(parts.length).toBeGreaterThan(1);
    expect(parseQrPart(parts[0]!)).toMatchObject({ index: 1, total: parts.length });
    const c = new QrCollector();
    let done: string | undefined;
    for (const p of [...parts].reverse().concat(parts[0]!)) done = c.add(p).complete ?? done;
    expect(done).toBe(encoded);
  });

  it('starts over when a part of another bundle is scanned', async () => {
    const a = splitForQr(await encodeBundle(bundle), 200);
    const b = splitForQr(await encodeBundle({ ...bundle, name: 'Khác' }), 200);
    const c = new QrCollector();
    c.add(a[0]!);
    expect(c.add(b[0]!).newBundle).toBe(true);
    expect(c.progress.have).toBe(1);
    expect(() => c.add('https://example.com')).toThrow(BundleError);
  });
});

describe('ics', () => {
  it('formats dates in UTC and escapes text', () => {
    expect(icsDate(T0)).toBe('20261211T170000Z');
    expect(icsText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });

  it('folds long lines at 75 octets without splitting UTF-8 characters', () => {
    const folded = foldLine(`SUMMARY:${'Săn mã giảm giá '.repeat(10)}`);
    for (const line of folded.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(folded.split('\r\n').map((l, i) => (i ? l.slice(1) : l)).join('')).toBe(`SUMMARY:${'Săn mã giảm giá '.repeat(10)}`);
  });

  it('creates hunt events with T-5 and T-1 alarms and plan steps, skipping the past', () => {
    const events = bundleEvents(bundle, T0 - 3_600_000);
    expect(events.map((e) => e.uid)).toEqual(['plan-precheck-' + (T0 - 600_000), `hunt-h1-${T0}`, 'plan-checkout-' + (T0 + 120_000), `hunt-h2-${T0 + 12 * 3_600_000}`]);
    const ics = buildIcs(events, T0 - 3_600_000);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('TRIGGER:-PT5M');
    expect(ics).toContain('TRIGGER:-PT1M');
    expect(ics).toContain('DTSTART:20261211T170000Z');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(4);
    expect(bundleEvents(bundle, T0 + 1)).toHaveLength(2); // only the 12h hunt and the order remain
  });
});
