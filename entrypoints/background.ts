// Service worker: alarms, notifications, clock sync, opening the hunt page ONCE at T-60 s.
// It never interacts with Shopee pages (spec §2).

import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { formatClock } from '@/core/clock';
import { LEAD, isShopeeUrl, isTargetPage, type Hunt } from '@/core/hunt';
import { syncClock } from '@/shared/clockSync';
import { clockItem, huntsItem } from '@/shared/storage';

const PREFIX = 'hunt:';

async function reschedule(): Promise<void> {
  const [hunts, clock] = await Promise.all([huntsItem.getValue(), clockItem.getValue()]);
  const offset = clock?.offsetMs ?? 0;
  const all = await browser.alarms.getAll();
  await Promise.all(all.filter((a) => a.name.startsWith(PREFIX)).map((a) => browser.alarms.clear(a.name)));

  const now = Date.now();
  for (const h of hunts) {
    if (h.result) continue;
    const localAt = h.at - offset;
    const notifyAt = localAt - LEAD.notify;
    const stageAt = localAt - LEAD.stage;
    if (notifyAt > now) await browser.alarms.create(`${PREFIX}notify:${h.id}`, { when: notifyAt });
    if (stageAt > now && !h.appOnly && isShopeeUrl(h.url)) {
      await browser.alarms.create(`${PREFIX}stage:${h.id}`, { when: stageAt });
    }
  }
}

async function findHunt(id: string): Promise<Hunt | undefined> {
  return (await huntsItem.getValue()).find((h) => h.id === id);
}

/** Focus an existing tab of the hunt page, or open it once. */
async function openHuntPage(hunt: Hunt): Promise<void> {
  if (hunt.appOnly || !isShopeeUrl(hunt.url)) return;
  const tabs = await browser.tabs.query({ url: '*://*.shopee.vn/*' });
  const existing = tabs.find((t) => t.url && isTargetPage(t.url, hunt.url));
  if (existing?.id !== undefined) {
    await browser.tabs.update(existing.id, { active: true });
    if (existing.windowId !== undefined) await browser.windows.update(existing.windowId, { focused: true });
    return;
  }
  await browser.tabs.create({ url: hunt.url, active: true });
}

async function onAlarm(name: string): Promise<void> {
  if (!name.startsWith(PREFIX)) return;
  const [, kind, id] = name.split(':');
  const hunt = id ? await findHunt(id) : undefined;
  if (!hunt || hunt.result) return;

  if (kind === 'notify') {
    await syncClock().catch(() => undefined);
    await browser.notifications.create(`${PREFIX}${hunt.id}`, {
      type: 'basic',
      iconUrl: browser.runtime.getURL('/icon/128.png'),
      title: `Sắp săn: ${hunt.name}`,
      message: hunt.appOnly
        ? `Mở lúc ${formatClock(hunt.at).slice(0, 8)}. Mã trên app – chuẩn bị điện thoại, nhìn đồng hồ trên PC.`
        : `Mở lúc ${formatClock(hunt.at).slice(0, 8)}. Shoppiii sẽ mở trang mã trước 60 giây.`,
      priority: 2,
      requireInteraction: true,
    });
  } else if (kind === 'stage') {
    await openHuntPage(hunt);
  }
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    void syncClock().finally(reschedule);
  });
  browser.runtime.onStartup.addListener(() => {
    void syncClock().finally(reschedule);
  });
  huntsItem.watch(() => void reschedule());
  clockItem.watch(() => void reschedule());
  browser.alarms.onAlarm.addListener((alarm) => void onAlarm(alarm.name));
  browser.notifications.onClicked.addListener((notificationId) => {
    if (!notificationId.startsWith(PREFIX)) return;
    void findHunt(notificationId.slice(PREFIX.length)).then((h) => h && openHuntPage(h));
    void browser.notifications.clear(notificationId);
  });
});
