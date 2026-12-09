import { useState } from 'react';
import { isShopeeUrl } from '@/core/hunt';
import { formatVnd } from '@/core/money';
import { addPoint, buyAdvice, checkDiscount, sortedPoints, targetHit, type BuyAdvice, type PricePoint, type TrackedProduct } from '@/core/price';
import { newId, useServerNow, useStorageItem } from '@/shared/hooks';
import { planItem, pricesItem } from '@/shared/storage';
import { MoneyK } from './OptimizerTab';

const ADVICE_META: Record<BuyAdvice, { icon: string; label: string; cls: string }> = {
  BUY: { icon: '🟢', label: 'Nên mua', cls: 'ok' },
  WAIT: { icon: '🟠', label: 'Nên chờ', cls: 'warn' },
  NEUTRAL: { icon: '⚪', label: 'Chưa rõ', cls: 'muted' },
};

const save = (list: TrackedProduct[]) => void pricesItem.setValue(list);

export function PriceTab() {
  const products = useStorageItem(pricesItem);
  const plan = useStorageItem(planItem);
  const { now } = useServerNow(60_000);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');

  if (!products) return <div className="empty">Đang tải…</div>;
  const replace = (p: TrackedProduct) => save(products.map((x) => (x.id === p.id ? p : x)));
  const nextSaleAt = plan && plan.at > now ? plan.at : undefined;

  return (
    <>
      <div className="notice">
        Ghi lại giá sản phẩm bạn định mua mỗi lần xem (giá trên trang, sau khuyến mãi sản phẩm). Shoppiii phát hiện{' '}
        <b>giảm giá ảo</b> (nâng giá trước sale rồi &quot;giảm&quot;), báo khi chạm <b>giá mục tiêu</b> và gợi ý nên mua hay chờ. Shoppiii không
        tự tải trang Shopee để lấy giá.
      </div>

      {products.map((p) => (
        <ProductCard key={p.id} product={p} now={now} nextSaleAt={nextSaleAt} onChange={replace} onDelete={() => save(products.filter((x) => x.id !== p.id))} />
      ))}
      {products.length === 0 && <div className="empty">Chưa theo dõi sản phẩm nào.</div>}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>+ Theo dõi sản phẩm</h3>
        <div className="grid2">
          <label className="field">
            Tên
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tai nghe X" />
          </label>
          <label className="field">
            Link Shopee (không bắt buộc)
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://shopee.vn/…" />
          </label>
        </div>
        {url && !isShopeeUrl(url) && <p className="small bad">Link phải là trang shopee.vn.</p>}
        <button
          style={{ marginTop: 6 }}
          disabled={!name.trim() || (!!url && !isShopeeUrl(url))}
          onClick={() => {
            save([...products, { id: newId('p'), name: name.trim(), url: url.trim() || undefined, points: [], createdAt: Date.now() }]);
            setName('');
            setUrl('');
          }}
        >
          Thêm
        </button>
      </div>
    </>
  );
}

