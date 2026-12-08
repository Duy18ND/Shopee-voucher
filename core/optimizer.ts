// Voucher combination optimizer (SHOPPIII_SPEC.md §7).
// Partitions the cart's shops into checkouts and assigns vouchers to minimise the total paid.
// Exhaustive over shop partitions; exact per-partition voucher assignment.

import {
  DEFAULT_RULES,
  type AppliedVoucher,
  type CartItem,
  type CheckoutPlan,
  type Discount,
  type OptimizerInput,
  type OptimizerResult,
  type OptimizerRules,
  type Plan,
  type Shop,
  type ShopLine,
  type Voucher,
} from './types';

export function matchesCategory(voucher: Voucher, item: CartItem): boolean {
  if (!voucher.categories || voucher.categories.length === 0) return true;
  const category = (item.category ?? '').trim().toLowerCase();
  return voucher.categories.some((c) => c.trim().toLowerCase() === category);
}

export function discountAmount(discount: Discount, base: number): { amount: number; capped: boolean } {
  if (base <= 0) return { amount: 0, capped: false };
  if (discount.kind === 'AMOUNT') return { amount: Math.max(0, Math.min(discount.value, base)), capped: false };
  const raw = Math.round((base * discount.pct) / 100);
  if (discount.cap !== undefined && discount.cap > 0 && raw >= discount.cap) {
    return { amount: Math.min(discount.cap, base), capped: true };
  }
  return { amount: Math.max(0, Math.min(raw, base)), capped: false };
}

const itemGross = (item: CartItem) => Math.max(0, item.price) * Math.max(0, item.qty);

interface ItemNet {
  item: CartItem;
  gross: number;
  net: number;
}

interface ShopCalc {
  shop: Shop;
  items: ItemNet[];
  gross: number;
  net: number;
  shopVoucher?: AppliedVoucher;
}

/** Best single shop voucher for one shop, allocated proportionally to eligible items. */
function computeShop(shop: Shop, items: CartItem[], shopVouchers: Voucher[]): ShopCalc {
  const lines: ItemNet[] = items.map((item) => ({ item, gross: itemGross(item), net: itemGross(item) }));
  const gross = lines.reduce((s, l) => s + l.gross, 0);

  let best: { voucher: Voucher; amount: number; capped: boolean; eligible: ItemNet[] } | undefined;
  for (const voucher of shopVouchers) {
    if (voucher.shopId !== shop.id) continue;
    const eligible = lines.filter((l) => matchesCategory(voucher, l.item));
    const base = eligible.reduce((s, l) => s + l.gross, 0);
    if (base <= 0 || base < voucher.minSpend) continue;
    const { amount, capped } = discountAmount(voucher.discount, base);
    if (amount > 0 && (!best || amount > best.amount)) best = { voucher, amount, capped, eligible };
  }

  if (best) {
    const base = best.eligible.reduce((s, l) => s + l.gross, 0);
    let allocated = 0;
    best.eligible.forEach((line, i) => {
      const share =
        i === best!.eligible.length - 1 ? best!.amount - allocated : Math.floor((best!.amount * line.gross) / base);
      allocated += share;
      line.net = line.gross - share;
    });
  }

  return {
    shop,
    items: lines,
    gross,
    net: lines.reduce((s, l) => s + l.net, 0),
    shopVoucher: best && { voucherId: best.voucher.id, amount: best.amount, capped: best.capped || undefined },
  };
}

interface Option {
  voucherId: string;
  amount: number;
  capped: boolean;
}

interface BlockEval {
  shops: ShopCalc[];
  gross: number;
  net: number;
  shipping: number;
  platform: Option[];
  freeship: Option[];
}

