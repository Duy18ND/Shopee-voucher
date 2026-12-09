// Hunt statistics, difficulty per voucher class, tips and post-sale summary (SHOPPIII_SPEC.md §6 F11).
// Pure functions only.

import type { Hunt } from './hunt';
import type { Difficulty } from './rating';

export type HuntKind = 'SHOPEE' | 'SHOP' | 'FREESHIP' | 'OTHER';
export type ValueBucket = 'SMALL' | 'MEDIUM' | 'LARGE' | 'UNKNOWN';
export type Slot = '0h' | '9h' | '12h' | '20h' | '21h' | 'OTHER';

export const KIND_LABEL: Record<HuntKind, string> = {
  SHOPEE: 'Mã Shopee',
  SHOP: 'Mã shop',
  FREESHIP: 'Freeship',
  OTHER: 'Khác',
};
export const BUCKET_LABEL: Record<ValueBucket, string> = {
  SMALL: '< 20k',
  MEDIUM: '20–50k',
  LARGE: '≥ 50k',
  UNKNOWN: '? k',
};

/** Minimum finished attempts before a class gets a real difficulty. */
export const MIN_ATTEMPTS = 3;

export function valueBucket(valueK: number | undefined): ValueBucket {
  if (valueK === undefined || !Number.isFinite(valueK) || valueK <= 0) return 'UNKNOWN';
  if (valueK < 20) return 'SMALL';
  if (valueK < 50) return 'MEDIUM';
  return 'LARGE';
}

/** Drop slot from the hunt time (local hour; minutes ignored). */
export function slotOf(at: number): Slot {
  const h = new Date(at).getHours();
  return h === 0 ? '0h' : h === 9 ? '9h' : h === 12 ? '12h' : h === 20 ? '20h' : h === 21 ? '21h' : 'OTHER';
}

export interface ClassKey {
  kind: HuntKind;
  bucket: ValueBucket;
  slot: Slot;
  raceType: Hunt['raceType'];
}

export function classOf(h: Pick<Hunt, 'at' | 'raceType' | 'kind' | 'valueK'>): ClassKey {
  return { kind: h.kind ?? 'OTHER', bucket: valueBucket(h.valueK), slot: slotOf(h.at), raceType: h.raceType };
}

export const classId = (c: ClassKey) => `${c.kind}|${c.bucket}|${c.slot}|${c.raceType}`;

export function classLabel(c: ClassKey): string {
  const slot = c.slot === 'OTHER' ? 'giờ khác' : `khung ${c.slot}`;
  return `${KIND_LABEL[c.kind]} ${BUCKET_LABEL[c.bucket]}, ${slot}, ${c.raceType === 'A' ? '🅰️' : '🅱️'}`;
}

export interface ClassStats {
  key: ClassKey;
  attempts: number;
  won: number;
  lost: number;
  missed: number;
  /** won / (won + lost); missed hunts say nothing about difficulty. */
  successRate?: number;
  avgClickOffsetMs?: number;
  /** ★1 (easy) … ★5 (very hard); undefined until MIN_ATTEMPTS contested attempts. */
  stars?: 1 | 2 | 3 | 4 | 5;
  difficulty: Difficulty;
  /** True when difficulty is a default, not measured. */
  estimated: boolean;
}

export function starsFor(successRate: number): 1 | 2 | 3 | 4 | 5 {
  if (successRate >= 0.9) return 1;
  if (successRate >= 0.7) return 2;
  if (successRate >= 0.4) return 3;
  if (successRate >= 0.15) return 4;
  return 5;
}

export function difficultyFor(stars: number | undefined): Difficulty {
  if (stars === undefined) return 'MEDIUM';
  return stars <= 2 ? 'EASY' : stars === 3 ? 'MEDIUM' : 'HARD';
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : undefined);