function ProductCard({
  product,
  now,
  nextSaleAt,
  onChange,
  onDelete,
}: {
  product: TrackedProduct;
  now: number;
  nextSaleAt?: number;
  onChange: (p: TrackedProduct) => void;
  onDelete: () => void;
}) {
  const [price, setPrice] = useState(0);
  const points = sortedPoints(product.points);
  const latest = points.at(-1);
  const verdict = buyAdvice(product, now, nextSaleAt);
  const discount = checkDiscount(points);
  const meta = ADVICE_META[verdict.advice];

  return (
    <div className="card" data-product={product.id}>
      <div className="row">
        <strong className="grow">
          {product.url && isShopeeUrl(product.url) ? (
            <a href={product.url} target="_blank" rel="noreferrer">
              {product.name}
            </a>
          ) : (
            product.name
          )}
        </strong>
        {latest && <span className="mono">{formatVnd(latest.price)}</span>}
        <button className="ghost" title="Bỏ theo dõi" onClick={() => confirm(`Bỏ theo dõi "${product.name}"?`) && onDelete()}>
          ✕
        </button>
      </div>
      {targetHit(product) && <div className="notice" style={{ marginTop: 4 }}>🔔 Đã chạm giá mục tiêu {formatVnd(product.targetPrice!)}</div>}
      <div className={`small ${meta.cls}`} style={{ marginTop: 4 }}>
        {meta.icon} <b>{meta.label}</b> – {verdict.reasons.join(' ')}
      </div>
      {discount.verdict === 'REAL' && <div className="small ok">{discount.text}</div>}
      {points.length >= 2 && <PriceChart points={points} target={product.targetPrice} />}

      <div className="grid2" style={{ marginTop: 6 }}>
        <label className="field">
          Giá mục tiêu (nghìn đ)
          <MoneyK value={product.targetPrice ?? 0} onChange={(v) => onChange({ ...product, targetPrice: v || undefined })} />
        </label>
        <label className="field">
          Mã dự kiến giảm cho món này (nghìn đ)
          <MoneyK value={product.expectedVoucher ?? 0} onChange={(v) => onChange({ ...product, expectedVoucher: v || undefined })} />
        </label>
      </div>
      <div className="row" style={{ marginTop: 6 }}>
        <div className="grow">
          <MoneyK value={price} onChange={setPrice} placeholder="Giá đang thấy (nghìn đ)" />
        </div>
        <button
          disabled={price <= 0}
          onClick={() => {
            onChange(addPoint(product, { at: now, price, source: 'MANUAL' }));
            setPrice(0);
          }}
        >
          Ghi giá
        </button>
      </div>
      {points.length > 0 && (
        <details style={{ marginTop: 6 }}>
          <summary className="small muted">{points.length} mốc giá</summary>
          <table>
            <tbody>
              {[...points].reverse().map((pt) => (
                <PointRow key={`${pt.at}-${pt.price}`} point={pt} onDelete={() => onChange({ ...product, points: product.points.filter((x) => x !== pt) })} />
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}

function PointRow({ point, onDelete }: { point: PricePoint; onDelete: () => void }) {
  const d = new Date(point.at);
  return (
    <tr>
      <td className="small">
        {d.getDate()}/{d.getMonth() + 1} {String(d.getHours()).padStart(2, '0')}:{String(d.getMinutes()).padStart(2, '0')}
        {point.source === 'PAGE' ? ' · tự ghi' : ''}
      </td>
      <td className="num">{formatVnd(point.price)}</td>
      <td style={{ width: 24 }}>
        <button className="ghost" title="Xoá mốc" onClick={onDelete}>
          ✕
        </button>
      </td>
    </tr>
  );
}

/** Minimal SVG line chart: price over time, dashed target line. */
function PriceChart({ points, target }: { points: PricePoint[]; target?: number }) {
  const W = 360;
  const H = 90;
  const PAD = 6;
  const prices = points.map((p) => p.price);
  const lo = Math.min(...prices, target ?? Infinity);
  const hi = Math.max(...prices, target ?? -Infinity);
  const t0 = points[0]!.at;
  const t1 = points.at(-1)!.at;
  const x = (at: number) => PAD + ((at - t0) / Math.max(1, t1 - t0)) * (W - 2 * PAD);
  const y = (price: number) => H - PAD - ((price - lo) / Math.max(1, hi - lo)) * (H - 2 * PAD);
  const line = points.map((p) => `${x(p.at).toFixed(1)},${y(p.price).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="Biểu đồ giá" style={{ marginTop: 6, background: '#f7fafb', borderRadius: 6 }}>
      {target !== undefined && target > 0 && (
        <line x1={PAD} x2={W - PAD} y1={y(target)} y2={y(target)} stroke="#2e7d32" strokeDasharray="4 3" strokeWidth={1} />
      )}
      <polyline points={line} fill="none" stroke="#ee4d2d" strokeWidth={2} strokeLinejoin="round" />
      {points.map((p) => (
        <circle key={`${p.at}-${p.price}`} cx={x(p.at)} cy={y(p.price)} r={2.5} fill="#ee4d2d" />
      ))}
      <text x={PAD} y={12} fontSize={10} fill="#667">
        {formatVnd(hi)}
      </text>
      <text x={PAD} y={H - 2} fontSize={10} fill="#667">
        {formatVnd(lo)}
      </text>
    </svg>
  );
}
