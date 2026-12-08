import { useEffect, useMemo, useRef, useState } from 'react';
import { APPENDIX_A, APPENDIX_A_WISHLIST } from '@/core/examples';
import { formatPct, formatVnd } from '@/core/money';
import { TIER_META, analyze, type Analysis } from '@/core/rating';
import type { CartItem, Plan, Shop, Voucher, VoucherType } from '@/core/types';
import { newId, useStorageItem } from '@/shared/hooks';
import { EMPTY_DRAFT, draftItem, settingsItem, withDefaults, type OptimizerDraft } from '@/shared/storage';

const TYPE_LABEL: Record<VoucherType, string> = { SHOP: 'Mã shop', SHOPEE: 'Mã Shopee', FREESHIP: 'Freeship' };

/** Money input in thousands of đồng ("320" = 320.000đ). */
function MoneyK({ value, onChange, placeholder }: { value: number; onChange: (v: number) => void; placeholder?: string }) {
  return (
    <input
      type="number"
      min={0}
      step="any"
      inputMode="decimal"
      value={value ? value / 1000 : ''}
      placeholder={placeholder ?? '0'}
      onChange={(e) => onChange(Math.max(0, Math.round(Number.parseFloat(e.target.value || '0') * 1000)))}
    />
  );
}

export function OptimizerTab() {
  const stored = useStorageItem(draftItem);
  const settings = withDefaults(useStorageItem(settingsItem));
  const [draft, setDraft] = useState<OptimizerDraft | undefined>();
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (stored && !draft) setDraft({ ...EMPTY_DRAFT, ...stored });
  }, [stored, draft]);

  const update = (next: OptimizerDraft) => {
    setDraft(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void draftItem.setValue(next), 300);
  };

  const analysis = useMemo<Analysis | undefined>(() => {
    if (!draft || draft.items.length === 0) return undefined;
    return analyze(
      { shops: draft.shops, items: draft.items, vouchers: draft.vouchers, rules: settings.rules },
      draft.wishlist,
      settings.thresholds,
      settings.addItemMaxRatio,
    );
  }, [draft, settings.rules, settings.thresholds, settings.addItemMaxRatio]);

  if (!draft) return <div className="empty">Đang tải…</div>;

  const shopName = (id: string) => draft.shops.find((s) => s.id === id)?.name ?? id;
  const voucherName = (id: string) => draft.vouchers.find((v) => v.id === id)?.name ?? id;
  const patch = <K extends keyof OptimizerDraft>(key: K, list: OptimizerDraft[K]) => update({ ...draft, [key]: list });

  return (
    <>
      <div className="notice">
        Nhập giỏ hàng và các mã đang có trong ví. Giá tính theo <b>nghìn đồng</b> (320 = 320.000đ), dùng{' '}
        <b>giá sau khuyến mãi sản phẩm</b> (combo, deal sốc, flash sale).
      </div>
      <div className="row" style={{ marginBottom: 8 }}>
        <button onClick={() => update({ ...APPENDIX_A, wishlist: APPENDIX_A_WISHLIST })}>Nạp ví dụ</button>
        <button onClick={() => confirm('Xóa toàn bộ giỏ hàng và mã đã nhập?') && update(EMPTY_DRAFT)}>Xóa hết</button>
      </div>

      {analysis && <Results analysis={analysis} shopName={shopName} voucherName={voucherName} draft={draft} />}

      <ShopsEditor shops={draft.shops} onChange={(s) => patch('shops', s)} />
      <ItemsEditor
        title="Giỏ hàng"
        items={draft.items}
        shops={draft.shops}
        onChange={(i) => patch('items', i)}
        addLabel="+ Món"
      />
      <VouchersEditor vouchers={draft.vouchers} shops={draft.shops} onChange={(v) => patch('vouchers', v)} />
      <ItemsEditor
        title="Danh sách muốn mua (để gợi ý thêm món)"
        items={draft.wishlist}
        shops={draft.shops}
        onChange={(i) => patch('wishlist', i)}
        addLabel="+ Món muốn mua"
        hint="Chỉ món bạn thật sự định mua. Shoppiii chỉ gợi ý thêm món khi nó làm giảm giá thực tế của chính món đó."
      />
    </>
  );
}

