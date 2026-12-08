import { describe, expect, it } from 'vitest';
import { seasonOutlook, weeksLeft } from '../model/outlook';

describe('seasonOutlook place', () => {
  it('ranks the expected finish: the strong team first, every place used once', () => {
    const teams = [1, 2, 3, 4].map(id => ({ id, wins: 0, losses: 0, ties: 0, pf: 0, strength: 80 + id * 10 }));
    const schedule = [1, 2, 3].map(week => ({ week, pairs: [[1, 2], [3, 4]] as [number, number][] }))
      .concat([4, 5, 6].map(week => ({ week, pairs: [[1, 3], [2, 4]] as [number, number][] })));
    const out = seasonOutlook(teams, schedule, 2);
    expect(out[4].place).toBe(1);
    expect(out[1].place).toBe(4);
    expect(Object.values(out).map(o => o.place).sort()).toEqual([1, 2, 3, 4]);
    expect(out[4].avgPlace).toBeLessThan(out[1].avgPlace);
    // Exactly one top seed per simulated season, and the strongest team most often.
    expect(Object.values(out).reduce((a, o) => a + o.firstPct, 0)).toBeCloseTo(1);
    expect(out[4].firstPct).toBeGreaterThan(out[1].firstPct);
  });
});

describe('weeksLeft', () => {
  const sched = [13, 14].map(week => ({ week, pairs: [[1, 2]] as [number, number][] }));
  it('drops a week already counted into the records', () => {
    // 13 games played from week 1: weeks 1-13 are in the records.
    expect(weeksLeft(sched, 1, 13).map(w => w.week)).toEqual([14]);
    // Week 14 counted too (Tuesday, before Sleeper moves on): nothing left.
    expect(weeksLeft(sched, 1, 14)).toEqual([]);
  });
});
