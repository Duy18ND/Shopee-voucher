import { useMemo, useState } from 'react';
import { formatClock, formatCountdown } from '@/core/clock';
import {
  LEAD,
  PHASE_LABEL,
  crowdedSlots,
  huntStats,
  isShopeeUrl,
  nextOccurrence,
  phaseOf,
  type Hunt,
  type HuntResult,
  type RaceType,
} from '@/core/hunt';
import { browser } from 'wxt/browser';
import { KIND_LABEL, difficultyOf, type HuntKind } from '@/core/stats';
import { newId, useServerNow, useStorageItem } from '@/shared/hooks';
import { huntsItem, updateHunt } from '@/shared/storage';
import { StatsPanel } from './StatsPanel';

const STAR = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
export const openTrainer = () => void browser.tabs.create({ url: browser.runtime.getURL('/trainer.html') });

const QUICK_SLOTS: [number, number][] = [
  [0, 0],
  [9, 0],
  [12, 0],
  [20, 0],
  [21, 0],
];

const pad = (n: number) => String(n).padStart(2, '0');
const toDateInput = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const toTimeInput = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};
const fromInputs = (date: string, time: string) => new Date(`${date}T${time.length === 5 ? `${time}:00` : time}`).getTime();
const formatWhen = (ms: number) => {
  const d = new Date(ms);
  return `${formatClock(ms).slice(0, 8)} · ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
};
const RESULT_LABEL: Record<HuntResult, string> = { WON: '✅ Lấy được', LOST: '❌ Trượt', MISSED: '⏭ Bỏ lỡ' };

export function HuntsTab() {
  const stored = useStorageItem(huntsItem);
  const hunts = useMemo(() => stored ?? [], [stored]);
  const { now } = useServerNow(250);

  const upcoming = hunts.filter((h) => !h.result && h.at > now - LEAD.resultPrompt).sort((a, b) => a.at - b.at);
  const pending = hunts.filter((h) => !h.result && h.at <= now - LEAD.resultPrompt).sort((a, b) => b.at - a.at);
  const history = hunts
    .filter((h) => h.result)
    .sort((a, b) => b.at - a.at)
    .slice(0, 30);
  const stats = useMemo(() => huntStats(hunts), [hunts]);
  const crowded = crowdedSlots(hunts, now);

  const remove = async (id: string) => {
    if (!confirm('Xóa lượt săn này?')) return;
    await huntsItem.setValue(hunts.filter((h) => h.id !== id));
  };
  const setResult = (id: string, result: HuntResult) => void updateHunt(id, { result, resultAt: Date.now() });

  return (
    <>
      <AddHuntForm hunts={hunts} now={now} />

      {crowded.map((group) => (
        <div key={group[0]!.id} className="notice warn">
          ⚠️ {formatWhen(group[0]!.at)} có {group.length} mã – nên chỉ săn tối đa 2 mã mỗi khung giờ.
        </div>
      ))}

      <h2>Sắp tới ({upcoming.length})</h2>
      {upcoming.length === 0 && <div className="empty">Chưa có lượt săn nào. Thêm mã ở trên.</div>}
      {upcoming.map((h) => (
        <HuntCard key={h.id} hunt={h} now={now} onRemove={remove} onResult={setResult} />
      ))}

      {pending.length > 0 && (
        <>
          <h2>Chưa ghi kết quả ({pending.length})</h2>
          {pending.map((h) => (
            <HuntCard key={h.id} hunt={h} now={now} onRemove={remove} onResult={setResult} />
          ))}
        </>
      )}

      <h2>Lịch sử</h2>
      <div className="card small">
        Đã săn {stats.total} lượt · lấy được {stats.won} · trượt {stats.lost}
        {stats.missed ? ` · bỏ lỡ ${stats.missed}` : ''}
        {stats.avgClickOffsetMs !== undefined &&
          ` · bạn bấm trung bình ${stats.avgClickOffsetMs >= 0 ? 'chậm' : 'sớm'} ${(Math.abs(stats.avgClickOffsetMs) / 1000).toFixed(3)} giây`}
        <div style={{ marginTop: 6 }}>
          <button onClick={openTrainer}>🎯 Tập phản xạ</button>
        </div>
      </div>
      <StatsPanel hunts={hunts} />
      {history.length === 0 ? (
        <div className="empty small">Kết quả các lượt săn sẽ hiện ở đây.</div>
      ) : (
        <table>
          <tbody>
            {history.map((h) => (
              <tr key={h.id}>
                <td>{h.name}</td>
                <td className="muted">{formatWhen(h.at)}</td>
                <td>{RESULT_LABEL[h.result!]}</td>
                <td className="num muted">
                  {typeof h.clickOffsetMs === 'number' ? `${h.clickOffsetMs >= 0 ? '+' : ''}${(h.clickOffsetMs / 1000).toFixed(2)}s` : ''}
                </td>
                <td>
                  <button className="ghost" onClick={() => void remove(h.id)} title="Xóa">
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function HuntCard({
  hunt: h,
  now,
  onRemove,
  onResult,
}: {
  hunt: Hunt;
  now: number;
  onRemove: (id: string) => void;
  onResult: (id: string, r: HuntResult) => void;
}) {
  const ms = h.at - now;
  const phase = phaseOf(ms);
  const soon = ms <= LEAD.notify;
  return (
    <div className={`card${soon ? ' highlight' : ''}`}>
      <div className="row">
        <strong className="grow">{h.name}</strong>
        <button className="ghost" onClick={() => onRemove(h.id)} title="Xóa">
          ✕
        </button>
      </div>
      <div className="row small">
        <span className="mono">{formatWhen(h.at)}</span>
        <span className="countdown">
          {ms > 0 ? 'còn ' : 'đã mở '}
          {(ms > 60_000 ? formatCountdown(ms).slice(0, -4) : formatCountdown(ms)).slice(1)}
        </span>
        {soon && <span className="badge">{PHASE_LABEL[phase]}</span>}
      </div>
      <div className="row small" style={{ marginTop: 4 }}>
        <span className="badge">{h.raceType === 'A' ? '🅰️ Đua lưu mã' : '🅱️ Đua dùng mã'}</span>
        {h.appOnly && <span className="badge">📱 Trên app</span>}
        <span className="badge">Ưu tiên {h.priority}</span>
        {isShopeeUrl(h.url) && (
          <a href={h.url} target="_blank" rel="noreferrer">
            Mở trang mã
          </a>
        )}
      </div>
      {ms <= 0 && (
        <div className="row" style={{ marginTop: 6 }}>
          <button onClick={() => onResult(h.id, 'WON')}>✅ Lấy được</button>
          <button onClick={() => onResult(h.id, 'LOST')}>❌ Trượt</button>
          <button onClick={() => onResult(h.id, 'MISSED')}>⏭ Bỏ lỡ</button>
        </div>
      )}
    </div>
  );
}

function AddHuntForm({ hunts, now }: { hunts: Hunt[]; now: number }) {
  const [initial] = useState(() => nextOccurrence(0, 0, now));
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [date, setDate] = useState(() => toDateInput(initial));
  const [time, setTime] = useState(() => toTimeInput(initial));
  const [priority, setPriority] = useState<1 | 2 | 3>(1);
  const [raceType, setRaceType] = useState<RaceType>('A');
  const [appOnly, setAppOnly] = useState(false);
  const [kind, setKind] = useState<HuntKind>('SHOPEE');
  const [valueK, setValueK] = useState('');
  const [error, setError] = useState('');

  const previewAt = fromInputs(date, time);
  const parsedValueK = Number.parseFloat(valueK) || undefined;
  const preview = Number.isFinite(previewAt) ? difficultyOf({ at: previewAt, raceType, kind, valueK: parsedValueK }, hunts) : undefined;

  const pick = (h: number, m: number) => {
    const at = nextOccurrence(h, m, now);
    setDate(toDateInput(at));
    setTime(toTimeInput(at));
  };

  const submit = async () => {
    const at = fromInputs(date, time);
    if (!name.trim()) return setError('Nhập tên mã (ví dụ: Shopee giảm 100k).');
    if (!Number.isFinite(at)) return setError('Ngày giờ không hợp lệ.');
    if (at <= now) return setError('Giờ săn phải ở tương lai.');
    if (url.trim() && !isShopeeUrl(url.trim())) return setError('Link phải là trang shopee.vn.');
    const hunt: Hunt = {
      id: newId('h'),
      name: name.trim(),
      url: url.trim() || undefined,
      at,
      priority,
      raceType,
      appOnly,
      kind,
      valueK: parsedValueK,
      createdAt: Date.now(),
    };
    await huntsItem.setValue([...hunts, hunt]);
    setName('');
    setUrl('');
    setValueK('');
    setError('');
  };

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Thêm lượt săn</h3>
      <label className="field">
        Tên mã
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Shopee giảm 100k đơn 500k" />
      </label>
      <label className="field" style={{ marginTop: 6 }}>
        Link trang chứa mã (shopee.vn) – Shoppiii sẽ mở trang này trước 60 giây
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://shopee.vn/…" />
      </label>
      <div className="grid2" style={{ marginTop: 6 }}>
        <label className="field">
          Ngày
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          Giờ mở mã
          <input type="time" step={1} value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>
      <div className="chips" style={{ marginTop: 6 }}>
        {QUICK_SLOTS.map(([h, m]) => (
          <button key={h} className="chip" onClick={() => pick(h, m)}>
            {h}:00
          </button>
        ))}
      </div>
      <div className="grid3" style={{ marginTop: 6 }}>
        <label className="field">
          Ưu tiên
          <select value={priority} onChange={(e) => setPriority(Number(e.target.value) as 1 | 2 | 3)}>
            <option value={1}>1 – cao nhất</option>
            <option value={2}>2</option>
            <option value={3}>3</option>
          </select>
        </label>
        <label className="field">
          Loại cuộc đua
          <select value={raceType} onChange={(e) => setRaceType(e.target.value as RaceType)}>
            <option value="A">🅰️ Đua lưu mã</option>
            <option value="B">🅱️ Đua dùng mã</option>
          </select>
        </label>
        <label className="field">
          Nơi săn
          <select value={appOnly ? 'app' : 'web'} onChange={(e) => setAppOnly(e.target.value === 'app')}>
            <option value="web">💻 Web (PC)</option>
            <option value="app">📱 Chỉ trên app</option>
          </select>
        </label>
      </div>
      <div className="grid2" style={{ marginTop: 6 }}>
        <label className="field">
          Loại mã (để thống kê độ khó)
          <select value={kind} onChange={(e) => setKind(e.target.value as HuntKind)}>
            {(Object.keys(KIND_LABEL) as HuntKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Giảm tối đa (nghìn đ)
          <input type="number" min={0} value={valueK} onChange={(e) => setValueK(e.target.value)} placeholder="100" />
        </label>
      </div>
      {preview && (
        <div className={`notice${preview.difficulty === 'HARD' ? ' warn' : ''}`} style={{ marginTop: 6 }}>
          Loại mã này theo lịch sử của bạn:{' '}
          {preview.stars ? (
            <>
              <b>{STAR(preview.stars)}</b> – lấy được {preview.won}/{preview.won + preview.lost} lần
              {preview.difficulty === 'HARD' && '. Khó – cân nhắc khung giờ khác.'}
            </>
          ) : (
            `mới săn ${preview.won + preview.lost} lần, chưa đủ để chấm độ khó.`
          )}
        </div>
      )}
      <p className="muted small">
        🅰️ mã mở lúc giờ G, ai bấm Lưu trước thì có. 🅱️ mã lưu trước được nhưng giới hạn lượt dùng – đua lúc thanh toán.
      </p>
      {error && <div className="notice bad">{error}</div>}
      <button className="primary" onClick={() => void submit()} style={{ marginTop: 4 }}>
        + Thêm vào lịch săn
      </button>
    </div>
  );
}
