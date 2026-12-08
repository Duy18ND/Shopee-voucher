import { useState } from 'react';
import { describeOffset, formatClock } from '@/core/clock';
import { clockHealth, syncClock } from '@/shared/clockSync';
import { useServerNow } from '@/shared/hooks';

const ICON = { ok: '🟢', warn: '🟡', bad: '🔴' } as const;

export function ClockBar() {
  const { now, clock } = useServerNow(47);
  const [syncing, setSyncing] = useState(false);
  const health = clockHealth(clock ?? null);

  const sync = async () => {
    setSyncing(true);
    try {
      await syncClock();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <header className="clockbar">
      <div className="small" style={{ color: '#a9bcc6' }}>
        Giờ server Shopee (ước tính)
      </div>
      <div className="time">{formatClock(now)}</div>
      <div className="meta">
        <span>
          {ICON[health]} {clock ? (clock.source === 'local' ? 'Chưa đồng bộ' : describeOffset(clock.offsetMs)) : 'Đang tải…'}
        </span>
        {clock && clock.source !== 'local' && (
          <span>
            ±{clock.uncertaintyMs}ms · ping {clock.rttMs}ms
          </span>
        )}
        {clock?.shopeeCheck === 'disagree' && <span style={{ color: '#ff8a80' }}>Lệch với giờ Shopee!</span>}
        <button onClick={() => void sync()} disabled={syncing}>
          {syncing ? 'Đang đồng bộ…' : 'Đồng bộ lại'}
        </button>
      </div>
      {clock?.error && <div className="meta" style={{ color: '#ffd27a' }}>{clock.error}</div>}
    </header>
  );
}
