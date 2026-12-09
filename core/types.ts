// Pure domain types. No browser APIs in core/.
// All money values are integers in Vietnamese đồng.

/**
 * SHOP: one per shop per checkout. SHOPEE: platform voucher, one per checkout.
 * FREESHIP: one per checkout. PAYMENT: bank / wallet promo tied to a payment method, one per checkout.
 */
export type VoucherType = 'SHOP' | 'SHOPEE' | 'FREESHIP' | 'PAYMENT';

/** Display names, in the order used by voucher-type pickers. */
export const VOUCHER_TYPE_LABEL: Record<VoucherType, string> = {
  SHOP: 'Mã shop',
  SHOPEE: 'Mã Shopee',
  FREESHIP: 'Freeship',
  PAYMENT: 'Ưu đãi thanh toán',
};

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
  /** If set, only items in these categories count (case-insensitive). Ignored for PAYMENT. */
  categories?: string[];
  /** SHOP / SHOPEE only: the discount comes back later as Shopee Xu instead of lowering the price. */
  cashback?: boolean;
  /** PAYMENT only: method the promo requires, e.g. "ShopeePay" or "VPBank". */
  paymentMethod?: string;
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
  /**
   * L11 (unverified): payment promo min spend and % base use merchandise after shop vouchers
   * AND after the platform voucher. False: after shop vouchers only. Shipping never counts.
   */
  paymentAfterPlatformVoucher: boolean;
  /** L7 (unverified): coins usable up to this % of each checkout's payable amount. */
  coinMaxPct: number;
  /** L7 (unverified): absolute coin cap per checkout; 0 = no cap. */
  coinMaxPerCheckout: number;
  /** D4: value of 1 cashback coin in đồng when ranking plans. */
  xuFactor: number;
  /** Upper bound on checkouts considered. */
  maxCheckouts: number;
}

export const DEFAULT_RULES: OptimizerRules = {
  platformMinAfterShopVoucher: true,
  platformPercentAfterShopVoucher: true,
  freeshipMinAfterShopVoucher: true,
  paymentAfterPlatformVoucher: true,
  coinMaxPct: 50,
  coinMaxPerCheckout: 0,
  xuFactor: 0.9,
  maxCheckouts: 4,
};

export interface OptimizerInput {
  shops: Shop[];
  items: CartItem[];
  vouchers: Voucher[];
  rules?: Partial<OptimizerRules>;
  /** Payment methods the user has. Undefined = assume every PAYMENT voucher's method is available. */
  paymentMethods?: string[];
  /** Shopee Xu balance to spend (1 coin = 1đ). */
  coins?: number;
}

export interface AppliedVoucher {
  voucherId: string;
  amount: number;
  /** True when a percentage voucher hit its cap. */
  capped?: boolean;
  /** True when the amount comes back later as coins instead of lowering the price. */
  cashback?: boolean;
}

export interface ShopLine {
  shopId: string;
  gross: number;
  shopVoucher?: AppliedVoucher;
  /** Merchandise after the shop voucher (a cashback shop voucher does not lower it). */
  net: number;
}

export interface CheckoutPlan {
  shopIds: string[];
  lines: ShopLine[];
  gross: number;
  /** Merchandise after shop vouchers. */
  merchandiseNet: number;
  platform?: AppliedVoucher;
  shipping: number;
  freeship?: AppliedVoucher;
  payment?: AppliedVoucher;
  /** Payment method this checkout must use (from the payment promo). */
  paymentMethod?: string;
  /** Coins spent on this checkout. */
  coins: number;
  /** Coins returned later by cashback vouchers. */
  cashback: number;
  /** Cash paid: merchandise − vouchers + shipping − freeship − payment promo − coins. */
  total: number;
}

export interface Plan {
  checkouts: CheckoutPlan[];
  /** Cash paid over all checkouts. */
  total: number;
  /** Coins spent. */
  coins: number;
  /** Coins returned later. */
  cashback: number;
  /** Ranking value: total − cashback valued at xuFactor (rounded per checkout). */
  effective: number;
  /** Baseline (no vouchers, single checkout) minus effective. */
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
