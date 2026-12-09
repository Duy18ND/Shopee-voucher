const vnd = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

/** 1250000 → "1.250.000đ" */
export function formatVnd(amount: number): string {
  return `${vnd.format(Math.round(amount))}đ`;
}

/** Percentage with one decimal, Vietnamese style: 0.166 → "16,6%" */
export function formatPct(ratio: number): string {
  return `${(Math.round(ratio * 1000) / 10).toLocaleString('vi-VN')}%`;
}
