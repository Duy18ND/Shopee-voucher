// Phone clock sync (spec §6 F1, docs/design-sync.md V11). time.akamai.com allows cross-origin reads;
// fallback is the Date header of this app's own host. Never contacts Shopee. No credentials sent.

import { akamaiEstimate, dateHeaderEstimate } from '@/shared/timeSource';
import type { PhoneClock } from './store';

export async function syncPhoneClock(): Promise<PhoneClock> {
  const precise = await akamaiEstimate();
  const syncedAt = Date.now();
  if (precise) return { offsetMs: precise.offsetMs, uncertaintyMs: precise.uncertaintyMs, source: 'akamai', syncedAt };
  const url = new URL('./', location.href);
  url.searchParams.set('t', String(syncedAt)); // bypass HTTP caches: the Date must be fresh
  const date = await dateHeaderEstimate(url.href);
  if (date) return { offsetMs: date.offsetMs, uncertaintyMs: date.uncertaintyMs, source: 'date-header', syncedAt };
  return { offsetMs: 0, uncertaintyMs: 99_999, source: 'local', syncedAt };
}

export function phoneClockHealth(c: PhoneClock | null, now = Date.now()): 'ok' | 'warn' | 'bad' {
  if (!c || c.source === 'local') return 'bad';
  if (c.uncertaintyMs > 100 || now - c.syncedAt > 6 * 3_600_000) return 'warn';
  return 'ok';
}

/** Re-sync when the app comes back to the foreground after this long. */
export const RESYNC_AFTER_MS = 30 * 60_000;
