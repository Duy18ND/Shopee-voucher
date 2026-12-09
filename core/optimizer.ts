// Voucher combination optimizer (SHOPPIII_SPEC.md §7).
// Partitions the cart's shops into checkouts and picks, per checkout, the shop vouchers, one platform
// voucher, one freeship voucher and one payment promo, then spends coins, minimising
//   cash paid − xuFactor × coin cashback.
// Exact for every partition it searches (all partitions when the cart has ≤ 8 shops):
//   1. Per checkout (block of shops), enumerate every shop-voucher choice (including "no shop voucher",
//      which can matter: a smaller shop discount may keep the platform voucher's min spend reachable)
//      × every platform / freeship / payment option. Keep only entries not dominated by another entry
//      that uses a subset of the shared vouchers and is no worse (exchange argument).
//   2. Per partition, a depth-first search picks one entry per block with no shared voucher used twice,
//      pruned by a separable lower bound.
// Item-level splitting inside a shop is not modelled (a shop is never split across checkouts).

import { DEFAULT_RULES, type AppliedVoucher, type CartItem, type CheckoutPlan, type Discount, type OptimizerInput, type OptimizerResult, type OptimizerRules, type Plan, type Shop, type ShopLine, type Voucher } from './types';

export function matchesCategory(voucher: Voucher, item: CartItem): boolean {
  if (voucher.type === 'PAYMENT') return true;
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

/** Is a PAYMENT voucher's method one the user has? (No list = assume yes.) */
export function paymentAvailable(voucher: Voucher, methods: string[] | undefined): boolean {
  if (voucher.type !== 'PAYMENT' || !methods || !voucher.paymentMethod) return true;
  const want = voucher.paymentMethod.trim().toLowerCase();
  return methods.some((m) => m.trim().toLowerCase() === want);
}

/** Coins usable on one checkout with payable amount `payable` (rule L7). */
export function coinCap(payable: number, rules: OptimizerRules): number {
  const pct = Math.min(100, Math.max(0, rules.coinMaxPct));
  let cap = Math.floor((payable * pct) / 100);
  if (rules.coinMaxPerCheckout > 0) cap = Math.min(cap, rules.coinMaxPerCheckout);
  return Math.max(0, Math.min(cap, payable));
}

const itemGross = (item: CartItem) => Math.max(0, item.price) * Math.max(0, item.qty);

interface Applied {
  voucher: Voucher;
  amount: number;
  capped: boolean;
}

const toApplied = (a: Applied | undefined): AppliedVoucher | undefined =>
  a && {
    voucherId: a.voucher.id,
    amount: a.amount,
    capped: a.capped || undefined,
    cashback: a.voucher.cashback || undefined,
  };

/** One way to use (or not use) a shop voucher in one shop. */
interface ShopChoice {
  applied?: Applied;
  /** Merchandise after the voucher (cash). */
  net: number;
  /** Coins returned later. */
  cb: number;
  /** Eligible merchandise after the voucher, per shared voucher. */
  eNet: number[];
}

interface ShopData {
  shop: Shop;
  gross: number;
  /** Eligible gross per shared voucher. */
  eGross: number[];
  /** choices[0] is "no shop voucher". */
  choices: ShopChoice[];
}

function prepareShop(shop: Shop, items: CartItem[], shopVouchers: Voucher[], shared: Voucher[]): ShopData {
  const grosses = items.map(itemGross);
  const gross = grosses.reduce((s, g) => s + g, 0);
  const eligibleSum = (v: Voucher, values: number[]) =>
    items.reduce((s, item, i) => (matchesCategory(v, item) ? s + values[i]! : s), 0);
  const eGross = shared.map((v) => eligibleSum(v, grosses));

  const choice = (nets: number[], applied?: Applied): ShopChoice => {
    const cb = applied?.voucher.cashback ? applied.amount : 0;
    return { applied, net: nets.reduce((s, n) => s + n, 0), cb, eNet: shared.map((v) => eligibleSum(v, nets)) };
  };

  const choices: ShopChoice[] = [choice(grosses)];
  for (const voucher of shopVouchers) {
    if (voucher.shopId !== shop.id) continue;
    const eligible = items.map((item) => matchesCategory(voucher, item));
    const base = grosses.reduce((s, g, i) => (eligible[i] ? s + g : s), 0);
    if (base <= 0 || base < voucher.minSpend) continue;
    const { amount, capped } = discountAmount(voucher.discount, base);
    if (amount <= 0) continue;
    const applied: Applied = { voucher, amount, capped };
    if (voucher.cashback) {
      choices.push(choice(grosses, applied));
      continue;
    }
    // Spread the discount over eligible items proportionally; the last eligible item takes the rest.
    const nets = grosses.slice();
    const lastEligible = eligible.lastIndexOf(true);
    let allocated = 0;
    grosses.forEach((g, i) => {
      if (!eligible[i]) return;
      const share = i === lastEligible ? amount - allocated : Math.floor((amount * g) / base);
      allocated += share;
      nets[i] = g - share;
    });
    choices.push(choice(nets, applied));
  }
  return { shop, gross, eGross, choices };
}

/** One candidate way to settle a checkout. */
interface Entry {
  /** Indexes (into the shared voucher list) of the platform / freeship / payment vouchers used. */
  ids: number[];
  /** Index into each member shop's choices. */
  combo: number[];
  platform?: Applied;
  freeship?: Applied;
  payment?: Applied;
  merchandiseNet: number;
  /** Payable before coins. */
  payable: number;
  /** Coins returned later. */
  cb: number;
  /** Cashback valued in đồng, rounded down per checkout (floor keeps merging checkouts never worse). */
  cbv: number;
  /** Coins this checkout can absorb. */
  cap: number;
  /** Separable lower bound contribution: payable − min(cap, balance) − cbv. */
  lb: number;
}

interface Block {
  shops: ShopData[];
  gross: number;
  shipping: number;
  /** Non-dominated entries, ascending by lb. Always contains an entry with no shared voucher. */
  entries: Entry[];
  /** The entries that use at least one shared voucher (same order). */
  split: Entry[];
  /** Search cache: taken-voucher key → best bounds among the still-usable entries. */
  memo: Map<string, { lb: number; net: number }>;
}

const isSubset = (a: number[], b: number[]) => a.every((x) => b.includes(x));

function buildBlock(shops: ShopData[], shared: Voucher[], rules: OptimizerRules, balance: number): Block {
  const coinsActive = balance > 0 && rules.coinMaxPct > 0;
  const gross = shops.reduce((s, d) => s + d.gross, 0);
  const shipping = shops.reduce((s, d) => s + Math.max(0, d.shop.shippingFee), 0);
  const m = shared.length;
  const eGross = new Array<number>(m).fill(0);
  for (const d of shops) for (let j = 0; j < m; j++) eGross[j]! += d.eGross[j]!;

  const byKey = new Map<string, Entry[]>();
  const insert = (e: Entry) => {
    const key = e.ids.join(',');
    const list = byKey.get(key);
    if (!list) return void byKey.set(key, [e]);
    // Pareto on (payable ↓, cbv ↑) when coins are in play; otherwise only payable − cbv matters.
    const dominates = (a: Entry, b: Entry) =>
      coinsActive ? a.payable <= b.payable && a.cbv >= b.cbv : a.payable - a.cbv <= b.payable - b.cbv;
    if (list.some((x) => dominates(x, e))) return;
    byKey.set(key, [...list.filter((x) => !dominates(e, x)), e]);
  };

  const combo = new Array<number>(shops.length).fill(0);
  const eNet = new Array<number>(m).fill(0);
  const index = new Map<Voucher, number>(shared.map((v, j) => [v, j]));
  const payments = shared.filter((v) => v.type === 'PAYMENT');

  const leaf = (net: number, shopCb: number) => {
    const platforms: (Applied | undefined)[] = [undefined];
    const freeships: (Applied | undefined)[] = [undefined];
    for (let j = 0; j < m; j++) {
      const v = shared[j]!;
      if (v.type === 'SHOPEE') {
        const n = eNet[j]!;
        if (n <= 0) continue;
        const minBase = rules.platformMinAfterShopVoucher ? n : eGross[j]!;
        if (minBase < v.minSpend) continue;
        const { amount, capped } = discountAmount(v.discount, rules.platformPercentAfterShopVoucher ? n : eGross[j]!);
        const clamped = Math.min(amount, n);
        if (clamped > 0) platforms.push({ voucher: v, amount: clamped, capped });
      } else if (v.type === 'FREESHIP') {
        if (shipping <= 0 || eGross[j]! <= 0) continue;
        const minBase = rules.freeshipMinAfterShopVoucher ? eNet[j]! : eGross[j]!;
        if (minBase < v.minSpend) continue;
        const { amount, capped } = discountAmount(v.discount, shipping);
        if (amount > 0) freeships.push({ voucher: v, amount, capped });
      }
    }

    for (const p of platforms) {
      const pCash = p && !p.voucher.cashback ? p.amount : 0;
      const pCb = p?.voucher.cashback ? p.amount : 0;
      const payBase = net - (rules.paymentAfterPlatformVoucher ? pCash : 0);
      const pays: (Applied | undefined)[] = [undefined];
      if (payBase > 0) {
        for (const voucher of payments) {
          if (payBase < voucher.minSpend) continue;
          const { amount, capped } = discountAmount(voucher.discount, payBase);
          const clamped = Math.min(amount, net - pCash);
          if (clamped > 0) pays.push({ voucher, amount: clamped, capped });
        }
      }
      for (const f of freeships) {
        for (const q of pays) {
          const payable = net - pCash + shipping - (f?.amount ?? 0) - (q?.amount ?? 0);
          const cb = shopCb + pCb;
          const cbv = Math.floor(rules.xuFactor * cb);
          const cap = coinsActive ? coinCap(payable, rules) : 0;
          const ids: number[] = [];
          if (p) ids.push(index.get(p.voucher)!);
          if (f) ids.push(index.get(f.voucher)!);
          if (q) ids.push(index.get(q.voucher)!);
          insert({
            ids,
            combo: combo.slice(),
            platform: p,
            freeship: f,
            payment: q,
            merchandiseNet: net,
            payable,
            cb,
            cbv,
            cap,
            // min(balance, Σcap) ≤ Σ min(cap, balance), so this stays a valid lower bound.
            lb: payable - Math.min(cap, balance) - cbv,
          });
        }
      }
    }
  };

  const walk = (i: number, net: number, cb: number) => {
    if (i === shops.length) return leaf(net, cb);
    const d = shops[i]!;
    d.choices.forEach((c, ci) => {
      combo[i] = ci;
      for (let j = 0; j < m; j++) eNet[j]! += c.eNet[j]!;
      walk(i + 1, net + c.net, cb + c.cb);
      for (let j = 0; j < m; j++) eNet[j]! -= c.eNet[j]!;
    });
  };
  walk(0, 0, 0);

  // Cross-key dominance: an entry that uses a subset of the shared vouchers and is no worse wins.
  const all = [...byKey.values()].flat().sort((a, b) => a.payable - a.cbv - (b.payable - b.cbv) || a.ids.length - b.ids.length);
  const kept: Entry[] = [];
  for (const e of all) {
    const dominated = kept.some(
      (u) => isSubset(u.ids, e.ids) && (coinsActive ? u.payable <= e.payable && u.cbv >= e.cbv : true),
    );
    if (!dominated) kept.push(e);
  }
  kept.sort((a, b) => a.lb - b.lb);
  return { shops, gross, shipping, entries: kept, split: kept.filter((e) => e.ids.length > 0), memo: new Map() };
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
  // Partitions grow with the Bell number; past 16 shops only the single checkout is searched.
  const sizeCap = shopCount <= 8 ? shopCount : shopCount <= 12 ? 3 : shopCount <= 16 ? 2 : 1;
  return Math.max(1, Math.min(shopCount, rulesMax, sizeCap));
}

interface Candidate {
  effective: number;
  masks: number[];
  picks: Entry[];
}

function better(a: Candidate, b: Candidate): boolean {
  if (a.effective !== b.effective) return a.effective < b.effective;
  return a.masks.length < b.masks.length;
}

export function optimize(input: OptimizerInput): OptimizerResult {
  const rules: OptimizerRules = { ...DEFAULT_RULES, ...input.rules };
  const items = input.items.filter((i) => i.price > 0 && i.qty > 0);
  const balance = Math.max(0, Math.floor(input.coins ?? 0));
  const coinsActive = balance > 0 && rules.coinMaxPct > 0;
  // Merging a checkout that uses no shared voucher into another checkout is never worse: thresholds
  // only get easier, % discounts and freeship only grow, cashback is floored, and the % coin cap loses at
  // most what the payable drops. So multi-checkout plans only need checkouts that each use a shared
  // voucher. Not true with an absolute per-checkout coin cap (two checkouts = two caps).
  const mergeSafe = !(coinsActive && rules.coinMaxPerCheckout > 0);

  // Shops that actually have items; unknown shop ids get an implicit shop with no shipping.
  const shopById = new Map(input.shops.map((s) => [s.id, s]));
  const shopIds = [...new Set(items.map((i) => i.shopId))];
  const shops: Shop[] = shopIds.map((id) => shopById.get(id) ?? { id, name: id, shippingFee: 0 });

  const shopVouchers = input.vouchers.filter((v) => v.type === 'SHOP');
  const shared = input.vouchers.filter(
    (v) =>
      v.type === 'SHOPEE' || v.type === 'FREESHIP' || (v.type === 'PAYMENT' && paymentAvailable(v, input.paymentMethods)),
  );

  const data = shops.map((shop) =>
    prepareShop(
      shop,
      items.filter((i) => i.shopId === shop.id),
      shopVouchers,
      shared,
    ),
  );
  const baseline = data.reduce((s, d) => s + d.gross + Math.max(0, d.shop.shippingFee), 0);
  const n = data.length;
  if (n === 0) return { baseline: 0, plans: [], searched: 0, maxCheckoutsUsed: 0 };
  const maxK = effectiveMaxCheckouts(n, rules.maxCheckouts);

  const blockCache = new Map<number, Block>();
  const getBlock = (mask: number): Block => {
    let cached = blockCache.get(mask);
    if (!cached) {
      cached = buildBlock(
        data.filter((_, i) => mask & (1 << i)),
        shared,
        rules,
        coinsActive ? balance : 0,
      );
      blockCache.set(mask, cached);
    }
    return cached;
  };

  // Shared vouchers taken by blocks already chosen in the current search path.
  const usedFlags = new Uint8Array(shared.length);
  const usedKey = () => {
    let key = '';
    for (let j = 0; j < usedFlags.length; j++) if (usedFlags[j]) key += `${j},`;
    return key;
  };
  /** Best lb and best payable − cbv of a block among entries that use no taken voucher (memoised). */
  const bestFree = (block: Block, list: 'entries' | 'split', key: string): { lb: number; net: number } => {
    const memoKey = list + key;
    let hit = block.memo.get(memoKey);
    if (!hit) {
      let lb = Infinity;
      let net = Infinity;
      for (const e of block[list]) {
        if (e.ids.some((id) => usedFlags[id])) continue;
        if (lb === Infinity) lb = e.lb; // entries are sorted by lb
        net = Math.min(net, e.payable - e.cbv);
      }
      hit = { lb, net };
      block.memo.set(memoKey, hit);
    }
    return hit;
  };

  const top: Candidate[] = [];
  let single: Candidate | undefined;
  let searched = 0;

  // Best-first over partitions: sort by a lower bound, stop once it exceeds the 3rd-best plan.
  const partitions: { masks: number[]; bound: number }[] = [];
  for (const rgs of setPartitions(n, maxK)) {
    searched++;
    const k = Math.max(...rgs) + 1;
    const masks: number[] = new Array(k).fill(0);
    rgs.forEach((b, i) => (masks[b]! |= 1 << i));
    let lbSum = 0;
    let netSum = 0;
    for (const mask of masks) {
      const b = bestFree(getBlock(mask), k > 1 && mergeSafe ? 'split' : 'entries', '');
      lbSum += b.lb;
      netSum += b.net;
    }
    partitions.push({ masks, bound: Math.max(lbSum, netSum - balance) });
  }
  // The single-checkout partition comes first from setPartitions and is always solved (comparison baseline).
  const [whole, ...rest] = partitions;
  rest.sort((a, b) => a.bound - b.bound || a.masks.length - b.masks.length);

  for (const { masks, bound: rootBound } of [whole!, ...rest]) {
    const k = masks.length;
    const cutoff = k > 1 && top.length === 3 ? top[2]!.effective : Infinity;
    // A plan that can at best tie the 3rd-best with as many checkouts cannot enter the top 3.
    const tieLoses = top.length === 3 && k >= top[2]!.masks.length;
    const hopeless = (bound: number) => bound > cutoff || (bound === cutoff && tieLoses);
    if (rootBound > cutoff) break;
    if (hopeless(rootBound)) continue;
    const blocks = masks.map(getBlock);
    const list = k > 1 && mergeSafe ? 'split' : 'entries';

    // Lower bounds of the objective payable − min(balance, Σcap) − cbv, both separable per block:
    //   Σ lb = Σ(payable − min(cap, balance) − cbv)   and   Σ(payable − cbv) − balance.
    // Each remaining block contributes its best entry among those whose shared vouchers are still free.
    let bestValue = Infinity;
    let bestPicks: Entry[] | undefined;
    const picks: Entry[] = [];
    const dfs = (i: number, payable: number, cap: number, cbv: number, lb: number) => {
      if (i === k) {
        const value = payable - Math.min(balance, cap) - cbv;
        if (value < bestValue) {
          bestValue = value;
          bestPicks = picks.slice();
        }
        return;
      }
      const key = usedKey();
      const here = bestFree(blocks[i]!, list, key);
      let restLb = 0;
      let restNet = 0;
      for (let j = i + 1; j < k; j++) {
        const b = bestFree(blocks[j]!, list, key);
        restLb += b.lb;
        restNet += b.net;
      }
      const bound = Math.max(lb + here.lb + restLb, payable - cbv + here.net + restNet - balance);
      if (bound >= bestValue || hopeless(bound)) return;
      for (const e of blocks[i]![list]) {
        // Entries are sorted by lb, so once this bound fails every later entry fails too.
        const entryBound = lb + e.lb + restLb;
        if (entryBound >= bestValue || hopeless(entryBound)) break;
        if (e.ids.some((id) => usedFlags[id])) continue;
        for (const id of e.ids) usedFlags[id] = 1;
        picks[i] = e;
        dfs(i + 1, payable + e.payable, cap + e.cap, cbv + e.cbv, lb + e.lb);
        for (const id of e.ids) usedFlags[id] = 0;
      }
    };
    dfs(0, 0, 0, 0, 0);
    if (!bestPicks) continue;

    const candidate: Candidate = { effective: bestValue, masks, picks: bestPicks };
    if (k === 1) single = candidate;
    if (top.length < 3 || better(candidate, top[top.length - 1]!)) {
      top.push(candidate);
      top.sort((a, b) => (better(a, b) ? -1 : better(b, a) ? 1 : 0));
      if (top.length > 3) top.pop();
    }
  }

  const toPlan = (c: Candidate): Plan => {
    let coinsLeft = Math.min(balance, c.picks.reduce((s, e) => s + e.cap, 0));
    const checkouts: CheckoutPlan[] = c.masks.map((mask, i) => {
      const block = getBlock(mask);
      const e = c.picks[i]!;
      const lines: ShopLine[] = block.shops.map((d, si) => {
        const choice = d.choices[e.combo[si]!]!;
        return { shopId: d.shop.id, gross: d.gross, shopVoucher: toApplied(choice.applied), net: choice.net };
      });
      const coins = Math.min(e.cap, coinsLeft);
      coinsLeft -= coins;
      return {
        shopIds: block.shops.map((d) => d.shop.id),
        lines,
        gross: block.gross,
        merchandiseNet: e.merchandiseNet,
        platform: toApplied(e.platform),
        shipping: block.shipping,
        freeship: toApplied(e.freeship),
        payment: toApplied(e.payment),
        paymentMethod: e.payment?.voucher.paymentMethod,
        coins,
        cashback: e.cb,
        total: e.payable - coins,
      };
    });
    const total = checkouts.reduce((s, x) => s + x.total, 0);
    return {
      checkouts,
      total,
      coins: checkouts.reduce((s, x) => s + x.coins, 0),
      cashback: checkouts.reduce((s, x) => s + x.cashback, 0),
      effective: c.effective,
      saving: baseline - c.effective,
    };
  };

  return {
    baseline,
    plans: top.map(toPlan),
    single: single && toPlan(single),
    searched,
    maxCheckoutsUsed: maxK,
  };
}

/** Best achievable effective cost (cash − valued cashback); baseline when the cart is empty. */
export function bestTotal(input: OptimizerInput): number {
  const result = optimize(input);
  return result.plans[0]?.effective ?? result.baseline;
}

/** Voucher ids used anywhere in a plan. */
export function vouchersUsed(plan: Plan): Set<string> {
  const ids = new Set<string>();
  for (const c of plan.checkouts) {
    for (const l of c.lines) if (l.shopVoucher) ids.add(l.shopVoucher.voucherId);
    for (const a of [c.platform, c.freeship, c.payment]) if (a) ids.add(a.voucherId);
  }
  return ids;
}
