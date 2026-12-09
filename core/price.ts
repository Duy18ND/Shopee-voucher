// Price tracking (SHOPPIII_SPEC.md §6 F12): fake-discount detector, target alert, buy/wait advice.
// Pure functions. Prices are recorded by the user (manual) or, after the page adapter exists, passively when
// the user opens a tracked product page — never by fetching Shopee in the background (spec §2).

import { formatPct, formatVnd } from './money';

export type PriceSource = 'MANUAL' | 'PAGE';

export interface PricePoint {
  at: number;
  /** Price the product page shows (after product-level promos), in đồng. */
  price: number;
  source: PriceSource;
}

export interface TrackedProduct {
  id: string;
  name: string;
  url?: string;
  /** Alert when the price drops to this or lower. */
  targetPrice?: number;
  /** What the user expects vouchers to take off this product (for buy/wait), in đồng. */
  expectedVoucher?: number;
  points: PricePoint[];
  createdAt: number;
}

const DAY = 86_400_000;

export const PRICE_RULES = {
  /** A "sale" is compared with prices this many days before it. */
  lookbackDays: 14,
  /** Normal price is taken from this many days of history before the lookback window. */
  referenceDays: 60,
  /** A price this much above normal counts as "raised". */
  minRaisePct: 0.1,
  /** Within this of normal the "sale" price is not a real discount. */
  tolerancePct: 0.03,
  /** Low-price window for buy/wait. */
  lowDays: 90,
} as const;

export const sortedPoints = (points: PricePoint[]) => [...points].sort((a, b) => a.at - b.at);

export function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1]! + s[mid]!) / 2);
}

/** Lowest price in the last `days` (including the latest point). */
export function lowest(points: PricePoint[], days: number, now: number): number | undefined {
  const xs = points.filter((p) => p.at >= now - days * DAY && p.at <= now).map((p) => p.price);
  return xs.length ? Math.min(...xs) : undefined;
}

export type DiscountVerdict = 'FAKE' | 'REAL' | 'NONE' | 'UNKNOWN';

export interface DiscountCheck {
  verdict: DiscountVerdict;
  /** Normal price before the lookback window (median). */
  normal?: number;
  /** Highest price in the lookback window. */
  peak?: number;
  peakAt?: number;
  current?: number;
  text: string;
}

/**
 * Fake discount: within `lookbackDays` before the latest price the product was raised ≥ minRaisePct above its
 * normal price, and the latest ("discounted") price is not really below normal.
 */
export function checkDiscount(points: PricePoint[], rules = PRICE_RULES): DiscountCheck {
  const ps = sortedPoints(points);
  const latest = ps[ps.length - 1];
  if (!latest) return { verdict: 'UNKNOWN', text: 'Chưa có giá nào.' };
  const windowStart = latest.at - rules.lookbackDays * DAY;
  const reference = ps.filter((p) => p.at < windowStart && p.at >= windowStart - rules.referenceDays * DAY);
  const normal = median(reference.map((p) => p.price));
  if (normal === undefined) {
    return { verdict: 'UNKNOWN', current: latest.price, text: `Cần giá từ hơn ${rules.lookbackDays} ngày trước để biết giá thường.` };
  }
  const recent = ps.filter((p) => p.at >= windowStart && p.at < latest.at);
  const peakPoint = recent.reduce<PricePoint | undefined>((best, p) => (!best || p.price > best.price ? p : best), undefined);
  const peak = peakPoint?.price;
  const raised = peak !== undefined && peak >= normal * (1 + rules.minRaisePct);
  const notBelowNormal = latest.price >= normal * (1 - rules.tolerancePct);
  const base = { normal, peak, peakAt: peakPoint?.at, current: latest.price };

  if (peakPoint && raised && notBelowNormal && latest.price < peakPoint.price) {
    const date = new Date(peakPoint.at);
    return {
      ...base,
      verdict: 'FAKE',
      text: `Giảm giá ảo: giá thường ${formatVnd(normal)}, được nâng lên ${formatVnd(peakPoint.price)} (${date.getDate()}/${date.getMonth() + 1}) rồi "giảm" còn ${formatVnd(latest.price)} – không rẻ hơn giá thường.`,
    };
  }
  if (latest.price < normal * (1 - rules.tolerancePct)) {
    return { ...base, verdict: 'REAL', text: `Giảm thật ${formatPct((normal - latest.price) / normal)} so với giá thường ${formatVnd(normal)}.` };
  }
  return { ...base, verdict: 'NONE', text: `Đang ở mức giá thường (${formatVnd(normal)}).` };
}

