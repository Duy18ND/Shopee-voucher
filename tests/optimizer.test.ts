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
    // L4 on: using sv leaves 290k < 300k, so the best plan skips sv and uses pv: 310k − 40k.
    // (Before T25 the optimizer always took the best shop voucher and answered 290k.)
    const r = optimize(input);
    expect(r.plans[0]!.total).toBe(270_000);
    expect(r.plans[0]!.checkouts[0]!.lines[0]!.shopVoucher).toBeUndefined();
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

// ---------- T25: payment promos, coins, coin cashback (hand-computed) ----------

const oneShop = (price: number, fee = 0): Pick<OptimizerInput, 'shops' | 'items'> => ({
  shops: [{ id: 'A', name: 'A', shippingFee: fee }],
  items: [{ id: 'x', name: 'x', shopId: 'A', price, qty: 1 }],
});
const amount = (value: number) => ({ kind: 'AMOUNT' as const, value });

describe('payment-method promos', () => {
  const pay: Voucher = { id: 'pay', name: 'ShopeePay 10%', type: 'PAYMENT', paymentMethod: 'ShopeePay', discount: { kind: 'PERCENT', pct: 10, cap: 30_000 }, minSpend: 200_000 };

  it('needs a method the user has', () => {
    const input: OptimizerInput = { ...oneShop(500_000), vouchers: [pay] };
    expect(bestTotal({ ...input, paymentMethods: ['VPBank'] })).toBe(500_000);
    const r = optimize({ ...input, paymentMethods: ['shopeepay'] });
    expect(r.plans[0]!.total).toBe(470_000); // 10% = 50k, capped at 30k
    expect(r.plans[0]!.checkouts[0]!.paymentMethod).toBe('ShopeePay');
    expect(r.plans[0]!.checkouts[0]!.payment).toEqual({ voucherId: 'pay', amount: 30_000, capped: true });
  });

  it('L11: payment min spend after the platform voucher', () => {
    const input: OptimizerInput = {
      ...oneShop(300_000),
      vouchers: [
        { id: 'pv', name: 'pv', type: 'SHOPEE', discount: amount(100_000), minSpend: 0 },
        { id: 'q', name: 'q', type: 'PAYMENT', paymentMethod: 'Bank', discount: amount(20_000), minSpend: 250_000 },
      ],
    };
    expect(bestTotal(input)).toBe(200_000); // 200k left < 250k → pick the bigger platform voucher alone
    expect(bestTotal({ ...input, rules: { paymentAfterPlatformVoucher: false } })).toBe(180_000);
  });

  it('splitting checkouts lets two promos of the same kind apply', () => {
    const input: OptimizerInput = {
      shops: [
        { id: 'A', name: 'A', shippingFee: 0 },
        { id: 'B', name: 'B', shippingFee: 0 },
      ],
      items: [
        { id: 'a', name: 'a', shopId: 'A', price: 200_000, qty: 1 },
        { id: 'b', name: 'b', shopId: 'B', price: 200_000, qty: 1 },
      ],
      vouchers: [
        { id: 'q1', name: 'q1', type: 'PAYMENT', discount: amount(25_000), minSpend: 150_000 },
        { id: 'q2', name: 'q2', type: 'PAYMENT', discount: amount(20_000), minSpend: 150_000 },
      ],
    };
    const r = optimize(input);
    expect(r.plans[0]!.total).toBe(355_000);
    expect(r.plans[0]!.checkouts).toHaveLength(2);
    expect(r.single!.total).toBe(375_000);
  });
});

describe('coins (L7)', () => {
  it('caps coins at a % of each checkout', () => {
    const input: OptimizerInput = { ...oneShop(200_000), vouchers: [], coins: 150_000 };
    const r = optimize(input);
    expect(r.plans[0]!.total).toBe(100_000); // 50% of 200k
    expect(r.plans[0]!.coins).toBe(100_000);
    expect(bestTotal({ ...input, rules: { coinMaxPerCheckout: 30_000 } })).toBe(170_000);
    expect(bestTotal({ ...input, rules: { coinMaxPct: 0 } })).toBe(200_000);
  });

  it('never spends more than the balance', () => {
    const r = optimize({ ...oneShop(400_000, 30_000), vouchers: [], coins: 50_000 });
    expect(r.plans[0]!.coins).toBe(50_000);
    expect(r.plans[0]!.total).toBe(380_000);
  });
});

