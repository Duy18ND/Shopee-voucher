// Server clock estimation (SHOPPIII_SPEC.md §6 F1). Pure functions only.

export interface ClockSample {
  /** Local Date.now() when the request was sent. */
  sentAt: number;
  /** Local Date.now() when the response arrived. */
  receivedAt: number;
  /** Server time in epoch ms reported by the response. */
  serverTime: number;
}

export interface ClockEstimate {
  /** Add to Date.now() to get server time. Positive = local clock is behind. */
  offsetMs: number;
  /** Half the best round trip + source resolution. */
  uncertaintyMs: number;
  rttMs: number;
  samples: number;
}

/** NTP-style estimate from the lowest-RTT sample. */
export function estimateOffset(samples: ClockSample[], resolutionMs = 1): ClockEstimate | undefined {
  const valid = samples.filter((s) => s.receivedAt >= s.sentAt && Number.isFinite(s.serverTime));
  if (valid.length === 0) return undefined;
  const best = valid.reduce((a, b) => (b.receivedAt - b.sentAt < a.receivedAt - a.sentAt ? b : a));
  const rtt = best.receivedAt - best.sentAt;
  return {
    offsetMs: Math.round(best.serverTime + rtt / 2 - best.receivedAt),
    uncertaintyMs: Math.ceil(rtt / 2 + resolutionMs),
    rttMs: rtt,
    samples: valid.length,
  };
}

/** time.akamai.com/?ms returns epoch seconds with a fractional part, e.g. "1796739172.162". */
export function parseAkamaiMs(body: string): number | undefined {
  const value = Number.parseFloat(body.trim());
  if (!Number.isFinite(value) || value < 1e9) return undefined;
  return Math.round(value * 1000);
}

/**
 * Offset implied by an HTTP Date header (1 s resolution, truncated): the true server time lies
 * in [date, date + 1000), so use the midpoint and widen the uncertainty accordingly.
 */
export function offsetFromDateHeader(
  dateHeader: string,
  sentAt: number,
  receivedAt: number,
): ClockEstimate | undefined {
  const date = Date.parse(dateHeader);
  if (!Number.isFinite(date)) return undefined;
  const rtt = receivedAt - sentAt;
  return {
    offsetMs: Math.round(date + 500 + rtt / 2 - receivedAt),
    uncertaintyMs: Math.ceil(500 + rtt / 2),
    rttMs: rtt,
    samples: 1,
  };
}

/** Do two estimates agree within their combined uncertainty (+ small slack)? */
export function estimatesAgree(a: ClockEstimate, b: ClockEstimate, slackMs = 200): boolean {
  return Math.abs(a.offsetMs - b.offsetMs) <= a.uncertaintyMs + b.uncertaintyMs + slackMs;
}

const pad = (n: number, width = 2) => String(Math.trunc(n)).padStart(width, '0');

/** Local wall-clock time with milliseconds: "23:59:58.412". */
export function formatClock(epochMs: number): string {
  const d = new Date(epochMs);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** Countdown: "-01:12.345" before T-0, "+00:00.812" after. Hours shown when ≥ 1 h. */
export function formatCountdown(msToGo: number): string {
  const sign = msToGo > 0 ? '-' : '+';
  const abs = Math.abs(msToGo);
  const h = Math.floor(abs / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  const s = Math.floor((abs % 60_000) / 1000);
  const ms = abs % 1000;
  const head = h > 0 ? `${h}:${pad(m)}` : pad(m);
  return `${sign}${head}:${pad(s)}.${pad(ms, 3)}`;
}

/** Human description of an offset: "Máy bạn chậm 1,4 giây". */
export function describeOffset(offsetMs: number): string {
  const abs = Math.abs(offsetMs);
  if (abs < 50) return 'Đồng hồ máy gần như khớp giờ server';
  const value = abs >= 1000 ? `${(Math.round(abs / 100) / 10).toLocaleString('vi-VN')} giây` : `${abs} ms`;
  return offsetMs > 0 ? `Máy bạn chậm ${value}` : `Máy bạn nhanh ${value}`;
}
