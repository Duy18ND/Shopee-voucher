import { useEffect, useState } from 'react';
import { syncClock } from '@/shared/clockSync';
import { clockItem } from '@/shared/storage';
import { ClockBar } from './ClockBar';
import { HuntsTab } from './HuntsTab';
import { OptimizerTab } from './OptimizerTab';
import { PlanTab } from './PlanTab';
import { PriceTab } from './PriceTab';
import { SettingsTab } from './SettingsTab';

type Tab = 'hunts' | 'optimizer' | 'plan' | 'prices' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'hunts', label: '⏱ Săn mã' },
  { id: 'optimizer', label: '🧮 Tính mã' },
  { id: 'plan', label: '📋 Kế hoạch' },
  { id: 'prices', label: '📈 Giá' },
  { id: 'settings', label: '⚙ Cài đặt' },
];

const RESYNC_AFTER = 30 * 60_000;

export function App() {
  const [tab, setTab] = useState<Tab>('hunts');

  useEffect(() => {
    void clockItem.getValue().then((c) => {
      if (!c || c.source === 'local' || Date.now() - c.syncedAt > RESYNC_AFTER) void syncClock();
    });
  }, []);

  return (
    <>
      <ClockBar />
      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      <main className="page">
        {tab === 'hunts' && <HuntsTab />}
        {tab === 'optimizer' && <OptimizerTab />}
        {tab === 'plan' && <PlanTab />}
        {tab === 'prices' && <PriceTab />}
        {tab === 'settings' && <SettingsTab />}
      </main>
    </>
  );
}
