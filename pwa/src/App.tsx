// Shoppiii for iPhone (T31): synced clock, big countdown to the next hunt, hunt list and timeline,
// calendar export, phone optimizer. Data arrives one way from the PC (QR / file / pasted text).
// Like the extension it never acts on Shopee: links only open pages the user then uses by hand (spec §2).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BundleError, decodeBundle, QrCollector, validateBundle, type PhoneBundle, type PhoneHunt } from '@/core/bundle';
import { describeOffset, formatClock, formatCountdown } from '@/core/clock';
import { isShopeeUrl, LEAD, PHASE_LABEL, phaseOf } from '@/core/hunt';
import { buildIcs, bundleEvents } from '@/core/ics';
import { timelineTime } from '@/core/plan';
import { audioReady, beep, unlockAudio } from '@/overlay/audio';
import { phoneClockHealth, RESYNC_AFTER_MS, syncPhoneClock } from './clock';
import { PhoneOptimizer } from './PhoneOptimizer';
import { Scanner } from './Scanner';
import { clearAll, KEYS, resultKey, useStored, type PhoneClock, type PhoneResult, type Results } from './store';

type Tab = 'hunt' | 'calc' | 'import';

/** Server time, re-rendered every `stepMs`. */
function useServerNow(offsetMs: number, stepMs: number): number {
  const [now, setNow] = useState(() => Date.now() + offsetMs);
  useEffect(() => {
    setNow(Date.now() + offsetMs);
    const timer = setInterval(() => setNow(Date.now() + offsetMs), stepMs);
    return () => clearInterval(timer);
  }, [offsetMs, stepMs]);
  return now;
}

function safeBundle(raw: unknown): PhoneBundle | null {
  if (!raw) return null;
  try {
    return validateBundle(raw);
  } catch {
    return null;
  }
}