describe('coin cashback (xuFactor)', () => {
  const input: OptimizerInput = {
    ...oneShop(400_000),
    vouchers: [
      { id: 'cash', name: 'cash', type: 'SHOPEE', discount: amount(30_000), minSpend: 0 },
      { id: 'xu', name: 'xu', type: 'SHOPEE', discount: amount(50_000), minSpend: 0, cashback: true },
    ],
  };

  it('values cashback at xuFactor and does not lower the cash paid', () => {
    const best = optimize(input).plans[0]!;
    expect(best.checkouts[0]!.platform).toEqual({ voucherId: 'xu', amount: 50_000, cashback: true });
    expect(best.total).toBe(400_000);
    expect(best.cashback).toBe(50_000);
    expect(best.effective).toBe(355_000); // 400k − floor(0.9 × 50k)
    expect(best.saving).toBe(45_000);
  });

  it('prefers cash when cashback is valued low', () => {
    const best = optimize({ ...input, rules: { xuFactor: 0.5 } }).plans[0]!;
    expect(best.checkouts[0]!.platform?.voucherId).toBe('cash');
    expect(best.effective).toBe(370_000);
  });

  it('a cashback shop voucher keeps the platform min spend reachable', () => {
    const r = optimize({
      ...oneShop(310_000),
      vouchers: [
        { id: 'sv', name: 'sv', type: 'SHOP', shopId: 'A', discount: amount(20_000), minSpend: 0, cashback: true },
        { id: 'pv', name: 'pv', type: 'SHOPEE', discount: amount(40_000), minSpend: 300_000 },
      ],
    });
    expect(r.plans[0]!.total).toBe(270_000);
    expect(r.plans[0]!.effective).toBe(252_000);
  });
});

// ---------- Property tests against a naive brute force ----------

const coinCapNaive = (payable: number, rules: typeof DEFAULT_RULES) => {
  let cap = Math.floor((payable * Math.min(100, rules.coinMaxPct)) / 100);
  if (rules.coinMaxPerCheckout > 0) cap = Math.min(cap, rules.coinMaxPerCheckout);
  return Math.min(cap, payable);
};

/**
 * Naive reference, written independently of core/optimizer.ts: every partition × every shop-voucher
 * choice (including none) × every platform / freeship / payment assignment, no pruning, then coins.
 * Generated data has no categories, so "eligible" = whole checkout.
 */
function naiveBest(input: OptimizerInput): number {
  const rules = { ...DEFAULT_RULES, ...input.rules };
  const shops = [...new Set(input.items.map((i) => i.shopId))];
  if (shops.length === 0) return 0;
  const balance = input.coins ?? 0;
  const fee = (id: string) => input.shops.find((s) => s.id === id)?.shippingFee ?? 0;
  const gross = (id: string) => input.items.filter((i) => i.shopId === id).reduce((s, i) => s + i.price * i.qty, 0);
  const shopOptions = (id: string) => {
    const out = [{ cash: 0, cb: 0 }];
    for (const v of input.vouchers) {
      if (v.type !== 'SHOP' || v.shopId !== id || gross(id) < v.minSpend) continue;
      const a = discountAmount(v.discount, gross(id)).amount;
      if (a > 0) out.push(v.cashback ? { cash: 0, cb: a } : { cash: a, cb: 0 });
    }
    return out;
  };
  const has = (v: Voucher) =>
    !input.paymentMethods || !v.paymentMethod || input.paymentMethods.some((m) => m.toLowerCase() === v.paymentMethod!.toLowerCase());
  const platform = input.vouchers.filter((v) => v.type === 'SHOPEE');
  const freeship = input.vouchers.filter((v) => v.type === 'FREESHIP');
  const payment = input.vouchers.filter((v) => v.type === 'PAYMENT' && has(v));

  // All (net, cb) pairs reachable by shop-voucher choices for a list of shops.
  const combos = (ids: string[]): { net: number; cb: number }[] =>
    ids.reduce<{ net: number; cb: number }[]>(
      (acc, id) => acc.flatMap((a) => shopOptions(id).map((o) => ({ net: a.net + gross(id) - o.cash, cb: a.cb + o.cb }))),
      [{ net: 0, cb: 0 }],
    );

  let best = Infinity;
  for (const rgs of setPartitions(shops.length, Math.min(shops.length, rules.maxCheckouts))) {
    const k = Math.max(...rgs) + 1;
    const blocks = Array.from({ length: k }, (_, b) => shops.filter((_, i) => rgs[i] === b));
    const used = new Set<string>();
    const rec = (b: number, payable: number, cap: number, cbv: number) => {
      if (b === k) return void (best = Math.min(best, payable - Math.min(balance, cap) - cbv));
      const ids = blocks[b]!;
      const g = ids.reduce((s, id) => s + gross(id), 0);
      const ship = ids.reduce((s, id) => s + fee(id), 0);
      for (const { net, cb } of combos(ids)) {
        for (const p of [undefined, ...platform]) {
          let pCash = 0;
          let pCb = 0;
          if (p) {
            if (used.has(p.id) || net <= 0) continue;
            if ((rules.platformMinAfterShopVoucher ? net : g) < p.minSpend) continue;
            const a = Math.min(discountAmount(p.discount, rules.platformPercentAfterShopVoucher ? net : g).amount, net);
            if (a <= 0) continue;
            if (p.cashback) pCb = a;
            else pCash = a;
          }
          for (const f of [undefined, ...freeship]) {
            let fAmt = 0;
            if (f) {
              if (used.has(f.id) || ship <= 0) continue;
              if ((rules.freeshipMinAfterShopVoucher ? net : g) < f.minSpend) continue;
              fAmt = discountAmount(f.discount, ship).amount;
              if (fAmt <= 0) continue;
            }
            for (const q of [undefined, ...payment]) {
              let qAmt = 0;
              if (q) {
                const base = net - (rules.paymentAfterPlatformVoucher ? pCash : 0);
                if (used.has(q.id) || base <= 0 || base < q.minSpend) continue;
                qAmt = Math.min(discountAmount(q.discount, base).amount, net - pCash);
                if (qAmt <= 0) continue;
              }
              const pay = net - pCash + ship - fAmt - qAmt;
              const picked = [p, f, q].filter((v): v is Voucher => !!v).map((v) => v.id);
              picked.forEach((id) => used.add(id));
              rec(b + 1, payable + pay, cap + (balance > 0 ? coinCapNaive(pay, rules) : 0), cbv + Math.floor(rules.xuFactor * (cb + pCb)));
              picked.forEach((id) => used.delete(id));
            }
          }
        }
      }
    };
    rec(0, 0, 0, 0);
  }
  return best;
}

