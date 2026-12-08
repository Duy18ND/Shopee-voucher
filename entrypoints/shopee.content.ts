// Content script on shopee.vn: shows the Hunt-mode overlay when a hunt is within 2 minutes.
// Observes only. It never clicks, submits, reloads or reads cookies (spec §2).

import { defineContentScript } from 'wxt/utils/define-content-script';
import { pickActiveHunt, type Hunt } from '@/core/hunt';
import {
  clockItem,
  huntsItem,
  overlayPosItem,
  settingsItem,
  updateHunt,
  withDefaults,
  type ClockState,
  type Settings,
} from '@/shared/storage';
import { unlockAudio } from '@/overlay/audio';
import { HuntOverlay } from '@/overlay/overlay';

/** Clicks within this window around T-0 count as the user's attempt. */
const CLICK_WINDOW = { before: 2_000, after: 15_000 };

export default defineContentScript({
  matches: ['*://*.shopee.vn/*'],
  runAt: 'document_idle',
  async main(ctx) {
    let hunts: Hunt[] = await huntsItem.getValue();
    let clock: ClockState | null = await clockItem.getValue();
    let settings: Settings = withDefaults(await settingsItem.getValue());
    const unwatch = [
      huntsItem.watch((v) => (hunts = v ?? [])),
      clockItem.watch((v) => (clock = v)),
      settingsItem.watch((v) => (settings = withDefaults(v))),
    ];

    const serverNow = () => Date.now() + (clock?.offsetMs ?? 0);
    const overlay = new HuntOverlay({
      serverNow,
      clock: () => clock,
      settings: () => settings,
      onResult: (id, result) => void updateHunt(id, { result, resultAt: serverNow() }),
      onMove: (pos) => void overlayPosItem.setValue(pos),
      initialPos: await overlayPosItem.getValue(),
    });
    overlay.mount();

    const refresh = () => overlay.setActive(pickActiveHunt(hunts, serverNow(), location.href));
    refresh();
    ctx.setInterval(refresh, 500);

    // Passive observation of the user's own click, to measure timing vs T-0.
    const onPointerDown = (event: PointerEvent) => {
      if (overlay.contains(event)) return;
      void unlockAudio();
      const active = overlay.current;
      if (!active || typeof active.hunt.clickOffsetMs === 'number') return;
      const offset = serverNow() - active.hunt.at;
      if (offset < -CLICK_WINDOW.before || offset > CLICK_WINDOW.after) return;
      active.hunt.clickOffsetMs = offset;
      void updateHunt(active.hunt.id, { clickOffsetMs: offset });
    };
    document.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });

    ctx.onInvalidated(() => {
      document.removeEventListener('pointerdown', onPointerDown, { capture: true });
      unwatch.forEach((fn) => fn());
      overlay.destroy();
    });
  },
});