export const targetHit = (product: TrackedProduct): boolean => {
  const latest = sortedPoints(product.points).at(-1);
  return !!latest && product.targetPrice !== undefined && product.targetPrice > 0 && latest.price <= product.targetPrice;
};

export type BuyAdvice = 'BUY' | 'WAIT' | 'NEUTRAL';

export interface BuyVerdict {
  advice: BuyAdvice;
  reasons: string[];
  /** Latest price minus the expected voucher. */
  effective?: number;
  low?: number;
}

/**
 * "Nên mua / Nên chờ" from price history and the voucher the user expects to use.
 * `nextSaleAt`: start of the next big sale, if known (from the plan).
 */
export function buyAdvice(product: TrackedProduct, now: number, nextSaleAt?: number, rules = PRICE_RULES): BuyVerdict {
  const ps = sortedPoints(product.points);
  const latest = ps.at(-1);
  if (!latest) return { advice: 'NEUTRAL', reasons: ['Chưa có giá.'] };
  const voucher = Math.max(0, product.expectedVoucher ?? 0);
  const effective = Math.max(0, latest.price - voucher);
  const low = lowest(ps, rules.lowDays, now);
  const discount = checkDiscount(ps, rules);
  const saleSoon = nextSaleAt !== undefined && nextSaleAt > now && nextSaleAt - now <= rules.lookbackDays * DAY;
  const reasons: string[] = [];

  if (discount.verdict === 'FAKE') {
    reasons.push(discount.text);
    return { advice: 'WAIT', reasons, effective, low };
  }
  if (targetHit(product)) {
    reasons.push(`Đã chạm giá mục tiêu ${formatVnd(product.targetPrice!)}.`);
    return { advice: 'BUY', reasons, effective, low };
  }
  if (low !== undefined && ps.length >= 3 && effective <= low) {
    reasons.push(
      voucher
        ? `Giá sau mã dự kiến ${formatVnd(effective)} ≤ giá thấp nhất ${rules.lowDays} ngày (${formatVnd(low)}).`
        : `Đang là giá thấp nhất ${rules.lowDays} ngày.`,
    );
    return { advice: 'BUY', reasons, effective, low };
  }
  if (low !== undefined && latest.price > low * 1.1) {
    reasons.push(`Cao hơn giá thấp nhất ${rules.lowDays} ngày (${formatVnd(low)}) ${formatPct((latest.price - low) / low)}.`);
    if (saleSoon) reasons.push('Sắp có đợt sale – chờ thêm.');
    return { advice: 'WAIT', reasons, effective, low };
  }
  if (saleSoon) {
    reasons.push('Sắp có đợt sale – thường có thêm mã giảm.');
    return { advice: 'WAIT', reasons, effective, low };
  }
  reasons.push(ps.length < 3 ? 'Mới có ít mốc giá – ghi thêm vài lần để so sánh.' : 'Giá bình thường.');
  return { advice: 'NEUTRAL', reasons, effective, low };
}

/** Add a price point; consecutive identical prices within 6 h are merged to keep history small. */
export function addPoint(product: TrackedProduct, point: PricePoint): TrackedProduct {
  const ps = sortedPoints(product.points);
  const last = ps.at(-1);
  if (last && last.price === point.price && point.at - last.at < 6 * 3_600_000 && point.at >= last.at) return product;
  return { ...product, points: sortedPoints([...ps, point]).slice(-500) };
}
