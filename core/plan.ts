// Sale-night plan and budget guard (SHOPPIII_SPEC.md §6 F10, §8.5). Pure functions only.

import type { Hunt } from './hunt';
import { formatVnd } from './money';
import { optimize, vouchersUsed } from './optimizer';
import { DEFAULT_THRESHOLDS, huntAdvice, tierForSaving, type Difficulty, type HuntAdvice, type RatingThresholds, type Tier } from './rating';
import { difficultyOf } from './stats';
import type { CartItem, OptimizerInput, Plan } from './types';

export interface SalePlanSpec {
  name: string;
  /** Sale start (server time, epoch ms). */
  at: number;
  /** Cash budget in đồng; 0 = no budget. */
  budget: number;
  /** Items to buy (ids from the optimizer cart or wishlist). */
  itemIds: string[];
  /** Hunts from 1 h before `at` to this many hours after are part of the plan. */
  windowHours: number;
}

export const DEFAULT_WINDOW_HOURS = 24;
/** Hunts at the same minute compete for the user's attention (spec F2). */
export const MAX_PER_SLOT = 2;

export type PlannedStatus = 'HUNT' | 'OPTIONAL' | 'SKIP' | 'CROWDED';

export interface PlannedHunt {
  hunt: Hunt;
  tier: Tier;
  difficulty: Difficulty;
  /** Difficulty comes from a default, not from this user's history. */
  estimated: boolean;
  advice: HuntAdvice;
  status: PlannedStatus;
  reason: string;
}

export type TimelineKind = 'PRECHECK' | 'HUNT' | 'CHECKOUT';

export interface TimelineEntry {
  at: number;
  kind: TimelineKind;
  text: string;
  huntId?: string;
  optional?: boolean;
}

export interface SalePlan {
  /** Sale start; times on another day show their date. */
  day: number;
  hunts: PlannedHunt[];
  timeline: TimelineEntry[];
  items: CartItem[];
  /** Expected best plan for the chosen items with the vouchers already in the wallet. */
  expected?: Plan;
  /** Merchandise + shipping without any voucher. */
  baseline: number;
  /** Cash over budget (0 when within budget or no budget). */
  overBudget: number;
  warnings: string[];
}

/** Value tier of a hunt from its face value (the cart-specific true value needs the voucher in the optimizer). */
export function huntTier(hunt: Pick<Hunt, 'valueK'>, t: RatingThresholds = DEFAULT_THRESHOLDS): Tier {
  if (!hunt.valueK || hunt.valueK <= 0) return 'NORMAL';
  return tierForSaving(hunt.valueK * 1000, 0, t);
}

const minuteOf = (at: number) => Math.floor(at / 60_000);

/**
 * Rate each hunt in the window (value × difficulty, spec §8.5) and keep at most MAX_PER_SLOT per minute:
 * priority first, then advice, then face value.
 */
export function planHunts(hunts: Hunt[], history: Hunt[], from: number, to: number, t: RatingThresholds = DEFAULT_THRESHOLDS): PlannedHunt[] {
  const adviceRank: Record<HuntAdvice, number> = { HUNT: 0, CONSIDER: 1, SKIP: 2 };
  const rated: PlannedHunt[] = hunts
    .filter((h) => h.at >= from && h.at <= to && !h.result)
    .map((hunt) => {
      const tier = huntTier(hunt, t);
      const stats = difficultyOf(hunt, history);
      const difficulty = stats?.difficulty ?? 'MEDIUM';
      const advice = huntAdvice(tier, difficulty);
      const status: PlannedStatus = advice === 'HUNT' ? 'HUNT' : advice === 'CONSIDER' ? 'OPTIONAL' : 'SKIP';
      const reason =
        advice === 'SKIP'
          ? 'Giá trị thấp so với độ khó'
          : advice === 'CONSIDER'
            ? 'Cân nhắc: khó lấy so với giá trị'
            : 'Đáng săn';
      return { hunt, tier, difficulty, estimated: stats?.estimated ?? true, advice, status, reason };
    });

  const bySlot = new Map<number, PlannedHunt[]>();
  for (const p of rated) {
    if (p.status === 'SKIP') continue;
    const list = bySlot.get(minuteOf(p.hunt.at)) ?? [];
    list.push(p);
    bySlot.set(minuteOf(p.hunt.at), list);
  }
  for (const list of bySlot.values()) {
    list.sort(
      (a, b) =>
        a.hunt.priority - b.hunt.priority || adviceRank[a.advice] - adviceRank[b.advice] || (b.hunt.valueK ?? 0) - (a.hunt.valueK ?? 0),
    );
    list.slice(MAX_PER_SLOT).forEach((p) => {
      p.status = 'CROWDED';
      p.reason = `Quá ${MAX_PER_SLOT} mã cùng giờ – bỏ bớt để tập trung`;
    });
  }
  return rated.sort((a, b) => a.hunt.at - b.hunt.at || a.hunt.priority - b.hunt.priority);
}

