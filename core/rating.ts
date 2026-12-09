// Voucher rating (SHOPPIII_SPEC.md §8): true value, tiers, generic score, add-item suggestions.

import { formatPct, formatVnd } from './money';
import { bestTotal, matchesCategory, optimize, paymentAvailable, vouchersUsed } from './optimizer';
import type { CartItem, OptimizerInput, OptimizerResult, Plan, Voucher } from './types';

export type Tier = 'EXCELLENT' | 'GOOD' | 'NORMAL' | 'NOT_WORTH' | 'UNUSABLE';

export const TIER_META: Record<Tier, { icon: string; label: string }> = {
  EXCELLENT: { icon: '💎', label: 'Xuất sắc' },
  GOOD: { icon: '🔥', label: 'Tốt' },
  NORMAL: { icon: '👌', label: 'Bình thường' },
  NOT_WORTH: { icon: '💤', label: 'Không đáng' },
  UNUSABLE: { icon: '⛔', label: 'Không dùng được' },
};

export interface RatingThresholds {
  excellentAmount: number;
  excellentPct: number;
  goodAmount: number;
  goodPct: number;
}

export const DEFAULT_THRESHOLDS: RatingThresholds = {
  excellentAmount: 50_000,
  excellentPct: 0.1,
  goodAmount: 20_000,
  goodPct: 0.05,
};

/** Tier from a positive saving; amount and % criteria disagree → take the higher tier. */
export function tierForSaving(saving: number, relevantTotal: number, t: RatingThresholds): Tier {
  if (saving <= 0) return 'NOT_WORTH';
  const pct = relevantTotal > 0 ? saving / relevantTotal : 0;
  if (saving >= t.excellentAmount || pct >= t.excellentPct) return 'EXCELLENT';
  if (saving >= t.goodAmount || pct >= t.goodPct) return 'GOOD';
  return 'NORMAL';
}

export interface GenericScore {
  tier: Tier;
  /** Discount ÷ spend needed, when meaningful. */
  rate?: number;
  note: string;
}

/** Score from the voucher's own terms only (no cart). Shown with outlined icons. */
export function genericScore(v: Voucher, t: RatingThresholds = DEFAULT_THRESHOLDS): GenericScore {
  const byRate = (rate: number): Tier =>
    rate >= 0.2 ? 'EXCELLENT' : rate >= 0.1 ? 'GOOD' : rate >= 0.05 ? 'NORMAL' : 'NOT_WORTH';
  if (v.discount.kind === 'PERCENT') {
    const rate = v.discount.pct / 100;
    const cap = v.discount.cap;
    const note = cap
      ? `Giảm ${v.discount.pct}%, đạt tối đa ${formatVnd(cap)} khi đơn từ ${formatVnd(Math.ceil(cap / rate))}`
      : `Giảm ${v.discount.pct}% không giới hạn`;
    return { tier: byRate(rate), rate, note };
  }
  const value = v.discount.value;
  if (v.minSpend <= 0) {
    const tier: Tier = value >= t.excellentAmount ? 'EXCELLENT' : value >= t.goodAmount ? 'GOOD' : 'NORMAL';
    return { tier, note: `Giảm ${formatVnd(value)}, không cần đơn tối thiểu` };
  }
  const rate = value / v.minSpend;
  return { tier: byRate(rate), rate, note: `Giảm ${formatPct(rate)} ở mức đơn tối thiểu` };
}

/** Could this voucher apply to anything in the cart at all (ignoring min spend)? */
export function isApplicable(v: Voucher, items: CartItem[], paymentMethods?: string[]): boolean {
  const live = items.filter((i) => i.price > 0 && i.qty > 0);
  if (v.type === 'SHOP') return live.some((i) => i.shopId === v.shopId && matchesCategory(v, i));
  if (v.type === 'PAYMENT' && !paymentAvailable(v, paymentMethods)) return false;
  return live.some((i) => matchesCategory(v, i));
}

export interface VoucherRating {
  voucherId: string;
  tier: Tier;
  /** Marginal saving in the optimal plan (spec §8.1). */
  trueValue: number;
  usedInBest: boolean;
  generic: GenericScore;
  /** 💡 badge: adding this wishlist item would make the voucher useful. */
  hint?: { itemName: string; effectiveCost: number };
}

export interface AddItemSuggestion {
  item: CartItem;
  newTotal: number;
  effectiveCost: number;
  /** effectiveCost ÷ item price. */
  ratio: number;
  unlocks: string[];
}

export interface Analysis {
  result: OptimizerResult;
  best?: Plan;
  ratings: VoucherRating[];
  suggestions: AddItemSuggestion[];
  explanation: string[];
}

export function suggestAddItems(
  input: OptimizerInput,
  wishlist: CartItem[],
  currentBest: number,
  usedNow: Set<string>,
  maxRatio: number,
): AddItemSuggestion[] {
  const out: AddItemSuggestion[] = [];
  for (const item of wishlist) {
    const price = item.price * item.qty;
    if (price <= 0) continue;
    const result = optimize({ ...input, items: [...input.items, item] });
    const plan = result.plans[0];
    if (!plan) continue;
    const effectiveCost = plan.effective - currentBest;
    const ratio = effectiveCost / price;
    const unlocks = [...vouchersUsed(plan)].filter((id) => !usedNow.has(id));
    if (ratio <= maxRatio && unlocks.length > 0) out.push({ item, newTotal: plan.effective, effectiveCost, ratio, unlocks });
  }
  return out.sort((a, b) => a.ratio - b.ratio);
}

