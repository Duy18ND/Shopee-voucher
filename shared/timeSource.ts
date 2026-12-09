// Time-source requests shared by the extension (shared/clockSync.ts) and the iPhone PWA (pwa/src/clock.ts).
// No WXT or extension APIs here: plain fetch, no credentials, no user data.

import { estimateOffset, offsetFromDateHeader, parseAkamaiMs, type ClockEstimate, type ClockSample } from '@/core/clock';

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

/** Precise estimate from up to 6 sequential Akamai samples (lowest RTT wins). */
export async function akamaiEstimate(): Promise<ClockEstimate | undefined> {
  const samples: ClockSample[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const s = await sampleAkamai();
    if (s) samples.push(s);
  }
  return estimateOffset(samples, 1);
}

/** Coarse estimate from the Date header of one HEAD request (1 s resolution). */
export async function dateHeaderEstimate(url: string): Promise<ClockEstimate | undefined> {
  const sentAt = Date.now();
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store', credentials: 'omit' });
    const receivedAt = Date.now();
    const date = res.headers.get('date');
    return date ? offsetFromDateHeader(date, sentAt, receivedAt) : undefined;
  } catch {
    return undefined;
  }
}