const money = fc.integer({ min: 1, max: 60 }).map((k) => k * 10_000);
const arbInput: fc.Arbitrary<OptimizerInput> = fc
  .record({
    shopCount: fc.integer({ min: 1, max: 4 }),
    items: fc.array(fc.record({ shop: fc.nat(3), price: money, qty: fc.integer({ min: 1, max: 2 }) }), { minLength: 1, maxLength: 6 }),
    vouchers: fc.array(
      fc.record({
        type: fc.constantFrom('SHOP', 'SHOPEE', 'FREESHIP', 'PAYMENT') as fc.Arbitrary<Voucher['type']>,
        shop: fc.nat(3),
        percent: fc.boolean(),
        cashback: fc.integer({ min: 0, max: 3 }).map((x) => x === 0),
        method: fc.constantFrom('A', 'B'),
        value: fc.integer({ min: 1, max: 10 }).map((k) => k * 10_000),
        pct: fc.integer({ min: 5, max: 30 }),
        cap: fc.integer({ min: 2, max: 10 }).map((k) => k * 10_000),
        minSpend: fc.integer({ min: 0, max: 60 }).map((k) => k * 10_000),
      }),
      { maxLength: 6 },
    ),
    fees: fc.array(fc.integer({ min: 0, max: 4 }).map((k) => k * 10_000), { minLength: 4, maxLength: 4 }),
    methods: fc.option(fc.subarray(['A', 'B', 'C']), { nil: undefined }),
    coins: fc.constantFrom(0, 0, 25_000, 1_000_000),
    rules: fc.record({
      platformMinAfterShopVoucher: fc.boolean(),
      platformPercentAfterShopVoucher: fc.boolean(),
      freeshipMinAfterShopVoucher: fc.boolean(),
      paymentAfterPlatformVoucher: fc.boolean(),
      coinMaxPct: fc.constantFrom(0, 10, 50),
      coinMaxPerCheckout: fc.constantFrom(0, 20_000),
      xuFactor: fc.constantFrom(0.9, 0.5, 1),
    }),
  })
  .map(({ shopCount, items, vouchers, fees, methods, coins, rules }) => {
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
        cashback: (v.type === 'SHOP' || v.type === 'SHOPEE') && v.cashback ? true : undefined,
        paymentMethod: v.type === 'PAYMENT' ? v.method : undefined,
      })),
      paymentMethods: methods,
      coins,
      rules,
    };
  });

