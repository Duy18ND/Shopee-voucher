// Phone optimizer (T31): recompute the best checkout on the phone after a hunt, from the plan's items and
// vouchers plus vouchers won on the phone. Manual input only; nothing is read from or sent to Shopee.

import { useMemo, useState } from 'react';
import type { PhoneBundle } from '@/core/bundle';
import { formatVnd } from '@/core/money';
import { DEFAULT_THRESHOLDS, TIER_META, type Analysis } from '@/core/rating';
import type { AppliedVoucher, OptimizerInput, Plan, Shop, Voucher, VoucherType } from '@/core/types';
import { useCompute, type ComputeTask } from '@/entrypoints/sidepanel/compute';
import { KEYS, useStored, type ExtraVouchers, type Selection } from './store';

const TYPE_LABEL: Record<VoucherType, string> = {
  SHOPEE: 'Mã Shopee',
  SHOP: 'Mã shop',
  FREESHIP: 'Freeship',
  PAYMENT: 'Thanh toán',
};

const NO_SELECTION: Selection = { offItems: [], offVouchers: [] };

/** "50" → 50.000đ (inputs are in thousands of đồng), "12,5" → 12.500đ. */
function parseK(text: string): number | undefined {
  const value = Number.parseFloat(text.replace(',', '.'));
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 1000) : undefined;
}

function describe(v: Voucher): string {
  const d = v.discount;
  const amount = d.kind === 'AMOUNT' ? `giảm ${formatVnd(d.value)}` : `giảm ${d.pct}%${d.cap ? ` tối đa ${formatVnd(d.cap)}` : ''}`;
  const min = v.minSpend > 0 ? ` · đơn từ ${formatVnd(v.minSpend)}` : '';
  return `${amount}${min}${v.cashback ? ' · hoàn Xu' : ''}${v.paymentMethod ? ` · ${v.paymentMethod}` : ''}`;
}

