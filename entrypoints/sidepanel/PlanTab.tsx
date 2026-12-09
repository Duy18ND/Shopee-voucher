import { useEffect, useMemo, useState } from 'react';
import { nextOccurrence } from '@/core/hunt';
import { formatVnd } from '@/core/money';
import { DEFAULT_WINDOW_HOURS, timelineText, timelineTime, type GuardIssue, type PlannedHunt, type SalePlanSpec } from '@/core/plan';
import { TIER_META } from '@/core/rating';
import type { CartItem } from '@/core/types';
import { useServerNow, useStorageItem } from '@/shared/hooks';
import { draftItem, huntsItem, optimizerBase, planItem, settingsItem, withDefaults } from '@/shared/storage';
import { useCompute, type ComputeTask, type PlanResult } from './compute';
import { MoneyK } from './OptimizerTab';
import { PhoneHandoff } from './PhoneHandoff';

const pad = (n: number) => String(n).padStart(2, '0');
/** epoch ms → value for <input type="datetime-local"> (local time = Vietnam time on the user's PC). */
const toLocalInput = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const STATUS_META: Record<PlannedHunt['status'], { icon: string; label: string }> = {
  HUNT: { icon: '🎯', label: 'Săn' },
  OPTIONAL: { icon: '🤔', label: 'Cân nhắc' },
  SKIP: { icon: '⏭️', label: 'Bỏ qua' },
  CROWDED: { icon: '⏭️', label: 'Trùng giờ' },
};

const GUARD_ICON: Record<GuardIssue['kind'], string> = { OVER_BUDGET: '💸', THRESHOLD_TRAP: '⚠️', NOT_IN_PLAN: '➕', MISSING: '❔' };