function evaluateBlock(shops: ShopCalc[], platform: Voucher[], freeship: Voucher[], rules: OptimizerRules): BlockEval {
  const gross = shops.reduce((s, c) => s + c.gross, 0);
  const net = shops.reduce((s, c) => s + c.net, 0);
  const shipping = shops.reduce((s, c) => s + Math.max(0, c.shop.shippingFee), 0);
  const allItems = shops.flatMap((c) => c.items);

  const platformOptions: Option[] = [];
  for (const voucher of platform) {
    const eligible = allItems.filter((l) => matchesCategory(voucher, l.item));
    const eGross = eligible.reduce((s, l) => s + l.gross, 0);
    const eNet = eligible.reduce((s, l) => s + l.net, 0);
    if (eNet <= 0) continue;
    const minBase = rules.platformMinAfterShopVoucher ? eNet : eGross;
    if (minBase < voucher.minSpend) continue;
    const calcBase = rules.platformPercentAfterShopVoucher ? eNet : eGross;
    const { amount, capped } = discountAmount(voucher.discount, calcBase);
    const clamped = Math.min(amount, eNet);
    if (clamped > 0) platformOptions.push({ voucherId: voucher.id, amount: clamped, capped });
  }

  const freeshipOptions: Option[] = [];
  if (shipping > 0) {
    for (const voucher of freeship) {
      const eligible = allItems.filter((l) => matchesCategory(voucher, l.item));
      if (eligible.length === 0) continue;
      const minBase = rules.freeshipMinAfterShopVoucher
        ? eligible.reduce((s, l) => s + l.net, 0)
        : eligible.reduce((s, l) => s + l.gross, 0);
      if (minBase < voucher.minSpend) continue;
      const { amount, capped } = discountAmount(voucher.discount, shipping);
      if (amount > 0) freeshipOptions.push({ voucherId: voucher.id, amount, capped });
    }
  }

  const byAmount = (a: Option, b: Option) => b.amount - a.amount;
  return {
    shops,
    gross,
    net,
    shipping,
    platform: platformOptions.sort(byAmount),
    freeship: freeshipOptions.sort(byAmount),
  };
}

/**
 * Max-sum assignment: each block gets at most one option, each voucher used at most once.
 * Keeping only the top-K options per block is exact (pigeonhole argument, spec §7.3).
 */
export function bestAssignment(options: Option[][]): { sum: number; picks: (Option | undefined)[] } {
  const k = options.length;
  const trimmed = options.map((o) => o.slice(0, k));
  const maxRemaining: number[] = new Array(k + 1).fill(0);
  for (let i = k - 1; i >= 0; i--) maxRemaining[i] = maxRemaining[i + 1]! + (trimmed[i]![0]?.amount ?? 0);

  let bestSum = -1;
  let bestPicks: (Option | undefined)[] = new Array(k).fill(undefined);
  const picks: (Option | undefined)[] = new Array(k).fill(undefined);
  const used = new Set<string>();

  const dfs = (i: number, sum: number) => {
    if (sum + maxRemaining[i]! <= bestSum) return;
    if (i === k) {
      bestSum = sum;
      bestPicks = picks.slice();
      return;
    }
    for (const option of trimmed[i]!) {
      if (used.has(option.voucherId)) continue;
      used.add(option.voucherId);
      picks[i] = option;
      dfs(i + 1, sum + option.amount);
      used.delete(option.voucherId);
    }
    picks[i] = undefined;
    dfs(i + 1, sum);
  };
  dfs(0, 0);
  return { sum: Math.max(0, bestSum), picks: bestPicks };
}

/** Set partitions of n elements into at most maxBlocks blocks, as restricted growth strings. */
export function* setPartitions(n: number, maxBlocks: number): Generator<number[]> {
  if (n === 0 || maxBlocks < 1) return;
  const a: number[] = new Array(n).fill(0);
  function* rec(i: number, used: number): Generator<number[]> {
    if (i === n) {
      yield a.slice();
      return;
    }
    const limit = Math.min(used, maxBlocks - 1);
    for (let b = 0; b <= limit; b++) {
      a[i] = b;
      yield* rec(i + 1, Math.max(used, b + 1));
    }
  }
  yield* rec(1, 1);
}

export function effectiveMaxCheckouts(shopCount: number, rulesMax: number): number {
  const sizeCap = shopCount <= 8 ? shopCount : shopCount <= 12 ? 3 : 2;
  return Math.max(1, Math.min(shopCount, rulesMax, sizeCap));
}

interface Candidate {
  total: number;
  blocks: number[];
  platformPicks: (Option | undefined)[];
  freeshipPicks: (Option | undefined)[];
}

function better(a: Candidate, b: Candidate): boolean {
  if (a.total !== b.total) return a.total < b.total;
  return a.blocks.length < b.blocks.length;
}