export function statsByClass(hunts: Hunt[]): ClassStats[] {
  const groups = new Map<string, { key: ClassKey; hunts: Hunt[] }>();
  for (const h of hunts) {
    if (!h.result) continue;
    const key = classOf(h);
    const id = classId(key);
    const g = groups.get(id) ?? { key, hunts: [] };
    g.hunts.push(h);
    groups.set(id, g);
  }
  return [...groups.values()]
    .map(({ key, hunts: hs }) => {
      const won = hs.filter((h) => h.result === 'WON').length;
      const lost = hs.filter((h) => h.result === 'LOST').length;
      const contested = won + lost;
      const successRate = contested ? won / contested : undefined;
      const stars = successRate !== undefined && contested >= MIN_ATTEMPTS ? starsFor(successRate) : undefined;
      return {
        key,
        attempts: hs.length,
        won,
        lost,
        missed: hs.filter((h) => h.result === 'MISSED').length,
        successRate,
        avgClickOffsetMs: avg(hs.map((h) => h.clickOffsetMs).filter((x): x is number => typeof x === 'number')),
        stars,
        difficulty: difficultyFor(stars),
        estimated: stars === undefined,
      };
    })
    .sort((a, b) => b.attempts - a.attempts);
}

/** Difficulty for a planned hunt, from the history of its class. */
export function difficultyOf(hunt: Pick<Hunt, 'at' | 'raceType' | 'kind' | 'valueK'>, all: Hunt[]): ClassStats | undefined {
  const id = classId(classOf(hunt));
  return statsByClass(all).find((s) => classId(s.key) === id);
}

export type TipKind = 'SLOW_CLICK' | 'EARLY_CLICK' | 'HARD_CLASS' | 'MANY_MISSED' | 'CROWDED';

export interface Tip {
  kind: TipKind;
  text: string;
}

export function tips(hunts: Hunt[]): Tip[] {
  const out: Tip[] = [];
  const offsets = hunts.map((h) => h.clickOffsetMs).filter((x): x is number => typeof x === 'number');
  const mean = avg(offsets);
  if (mean !== undefined && offsets.length >= 3) {
    if (mean > 300) {
      out.push({
        kind: 'SLOW_CLICK',
        text: `Bạn bấm chậm trung bình ${(mean / 1000).toFixed(2).replace('.', ',')} giây sau giờ mở. Hãy bấm theo đồng hồ (bắt đầu ở 0.000) thay vì chờ nhìn nút đổi – thử trang Tập phản xạ.`,
      });
    } else if (mean < -150) {
      out.push({
        kind: 'EARLY_CLICK',
        text: 'Bạn hay bấm SỚM hơn giờ mở – Shopee bỏ qua cú bấm sớm. Bắt đầu bấm ở 0.000, không phải trước đó.',
      });
    }
  }
  for (const s of statsByClass(hunts)) {
    if (s.difficulty === 'HARD' && !s.estimated) {
      out.push({
        kind: 'HARD_CLASS',
        text: `${classLabel(s.key)}: chỉ lấy được ${s.won}/${s.won + s.lost} lần. Cân nhắc mã tương tự ở khung giờ ít người săn hơn (9h, 12h).`,
      });
    }
  }
  const done = hunts.filter((h) => h.result);
  const missed = done.filter((h) => h.result === 'MISSED').length;
  if (done.length >= 4 && missed / done.length >= 0.25) {
    out.push({
      kind: 'MANY_MISSED',
      text: `Bạn bỏ lỡ ${missed}/${done.length} lượt săn. Bật thông báo Windows, để máy không ngủ, và chỉ lên lịch mã thật sự cần.`,
    });
  }
  return out;
}

export interface SaleSummary {
  from: number;
  to: number;
  total: number;
  won: number;
  lost: number;
  missed: number;
  pending: number;
  /** Sum of valueK of won hunts (face value, not true value). */
  wonFaceValueK: number;
  bestClasses: ClassStats[];
  skipNextTime: ClassStats[];
}

export function summarize(hunts: Hunt[], from: number, to: number): SaleSummary {
  const inRange = hunts.filter((h) => h.at >= from && h.at < to);
  const done = inRange.filter((h) => h.result);
  const byClass = statsByClass(done);
  return {
    from,
    to,
    total: inRange.length,
    won: done.filter((h) => h.result === 'WON').length,
    lost: done.filter((h) => h.result === 'LOST').length,
    missed: done.filter((h) => h.result === 'MISSED').length,
    pending: inRange.length - done.length,
    wonFaceValueK: done.filter((h) => h.result === 'WON').reduce((s, h) => s + (h.valueK ?? 0), 0),
    bestClasses: byClass.filter((s) => !s.estimated && (s.successRate ?? 0) >= 0.7),
    skipNextTime: byClass.filter((s) => s.won === 0 && s.lost >= 2),
  };
}
