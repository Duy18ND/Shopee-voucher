import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { APPENDIX_A, APPENDIX_A_WISHLIST } from '../core/examples';
import { bestTotal, discountAmount, matchesCategory, optimize, setPartitions, vouchersUsed } from '../core/optimizer';
import { DEFAULT_RULES, type CartItem, type OptimizerInput, type Shop, type Voucher } from '../core/types';

describe('discountAmount', () => {
  it('caps percentage discounts', () => {
    expect(discountAmount({ kind: 'PERCENT', pct: 12, cap: 70_000 }, 770_000)).toEqual({ amount: 70_000, capped: true });
    expect(discountAmount({ kind: 'PERCENT', pct: 12, cap: 70_000 }, 520_000)).toEqual({ amount: 62_400, capped: false });
  });
  it('never exceeds the base', () => {
    expect(discountAmount({ kind: 'AMOUNT', value: 30_000 }, 25_000).amount).toBe(25_000);
  });
});

describe('setPartitions', () => {
  it('produces Bell-number counts', () => {
    const count = (n: number, k = n) => [...setPartitions(n, k)].length;
    expect([1, 2, 3, 4, 5, 6].map((n) => count(n))).toEqual([1, 2, 5, 15, 52, 203]);
    expect(count(5, 2)).toBe(16); // S(5,1) + S(5,2)
  });
});

describe('Appendix A (SHOPPIII_SPEC.md)', () => {
  const result = optimize(APPENDIX_A);

  it('baseline is 875k', () => expect(result.baseline).toBe(875_000));

  it('best plan is [A+B] + [C] = 730k', () => {
    const best = result.plans[0]!;
    expect(best.total).toBe(730_000);
    expect(best.saving).toBe(145_000);
    expect(best.checkouts.map((c) => c.shopIds.sort().join('+')).sort()).toEqual(['A+B', 'C']);
    expect([...vouchersUsed(best)].sort()).toEqual(['F1', 'F2', 'S1', 'SA']);
  });

  it('single checkout is 745k and second plan is 737.6k', () => {
    expect(result.single!.total).toBe(745_000);
    expect(result.plans[1]!.total).toBe(737_600);
  });

  it('true values match the spec table', () => {
    const without = (id: string) => bestTotal({ ...APPENDIX_A, vouchers: APPENDIX_A.vouchers.filter((v) => v.id !== id) });
    expect(without('SA')).toBe(760_000);
    expect(without('S1')).toBe(760_000);
    expect(without('S2')).toBe(730_000);
    expect(without('F1')).toBe(760_000);
    expect(without('F2')).toBe(745_000);
  });

  it('adding socks costs only 22.6k', () => {
    expect(bestTotal({ ...APPENDIX_A, items: [...APPENDIX_A.items, ...APPENDIX_A_WISHLIST] })).toBe(752_600);
  });
});

describe('rules as configuration', () => {
  it('L4 off: platform min spend uses gross (before shop voucher)', () => {
    const input: OptimizerInput = {
      shops: [{ id: 'A', name: 'A', shippingFee: 0 }],
      items: [{ id: 'x', name: 'x', shopId: 'A', price: 310_000, qty: 1 }],
      vouchers: [
        { id: 'sv', name: 'sv', type: 'SHOP', shopId: 'A', discount: { kind: 'AMOUNT', value: 20_000 }, minSpend: 0 },
        { id: 'pv', name: 'pv', type: 'SHOPEE', discount: { kind: 'AMOUNT', value: 40_000 }, minSpend: 300_000 },
      ],
    };
    expect(bestTotal(input)).toBe(290_000); // 290k net < 300k → platform voucher unusable
    expect(bestTotal({ ...input, rules: { platformMinAfterShopVoucher: false } })).toBe(250_000);
  });

  it('category-scoped vouchers only count eligible items', () => {
    const v: Voucher = { id: 'c', name: 'c', type: 'SHOPEE', discount: { kind: 'AMOUNT', value: 50_000 }, minSpend: 200_000, categories: ['Điện tử'] };
    const item = (category: string): CartItem => ({ id: category, name: category, shopId: 'A', price: 150_000, qty: 1, category });
    expect(matchesCategory(v, item('điện tử'))).toBe(true);
    const input: OptimizerInput = { shops: [{ id: 'A', name: 'A', shippingFee: 0 }], items: [item('Điện tử'), item('Thời trang')], vouchers: [v] };
    expect(bestTotal(input)).toBe(300_000); // only 150k eligible < 200k
  });
});

// ---------- Property tests against a naive brute force ----------

