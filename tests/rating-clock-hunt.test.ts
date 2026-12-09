import { describe, expect, it } from 'vitest';
import { APPENDIX_A, APPENDIX_A_WISHLIST } from '../core/examples';
import { analyze, genericScore, huntAdvice, tierForSaving, DEFAULT_THRESHOLDS } from '../core/rating';
import { estimateOffset, estimatesAgree, formatCountdown, offsetFromDateHeader, parseAkamaiMs } from '../core/clock';
import { crowdedSlots, huntStats, isShopeeUrl, isTargetPage, nextOccurrence, phaseOf, pickActiveHunt, type Hunt } from '../core/hunt';

describe('rating (Appendix A)', () => {
  const a = analyze(APPENDIX_A, APPENDIX_A_WISHLIST);
  const byId = Object.fromEntries(a.ratings.map((r) => [r.voucherId, r]));

  it('true values and tiers match the spec table', () => {
    expect(byId.SA).toMatchObject({ trueValue: 30_000, tier: 'GOOD' });
    expect(byId.S1).toMatchObject({ trueValue: 30_000, tier: 'GOOD' });
    expect(byId.S2).toMatchObject({ trueValue: 0, tier: 'NOT_WORTH' });
    expect(byId.F1).toMatchObject({ trueValue: 30_000, tier: 'GOOD' });
    expect(byId.F2).toMatchObject({ trueValue: 15_000, tier: 'NORMAL' });
  });

  it('suggests socks at 22.6k and hints S2', () => {
    expect(a.suggestions).toHaveLength(1);
    expect(a.suggestions[0]).toMatchObject({ effectiveCost: 22_600, unlocks: ['S2'] });
    expect(byId.S2!.hint).toEqual({ itemName: 'Tất', effectiveCost: 22_600 });
  });

  it('explains the split', () => {
    expect(a.explanation.join(' ')).toContain('rẻ hơn gộp 1 lần 15.000đ');
    expect(a.explanation.join(' ')).toContain('F2');
  });

  it('marks vouchers for shops not in the cart as unusable', () => {
    const r = analyze({
      ...APPENDIX_A,
      vouchers: [{ id: 'X', name: 'X', type: 'SHOP', shopId: 'Z', discount: { kind: 'AMOUNT', value: 10_000 }, minSpend: 0 }],
    });
    expect(r.ratings[0]!.tier).toBe('UNUSABLE');
  });
});

describe('rating with T25 features', () => {
  it('explains a deliberately skipped shop voucher, payment method and coins', () => {
    const a = analyze(
      {
        shops: [{ id: 'A', name: 'A', shippingFee: 0 }],
        items: [{ id: 'x', name: 'x', shopId: 'A', price: 310_000, qty: 1 }],
        vouchers: [
          { id: 'sv', name: 'Mã shop 20k', type: 'SHOP', shopId: 'A', discount: { kind: 'AMOUNT', value: 20_000 }, minSpend: 0 },
          { id: 'pv', name: 'Shopee 40k', type: 'SHOPEE', discount: { kind: 'AMOUNT', value: 40_000 }, minSpend: 300_000 },
          { id: 'q', name: 'Ví 10k', type: 'PAYMENT', paymentMethod: 'ShopeePay', discount: { kind: 'AMOUNT', value: 10_000 }, minSpend: 0 },
        ],
        paymentMethods: ['ShopeePay'],
        coins: 5_000,
      },
      [],
    );
    expect(a.best!.total).toBe(255_000); // 310 − 40 − 10 − 5 xu
    expect(a.explanation.some((l) => l.includes('Cố ý không dùng Mã shop 20k'))).toBe(true);
    expect(a.explanation.some((l) => l.includes('Thanh toán bằng ShopeePay'))).toBe(true);
    expect(a.explanation.some((l) => l.includes('Xu'))).toBe(true);
    // Removing the unused shop voucher changes nothing; the payment promo is worth 10k.
    expect(a.ratings.find((r) => r.voucherId === 'sv')!.trueValue).toBe(0);
    expect(a.ratings.find((r) => r.voucherId === 'q')!.trueValue).toBe(10_000);
  });

  it('marks payment promos for methods the user lacks as unusable', () => {
    const a = analyze({
      shops: [{ id: 'A', name: 'A', shippingFee: 0 }],
      items: [{ id: 'x', name: 'x', shopId: 'A', price: 100_000, qty: 1 }],
      vouchers: [{ id: 'q', name: 'q', type: 'PAYMENT', paymentMethod: 'VPBank', discount: { kind: 'AMOUNT', value: 10_000 }, minSpend: 0 }],
      paymentMethods: ['ShopeePay'],
    });
    expect(a.ratings[0]!.tier).toBe('UNUSABLE');
  });
});

