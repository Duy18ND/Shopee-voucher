import { useMemo, useState } from 'react';
import type { Hunt } from '@/core/hunt';
import { MIN_ATTEMPTS, classLabel, statsByClass, summarize, tips } from '@/core/stats';

const STAR = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
const DAY = 86_400_000;
const RANGES = [
  { id: '1', label: '24 giờ qua', days: 1 },
  { id: '7', label: '7 ngày', days: 7 },
  { id: '30', label: '30 ngày', days: 30 },
  { id: 'all', label: 'Tất cả', days: 0 },
] as const;

export function StatsPanel({ hunts }: { hunts: Hunt[] }) {
  const [range, setRange] = useState<(typeof RANGES)[number]['id']>('7');
  const byClass = useMemo(() => statsByClass(hunts), [hunts]);
  const tipList = useMemo(() => tips(hunts), [hunts]);
  const summary = useMemo(() => {
    const days = RANGES.find((r) => r.id === range)!.days;
    const to = Date.now() + 1;
    return summarize(hunts, days ? to - days * DAY : 0, to);
  }, [hunts, range]);

  if (!hunts.some((h) => h.result)) return null;

  return (
    <>
      <h2>Thống kê & độ khó</h2>
      {tipList.map((t) => (
        <div key={t.text} className="notice warn">
          💡 {t.text}
        </div>
      ))}

      <div className="card">
        <div className="row">
          <strong className="grow">Tổng kết</strong>
          <select value={range} onChange={(e) => setRange(e.target.value as typeof range)} style={{ width: 'auto' }}>
            {RANGES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <p className="small">
          {summary.total} lượt săn · ✅ {summary.won} · ❌ {summary.lost} · ⏭ {summary.missed}
          {summary.pending ? ` · chưa ghi ${summary.pending}` : ''}
          {summary.wonFaceValueK > 0 && ` · mã lấy được tổng mệnh giá ${summary.wonFaceValueK}k`}
        </p>
        {summary.bestClasses.length > 0 && (
          <p className="small ok">Hiệu quả: {summary.bestClasses.map((s) => classLabel(s.key)).join(' · ')}</p>
        )}
        {summary.skipNextTime.length > 0 && (
          <p className="small bad">Lần sau nên bỏ: {summary.skipNextTime.map((s) => classLabel(s.key)).join(' · ')}</p>
        )}
        <p className="small muted" style={{ marginBottom: 0 }}>
          Mệnh giá là số in trên mã, không phải số tiền thật sự tiết kiệm (xem tab Tính mã).
        </p>
      </div>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Loại mã</th>
              <th>Độ khó</th>
              <th className="num">Lấy được</th>
            </tr>
          </thead>
          <tbody>
            {byClass.map((s) => (
              <tr key={classLabel(s.key)}>
                <td>{classLabel(s.key)}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{s.stars ? STAR(s.stars) : <span className="muted">chưa đủ dữ liệu</span>}</td>
                <td className="num">
                  {s.won}/{s.won + s.lost}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted" style={{ marginBottom: 0 }}>
          Cần ít nhất {MIN_ATTEMPTS} lượt có kết quả (lấy được/trượt) mỗi loại để chấm độ khó. ★ dễ … ★★★★★ rất khó.
        </p>
      </div>
    </>
  );
}
