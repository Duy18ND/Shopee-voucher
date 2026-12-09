import { describe, expect, it } from 'vitest';
import type { Hunt } from '../core/hunt';
import { classOf, difficultyOf, slotOf, starsFor, statsByClass, summarize, tips, valueBucket } from '../core/stats';
import { addAttempt, nextRoundT0, summarizeAttempts, verdict, TRAINER_KEEP } from '../core/trainer';

const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 0, 0).getTime();
let seq = 0;
const hunt = (p: Partial<Hunt>): Hunt => ({
  id: `h${seq++}`,
  name: 'x',
  at: at(10, 0),
  priority: 1,
  raceType: 'A',
  appOnly: false,
  createdAt: 0,
  kind: 'SHOPEE',
  valueK: 100,
  ...p,
});

describe('classes', () => {
  it('buckets values and slots', () => {
    expect([undefined, 0, 15, 20, 49, 50].map(valueBucket)).toEqual(['UNKNOWN', 'UNKNOWN', 'SMALL', 'MEDIUM', 'MEDIUM', 'LARGE']);
    expect([0, 9, 12, 20, 21, 14].map((h) => slotOf(at(10, h)))).toEqual(['0h', '9h', '12h', '20h', '21h', 'OTHER']);
    expect(classOf(hunt({ kind: undefined, valueK: undefined }))).toMatchObject({ kind: 'OTHER', bucket: 'UNKNOWN' });
  });

  it('stars from success rate', () => {
    expect([1, 0.9, 0.7, 0.5, 0.2, 0].map(starsFor)).toEqual([1, 1, 2, 3, 4, 5]);
  });
});

describe('statsByClass', () => {
  const history = [
    ...[0, 1, 2, 3, 4].map((i) => hunt({ at: at(i + 1, 0), result: i === 0 ? 'WON' : 'LOST', clickOffsetMs: 600 })),
    ...[0, 1, 2].map((i) => hunt({ at: at(i + 1, 12), kind: 'FREESHIP', valueK: 15, result: 'WON', clickOffsetMs: 500 })),
    hunt({ at: at(5, 12), kind: 'FREESHIP', valueK: 15, result: 'MISSED' }),
    hunt({ at: at(6, 9), kind: 'SHOP', valueK: 30, result: 'WON' }),
    hunt({ at: at(7, 9) }), // no result yet
  ];
  const stats = statsByClass(history);

  it('groups by class and measures difficulty', () => {
    const hot = stats.find((s) => s.key.kind === 'SHOPEE' && s.key.slot === '0h')!;
    expect(hot).toMatchObject({ attempts: 5, won: 1, lost: 4, stars: 4, difficulty: 'HARD', estimated: false });
    const fs = stats.find((s) => s.key.kind === 'FREESHIP')!;
    expect(fs).toMatchObject({ attempts: 4, won: 3, missed: 1, stars: 1, difficulty: 'EASY' });
    const shop = stats.find((s) => s.key.kind === 'SHOP')!;
    expect(shop).toMatchObject({ stars: undefined, difficulty: 'MEDIUM', estimated: true });
  });

  it('looks up difficulty for a planned hunt', () => {
    expect(difficultyOf({ at: at(12, 0), raceType: 'A', kind: 'SHOPEE', valueK: 80 }, history)?.difficulty).toBe('HARD');
    expect(difficultyOf({ at: at(12, 0), raceType: 'B', kind: 'SHOPEE', valueK: 80 }, history)).toBeUndefined();
  });

  it('gives tips for slow clicks and hard classes', () => {
    const kinds = tips(history).map((t) => t.kind);
    expect(kinds).toContain('SLOW_CLICK');
    expect(kinds).toContain('HARD_CLASS');
    expect(tips([hunt({ result: 'WON', clickOffsetMs: -300 }), hunt({ result: 'LOST', clickOffsetMs: -400 }), hunt({ result: 'LOST', clickOffsetMs: -200 })]).map((t) => t.kind)).toContain('EARLY_CLICK');
  });

  it('summarizes a date range', () => {
    const s = summarize(history, at(2, 0), at(4, 0));
    expect(s).toMatchObject({ total: 4, won: 2, lost: 2, missed: 0, pending: 0, wonFaceValueK: 15 + 15 });
    expect(s.skipNextTime.map((c) => c.key.kind)).toEqual(['SHOPEE']);
    expect(s.bestClasses).toEqual([]); // only 2 freeship attempts in range: not enough to praise
    expect(summarize(history, 0, at(31, 0)).bestClasses.map((c) => c.key.kind)).toEqual(['FREESHIP']);
  });
});

describe('trainer', () => {
  it('starts rounds on a whole second at least 8 s ahead', () => {
    expect(nextRoundT0(10_250)).toBe(19_000);
    expect(nextRoundT0(10_000)).toBe(18_000);
  });
  it('judges clicks', () => {
    expect([-1, 0, 150, 151, 400, 401].map(verdict)).toEqual(['EARLY', 'GREAT', 'GREAT', 'GOOD', 'GOOD', 'SLOW']);
  });
  it('keeps the newest attempts and averages valid ones', () => {
    let list = [] as ReturnType<typeof addAttempt>;
    for (let i = 0; i < TRAINER_KEEP + 5; i++) list = addAttempt(list, { at: i, mode: 'AUTO', offsetMs: i });
    expect(list).toHaveLength(TRAINER_KEEP);
    expect(list[0]!.at).toBe(TRAINER_KEEP + 4);
    const s = summarizeAttempts([
      { at: 3, mode: 'AUTO', offsetMs: -100 },
      { at: 2, mode: 'AUTO', offsetMs: 300 },
      { at: 1, mode: 'NEEDS_F5', offsetMs: 100 },
    ]);
    expect(s).toEqual({ count: 3, avgMs: 200, bestMs: 100, earlyRate: 1 / 3 });
  });
});