export function optimize(input: OptimizerInput): OptimizerResult {
  const rules: OptimizerRules = { ...DEFAULT_RULES, ...input.rules };
  const items = input.items.filter((i) => i.price > 0 && i.qty > 0);

  // Shops that actually have items; unknown shop ids get an implicit shop with no shipping.
  const shopById = new Map(input.shops.map((s) => [s.id, s]));
  const shopIds = [...new Set(items.map((i) => i.shopId))];
  const shops: Shop[] = shopIds.map((id) => shopById.get(id) ?? { id, name: id, shippingFee: 0 });

  const shopVouchers = input.vouchers.filter((v) => v.type === 'SHOP');
  const platform = input.vouchers.filter((v) => v.type === 'SHOPEE');
  const freeship = input.vouchers.filter((v) => v.type === 'FREESHIP');

  const calcs = shops.map((shop) =>
    computeShop(
      shop,
      items.filter((i) => i.shopId === shop.id),
      shopVouchers,
    ),
  );
  const baseline = calcs.reduce((s, c) => s + c.gross + Math.max(0, c.shop.shippingFee), 0);
  const n = calcs.length;
  const maxK = effectiveMaxCheckouts(n, rules.maxCheckouts);
  if (n === 0) return { baseline: 0, plans: [], searched: 0, maxCheckoutsUsed: 0 };

  const blockCache = new Map<number, BlockEval>();
  const getBlock = (mask: number): BlockEval => {
    let cached = blockCache.get(mask);
    if (!cached) {
      const members = calcs.filter((_, i) => mask & (1 << i));
      cached = evaluateBlock(members, platform, freeship, rules);
      blockCache.set(mask, cached);
    }
    return cached;
  };

  const top: Candidate[] = [];
  let single: Candidate | undefined;
  let searched = 0;

  for (const rgs of setPartitions(n, maxK)) {
    searched++;
    const blockCount = Math.max(...rgs) + 1;
    const masks: number[] = new Array(blockCount).fill(0);
    rgs.forEach((b, i) => (masks[b]! |= 1 << i));
    const blocks = masks.map(getBlock);
    const p = bestAssignment(blocks.map((b) => b.platform));
    const f = bestAssignment(blocks.map((b) => b.freeship));
    const total = blocks.reduce((s, b) => s + b.net + b.shipping, 0) - p.sum - f.sum;
    const candidate: Candidate = { total, blocks: masks, platformPicks: p.picks, freeshipPicks: f.picks };

    if (blockCount === 1) single = candidate;
    if (top.length < 3 || better(candidate, top[top.length - 1]!)) {
      top.push(candidate);
      top.sort((a, b) => (better(a, b) ? -1 : better(b, a) ? 1 : 0));
      if (top.length > 3) top.pop();
    }
  }

  const toPlan = (c: Candidate): Plan => {
    const checkouts: CheckoutPlan[] = c.blocks.map((mask, i) => {
      const block = getBlock(mask);
      const lines: ShopLine[] = block.shops.map((s) => ({
        shopId: s.shop.id,
        gross: s.gross,
        shopVoucher: s.shopVoucher,
        net: s.net,
      }));
      const pick = c.platformPicks[i];
      const fs = c.freeshipPicks[i];
      const platformApplied = pick && { voucherId: pick.voucherId, amount: pick.amount, capped: pick.capped || undefined };
      const freeshipApplied = fs && { voucherId: fs.voucherId, amount: fs.amount, capped: fs.capped || undefined };
      return {
        shopIds: block.shops.map((s) => s.shop.id),
        lines,
        gross: block.gross,
        merchandiseNet: block.net,
        platform: platformApplied,
        shipping: block.shipping,
        freeship: freeshipApplied,
        total: block.net - (pick?.amount ?? 0) + block.shipping - (fs?.amount ?? 0),
      };
    });
    return { checkouts, total: c.total, saving: baseline - c.total };
  };

  return {
    baseline,
    plans: top.map(toPlan),
    single: single && toPlan(single),
    searched,
    maxCheckoutsUsed: maxK,
  };
}

/** Best achievable total (baseline when the cart is empty). */
export function bestTotal(input: OptimizerInput): number {
  const result = optimize(input);
  return result.plans[0]?.total ?? result.baseline;
}

/** Voucher ids used anywhere in a plan. */
export function vouchersUsed(plan: Plan): Set<string> {
  const ids = new Set<string>();
  for (const c of plan.checkouts) {
    for (const l of c.lines) if (l.shopVoucher) ids.add(l.shopVoucher.voucherId);
    if (c.platform) ids.add(c.platform.voucherId);
    if (c.freeship) ids.add(c.freeship.voucherId);
  }
  return ids;
}