/** Naive reference: every partition × every assignment of every voucher, no pruning. */
function naiveBest(input: OptimizerInput): number {
  const rules = { ...DEFAULT_RULES, ...input.rules };
  const shops = [...new Set(input.items.map((i) => i.shopId))];
  if (shops.length === 0) return 0;
  const fee = (id: string) => input.shops.find((s) => s.id === id)?.shippingFee ?? 0;
  // shop net after best shop voucher (no categories in generated data)
  const shopGross = (id: string) => input.items.filter((i) => i.shopId === id).reduce((s, i) => s + i.price * i.qty, 0);
  const shopNet = (id: string) => {
    let best = 0;
    for (const v of input.vouchers) {
      if (v.type !== 'SHOP' || v.shopId !== id || shopGross(id) < v.minSpend) continue;
      best = Math.max(best, discountAmount(v.discount, shopGross(id)).amount);
    }
    return shopGross(id) - best;
  };
  const platform = input.vouchers.filter((v) => v.type === 'SHOPEE');
  const freeship = input.vouchers.filter((v) => v.type === 'FREESHIP');
  let best = Infinity;
  for (const rgs of setPartitions(shops.length, Math.min(shops.length, rules.maxCheckouts))) {
    const k = Math.max(...rgs) + 1;
    const blocks = Array.from({ length: k }, (_, b) => shops.filter((_, i) => rgs[i] === b));
    const net = blocks.map((b) => b.reduce((s, id) => s + shopNet(id), 0));
    const gross = blocks.map((b) => b.reduce((s, id) => s + shopGross(id), 0));
    const ship = blocks.map((b) => b.reduce((s, id) => s + fee(id), 0));
    const assign = (vs: Voucher[], value: (v: Voucher, b: number) => number): number => {
      let top = 0;
      const rec = (b: number, used: Set<string>, sum: number) => {
        if (b === k) return void (top = Math.max(top, sum));
        rec(b + 1, used, sum);
        for (const v of vs) {
          if (used.has(v.id)) continue;
          const amt = value(v, b);
          if (amt <= 0) continue;
          used.add(v.id);
          rec(b + 1, used, sum + amt);
          used.delete(v.id);
        }
      };
      rec(0, new Set(), 0);
      return top;
    };
    const p = assign(platform, (v, b) => {
      const minBase = rules.platformMinAfterShopVoucher ? net[b]! : gross[b]!;
      if (minBase < v.minSpend) return 0;
      return Math.min(discountAmount(v.discount, rules.platformPercentAfterShopVoucher ? net[b]! : gross[b]!).amount, net[b]!);
    });
    const f = assign(freeship, (v, b) => (net[b]! < v.minSpend ? 0 : discountAmount(v.discount, ship[b]!).amount));
    best = Math.min(best, net.reduce((a, x) => a + x, 0) + ship.reduce((a, x) => a + x, 0) - p - f);
  }
  return best;
}

const money = fc.integer({ min: 1, max: 60 }).map((k) => k * 10_000);
const arbInput: fc.Arbitrary<OptimizerInput> = fc
  .record({
    shopCount: fc.integer({ min: 1, max: 5 }),
    items: fc.array(fc.record({ shop: fc.nat(4), price: money, qty: fc.integer({ min: 1, max: 2 }) }), { minLength: 1, maxLength: 7 }),
    vouchers: fc.array(
      fc.record({
        type: fc.constantFrom('SHOP', 'SHOPEE', 'FREESHIP') as fc.Arbitrary<Voucher['type']>,
        shop: fc.nat(4),
        percent: fc.boolean(),
        value: fc.integer({ min: 1, max: 10 }).map((k) => k * 10_000),
        pct: fc.integer({ min: 5, max: 30 }),
        cap: fc.integer({ min: 2, max: 10 }).map((k) => k * 10_000),
        minSpend: fc.integer({ min: 0, max: 60 }).map((k) => k * 10_000),
      }),
      { maxLength: 7 },
    ),
    fees: fc.array(fc.integer({ min: 0, max: 4 }).map((k) => k * 10_000), { minLength: 5, maxLength: 5 }),
  })
  .map(({ shopCount, items, vouchers, fees }) => {
    const shops: Shop[] = Array.from({ length: shopCount }, (_, i) => ({ id: `s${i}`, name: `s${i}`, shippingFee: fees[i]! }));
    return {
      shops,
      items: items.map((it, i) => ({ id: `i${i}`, name: `i${i}`, shopId: `s${it.shop % shopCount}`, price: it.price, qty: it.qty })),
      vouchers: vouchers.map((v, i) => ({
        id: `v${i}`,
        name: `v${i}`,
        type: v.type,
        shopId: v.type === 'SHOP' ? `s${v.shop % shopCount}` : undefined,
        discount: v.percent ? { kind: 'PERCENT' as const, pct: v.pct, cap: v.cap } : { kind: 'AMOUNT' as const, value: v.value },
        minSpend: v.minSpend,
      })),
    };
  });

describe('optimizer properties', () => {
  it('matches a naive brute force', () => {
    fc.assert(fc.property(arbInput, (input) => bestTotal(input) === naiveBest(input)), { numRuns: 400 });
  });

  it('is never worse than a single checkout and never reuses a voucher', () => {
    fc.assert(
      fc.property(arbInput, (input) => {
        const r = optimize(input);
        const best = r.plans[0]!;
        if (best.total > r.single!.total) return false;
        if (best.total > r.baseline || best.total < 0) return false;
        const ids = best.checkouts.flatMap((c) => [
          ...c.lines.flatMap((l) => (l.shopVoucher ? [l.shopVoucher.voucherId] : [])),
          ...(c.platform ? [c.platform.voucherId] : []),
          ...(c.freeship ? [c.freeship.voucherId] : []),
        ]);
        if (new Set(ids).size !== ids.length) return false;
        // each checkout respects platform / freeship min spend (L4 default: after shop voucher)
        return best.checkouts.every((c) => {
          const v = (id?: string) => input.vouchers.find((x) => x.id === id);
          const pv = v(c.platform?.voucherId);
          const fv = v(c.freeship?.voucherId);
          return (!pv || c.merchandiseNet >= pv.minSpend) && (!fv || c.merchandiseNet >= fv.minSpend) && (c.freeship?.amount ?? 0) <= c.shipping;
        });
      }),
      { numRuns: 400 },
    );
  });
});
