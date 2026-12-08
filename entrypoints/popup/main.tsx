import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import '@/assets/ui.css';
import { formatClock, formatCountdown } from '@/core/clock';
import { useServerNow, useStorageItem } from '@/shared/hooks';
import { huntsItem } from '@/shared/storage';

function Popup() {
  const { now, clock } = useServerNow(47);
  const hunts = useStorageItem(huntsItem) ?? [];
  const [windowId, setWindowId] = useState<number>();
  useEffect(() => {
    void browser.windows.getCurrent().then((w) => setWindowId(w.id));
  }, []);

  const next = hunts
    .filter((h) => !h.result && h.at > now - 30_000)
    .sort((a, b) => a.at - b.at)
    .slice(0, 3);

  const openPanel = () => {
    if (windowId === undefined) return;
    void browser.sidePanel.open({ windowId }).then(() => window.close());
  };

  return (
    <>
      <div className="clockbar">
        <div className="small" style={{ color: '#a9bcc6' }}>
          Giờ server Shopee {clock && clock.source !== 'local' ? `±${clock.uncertaintyMs}ms` : '(chưa đồng bộ)'}
        </div>
        <div className="time">{formatClock(now)}</div>
      </div>
      <div className="page" style={{ paddingBottom: 12 }}>
        {next.length === 0 ? (
          <div className="empty small">Chưa có lượt săn sắp tới.</div>
        ) : (
          next.map((h) => (
            <div key={h.id} className="card">
              <div className="row">
                <strong className="grow">{h.name}</strong>
                {h.appOnly && <span className="badge">📱 App</span>}
              </div>
              <div className="row small">
                <span className="mono">{formatClock(h.at).slice(0, 8)}</span>
                <span className="countdown">{formatCountdown(h.at - now)}</span>
              </div>
            </div>
          ))
        )}
        <button className="primary" style={{ width: '100%' }} onClick={openPanel}>
          Mở bảng điều khiển
        </button>
      </div>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Popup />
  </StrictMode>,
);
