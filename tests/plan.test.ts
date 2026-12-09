import { describe, expect, it } from 'vitest';
import { APPENDIX_A, APPENDIX_A_WISHLIST } from '../core/examples';
import type { Hunt } from '../core/hunt';
import { budgetGuard, buildPlan, huntTier, planHunts, timelineText, type SalePlanSpec } from '../core/plan';

const T0 = new Date(2026, 11, 12, 0, 0, 0).getTime(); // 12/12 0:00 local
const MIN = 60_000;

let n = 0;
const hunt = (p: Partial<Hunt>): Hunt => ({
  id: `h${++n}`,
  name: `Mã ${n}`,
  at: T0,
  priority: 2,
  raceType: 'A',
  appOnly: false,
  createdAt: 0,
  kind: 'SHOPEE',
  valueK: 50,
  ...p,
});

describe('huntTier', () => {
  it('uses face value', () => {
    expect(huntTier({ valueK: 100 })).toBe('EXCELLENT');
    expect(huntTier({ valueK: 30 })).toBe('GOOD');
    expect(huntTier({ valueK: 10 })).toBe('NORMAL');
    expect(huntTier({})).toBe('NORMAL');
  });
});

describe('planHunts', () => {
  it('keeps at most 2 hunts per minute, by priority', () => {
    const hs = [hunt({ priority: 3 }), hunt({ priority: 1 }), hunt({ priority: 2 })];
    const planned = planHunts(hs, [], T0 - 60 * MIN, T0 + 60 * MIN);
    const byId = Object.fromEntries(planned.map((p) => [p.hunt.id, p.status]));
    expect(byId[hs[1]!.id]).toBe('HUNT');
    expect(byId[hs[2]!.id]).toBe('HUNT');
    expect(byId[hs[0]!.id]).toBe('CROWDED');
  });

  it('skips low-value hunts in a class the user usually loses, ignores done and out-of-window hunts', () => {
    const lostBefore = [1, 2, 3].map((d) => hunt({ at: T0 - d * 86_400_000, valueK: 10, result: 'LOST' }));
    const small = hunt({ valueK: 10 });
    const done = hunt({ result: 'WON' });
    const later = hunt({ at: T0 + 48 * 60 * MIN });
    const planned = planHunts([small, done, later, ...lostBefore], [...lostBefore], T0 - 60 * MIN, T0 + 24 * 60 * MIN);
    expect(planned.map((p) => p.hunt.id)).toEqual([small.id]);
    expect(planned[0]!.status).toBe('SKIP');
    expect(planned[0]!.estimated).toBe(false);
  });
});

describe('buildPlan (Appendix A)', () => {
  const base = { shops: APPENDIX_A.shops, vouchers: APPENDIX_A.vouchers };
  const spec: SalePlanSpec = {
    name: '12.12',
    at: T0,
    budget: 700_000,
    itemIds: APPENDIX_A.items.map((i) => i.id),
    windowHours: 24,
  };
  const hs = [hunt({ name: 'Shopee 100k', valueK: 100, priority: 1 }), hunt({ name: 'Freeship 12h', at: T0 + 12 * 60 * MIN, valueK: 30 })];
  const plan = buildPlan(spec, base, [...APPENDIX_A.items, ...APPENDIX_A_WISHLIST], hs);

  it('expects the optimizer total and flags the budget', () => {
    expect(plan.expected!.total).toBe(730_000);
    expect(plan.overBudget).toBe(30_000);
    expect(plan.warnings.some((w) => w.includes('vượt ngân sách'))).toBe(true);
  });

  it('builds the timeline: checks, hunts, then one order per checkout after the opening hunts', () => {
    const kinds = plan.timeline.map((e) => `${e.kind}@${(e.at - T0) / MIN}`);
    expect(kinds).toEqual(['PRECHECK@-10', 'PRECHECK@-5', 'HUNT@0', 'CHECKOUT@2', 'CHECKOUT@4', 'HUNT@720']);
    const text = timelineText(plan);
    expect(text.split('\n')[0]).toMatch(/^23:50 \(11\/12\) {2}Kiểm tra/);
    expect(text).toContain('\n00:02  Đặt đơn 1');
  });
});

describe('budgetGuard', () => {
  const cart = { ...APPENDIX_A, items: [...APPENDIX_A.items, ...APPENDIX_A_WISHLIST] };

  it('shows that an item added "to reach a threshold" still costs money', () => {
    const g = budgetGuard(cart, APPENDIX_A.items, 0);
    expect(g.cartCash).toBe(752_600);
    expect(g.issues).toHaveLength(1);
    const issue = g.issues[0]!;
    expect(issue.kind).toBe('THRESHOLD_TRAP');
    // socks 55k unlock 32.4k of extra discount, the bill still grows by 22.6k
    expect(issue.text).toContain('32.400đ');
    expect(issue.text).toContain('22.600đ');
  });

  it('flags over-budget carts and planned items missing from the cart', () => {
    const g = budgetGuard(APPENDIX_A, [...APPENDIX_A.items, ...APPENDIX_A_WISHLIST], 700_000);
    expect(g.issues.map((i) => i.kind).sort()).toEqual(['MISSING', 'OVER_BUDGET']);
  });
});
