// Appendix A of SHOPPIII_SPEC.md: first optimizer and rating test case, and the UI's "Nạp ví dụ".

import type { CartItem, OptimizerInput } from './types';

export const APPENDIX_A: OptimizerInput = {
  shops: [
    { id: 'A', name: 'Shop A', shippingFee: 25_000 },
    { id: 'B', name: 'Shop B', shippingFee: 25_000 },
    { id: 'C', name: 'Shop C', shippingFee: 25_000 },
  ],
  items: [
    { id: 'i1', name: 'Tai nghe', shopId: 'A', price: 320_000, qty: 1, category: 'Điện tử' },
    { id: 'i2', name: 'Ốp lưng', shopId: 'A', price: 80_000, qty: 1, category: 'Điện tử' },
    { id: 'i3', name: 'Áo khoác', shopId: 'B', price: 250_000, qty: 1, category: 'Thời trang' },
    { id: 'i4', name: 'Củ sạc', shopId: 'C', price: 150_000, qty: 1, category: 'Điện tử' },
  ],
  vouchers: [
    { id: 'SA', name: 'SA – Shop A giảm 30k', type: 'SHOP', shopId: 'A', discount: { kind: 'AMOUNT', value: 30_000 }, minSpend: 350_000 },
    { id: 'S1', name: 'S1 – Shopee 12% tối đa 70k', type: 'SHOPEE', discount: { kind: 'PERCENT', pct: 12, cap: 70_000 }, minSpend: 500_000 },
    { id: 'S2', name: 'S2 – Shopee giảm 40k', type: 'SHOPEE', discount: { kind: 'AMOUNT', value: 40_000 }, minSpend: 300_000 },
    { id: 'F1', name: 'F1 – Freeship 30k', type: 'FREESHIP', discount: { kind: 'AMOUNT', value: 30_000 }, minSpend: 200_000 },
    { id: 'F2', name: 'F2 – Freeship 15k', type: 'FREESHIP', discount: { kind: 'AMOUNT', value: 15_000 }, minSpend: 0 },
  ],
};

export const APPENDIX_A_WISHLIST: CartItem[] = [
  { id: 'w1', name: 'Tất', shopId: 'B', price: 55_000, qty: 1, category: 'Thời trang' },
];
