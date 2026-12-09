// Reflex trainer logic (SHOPPIII_SPEC.md §6 F13). Pure functions only.

export type TrainerMode = 'AUTO' | 'NEEDS_F5';

export interface TrainerAttempt {
  at: number;
  mode: TrainerMode;
  /** Click time minus T-0 (ms). Negative = clicked before the voucher opened. */
  offsetMs: number;
}

export const TRAINER_KEEP = 50;
export const TRAINER_LEAD_MS = 8_000;

/** T-0 for a new round: the first whole second at least `leadMs` after `serverNow`. */
export function nextRoundT0(serverNow: number, leadMs = TRAINER_LEAD_MS): number {
  return Math.ceil((serverNow + leadMs) / 1000) * 1000;
}

export type Verdict = 'EARLY' | 'GREAT' | 'GOOD' | 'SLOW';

/** Early clicks are ignored by Shopee; within 150 ms is great, within 400 ms good. */
export function verdict(offsetMs: number): Verdict {
  if (offsetMs < 0) return 'EARLY';
  if (offsetMs <= 150) return 'GREAT';
  if (offsetMs <= 400) return 'GOOD';
  return 'SLOW';
}

export const VERDICT_TEXT: Record<Verdict, string> = {
  EARLY: '⛔ Bấm SỚM – Shopee chưa mở, cú bấm này không được tính',
  GREAT: '🟢 Rất tốt',
  GOOD: '🟡 Được',
  SLOW: '🔴 Chậm – bấm theo đồng hồ, đừng chờ thấy nút đổi',
};

export function addAttempt(list: TrainerAttempt[], attempt: TrainerAttempt): TrainerAttempt[] {
  return [attempt, ...list].slice(0, TRAINER_KEEP);
}

export interface TrainerSummary {
  count: number;
  /** Average over valid (not early) clicks. */
  avgMs?: number;
  bestMs?: number;
  earlyRate: number;
}

export function summarizeAttempts(list: TrainerAttempt[], last = 10): TrainerSummary {
  const recent = list.slice(0, last);
  const valid = recent.filter((a) => a.offsetMs >= 0).map((a) => a.offsetMs);
  return {
    count: recent.length,
    avgMs: valid.length ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length) : undefined,
    bestMs: valid.length ? Math.min(...valid) : undefined,
    earlyRate: recent.length ? (recent.length - valid.length) / recent.length : 0,
  };
}