export function PhoneOptimizer({ bundle }: { bundle: PhoneBundle | null }) {
  const draft = bundle?.draft;
  const [extra, setExtra] = useStored<ExtraVouchers>(KEYS.extraVouchers, []);
  const [sel, setSel] = useStored<Selection>(KEYS.selection, NO_SELECTION);
  const [adding, setAdding] = useState(false);

  const shops = useMemo(() => draft?.shops ?? [], [draft]);
  const allVouchers = useMemo(() => [...(draft?.vouchers ?? []), ...extra], [draft, extra]);

  const task = useMemo<ComputeTask | undefined>(() => {
    if (!draft) return undefined;
    const items = draft.items.filter((i) => !sel.offItems.includes(i.id));
    if (items.length === 0) return undefined;
    const input: OptimizerInput = {
      shops: draft.shops,
      items,
      vouchers: allVouchers.filter((v) => !sel.offVouchers.includes(v.id)),
      rules: draft.rules,
      paymentMethods: draft.paymentMethods,
      coins: draft.coins,
    };
    return { task: 'analyze', input, wishlist: [], thresholds: DEFAULT_THRESHOLDS, addItemMaxRatio: 0 };
  }, [draft, allVouchers, sel]);
  const { result: analysis, pending, error } = useCompute<Analysis>(task);

  if (!draft) {
    return (
      <div className="empty">
        Chưa có món và mã để tính.
        <br />
        Trên máy tính, ở tab 📋 Kế hoạch, tick <b>"Kèm món và mã"</b> rồi gửi lại sang điện thoại.
      </div>
    );
  }

  const toggle = (list: 'offItems' | 'offVouchers', id: string) =>
    setSel((s) => ({ ...s, [list]: s[list].includes(id) ? s[list].filter((x) => x !== id) : [...s[list], id] }));
  const nameOf = (id: string) => allVouchers.find((v) => v.id === id)?.name ?? id;
  const shopName = (id: string) => shops.find((s) => s.id === id)?.name ?? id;
  const best = analysis?.best;

  return (
    <>
      <div className="card">
        <h3>Món sẽ mua</h3>
        {draft.items.map((i) => (
          <label key={i.id} className="check-row">
            <input type="checkbox" checked={!sel.offItems.includes(i.id)} onChange={() => toggle('offItems', i.id)} />
            <span className="grow">
              {i.name}
              <span className="muted small"> · {shopName(i.shopId)}</span>
            </span>
            <span className="mono">{formatVnd(i.price * i.qty)}</span>
          </label>
        ))}
      </div>

      <div className="card">
        <div className="row">
          <h3 className="grow">Mã đang có</h3>
          <button type="button" onClick={() => setAdding((a) => !a)}>
            {adding ? 'Đóng' : '＋ Mã vừa săn được'}
          </button>
        </div>
        {adding && (
          <AddVoucher
            shops={shops}
            onAdd={(v) => {
              setExtra((list) => [...list, v]);
              setAdding(false);
            }}
          />
        )}
        {allVouchers.length === 0 && <div className="muted small">Chưa có mã nào.</div>}
        {allVouchers.map((v) => {
          const rating = analysis?.ratings.find((r) => r.voucherId === v.id);
          const isExtra = extra.some((x) => x.id === v.id);
          return (
            <label key={v.id} className="check-row">
              <input type="checkbox" checked={!sel.offVouchers.includes(v.id)} onChange={() => toggle('offVouchers', v.id)} />
              <span className="grow">
                <span className="badge">{TYPE_LABEL[v.type]}</span> {v.name}
                {v.type === 'SHOP' && v.shopId && <span className="muted small"> · {shopName(v.shopId)}</span>}
                <div className="muted small">{describe(v)}</div>
              </span>
              {rating && !sel.offVouchers.includes(v.id) && (
                <span title={TIER_META[rating.tier].label}>{rating.usedInBest ? '✅' : TIER_META[rating.tier].icon}</span>
              )}
              {isExtra && (
                <button
                  type="button"
                  className="link"
                  aria-label={`Xoá ${v.name}`}
                  onClick={(e) => {
                    e.preventDefault();
                    setExtra((list) => list.filter((x) => x.id !== v.id));
                  }}
                >
                  ✕
                </button>
              )}
            </label>
          );
        })}
      </div>

      <div className="card highlight" aria-live="polite">
        <div className="row">
          <h3 className="grow">Cách thanh toán tốt nhất</h3>
          {pending && <span className="muted small">Đang tính…</span>}
        </div>
        {error && <div className="notice bad">{error}</div>}
        {!task && <div className="muted">Chọn ít nhất 1 món.</div>}
        {task && best && analysis && (
          <>
            <div className="big-number">{formatVnd(best.total)}</div>
            <div className="small muted">
              Tiết kiệm {formatVnd(best.saving)} so với không dùng mã ({formatVnd(analysis.result.baseline)})
            </div>
            <PlanView plan={best} nameOf={nameOf} shopName={shopName} />
            {analysis.explanation.length > 0 && (
              <ul className="small explain">
                {analysis.explanation.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </>
        )}
        <div className="small muted" style={{ marginTop: 6 }}>
          Bạn tự áp mã và tự bấm Đặt hàng trong app Shopee. Số tiền là ước tính theo luật đã cài.
        </div>
      </div>
    </>
  );
}

function PlanView({ plan, nameOf, shopName }: { plan: Plan; nameOf: (id: string) => string; shopName: (id: string) => string }) {
  const line = (label: string, v?: AppliedVoucher) =>
    v && (
      <div className="row small">
        <span className="grow">
          {label}: {nameOf(v.voucherId)}
          {v.cashback ? ' (hoàn Xu)' : ''}
        </span>
        <span className="mono">−{formatVnd(v.amount)}</span>
      </div>
    );
  return (
    <div className="plan">
      {plan.checkouts.map((c, i) => (
        <div key={i} className="checkout">
          <b>
            {plan.checkouts.length > 1 ? `Lần ${i + 1}: ` : ''}
            {c.shopIds.map(shopName).join(' + ')}
          </b>
          {c.lines.map((l) => (l.shopVoucher ? <div key={l.shopId}>{line(`Mã shop ${shopName(l.shopId)}`, l.shopVoucher)}</div> : null))}
          {line('Mã Shopee', c.platform)}
          {line('Freeship', c.freeship)}
          {line(`Thanh toán ${c.paymentMethod ?? ''}`.trim(), c.payment)}
          {c.coins > 0 && (
            <div className="row small">
              <span className="grow">Dùng Xu</span>
              <span className="mono">−{formatVnd(c.coins)}</span>
            </div>
          )}
          <div className="row">
            <span className="grow">Trả</span>
            <b className="mono">{formatVnd(c.total)}</b>
          </div>
        </div>
      ))}
    </div>
  );
}

function AddVoucher({ shops, onAdd }: { shops: Shop[]; onAdd: (v: Voucher) => void }) {
  const [name, setName] = useState('');
  const [type, setType] = useState<VoucherType>('SHOPEE');
  const [shopId, setShopId] = useState(shops[0]?.id ?? '');
  const [kind, setKind] = useState<'AMOUNT' | 'PERCENT'>('AMOUNT');
  const [value, setValue] = useState('');
  const [cap, setCap] = useState('');
  const [min, setMin] = useState('');
  const [method, setMethod] = useState('');

  const amount = kind === 'AMOUNT' ? parseK(value) : Number.parseFloat(value.replace(',', '.'));
  const valid =
    amount !== undefined && Number.isFinite(amount) && amount > 0 && (kind === 'AMOUNT' || amount <= 100) && (type !== 'SHOP' || shopId !== '');

  const add = () => {
    if (!valid || amount === undefined) return;
    const capValue = parseK(cap);
    onAdd({
      id: `phone-${Date.now().toString(36)}`,
      name: name.trim() || `${TYPE_LABEL[type]} vừa săn`,
      type,
      shopId: type === 'SHOP' ? shopId : undefined,
      discount: kind === 'AMOUNT' ? { kind: 'AMOUNT', value: amount } : { kind: 'PERCENT', pct: amount, cap: capValue || undefined },
      minSpend: parseK(min) ?? 0,
      paymentMethod: type === 'PAYMENT' ? method.trim() || undefined : undefined,
    });
  };

  return (
    <div className="add-voucher">
      <input placeholder="Tên mã (vd. Giảm 50k 12.12)" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="grid2">
        <select value={type} onChange={(e) => setType(e.target.value as VoucherType)} aria-label="Loại mã">
          {(Object.keys(TYPE_LABEL) as VoucherType[]).map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </select>
        <select value={kind} onChange={(e) => setKind(e.target.value as 'AMOUNT' | 'PERCENT')} aria-label="Kiểu giảm">
          <option value="AMOUNT">Giảm tiền (k)</option>
          <option value="PERCENT">Giảm %</option>
        </select>
      </div>
      {type === 'SHOP' && (
        <select value={shopId} onChange={(e) => setShopId(e.target.value)} aria-label="Shop">
          {shops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
      {type === 'PAYMENT' && <input placeholder="Phương thức (vd. ShopeePay)" value={method} onChange={(e) => setMethod(e.target.value)} />}
      <div className="grid3">
        <input inputMode="decimal" placeholder={kind === 'AMOUNT' ? 'Giảm (k)' : 'Giảm (%)'} value={value} onChange={(e) => setValue(e.target.value)} />
        <input inputMode="decimal" placeholder="Tối đa (k)" value={cap} disabled={kind === 'AMOUNT'} onChange={(e) => setCap(e.target.value)} />
        <input inputMode="decimal" placeholder="Đơn từ (k)" value={min} onChange={(e) => setMin(e.target.value)} />
      </div>
      <button type="button" className="primary" disabled={!valid} onClick={add}>
        Thêm mã
      </button>
    </div>
  );
}