describe('optimizer properties', () => {
  it('matches a naive brute force', () => {
    fc.assert(fc.property(arbInput, (input) => bestTotal(input) === naiveBest(input)), { numRuns: 500 });
  });

  it('plans are internally consistent and respect the rules', () => {
    fc.assert(
      fc.property(arbInput, (input) => {
        const rules = { ...DEFAULT_RULES, ...input.rules };
        const r = optimize(input);
        const best = r.plans[0]!;
        if (best.effective > r.single!.effective || best.effective > r.baseline) return false;
        if (best.total < 0 || best.coins > (input.coins ?? 0)) return false;
        const ids = [...best.checkouts.flatMap((c) => [...c.lines.map((l) => l.shopVoucher), c.platform, c.freeship, c.payment])]
          .filter((a) => !!a)
          .map((a) => a.voucherId);
        if (new Set(ids).size !== ids.length) return false;
        const v = (id?: string) => input.vouchers.find((x) => x.id === id);
        return best.checkouts.every((c) => {
          const pCash = c.platform && !c.platform.cashback ? c.platform.amount : 0;
          const sum = c.merchandiseNet - pCash + c.shipping - (c.freeship?.amount ?? 0) - (c.payment?.amount ?? 0) - c.coins;
          const pv = v(c.platform?.voucherId);
          const fv = v(c.freeship?.voucherId);
          const qv = v(c.payment?.voucherId);
          return (
            sum === c.total &&
            c.coins <= coinCapNaive(c.total + c.coins, rules) &&
            (!pv || (rules.platformMinAfterShopVoucher ? c.merchandiseNet : c.gross) >= pv.minSpend) &&
            (!fv || (rules.freeshipMinAfterShopVoucher ? c.merchandiseNet : c.gross) >= fv.minSpend) &&
            (!qv || c.merchandiseNet - (rules.paymentAfterPlatformVoucher ? pCash : 0) >= qv.minSpend) &&
            (c.freeship?.amount ?? 0) <= c.shipping
          );
        });
      }),
      { numRuns: 500 },
    );
  });
});

describe('performance (spec §7.3)', () => {
  it('8 shops / 12 vouchers with coins stays fast', () => {
    const shops: Shop[] = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, name: `s${i}`, shippingFee: 15_000 + i * 5_000 }));
    const items: CartItem[] = shops.flatMap((s, i) => [
      { id: `${s.id}a`, name: 'a', shopId: s.id, price: 60_000 + i * 35_000, qty: 1 },
      { id: `${s.id}b`, name: 'b', shopId: s.id, price: 45_000 + i * 10_000, qty: 1 },
    ]);
    const vouchers: Voucher[] = [
      { id: 'sa', name: 'sa', type: 'SHOP', shopId: 's0', discount: amount(15_000), minSpend: 99_000 },
      { id: 'sb', name: 'sb', type: 'SHOP', shopId: 's3', discount: { kind: 'PERCENT', pct: 10, cap: 25_000 }, minSpend: 150_000 },
      { id: 'sc', name: 'sc', type: 'SHOP', shopId: 's5', discount: amount(20_000), minSpend: 200_000, cashback: true },
      { id: 'sd', name: 'sd', type: 'SHOP', shopId: 's7', discount: amount(30_000), minSpend: 250_000 },
      { id: 'p1', name: 'p1', type: 'SHOPEE', discount: { kind: 'PERCENT', pct: 12, cap: 70_000 }, minSpend: 500_000 },
      { id: 'p2', name: 'p2', type: 'SHOPEE', discount: amount(50_000), minSpend: 400_000 },
      { id: 'p3', name: 'p3', type: 'SHOPEE', discount: amount(20_000), minSpend: 150_000 },
      { id: 'p4', name: 'p4', type: 'SHOPEE', discount: { kind: 'PERCENT', pct: 15, cap: 100_000 }, minSpend: 300_000, cashback: true },
      { id: 'f1', name: 'f1', type: 'FREESHIP', discount: amount(30_000), minSpend: 150_000 },
      { id: 'f2', name: 'f2', type: 'FREESHIP', discount: amount(50_000), minSpend: 300_000 },
      { id: 'q1', name: 'q1', type: 'PAYMENT', paymentMethod: 'ShopeePay', discount: { kind: 'PERCENT', pct: 10, cap: 40_000 }, minSpend: 200_000 },
      { id: 'q2', name: 'q2', type: 'PAYMENT', paymentMethod: 'VPBank', discount: amount(50_000), minSpend: 500_000 },
    ];
    const input: OptimizerInput = { shops, items, vouchers, coins: 60_000 };
    optimize(input); // warm-up (JIT)
    const t0 = performance.now();
    const r = optimize(input);
    const ms = performance.now() - t0;
    console.info(`[perf] 8 shops / 12 vouchers: ${r.searched} partitions in ${ms.toFixed(0)} ms, best ${r.plans[0]!.effective}`);
    expect(r.searched).toBe(2795); // S(8,1) + S(8,2) + S(8,3) + S(8,4) = 1 + 127 + 966 + 1701 (K ≤ 4)
    expect(ms).toBeLessThan(15_000); // regression guard only; the side panel runs it in a Web Worker
  }, 60_000);
});