export function PlanTab() {
  const { now } = useServerNow(60_000);
  const draft = useStorageItem(draftItem);
  const hunts = useStorageItem(huntsItem);
  const storedSettings = useStorageItem(settingsItem);
  const settings = useMemo(() => withDefaults(storedSettings), [storedSettings]);
  const stored = useStorageItem(planItem);
  const [spec, setSpec] = useState<SalePlanSpec | undefined>();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (spec || stored === undefined || !draft) return;
    setSpec(
      stored ?? {
        name: 'Đêm sale',
        at: nextOccurrence(0, 0, now),
        budget: 0,
        itemIds: draft.items.map((i) => i.id),
        windowHours: DEFAULT_WINDOW_HOURS,
      },
    );
  }, [stored, draft, spec, now]);

  const update = (patch: Partial<SalePlanSpec>) => {
    if (!spec) return;
    const next = { ...spec, ...patch };
    setSpec(next);
    void planItem.setValue(next);
  };

  const knownItems = useMemo<CartItem[]>(() => {
    if (!draft) return [];
    const seen = new Set<string>();
    return [...draft.items, ...draft.wishlist].filter((i) => !seen.has(i.id) && seen.add(i.id));
  }, [draft]);

  const task = useMemo<ComputeTask | undefined>(() => {
    if (!spec || !draft || !hunts) return undefined;
    return {
      task: 'plan',
      spec,
      base: optimizerBase(draft, settings.rules),
      knownItems,
      cart: draft.items,
      hunts,
      thresholds: settings.thresholds,
    };
  }, [spec, draft, hunts, knownItems, settings.rules, settings.thresholds]);
  const { result, pending, error } = useCompute<PlanResult>(task);

  if (!spec || !draft) return <div className="empty">Đang tải…</div>;
  const plan = result?.plan;
  const guard = result?.guard;
  const day = plan?.day ?? spec.at;

  return (
    <>
      <div className="notice no-print">
        Lên kế hoạch cho một đêm sale: chọn món sẽ mua, đặt ngân sách. Shoppiii xếp lịch săn (tối đa 2 mã cùng giờ, chỉ mã đáng
        săn), các lần đặt đơn và tổng tiền dự kiến từ các mã <b>đang có trong ví</b> (tab Tính mã).
      </div>

      <div className="card no-print">
        <div className="grid2">
          <label className="field">
            Tên kế hoạch
            <input value={spec.name} onChange={(e) => update({ name: e.target.value })} />
          </label>
          <label className="field">
            Bắt đầu sale
            <input
              type="datetime-local"
              value={toLocalInput(spec.at)}
              onChange={(e) => e.target.value && update({ at: new Date(e.target.value).getTime() })}
            />
          </label>
          <label className="field">
            Ngân sách (nghìn đ, 0 = không đặt)
            <MoneyK value={spec.budget} onChange={(budget) => update({ budget })} />
          </label>
          <label className="field">
            Xét lịch săn trong (giờ sau khi bắt đầu)
            <input
              type="number"
              min={1}
              max={72}
              value={spec.windowHours}
              onChange={(e) => update({ windowHours: Math.min(72, Math.max(1, Number.parseInt(e.target.value || '24', 10))) })}
            />
          </label>
        </div>
        <h3>Món sẽ mua ({spec.itemIds.filter((id) => knownItems.some((i) => i.id === id)).length})</h3>
        {knownItems.length === 0 && <p className="muted small">Chưa có món nào – thêm ở tab 🧮 Tính mã (giỏ hàng hoặc danh sách muốn mua).</p>}
        {knownItems.map((item) => (
          <label key={item.id} className="row small" style={{ marginBottom: 2 }}>
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={spec.itemIds.includes(item.id)}
              onChange={(e) =>
                update({ itemIds: e.target.checked ? [...spec.itemIds, item.id] : spec.itemIds.filter((id) => id !== item.id) })
              }
            />
            <span className="grow">
              {item.name || 'Món không tên'} · {draft.shops.find((s) => s.id === item.shopId)?.name ?? item.shopId}
            </span>
            <span className="mono">{formatVnd(item.price * item.qty)}</span>
          </label>
        ))}
      </div>

      {pending && <p className="small muted no-print">⏳ Đang lập kế hoạch…</p>}
      {error && <div className="notice bad">Lỗi: {error}</div>}

      {plan && (
        <div className="print-area" style={{ opacity: pending ? 0.6 : 1 }}>
          <div className="card highlight">
            <div className="small muted">KẾ HOẠCH · {spec.name.toUpperCase()}</div>
            {plan.expected ? (
              <>
                <div className="row">
                  <span className="big-number grow">{formatVnd(plan.expected.total)}</span>
                  <span className="ok">tiết kiệm {formatVnd(plan.expected.saving)}</span>
                </div>
                <div className="small muted">
                  {plan.items.length} món · {plan.expected.checkouts.length} lần đặt đơn · không dùng mã {formatVnd(plan.baseline)}
                  {spec.budget > 0 && ` · ngân sách ${formatVnd(spec.budget)}`}
                </div>
              </>
            ) : (
              <div className="muted">Chưa chọn món.</div>
            )}
            {plan.warnings.map((w) => (
              <div key={w} className="notice warn" style={{ marginTop: 6, marginBottom: 0 }}>
                {w}
              </div>
            ))}
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Lịch trình</h3>
            <table>
              <tbody>
                {plan.timeline.map((e, i) => (
                  <tr key={i} className={e.optional ? 'muted' : undefined}>
                    <td className="mono" style={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                      {timelineTime(e.at, day)}
                    </td>
                    <td>
                      {e.kind === 'PRECHECK' ? '✅ ' : e.kind === 'HUNT' ? '🎯 ' : '🛒 '}
                      {e.text}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="small muted" style={{ marginBottom: 0 }}>
              Tổng dự kiến chỉ tính mã đã có trong ví. Mã săn được sẽ làm tổng thấp hơn – nhập vào tab Tính mã sau khi săn.
            </p>
            <div className="row no-print" style={{ marginTop: 6 }}>
              <button onClick={() => window.print()}>🖨 In</button>
              <button
                onClick={() =>
                  void navigator.clipboard.writeText(`${spec.name}\n${timelineText(plan)}`).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  })
                }
              >
                {copied ? '✓ Đã chép' : '📋 Chép dạng chữ'}
              </button>
            </div>
          </div>

          {plan.hunts.length > 0 && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Mã săn trong khung giờ ({plan.hunts.length})</h3>
              <table>
                <tbody>
                  {plan.hunts.map((p) => (
                    <tr key={p.hunt.id} className={p.status === 'HUNT' ? undefined : 'muted'}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {STATUS_META[p.status].icon} {STATUS_META[p.status].label}
                      </td>
                      <td>
                        {p.hunt.name}
                        <div className="small muted">
                          {timelineTime(p.hunt.at, day)} · {TIER_META[p.tier].icon} {p.hunt.valueK ? `${p.hunt.valueK}k` : 'chưa nhập giá trị'} · độ
                          khó {p.difficulty === 'EASY' ? 'dễ' : p.difficulty === 'MEDIUM' ? 'vừa' : 'khó'}
                          {p.estimated ? ' (ước đoán)' : ''} · {p.reason}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {plan && task?.task === 'plan' && <PhoneHandoff plan={plan} spec={spec} base={task.base} />}

      {guard && (
        <div className="card no-print">
          <h3 style={{ marginTop: 0 }}>Giữ ngân sách – so với giỏ hàng hiện tại</h3>
          <p className="small muted">
            Giỏ hàng (tab Tính mã) sau mã: <b>{formatVnd(guard.cartCash)}</b>
            {spec.budget > 0 && ` / ngân sách ${formatVnd(spec.budget)}`}
          </p>
          {guard.issues.length === 0 ? (
            <p className="ok small" style={{ marginBottom: 0 }}>
              ✓ Giỏ hàng khớp kế hoạch{spec.budget > 0 ? ' và trong ngân sách' : ''}.
            </p>
          ) : (
            guard.issues.map((issue, i) => (
              <p key={i} className={`small ${issue.kind === 'OVER_BUDGET' || issue.kind === 'THRESHOLD_TRAP' ? 'bad' : ''}`}>
                {GUARD_ICON[issue.kind]} {issue.text}
              </p>
            ))
          )}
          <p className="small muted" style={{ marginBottom: 0 }}>
            Khi Shoppiii đọc được trang giỏ hàng Shopee (giai đoạn 2), cảnh báo này sẽ hiện ngay trên trang giỏ hàng.
          </p>
        </div>
      )}
    </>
  );
}