const sameItem = (a: CartItem, b: CartItem) =>
  a.id === b.id || (a.shopId === b.shopId && a.name.trim().toLowerCase() === b.name.trim().toLowerCase() && a.name.trim() !== '');

export function buildPlan(
  spec: SalePlanSpec,
  base: Omit<OptimizerInput, 'items'>,
  knownItems: CartItem[],
  hunts: Hunt[],
  thresholds: RatingThresholds = DEFAULT_THRESHOLDS,
): SalePlan {
  const items = knownItems.filter((i) => spec.itemIds.includes(i.id));
  const from = spec.at - 60 * 60_000;
  const to = spec.at + spec.windowHours * 60 * 60_000;
  const planned = planHunts(hunts, hunts, from, to, thresholds);
  const kept = planned.filter((p) => p.status === 'HUNT' || p.status === 'OPTIONAL');
  const warnings: string[] = [];

  const result = items.length ? optimize({ ...base, items }) : undefined;
  const expected = result?.plans[0];
  const baseline = result?.baseline ?? 0;
  const overBudget = spec.budget > 0 && expected ? Math.max(0, expected.total - spec.budget) : 0;
  if (overBudget > 0) warnings.push(`Dự kiến vượt ngân sách ${formatVnd(overBudget)} – bỏ bớt món hoặc chờ thêm mã.`);
  if (planned.some((p) => p.status === 'CROWDED')) warnings.push(`Có giờ có hơn ${MAX_PER_SLOT} mã – đã bỏ bớt mã ưu tiên thấp.`);
  if (!items.length) warnings.push('Chưa chọn món nào để mua.');
  const voucherName = (id: string) => base.vouchers.find((v) => v.id === id)?.name ?? id;
  const shopName = (id: string) => base.shops.find((s) => s.id === id)?.name ?? id;

  const timeline: TimelineEntry[] = [];
  const first = kept[0]?.hunt.at ?? spec.at;
  timeline.push({ at: first - 10 * 60_000, kind: 'PRECHECK', text: 'Kiểm tra: đăng nhập Shopee, mạng, đồng bộ giờ trong Shoppiii, pin điện thoại' });
  timeline.push({ at: first - 5 * 60_000, kind: 'PRECHECK', text: 'Mở sẵn giỏ hàng; kiểm tra địa chỉ và phương thức thanh toán' });
  for (const p of kept) {
    const where = p.hunt.appOnly ? ' (trên app điện thoại)' : '';
    timeline.push({
      at: p.hunt.at,
      kind: 'HUNT',
      huntId: p.hunt.id,
      optional: p.status === 'OPTIONAL',
      text: `${p.status === 'OPTIONAL' ? 'Tuỳ chọn – ' : ''}Săn ${p.hunt.name}${where}`,
    });
  }
  if (expected) {
    // Order after the hunts that start the sale (first 30 min), so the vouchers just won are in the wallet.
    const opening = kept.filter((p) => p.hunt.at <= spec.at + 30 * 60_000).map((p) => p.hunt.at);
    const orderAt = Math.max(spec.at, ...opening) + 2 * 60_000;
    expected.checkouts.forEach((c, i) => {
      const used = [...vouchersUsed({ ...expected, checkouts: [c] })].map(voucherName);
      timeline.push({
        at: orderAt + i * 2 * 60_000,
        kind: 'CHECKOUT',
        text: `Đặt đơn ${i + 1}: ${c.shopIds.map(shopName).join(' + ')} – dự kiến ${formatVnd(c.total)}${used.length ? ` · mã: ${used.join(', ')}` : ''}${c.paymentMethod ? ` · trả bằng ${c.paymentMethod}` : ''}`,
      });
    });
  }
  timeline.sort((a, b) => a.at - b.at);
  return { day: spec.at, hunts: planned, timeline, items, expected, baseline, overBudget, warnings };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "23:50", or "00:05 (13/12)" when the day differs from `dayOf`. Local time = server time in Vietnam. */
export function timelineTime(at: number, dayOf: number): string {
  const d = new Date(at);
  const ref = new Date(dayOf);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return d.toDateString() === ref.toDateString() ? time : `${time} (${pad(d.getDate())}/${pad(d.getMonth() + 1)})`;
}

/** Plain-text timeline for printing / copying ("23:50 Kiểm tra …"). */
export function timelineText(plan: SalePlan): string {
  return plan.timeline.map((e) => `${timelineTime(e.at, plan.day)}  ${e.text}`).join('\n');
}

// ---------- Budget guard ----------

export type GuardKind = 'OVER_BUDGET' | 'NOT_IN_PLAN' | 'THRESHOLD_TRAP' | 'MISSING';

export interface GuardIssue {
  kind: GuardKind;
  text: string;
  itemId?: string;
}

export interface BudgetGuard {
  /** Cash for the current cart with the best voucher plan. */
  cartCash: number;
  issues: GuardIssue[];
}

/**
 * Compare the current cart with the plan. For each cart item outside the plan, show what it really
 * adds to the bill: its price minus whatever extra discount it unlocks (spec F10 "mua thêm cho đủ ngưỡng").
 */
export function budgetGuard(cart: OptimizerInput, planItems: CartItem[], budget: number): BudgetGuard {
  const live = cart.items.filter((i) => i.price > 0 && i.qty > 0);
  const cash = (items: CartItem[]) => (items.length ? (optimize({ ...cart, items }).plans[0]?.total ?? 0) : 0);
  const cartCash = cash(live);
  const issues: GuardIssue[] = [];

  if (budget > 0 && cartCash > budget) {
    issues.push({ kind: 'OVER_BUDGET', text: `Giỏ hàng (sau mã) ${formatVnd(cartCash)} vượt ngân sách ${formatVnd(budget)} là ${formatVnd(cartCash - budget)}.` });
  }
  for (const item of live) {
    if (planItems.some((p) => sameItem(p, item))) continue;
    const price = item.price * item.qty;
    const extra = cartCash - cash(live.filter((i) => i !== item));
    const unlocked = price - extra;
    if (unlocked > 0) {
      issues.push({
        kind: 'THRESHOLD_TRAP',
        itemId: item.id,
        text: `"${item.name || 'Món không tên'}" không có trong kế hoạch: giá ${formatVnd(price)}, giúp mã giảm thêm ${formatVnd(unlocked)} – nhưng bạn vẫn trả thêm ${formatVnd(extra)}. Chỉ mua nếu bạn thật sự cần món này.`,
      });
    } else {
      issues.push({
        kind: 'NOT_IN_PLAN',
        itemId: item.id,
        text: `"${item.name || 'Món không tên'}" không có trong kế hoạch: trả thêm ${formatVnd(extra)}.`,
      });
    }
  }
  for (const p of planItems) {
    if (!live.some((i) => sameItem(p, i))) {
      issues.push({ kind: 'MISSING', itemId: p.id, text: `"${p.name || 'Món không tên'}" có trong kế hoạch nhưng chưa có trong giỏ.` });
    }
  }
  return { cartCash, issues };
}