describe('tiers and advice', () => {
  it('takes the higher of amount / percentage tiers', () => {
    expect(tierForSaving(15_000, 100_000, DEFAULT_THRESHOLDS)).toBe('EXCELLENT'); // 15% ≥ 10%
    expect(tierForSaving(50_000, 10_000_000, DEFAULT_THRESHOLDS)).toBe('EXCELLENT');
    expect(tierForSaving(5_000, 1_000_000, DEFAULT_THRESHOLDS)).toBe('NORMAL');
  });
  it('generic score', () => {
    expect(genericScore({ id: 'v', name: 'v', type: 'SHOPEE', discount: { kind: 'AMOUNT', value: 50_000 }, minSpend: 200_000 }).tier).toBe('EXCELLENT');
    expect(genericScore({ id: 'v', name: 'v', type: 'SHOPEE', discount: { kind: 'PERCENT', pct: 12, cap: 70_000 }, minSpend: 500_000 }).tier).toBe('GOOD');
  });
  it('hunt advice matrix', () => {
    expect(huntAdvice('GOOD', 'HARD')).toBe('CONSIDER');
    expect(huntAdvice('NORMAL', 'HARD')).toBe('SKIP');
    expect(huntAdvice('EXCELLENT', 'HARD')).toBe('HUNT');
  });
});

describe('clock', () => {
  it('uses the lowest-RTT sample', () => {
    const e = estimateOffset([
      { sentAt: 1000, receivedAt: 1300, serverTime: 2500 },
      { sentAt: 2000, receivedAt: 2040, serverTime: 3420 },
    ])!;
    expect(e.rttMs).toBe(40);
    expect(e.offsetMs).toBe(3420 + 20 - 2040);
    expect(e.uncertaintyMs).toBe(21);
  });
  it('parses akamai and Date headers, and checks agreement', () => {
    expect(parseAkamaiMs('1796739172.162\n')).toBe(1_796_739_172_162);
    expect(parseAkamaiMs('nope')).toBeUndefined();
    const fine = { offsetMs: 1400, uncertaintyMs: 30, rttMs: 60, samples: 5 };
    const now = Date.parse('Tue, 08 Dec 2026 14:12:52 GMT');
    const fromDate = offsetFromDateHeader('Tue, 08 Dec 2026 14:12:52 GMT', now - 1400 - 60, now - 1400 + 300)!;
    expect(estimatesAgree(fine, fromDate)).toBe(true);
    expect(estimatesAgree(fine, { ...fromDate, offsetMs: fromDate.offsetMs + 5000 })).toBe(false);
  });
  it('formats countdowns', () => {
    expect(formatCountdown(12_345)).toBe('-00:12.345');
    expect(formatCountdown(-812)).toBe('+00:00.812');
    expect(formatCountdown(3_725_000)).toBe('-1:02:05.000');
  });
});

describe('hunt', () => {
  const base: Hunt = { id: 'h', name: 'h', at: 1_000_000, priority: 1, raceType: 'A', appOnly: false, createdAt: 0, url: 'https://shopee.vn/m/ma-giam-gia' };

  it('phases follow the spec timeline', () => {
    expect(phaseOf(6 * 60_000)).toBe('SCHEDULED');
    expect(phaseOf(90_000)).toBe('PRECHECK');
    expect(phaseOf(45_000)).toBe('STAGING');
    expect(phaseOf(10_000)).toBe('AIMING');
    expect(phaseOf(2_000)).toBe('FINAL');
    expect(phaseOf(0)).toBe('LIVE');
    expect(phaseOf(-31_000)).toBe('RESULT');
  });

  it('matches target pages ignoring www/m and query', () => {
    expect(isTargetPage('https://shopee.vn/m/ma-giam-gia/?x=1', base.url)).toBe(true);
    expect(isTargetPage('https://shopee.vn/cart', base.url)).toBe(false);
    expect(isShopeeUrl('https://shopee.vn/x')).toBe(true);
    expect(isShopeeUrl('https://evil.com/?shopee.vn')).toBe(false);
    expect(isShopeeUrl('javascript:alert(1)')).toBe(false);
  });

  it('picks the hunt on the current page first, then priority', () => {
    const other = { ...base, id: 'o', url: 'https://shopee.vn/other', priority: 1 as const };
    const mine = { ...base, id: 'm', priority: 2 as const };
    expect(pickActiveHunt([other, mine], base.at - 10_000, base.url!)!.hunt.id).toBe('m');
    expect(pickActiveHunt([other, mine], base.at - 10 * 60_000, base.url!)).toBeUndefined();
    expect(pickActiveHunt([{ ...mine, result: 'WON' }], base.at, base.url!)).toBeUndefined();
  });

  it('next occurrence is strictly in the future', () => {
    const now = new Date(2026, 11, 8, 23, 59, 30).getTime();
    expect(new Date(nextOccurrence(0, 0, now)).getDate()).toBe(9);
    expect(nextOccurrence(23, 59, now, 45) - now).toBe(15_000);
  });

  it('flags crowded slots and computes stats', () => {
    const hs = [1, 2, 3].map((i) => ({ ...base, id: `${i}`, at: 5_000_000 + i }));
    expect(crowdedSlots(hs, 0)).toHaveLength(1);
    const s = huntStats([
      { ...base, result: 'WON', clickOffsetMs: 100 },
      { ...base, result: 'LOST', clickOffsetMs: 300 },
      { ...base },
    ]);
    expect(s).toEqual({ total: 2, won: 1, lost: 1, missed: 0, avgClickOffsetMs: 200 });
  });
});