export function explainPlan(
  best: Plan,
  single: Plan | undefined,
  nameOf: (voucherId: string) => string,
  vouchers: Voucher[] = [],
): string[] {
  const lines: string[] = [];
  if (best.checkouts.length === 1) {
    lines.push('Gộp 1 lần thanh toán là tốt nhất.');
  } else if (single) {
    const diff = single.effective - best.effective;
    if (diff > 0) lines.push(`Chia thành ${best.checkouts.length} lần thanh toán: rẻ hơn gộp 1 lần ${formatVnd(diff)}.`);
    const extra = [...vouchersUsed(best)].filter((id) => !vouchersUsed(single).has(id));
    if (extra.length) lines.push(`Nhờ chia đơn, dùng thêm được: ${extra.map(nameOf).join(', ')}.`);
  }
  best.checkouts.forEach((c, i) => {
    const where = best.checkouts.length > 1 ? ` (lần ${i + 1})` : '';
    if (c.paymentMethod) lines.push(`Thanh toán bằng ${c.paymentMethod}${where} để dùng ${nameOf(c.payment!.voucherId)}.`);
    for (const line of c.lines) {
      if (line.shopVoucher) continue;
      const skipped = vouchers.find(
        (v) => v.type === 'SHOP' && v.shopId === line.shopId && !v.categories?.length && v.minSpend <= line.gross,
      );
      if (skipped) {
        lines.push(
          `Cố ý không dùng ${nameOf(skipped.id)}${where}: giữ tiền hàng đủ ngưỡng cho mã Shopee / freeship / thanh toán thì lợi hơn.`,
        );
      }
    }
    for (const applied of [c.platform, c.freeship, c.payment, ...c.lines.map((l) => l.shopVoucher)]) {
      if (applied?.capped) {
        lines.push(`${nameOf(applied.voucherId)} đã chạm mức giảm tối đa – tiền hàng vượt quá không được giảm thêm.`);
      }
    }
  });
  if (best.coins > 0) lines.push(`Dùng ${formatVnd(best.coins)} Xu (tính như tiền mặt).`);
  if (best.cashback > 0) {
    lines.push(`Hoàn sau ${formatVnd(best.cashback)} Xu – không trừ vào số tiền phải trả, được tính bằng tiền khi so sánh phương án.`);
  }
  return lines;
}

export function analyze(
  input: OptimizerInput,
  wishlist: CartItem[] = [],
  thresholds: RatingThresholds = DEFAULT_THRESHOLDS,
  addItemMaxRatio = 0.7,
): Analysis {
  const result = optimize(input);
  const best = result.plans[0];
  const nameOf = (id: string) => input.vouchers.find((v) => v.id === id)?.name ?? id;
  if (!best) {
    return {
      result,
      ratings: input.vouchers.map((v) => ({
        voucherId: v.id,
        tier: 'UNUSABLE',
        trueValue: 0,
        usedInBest: false,
        generic: genericScore(v, thresholds),
      })),
      suggestions: [],
      explanation: [],
    };
  }

  const used = vouchersUsed(best);
  const merchandise = input.items.reduce((s, i) => s + Math.max(0, i.price) * Math.max(0, i.qty), 0);
  const suggestions = suggestAddItems(input, wishlist, best.effective, used, addItemMaxRatio);

  const ratings: VoucherRating[] = input.vouchers.map((v) => {
    const generic = genericScore(v, thresholds);
    if (!isApplicable(v, input.items, input.paymentMethods)) {
      return { voucherId: v.id, tier: 'UNUSABLE', trueValue: 0, usedInBest: false, generic };
    }
    const without = used.has(v.id) ? bestTotal({ ...input, vouchers: input.vouchers.filter((x) => x.id !== v.id) }) : best.effective;
    const trueValue = Math.max(0, without - best.effective);
    const rating: VoucherRating = {
      voucherId: v.id,
      tier: tierForSaving(trueValue, merchandise, thresholds),
      trueValue,
      usedInBest: used.has(v.id),
      generic,
    };
    const unlock = suggestions.find((s) => s.unlocks.includes(v.id));
    if (unlock && trueValue === 0) rating.hint = { itemName: unlock.item.name, effectiveCost: unlock.effectiveCost };
    return rating;
  });

  return { result, best, ratings, suggestions, explanation: explainPlan(best, result.single, nameOf, input.vouchers) };
}

export type HuntAdvice = 'HUNT' | 'CONSIDER' | 'SKIP';
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';

/** Value × difficulty matrix (spec §8.5). */
export function huntAdvice(tier: Tier, difficulty: Difficulty): HuntAdvice {
  if (tier === 'NOT_WORTH' || tier === 'UNUSABLE') return 'SKIP';
  if (tier === 'EXCELLENT') return 'HUNT';
  if (tier === 'GOOD') return difficulty === 'HARD' ? 'CONSIDER' : 'HUNT';
  return difficulty === 'EASY' ? 'HUNT' : difficulty === 'MEDIUM' ? 'CONSIDER' : 'SKIP';
}