export function App() {
  const [rawBundle, setRawBundle] = useStored<unknown>(KEYS.bundle, null);
  const bundle = useMemo(() => safeBundle(rawBundle), [rawBundle]);
  const [clock, setClock] = useStored<PhoneClock | null>(KEYS.clock, null);
  const [results, setResults] = useStored<Results>(KEYS.results, {});
  const [tab, setTab] = useState<Tab>(() => (bundle ? 'hunt' : 'import'));
  const [syncing, setSyncing] = useState(false);

  const sync = useCallback(async () => {
    setSyncing(true);
    try {
      setClock(await syncPhoneClock());
    } finally {
      setSyncing(false);
    }
  }, [setClock]);

  // Sync on open and when the app returns to the foreground with a stale clock. Never touches Shopee.
  const clockRef = useRef(clock);
  clockRef.current = clock;
  useEffect(() => {
    const maybeSync = () => {
      const c = clockRef.current;
      if (document.visibilityState === 'visible' && (!c || Date.now() - c.syncedAt > RESYNC_AFTER_MS)) void sync();
    };
    maybeSync();
    document.addEventListener('visibilitychange', maybeSync);
    return () => document.removeEventListener('visibilitychange', maybeSync);
  }, [sync]);

  const offset = clock?.offsetMs ?? 0;
  const hunts = useMemo(() => [...(bundle?.hunts ?? [])].sort((a, b) => a.at - b.at), [bundle]);
  const coarseNow = useServerNow(offset, 1000);
  const next = hunts.find((h) => h.at - coarseNow > -LEAD.live && !results[resultKey(h)]);
  const close = next !== undefined && next.at - coarseNow < 10 * 60_000;
  const now = useServerNow(offset, close ? 41 : 250);

  const setResult = (h: PhoneHunt, r: PhoneResult | undefined) =>
    setResults((all) => {
      const copy = { ...all };
      if (r) copy[resultKey(h)] = r;
      else delete copy[resultKey(h)];
      return copy;
    });

  const receive = (b: PhoneBundle) => {
    setRawBundle(b);
    setTab('hunt');
  };

  const health = phoneClockHealth(clock, Date.now());

  return (
    <div className="app">
      <header className="clockbar">
        <div className="row">
          <div className="time grow" aria-label="Giờ chuẩn">
            {formatClock(now).slice(0, 10)}
          </div>
          <button type="button" onClick={() => void sync()} disabled={syncing}>
            {syncing ? 'Đang đồng bộ…' : '↻ Đồng bộ'}
          </button>
        </div>
        <div className="meta">
          <span className={`dot ${health}`} aria-hidden />
          {clock ? (
            clock.source === 'local' ? (
              <span>Không đồng bộ được – đang dùng đồng hồ máy</span>
            ) : (
              <span>
                {describeOffset(clock.offsetMs)} · sai số ±{clock.uncertaintyMs} ms{clock.source === 'date-header' ? ' (giờ máy chủ web)' : ''}
              </span>
            )
          ) : (
            <span>Chưa đồng bộ giờ</span>
          )}
        </div>
      </header>

      <nav className="tabs" role="tablist">
        {(
          [
            ['hunt', '⏱ Săn'],
            ['calc', '🧮 Tính mã'],
            ['import', '📥 Nhận'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      <main className="page">
        {tab === 'hunt' && <HuntView bundle={bundle} hunts={hunts} next={next} now={now} results={results} setResult={setResult} />}
        {tab === 'calc' && <PhoneOptimizer bundle={bundle} />}
        {tab === 'import' && <ImportView bundle={bundle} onBundle={receive} onClear={() => {
              clearAll();
              location.replace(location.href);
            }} />}
      </main>
    </div>
  );
}

// ---------- hunt view ----------

function HuntView({
  bundle,
  hunts,
  next,
  now,
  results,
  setResult,
}: {
  bundle: PhoneBundle | null;
  hunts: PhoneHunt[];
  next: PhoneHunt | undefined;
  now: number;
  results: Results;
  setResult: (h: PhoneHunt, r: PhoneResult | undefined) => void;
}) {
  const [sound, setSound] = useState(audioReady);
  const wake = useWakeLock();

  // Beeps at T-60 s, T-3/-2/-1 s and T-0 while the app is open (iOS stops them when it is closed).
  const lastBeep = useRef('');
  useEffect(() => {
    if (!next || !sound) return;
    const toGo = next.at - now;
    const mark = toGo <= 0 && toGo > -1000 ? '0' : toGo > 0 && toGo <= 3000 ? String(Math.ceil(toGo / 1000)) : toGo > 59_000 && toGo <= 60_000 ? '60' : '';
    const key = `${next.id}@${next.at}:${mark}`;
    if (!mark || lastBeep.current === key) return;
    lastBeep.current = key;
    if (mark === '0') beep(1320, 450, 0.25);
    else beep(mark === '60' ? 660 : 880, 140);
  }, [next, now, sound]);

  if (!bundle) {
    return (
      <div className="empty">
        Chưa có kế hoạch. Mở tab <b>📥 Nhận</b> để nhận từ máy tính.
      </div>
    );
  }

  const toGo = next ? next.at - now : 0;
  const phase = next ? phaseOf(toGo) : undefined;
  const pending = hunts.filter((h) => h.at <= now && now - h.at < 6 * 3_600_000 && !results[resultKey(h)] && h !== next);

  return (
    <>
      <InstallHint />
      {next ? (
        <div className={`card hero phase-${phase?.toLowerCase()}`} aria-live="off">
          <div className="small muted">
            Mã tiếp theo · {formatClock(next.at).slice(0, 8)}
            {new Date(next.at).toDateString() !== new Date(now).toDateString() ? ` (${new Date(next.at).toLocaleDateString('vi-VN')})` : ''}
          </div>
          <div className="hero-name">{next.name}</div>
          <div className="hero-count mono" data-testid="countdown">
            {/* tenths under an hour; whole seconds above, so the digits fit a phone screen */}
            {formatCountdown(toGo).slice(0, Math.abs(toGo) >= 3_600_000 ? -4 : -2)}
          </div>
          <div className="row">
            <span className="badge phase">{phase && PHASE_LABEL[phase]}</span>
            <span className="badge">{next.appOnly ? '📱 Săn trên app Shopee' : '💻 Săn trên máy tính'}</span>
            {next.priority === 1 && <span className="badge">⭐ Ưu tiên</span>}
          </div>
          <div className="small hint">{phaseHint(toGo, next)}</div>
          <div className="row" style={{ marginTop: 8 }}>
            {!sound && (
              <button
                type="button"
                onClick={async () => {
                  await unlockAudio();
                  setSound(audioReady());
                  beep(880, 80);
                }}
              >
                🔔 Bật âm báo
              </button>
            )}
            {wake.supported && (
              <button type="button" onClick={wake.toggle} aria-pressed={wake.on}>
                {wake.on ? '🔆 Đang giữ sáng' : '🔅 Giữ sáng màn hình'}
              </button>
            )}
            {next.url && isShopeeUrl(next.url) && (
              <a className="button" href={next.url} target="_blank" rel="noopener noreferrer">
                Mở trang mã ↗
              </a>
            )}
          </div>
          {toGo <= 0 && <ResultButtons hunt={next} result={results[resultKey(next)]} setResult={setResult} />}
        </div>
      ) : (
        <div className="card">
          <b>Không còn mã nào sắp tới.</b>
          <div className="small muted">Nhận kế hoạch mới từ máy tính khi bạn lên lịch đợt sale khác.</div>
        </div>
      )}

      {pending.length > 0 && (
        <div className="card">
          <h3>Ghi kết quả</h3>
          {pending.map((h) => (
            <div key={resultKey(h)} className="row">
              <span className="grow">{h.name}</span>
              <ResultButtons hunt={h} result={undefined} setResult={setResult} />
            </div>
          ))}
        </div>
      )}

      <div className="notice small">
        iPhone không cho web app tự kêu khi đã đóng hoặc khoá màn hình. Bấm <b>📅 Thêm vào Lịch</b> để có báo thức trước 5 phút và 1
        phút, rồi mở app này để xem đếm ngược chính xác.
      </div>
      <CalendarButton bundle={bundle} now={now} />

      <h2>
        {bundle.name}
        {bundle.saleAt ? <span className="muted small"> · sale {timelineTime(bundle.saleAt, now)}</span> : null}
      </h2>
      <div className="card">
        <h3>Mã cần săn ({hunts.length})</h3>
        {hunts.length === 0 && <div className="muted small">Kế hoạch không có mã nào cần săn.</div>}
        {hunts.map((h) => {
          const r = results[resultKey(h)];
          const past = h.at <= now;
          return (
            <div key={resultKey(h)} className={`hunt-row${past ? ' past' : ''}${h === next ? ' current' : ''}`}>
              <span className="mono when">{timelineTime(h.at, bundle.saleAt ?? now)}</span>
              <span className="grow">
                {h.name}
                {h.valueK ? <span className="muted small"> · {h.valueK}k</span> : null}
                <span className="muted small"> · {h.appOnly ? '📱 app' : '💻 máy tính'}</span>
              </span>
              {r === 'WON' && <span title="Lưu được">✅</span>}
              {r === 'LOST' && <span title="Trượt">❌</span>}
              {r && (
                <button type="button" className="ghost" aria-label={`Bỏ kết quả ${h.name}`} onClick={() => setResult(h, undefined)}>
                  ↺
                </button>
              )}
            </div>
          );
        })}
      </div>

      {bundle.timeline.length > 0 && (
        <div className="card">
          <h3>Lịch trình</h3>
          {bundle.timeline.map((e, i) => (
            <div key={i} className={`hunt-row${e.at <= now ? ' past' : ''}`}>
              <span className="mono when">{timelineTime(e.at, bundle.saleAt ?? now)}</span>
              <span className="grow">
                {e.kind === 'CHECKOUT' ? '🛒 ' : e.kind === 'PRECHECK' ? '✅ ' : '🎯 '}
                {e.text}
                {e.optional ? <span className="muted small"> (tuỳ chọn)</span> : null}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function phaseHint(toGo: number, h: PhoneHunt): string {
  if (toGo > LEAD.notify) return h.appOnly ? 'Trước giờ 5 phút: mở app Shopee, đăng nhập sẵn.' : 'Máy tính sẽ báo và mở trang mã lúc T-60 giây.';
  if (toGo > LEAD.stage) return h.appOnly ? 'Mở app Shopee, vào sẵn trang có mã.' : 'Ngồi vào máy tính, kiểm tra trang mã.';
  if (toGo > 0) return 'Sẵn sàng – tự bấm "Lưu" ngay khi về 0.';
  return 'Đã đến giờ – bạn tự bấm "Lưu" trong app/trang Shopee.';
}

function ResultButtons({
  hunt,
  result,
  setResult,
}: {
  hunt: PhoneHunt;
  result: PhoneResult | undefined;
  setResult: (h: PhoneHunt, r: PhoneResult | undefined) => void;
}) {
  return (
    <div className="row result-buttons">
      <button type="button" aria-pressed={result === 'WON'} onClick={() => setResult(hunt, 'WON')}>
        ✅ Lưu được
      </button>
      <button type="button" aria-pressed={result === 'LOST'} onClick={() => setResult(hunt, 'LOST')}>
        ❌ Trượt
      </button>
    </div>
  );
}

function CalendarButton({ bundle, now }: { bundle: PhoneBundle; now: number }) {
  // Rebuild once a minute at most: events in the past are dropped.
  const minute = Math.floor(now / 60_000);
  const events = useMemo(() => bundleEvents(bundle, minute * 60_000), [bundle, minute]);
  const url = useMemo(() => {
    if (events.length === 0) return undefined;
    return URL.createObjectURL(new Blob([buildIcs(events, minute * 60_000)], { type: 'text/calendar;charset=utf-8' }));
  }, [events, minute]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  if (!url) return <div className="muted small">Không còn mốc nào sắp tới để thêm vào Lịch.</div>;
  return (
    <a className="button primary block" href={url} download="shoppiii.ics">
      📅 Thêm vào Lịch ({events.length} mốc, có báo thức)
    </a>
  );
}

function InstallHint() {
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return null;
  return (
    <div className="notice small">
      Mẹo: trong Safari bấm <b>Chia sẻ</b> → <b>Thêm vào MH chính</b> để mở Shoppiii như một app, toàn màn hình.
    </div>
  );
}

function useWakeLock() {
  const [on, setOn] = useState(false);
  const sentinel = useRef<WakeLockSentinel | undefined>(undefined);
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  const acquire = useCallback(async () => {
    try {
      sentinel.current = await navigator.wakeLock.request('screen');
      sentinel.current.addEventListener('release', () => {
        if (document.visibilityState === 'visible') setOn(false);
      });
      setOn(true);
    } catch {
      setOn(false);
    }
  }, []);

  // The lock is dropped when the app goes to the background; take it again on return.
  useEffect(() => {
    if (!on) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && sentinel.current?.released !== false) void acquire();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [on, acquire]);

  useEffect(() => () => void sentinel.current?.release().catch(() => undefined), []);

  const toggle = () => {
    if (on) {
      void sentinel.current?.release().catch(() => undefined);
      sentinel.current = undefined;
      setOn(false);
    } else void acquire();
  };
  return { supported, on, toggle };
}

// ---------- import view ----------

async function parseAny(text: string): Promise<PhoneBundle> {
  const trimmed = text.trim();
  if (!trimmed) throw new BundleError('Chưa có nội dung.');
  if (trimmed.startsWith('{')) {
    let raw: unknown;
    try {
      raw = JSON.parse(trimmed);
    } catch {
      throw new BundleError('Tệp không phải JSON hợp lệ.');
    }
    return validateBundle(raw);
  }
  if (trimmed.includes('SHP1:')) {
    const collector = new QrCollector();
    let complete: string | undefined;
    for (const line of trimmed.split(/\s+/)) {
      if (!line) continue;
      complete = collector.add(line).complete ?? complete;
    }
    if (!complete) {
      const p = collector.progress;
      throw new BundleError(`Thiếu mã: mới có ${p.have}/${p.total} phần.`);
    }
    return decodeBundle(complete);
  }
  return decodeBundle(trimmed);
}

function ImportView({ bundle, onBundle, onClear }: { bundle: PhoneBundle | null; onBundle: (b: PhoneBundle) => void; onClear: () => void }) {
  const [scanning, setScanning] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();

  const accept = async (load: () => Promise<PhoneBundle>) => {
    try {
      setError(undefined);
      onBundle(await load());
    } catch (e) {
      setError(e instanceof BundleError ? e.message : 'Không đọc được dữ liệu.');
    }
  };

  return (
    <>
      {bundle && (
        <div className="notice">
          Đang có: <b>{bundle.name}</b> · {bundle.hunts.length} mã săn · nhận lúc {new Date(bundle.createdAt).toLocaleString('vi-VN')}.
          Nhận kế hoạch mới sẽ thay kế hoạch này.
        </div>
      )}
      <div className="card">
        <h3>1. Quét mã QR trên máy tính</h3>
        <div className="small muted">Máy tính: Shoppiii → 📋 Kế hoạch → Gửi sang điện thoại → Tạo mã QR.</div>
        {scanning ? (
          <Scanner
            onEncoded={(encoded) => {
              setScanning(false);
              void accept(() => decodeBundle(encoded));
            }}
            onClose={() => setScanning(false)}
          />
        ) : (
          <button type="button" className="primary block" onClick={() => setScanning(true)}>
            📷 Quét mã QR
          </button>
        )}
      </div>
      <div className="card">
        <h3>2. Hoặc mở tệp .json</h3>
        <div className="small muted">Gửi tệp "File cho điện thoại" qua AirDrop / Zalo / email rồi chọn ở đây.</div>
        <input
          type="file"
          accept=".json,application/json,text/plain"
          aria-label="Chọn tệp kế hoạch"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void accept(async () => parseAny(await file.text()));
          }}
        />
      </div>
      <div className="card">
        <h3>3. Hoặc dán chữ</h3>
        <textarea rows={4} placeholder="Dán nội dung tệp hoặc các dòng SHP1:…" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="button" disabled={!text.trim()} onClick={() => void accept(() => parseAny(text))}>
          Nhận dữ liệu đã dán
        </button>
      </div>
      {error && (
        <div className="notice bad" role="alert">
          {error}
        </div>
      )}
      <div className="small muted">
        Dữ liệu chỉ nằm trên điện thoại này, không gửi đi đâu. Shoppiii không đăng nhập, không đọc tài khoản Shopee và không tự bấm.
      </div>
      {bundle && (
        <button
          type="button"
          className="ghost"
          style={{ marginTop: 12 }}
          onClick={() => {
            if (confirm('Xoá kế hoạch, kết quả và mã đã thêm trên điện thoại này?')) onClear();
          }}
        >
          🗑 Xoá dữ liệu trên máy này
        </button>
      )}
    </>
  );
}
