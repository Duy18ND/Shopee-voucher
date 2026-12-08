// Pure domain types. No browser APIs in core/.
// All money values are integers in Vietnamese đồng.

export type VoucherType = 'SHOP' | 'SHOPEE' | 'FREESHIP';

export type Discount =
  | { kind: 'AMOUNT'; value: number }
  | { kind: 'PERCENT'; pct: number; cap?: number };

export interface Voucher {
  id: string;
  name: string;
  type: VoucherType;
  /** Required for SHOP vouchers. */
  shopId?: string;
  discount: Discount;
  minSpend: number;
  /** If set, only items in these categories count (case-insensitive). */
  categories?: string[];
}

export interface Shop {
  id: string;
  name: string;
  /** Estimated shipping fee for this shop's parcel. */
  shippingFee: number;
}

export interface CartItem {
  id: string;
  name: string;
  shopId: string;
  /** Unit price AFTER product-level promotions (combo, deal sốc, flash sale). */
  price: number;
  qty: number;
  category?: string;
}

/**
 * Shopee checkout rules as configuration (SHOPPIII_SPEC.md §7.2).
 * Unverified rules default to the most common assumption.
 */
export interface OptimizerRules {
  /** L4 (unverified): platform voucher min spend evaluated after shop vouchers. */
  platformMinAfterShopVoucher: boolean;
  /** L5 (unverified): platform % discount computed on the amount after shop vouchers. */
  platformPercentAfterShopVoucher: boolean;
  /** L10 (unverified): freeship min spend evaluated after shop vouchers. */
  freeshipMinAfterShopVoucher: boolean;
  /** Upper bound on checkouts considered. */
  maxCheckouts: number;
}

export const DEFAULT_RULES: OptimizerRules = {
  platformMinAfterShopVoucher: true,
  platformPercentAfterShopVoucher: true,
  freeshipMinAfterShopVoucher: true,
  maxCheckouts: 4,
};

export interface OptimizerInput {
  shops: Shop[];
  items: CartItem[];
  vouchers: Voucher[];
  rules?: Partial<OptimizerRules>;
}

export interface AppliedVoucher {
  voucherId: string;
  amount: number;
  /** True when a percentage voucher hit its cap. */
  capped?: boolean;
}

export interface ShopLine {
  shopId: string;
  gross: number;
  shopVoucher?: AppliedVoucher;
  net: number;
}

export interface CheckoutPlan {
  shopIds: string[];
  lines: ShopLine[];
  gross: number;
  merchandiseNet: number;
  platform?: AppliedVoucher;
  shipping: number;
  freeship?: AppliedVoucher;
  total: number;
}

export interface Plan {
  checkouts: CheckoutPlan[];
  total: number;
  /** Baseline (no vouchers, single checkout) minus total. */
  saving: number;
}

export interface OptimizerResult {
  /** Merchandise gross + shipping of every shop, no vouchers. */
  baseline: number;
  /** Up to 3 best plans with distinct partitions, best first. Empty if the cart is empty. */
  plans: Plan[];
  /** Best plan restricted to a single checkout (for comparison). */
  single?: Plan;
  /** Number of partitions evaluated. */
  searched: number;
  /** Max checkouts actually considered (may be lower than rules.maxCheckouts for big carts). */
  maxCheckoutsUsed: number;
}
