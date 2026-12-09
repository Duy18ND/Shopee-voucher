// Phone clock sync (spec §6 F1, docs/design-sync.md V11). time.akamai.com allows cross-origin reads;
// fallback is the Date header of this app's own host. Never contacts Shopee. No credentials sent.

import { estimateOffset, offsetFromDateHeader, parseAkamaiMs, type ClockSample } from '@/core/clock';
import type { PhoneClock } from './store';

const TIME_SOURCE = 'https://time.akamai.com/?ms';
const SAMPLES = 6;

async function sampleAkamai(): Promise<ClockSample | undefined> {
  const sentAt = Date.now();
  try {
    const res = await fetch(TIME_SOURCE, { cache: 'no-store', credentials: 'omit' });
    const body = await res.text();
    const receivedAt = Date.now();
    const serverTime = parseAkamaiMs(body);
    return serverTime === undefined ? undefined : { sentAt, receivedAt, serverTime };
  } catch {
    return undefined;
  }
}

async function ownHostDate() {
  const sentAt = Date.now();
  try {
    const url = new URL('./', location.href);
    url.searchParams.set('t', String(sentAt)); // bypass HTTP caches: the Date must be fresh
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store', credentials: 'omit' });
    const receivedAt = Date.now();
    const date = res.headers.get('date');
    return date ? offsetFromDateHeader(date, sentAt, receivedAt) : undefined;
  } catch {
    return undefined;
  }
}

export async function syncPhoneClock(): Promise<PhoneClock> {
  const samples: ClockSample[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const s = await sampleAkamai();
    if (s) samples.push(s);
  }
  const syncedAt = Date.now();
  const precise = estimateOffset(samples, 1);
  if (precise) return { offsetMs: precise.offsetMs, uncertaintyMs: precise.uncertaintyMs, source: 'akamai', syncedAt };
  const date = await ownHostDate();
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
