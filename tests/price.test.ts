import { describe, expect, it } from 'vitest';
import { addPoint, buyAdvice, checkDiscount, median, targetHit, type PricePoint, type TrackedProduct } from '../core/price';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 12, 0, 5).getTime();
/** Price history from [daysAgo, price] pairs. */
const history = (pairs: [number, number][]): PricePoint[] => pairs.map(([d, price]) => ({ at: NOW - d * DAY, price, source: 'MANUAL' }));
const product = (points: PricePoint[], p: Partial<TrackedProduct> = {}): TrackedProduct => ({ id: 'p', name: 'Tai nghe', points, createdAt: 0, ...p });

describe('median', () => {
  it('handles odd and even lengths', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(3); // (2+3)/2 rounded
    expect(median([])).toBeUndefined();
  });
});

describe('checkDiscount', () => {
  it('flags a price raised before the sale and "discounted" back to normal', () => {
    const c = checkDiscount(history([[40, 300_000], [30, 300_000], [20, 305_000], [10, 390_000], [5, 390_000], [0, 299_000]]));
    expect(c.verdict).toBe('FAKE');
    expect(c.normal).toBe(300_000);
    expect(c.peak).toBe(390_000);
    expect(c.text).toContain('390.000đ');
  });

  it('accepts a real discount below the normal price', () => {
    const c = checkDiscount(history([[40, 300_000], [30, 300_000], [10, 390_000], [0, 250_000]]));
    expect(c.verdict).toBe('REAL');
  });

  it('a small raise (< 10%) is not called fake', () => {
    expect(checkDiscount(history([[40, 300_000], [10, 320_000], [0, 300_000]])).verdict).toBe('NONE');
  });

  it('needs history older than the lookback window', () => {
    expect(checkDiscount(history([[10, 390_000], [0, 299_000]])).verdict).toBe('UNKNOWN');
    expect(checkDiscount([]).verdict).toBe('UNKNOWN');
  });
});

describe('buyAdvice', () => {
  it('waits on a fake discount even with a voucher', () => {
    const p = product(history([[40, 300_000], [30, 300_000], [10, 390_000], [0, 299_000]]), { expectedVoucher: 50_000 });
    expect(buyAdvice(p, NOW).advice).toBe('WAIT');
  });

  it('buys at the target price or at a 90-day low after the voucher', () => {
    const hist = history([[60, 300_000], [40, 280_000], [20, 300_000], [0, 300_000]]);
    expect(targetHit(product(hist, { targetPrice: 300_000 }))).toBe(true);
    expect(buyAdvice(product(hist, { targetPrice: 300_000 }), NOW).advice).toBe('BUY');
    const v = buyAdvice(product(hist, { expectedVoucher: 30_000 }), NOW);
    expect(v.advice).toBe('BUY');
    expect(v.effective).toBe(270_000);
  });

  it('waits when well above the low, especially with a sale coming', () => {
    const hist = history([[60, 250_000], [40, 300_000], [20, 300_000], [0, 300_000]]);
    const v = buyAdvice(product(hist), NOW, NOW + 3 * DAY);
    expect(v.advice).toBe('WAIT');
    expect(v.reasons.join(' ')).toContain('Sắp có đợt sale');
  });

  it('is neutral with too little history', () => {
    expect(buyAdvice(product(history([[0, 300_000]])), NOW).advice).toBe('NEUTRAL');
  });
});

describe('addPoint', () => {
  it('merges an identical price recorded within 6 hours', () => {
    const p = product(history([[1, 300_000]]));
    const same = addPoint(p, { at: NOW - DAY + 3_600_000, price: 300_000, source: 'MANUAL' });
    expect(same.points).toHaveLength(1);
    expect(addPoint(p, { at: NOW, price: 290_000, source: 'MANUAL' }).points).toHaveLength(2);
  });
});
