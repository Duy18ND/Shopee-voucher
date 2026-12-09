// Hunt schedule and Hunt-mode phases (SHOPPIII_SPEC.md §6 F2, F3). Pure functions only.

export type HuntResult = 'WON' | 'LOST' | 'MISSED';
export type RaceType = 'A' | 'B';

export interface Hunt {
  id: string;
  name: string;
  /** Shopee page holding the voucher (web hunts). */
  url?: string;
  /** Drop time T-0 in epoch ms (server time). */
  at: number;
  priority: 1 | 2 | 3;
  raceType: RaceType;
  /** Voucher only exists in the Shopee app → grab it on the phone; no page is opened. */
  appOnly: boolean;
  createdAt: number;
  /** Voucher class for stats (spec F11). Optional: older hunts have none. */
  kind?: 'SHOPEE' | 'SHOP' | 'FREESHIP' | 'OTHER';
  /** Face value in thousands of đồng (e.g. 100 = giảm 100k; for % vouchers use the cap). */
  valueK?: number;
  result?: HuntResult;
  resultAt?: number;
  /** User's first click relative to T-0 (observed, never simulated). */
  clickOffsetMs?: number;
}

export const LEAD = {
  notify: 5 * 60_000,
  precheck: 2 * 60_000,
  stage: 60_000,
  aim: 30_000,
  final: 3_000,
  live: 30_000,
  /** After T-0 the overlay keeps asking for a result this long. */
  resultPrompt: 5 * 60_000,
} as const;

export type HuntPhase =
  | 'SCHEDULED'
  | 'ARMED'
  | 'PRECHECK'
  | 'STAGING'
  | 'AIMING'
  | 'FINAL'
  | 'LIVE'
  | 'RESULT'
  | 'DONE';

export function phaseOf(msToGo: number): HuntPhase {
  if (msToGo > LEAD.notify) return 'SCHEDULED';
  if (msToGo > LEAD.precheck) return 'ARMED';
  if (msToGo > LEAD.stage) return 'PRECHECK';
  if (msToGo > LEAD.aim) return 'STAGING';
  if (msToGo > LEAD.final) return 'AIMING';
  if (msToGo > 0) return 'FINAL';
  if (msToGo > -LEAD.live) return 'LIVE';
  if (msToGo > -LEAD.resultPrompt) return 'RESULT';
  return 'DONE';
}

export const PHASE_LABEL: Record<HuntPhase, string> = {
  SCHEDULED: 'Đã lên lịch',
  ARMED: 'Chuẩn bị',
  PRECHECK: 'Kiểm tra',
  STAGING: 'Mở trang',
  AIMING: 'Ngắm mục tiêu',
  FINAL: 'Nước rút',
  LIVE: 'ĐÃ MỞ – BẤM!',
  RESULT: 'Ghi kết quả',
  DONE: 'Kết thúc',
};

/**
 * Next occurrence of hh:mm:ss in the user's local time zone, strictly after `now`.
 * `now` should be server time so a fast/slow local clock does not shift the day boundary.
 */
export function nextOccurrence(hour: number, minute: number, now: number, second = 0): number {
  const d = new Date(now);
  d.setHours(hour, minute, second, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

const normHost = (host: string) => host.replace(/^(www|m)\./, '');
const normPath = (path: string) => path.replace(/\/+$/, '') || '/';

/** Is the page the hunt's target page? Host (ignoring www./m.) + path, query ignored. */
export function isTargetPage(pageUrl: string, huntUrl: string | undefined): boolean {
  if (!huntUrl) return false;
  try {
    const a = new URL(pageUrl);
    const b = new URL(huntUrl);
    return normHost(a.host) === normHost(b.host) && normPath(a.pathname) === normPath(b.pathname);
  } catch {
    return false;
  }
}

/** Only Shopee URLs may be opened by the extension. */
export function isShopeeUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return (u.protocol === 'https:' || u.protocol === 'http:') && /(^|\.)shopee\.vn$/.test(u.hostname);
  } catch {
    return false;
  }
}

export interface ActiveHunt {
  hunt: Hunt;
  msToGo: number;
  phase: HuntPhase;
  onTargetPage: boolean;
}

/** The hunt the overlay should show now, if any (T-2 min … T+5 min, no result yet). */
export function pickActiveHunt(hunts: Hunt[], now: number, pageUrl: string): ActiveHunt | undefined {
  const candidates = hunts
    .filter((h) => !h.result)
    .map((h) => ({ hunt: h, msToGo: h.at - now }))
    .filter((c) => c.msToGo <= LEAD.precheck && c.msToGo > -LEAD.resultPrompt)
    .map((c) => ({ ...c, phase: phaseOf(c.msToGo), onTargetPage: isTargetPage(pageUrl, c.hunt.url) }));
  if (candidates.length === 0) return undefined;
  const upcoming = (c: ActiveHunt) => c.msToGo > -LEAD.live;
  candidates.sort((a, b) => {
    if (upcoming(a) !== upcoming(b)) return upcoming(a) ? -1 : 1;
    if (a.onTargetPage !== b.onTargetPage) return a.onTargetPage ? -1 : 1;
    if (a.hunt.priority !== b.hunt.priority) return a.hunt.priority - b.hunt.priority;
    return Math.abs(a.msToGo) - Math.abs(b.msToGo);
  });
  return candidates[0];
}

/** Upcoming hunts grouped by minute where a slot has more than `max` hunts (spec F2). */
export function crowdedSlots(hunts: Hunt[], now: number, max = 2): Hunt[][] {
  const bySlot = new Map<number, Hunt[]>();
  for (const h of hunts) {
    if (h.result || h.at <= now) continue;
    const key = Math.floor(h.at / 60_000);
    bySlot.set(key, [...(bySlot.get(key) ?? []), h]);
  }
  return [...bySlot.values()].filter((g) => g.length > max);
}

export interface HuntStats {
  total: number;
  won: number;
  lost: number;
  missed: number;
  /** Average click offset (ms) over hunts where a click was observed. */
  avgClickOffsetMs?: number;
}

export function huntStats(hunts: Hunt[]): HuntStats {
  const done = hunts.filter((h) => h.result);
  const offsets = done.map((h) => h.clickOffsetMs).filter((x): x is number => typeof x === 'number');
  return {
    total: done.length,
    won: done.filter((h) => h.result === 'WON').length,
    lost: done.filter((h) => h.result === 'LOST').length,
    missed: done.filter((h) => h.result === 'MISSED').length,
    avgClickOffsetMs: offsets.length ? Math.round(offsets.reduce((a, b) => a + b, 0) / offsets.length) : undefined,
  };
}