function ShopsEditor({ shops, onChange }: { shops: Shop[]; onChange: (s: Shop[]) => void }) {
  const set = (i: number, p: Partial<Shop>) => onChange(shops.map((s, j) => (j === i ? { ...s, ...p } : s)));
  return (
    <>
      <h2>Shop ({shops.length})</h2>
      {shops.map((s, i) => (
        <div key={s.id} className="row" style={{ marginBottom: 4 }}>
          <input className="grow" value={s.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Tên shop" />
          <div style={{ width: 110 }}>
            <MoneyK value={s.shippingFee} onChange={(v) => set(i, { shippingFee: v })} placeholder="Ship (k)" />
          </div>
          <button className="ghost" onClick={() => onChange(shops.filter((_, j) => j !== i))} title="Xóa">
            ✕
          </button>
        </div>
      ))}
      <p className="muted small">Ô bên phải là phí ship ước tính của shop (nghìn đồng).</p>
      <button onClick={() => onChange([...shops, { id: newId('s'), name: `Shop ${shops.length + 1}`, shippingFee: 25_000 }])}>
        + Shop
      </button>
    </>
  );
}

function ShopSelect({ shops, value, onChange }: { shops: Shop[]; value?: string; onChange: (id: string) => void }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>
        Chọn shop
      </option>
      {shops.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
}

function ItemsEditor({
  title,
  items,
  shops,
  onChange,
  addLabel,
  hint,
}: {
  title: string;
  items: CartItem[];
  shops: Shop[];
  onChange: (i: CartItem[]) => void;
  addLabel: string;
  hint?: string;
}) {
  const set = (i: number, p: Partial<CartItem>) => onChange(items.map((s, j) => (j === i ? { ...s, ...p } : s)));
  return (
    <>
      <h2>
        {title} ({items.length})
      </h2>
      {hint && <p className="muted small">{hint}</p>}
      {items.map((it, i) => (
        <div key={it.id} className="card">
          <div className="row">
            <input className="grow" value={it.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Tên món" />
            <button className="ghost" onClick={() => onChange(items.filter((_, j) => j !== i))} title="Xóa">
              ✕
            </button>
          </div>
          <div className="grid2" style={{ marginTop: 4 }}>
            <label className="field">
              Shop
              <ShopSelect shops={shops} value={it.shopId} onChange={(id) => set(i, { shopId: id })} />
            </label>
            <label className="field">
              Ngành hàng
              <input value={it.category ?? ''} onChange={(e) => set(i, { category: e.target.value })} placeholder="Điện tử" />
            </label>
            <label className="field">
              Giá (nghìn đ)
              <MoneyK value={it.price} onChange={(v) => set(i, { price: v })} />
            </label>
            <label className="field">
              Số lượng
              <input
                type="number"
                min={1}
                value={it.qty}
                onChange={(e) => set(i, { qty: Math.max(1, Number.parseInt(e.target.value || '1', 10)) })}
              />
            </label>
          </div>
        </div>
      ))}
      {shops.length === 0 && <p className="muted small">Thêm shop trước khi thêm món.</p>}
      <button
        disabled={shops.length === 0}
        onClick={() => onChange([...items, { id: newId('i'), name: '', shopId: shops[0]?.id ?? '', price: 0, qty: 1 }])}
      >
        {addLabel}
      </button>
    </>
  );
}

function VouchersEditor({ vouchers, shops, onChange }: { vouchers: Voucher[]; shops: Shop[]; onChange: (v: Voucher[]) => void }) {
  const set = (i: number, p: Partial<Voucher>) => onChange(vouchers.map((v, j) => (j === i ? { ...v, ...p } : v)));
  return (
    <>
      <h2>Mã trong ví ({vouchers.length})</h2>
      {vouchers.map((v, i) => (
        <div key={v.id} className="card">
          <div className="row">
            <input className="grow" value={v.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Tên mã" />
            <button className="ghost" onClick={() => onChange(vouchers.filter((_, j) => j !== i))} title="Xóa">
              ✕
            </button>
          </div>
          <div className="grid2" style={{ marginTop: 4 }}>
            <label className="field">
              Loại
              <select
                value={v.type}
                onChange={(e) => {
                  const type = e.target.value as VoucherType;
                  set(i, { type, shopId: type === 'SHOP' ? (v.shopId ?? shops[0]?.id) : undefined });
                }}
              >
                {(Object.keys(TYPE_LABEL) as VoucherType[]).map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </label>
            {v.type === 'SHOP' ? (
              <label className="field">
                Của shop
                <ShopSelect shops={shops} value={v.shopId} onChange={(id) => set(i, { shopId: id })} />
              </label>
            ) : (
              <label className="field">
                Kiểu giảm
                <select
                  value={v.discount.kind}
                  onChange={(e) =>
                    set(i, {
                      discount: e.target.value === 'PERCENT' ? { kind: 'PERCENT', pct: 10, cap: 50_000 } : { kind: 'AMOUNT', value: 20_000 },
                    })
                  }
                >
                  <option value="AMOUNT">Giảm tiền</option>
                  <option value="PERCENT">Giảm %</option>
                </select>
              </label>
            )}
            {v.type === 'SHOP' && (
              <label className="field">
                Kiểu giảm
                <select
                  value={v.discount.kind}
                  onChange={(e) =>
                    set(i, {
                      discount: e.target.value === 'PERCENT' ? { kind: 'PERCENT', pct: 10, cap: 50_000 } : { kind: 'AMOUNT', value: 20_000 },
                    })
                  }
                >
                  <option value="AMOUNT">Giảm tiền</option>
                  <option value="PERCENT">Giảm %</option>
                </select>
              </label>
            )}
            {v.discount.kind === 'AMOUNT' ? (
              <label className="field">
                Giảm (nghìn đ)
                <MoneyK value={v.discount.value} onChange={(value) => set(i, { discount: { kind: 'AMOUNT', value } })} />
              </label>
            ) : (
              <>
                <label className="field">
                  Giảm %
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={v.discount.pct}
                    onChange={(e) =>
                      v.discount.kind === 'PERCENT' &&
                      set(i, { discount: { ...v.discount, pct: Math.max(0, Number.parseFloat(e.target.value || '0')) } })
                    }
                  />
                </label>
                <label className="field">
                  Tối đa (nghìn đ, 0 = không giới hạn)
                  <MoneyK
                    value={v.discount.cap ?? 0}
                    onChange={(cap) => v.discount.kind === 'PERCENT' && set(i, { discount: { ...v.discount, cap: cap || undefined } })}
                  />
                </label>
              </>
            )}
            <label className="field">
              Đơn tối thiểu (nghìn đ)
              <MoneyK value={v.minSpend} onChange={(minSpend) => set(i, { minSpend })} />
            </label>
            <label className="field">
              Chỉ ngành hàng (cách nhau dấu phẩy)
              <input
                key={`${v.id}-cat`}
                defaultValue={v.categories?.join(', ') ?? ''}
                placeholder="Để trống = mọi ngành"
                onBlur={(e) => {
                  const list = e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  set(i, { categories: list.length ? list : undefined });
                }}
              />
            </label>
          </div>
        </div>
      ))}
      <button
        onClick={() =>
          onChange([
            ...vouchers,
            { id: newId('v'), name: `Mã ${vouchers.length + 1}`, type: 'SHOPEE', discount: { kind: 'AMOUNT', value: 20_000 }, minSpend: 0 },
          ])
        }
      >
        + Mã
      </button>
    </>
  );
}

function PlanBreakdown({ plan, shopName, voucherName }: { plan: Plan; shopName: (id: string) => string; voucherName: (id: string) => string }) {
  return (
    <>
      {plan.checkouts.map((c, i) => (
        <div key={i} style={{ marginTop: 8 }}>
          <div className="row">
            <strong className="grow">
              Lần thanh toán {i + 1}: {c.shopIds.map(shopName).join(' + ')}
            </strong>
            <span className="mono">{formatVnd(c.total)}</span>
          </div>
          <table>
            <tbody>
              <tr>
                <td>Tiền hàng</td>
                <td className="num">{formatVnd(c.gross)}</td>
              </tr>
              {c.lines
                .filter((l) => l.shopVoucher)
                .map((l) => (
                  <tr key={l.shopId}>
                    <td>{voucherName(l.shopVoucher!.voucherId)}</td>
                    <td className="num ok">−{formatVnd(l.shopVoucher!.amount)}</td>
                  </tr>
                ))}
              {c.platform && (
                <tr>
                  <td>
                    {voucherName(c.platform.voucherId)}
                    {c.platform.capped ? ' (chạm tối đa)' : ''}
                  </td>
                  <td className="num ok">−{formatVnd(c.platform.amount)}</td>
                </tr>
              )}
              <tr>
                <td>Phí ship (ước tính)</td>
                <td className="num">{formatVnd(c.shipping)}</td>
              </tr>
              {c.freeship && (
                <tr>
                  <td>{voucherName(c.freeship.voucherId)}</td>
                  <td className="num ok">−{formatVnd(c.freeship.amount)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}

function Results({
  analysis,
  shopName,
  voucherName,
  draft,
}: {
  analysis: Analysis;
  shopName: (id: string) => string;
  voucherName: (id: string) => string;
  draft: OptimizerDraft;
}) {
  const { result, best, ratings, suggestions, explanation } = analysis;
  if (!best) return null;
  const others = result.plans.slice(1);
  const sorted = [...ratings].sort((a, b) => b.trueValue - a.trueValue);

  return (
    <>
      <div className="card highlight">
        <div className="small muted">PHƯƠNG ÁN TỐT NHẤT</div>
        <div className="row">
          <span className="big-number grow">{formatVnd(best.total)}</span>
          <span className="ok">
            tiết kiệm {formatVnd(best.saving)} ({formatPct(result.baseline ? best.saving / result.baseline : 0)})
          </span>
        </div>
        <div className="small muted">Không dùng mã: {formatVnd(result.baseline)}</div>
        <PlanBreakdown plan={best} shopName={shopName} voucherName={voucherName} />
        {explanation.length > 0 && (
          <ul className="small" style={{ paddingLeft: 18, marginBottom: 0 }}>
            {explanation.map((e) => (
              <li key={e}>💡 {e}</li>
            ))}
          </ul>
        )}
        <p className="small muted" style={{ marginBottom: 0 }}>
          ⚠️ Đây là ước tính: phí ship do bạn nhập, một số luật áp mã của Shopee chưa xác minh (xem Cài đặt). Con số cuối cùng là con số
          trên trang thanh toán.
        </p>
      </div>

      {(result.single || others.length > 0) && (
        <details className="card">
          <summary>
            So sánh: gộp 1 lần {result.single ? formatVnd(result.single.total) : '—'}
            {others.length > 0 && ` · ${others.length} phương án khác`}
          </summary>
          {result.single && best.checkouts.length > 1 && (
            <>
              <h3>Gộp 1 lần thanh toán – {formatVnd(result.single.total)}</h3>
              <PlanBreakdown plan={result.single} shopName={shopName} voucherName={voucherName} />
            </>
          )}
          {others.map((p, i) => (
            <div key={i}>
              <h3>
                Phương án {i + 2} – {formatVnd(p.total)}
              </h3>
              <PlanBreakdown plan={p} shopName={shopName} voucherName={voucherName} />
            </div>
          ))}
          <p className="small muted">Đã xét {result.searched} cách chia đơn.</p>
        </details>
      )}

      {suggestions.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>💡 Gợi ý thêm món (có trong danh sách muốn mua)</h3>
          {suggestions.map((s) => (
            <p key={s.item.id} className="small">
              Thêm <b>{s.item.name}</b> ({formatVnd(s.item.price * s.item.qty)}): thực tế chỉ tốn thêm <b>{formatVnd(s.effectiveCost)}</b>{' '}
              ({formatPct(s.ratio)} giá) nhờ dùng được {s.unlocks.map(voucherName).join(', ')}.
            </p>
          ))}
        </div>
      )}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Giá trị thật của từng mã với giỏ hàng này</h3>
        <table>
          <thead>
            <tr>
              <th>Hạng</th>
              <th>Mã</th>
              <th className="num">Giá trị thật</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const v = draft.vouchers.find((x) => x.id === r.voucherId);
              return (
                <tr key={r.voucherId} title={r.generic.note}>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {TIER_META[r.tier].icon} {TIER_META[r.tier].label}
                  </td>
                  <td>
                    {v?.name ?? r.voucherId}
                    <div className="muted small">
                      {r.tier === 'UNUSABLE'
                        ? 'Không áp được cho món nào trong giỏ'
                        : r.usedInBest
                          ? 'Dùng trong phương án tốt nhất'
                          : 'Không cần dùng'}
                      {' · '}chung: {TIER_META[r.generic.tier].icon} {r.generic.note}
                      {r.hint && ` · 💡 thêm "${r.hint.itemName}" để dùng được`}
                    </div>
                  </td>
                  <td className="num">{formatVnd(r.trueValue)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="small muted" style={{ marginBottom: 0 }}>
          Giá trị thật = số tiền bạn mất thêm nếu không có mã này (đã tính cả mã khác thay thế được).
        </p>
      </div>
    </>
  );
}
