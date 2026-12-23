import { describe, expect, it } from 'vitest';
import type { BracketGame, PlayerCatalog } from '../api/types';
import { bestProjected, chipReport, titleOdds } from '../model/chip';
import type { FraudReport } from '../model/fraud';

/** Six teams: 1 and 2 have the bye. Game 7 is for third, and leads nowhere. */
const six = (over: Record<number, Partial<BracketGame>> = {}): BracketGame[] => ([
  { r: 1, m: 1, t1: 4, t2: 5 }, { r: 1, m: 2, t1: 3, t2: 6 },
  { r: 2, m: 3, t1: 1, t2: null, t2_from: { w: 1 } }, { r: 2, m: 4, t1: 2, t2: null, t2_from: { w: 2 } },
  { r: 3, m: 6, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 }, p: 1 },
  { r: 3, m: 7, t1: null, t2: null, t1_from: { l: 3 }, t2_from: { l: 4 }, p: 3 },
] as BracketGame[]).map(g => ({ ...g, ...over[g.m] }));
const total = (o: Map<number, number>) => [...o.values()].reduce((a, b) => a + b, 0);

describe('titleOdds', () => {
  it('halves with every coin toss, and a bye is one fewer', () => {
    const o = titleOdds(six(), () => 0.5);
    expect(o.get(1)).toBeCloseTo(0.25);
    expect(o.get(5)).toBeCloseTo(0.125);
    expect(total(o)).toBeCloseTo(1);
  });
  it('keeps what is already decided', () => {
    const o = titleOdds(six({ 1: { w: 5, l: 4 }, 3: { t2: 5, w: 5, l: 1 } }), () => 0.5);
    expect(o.get(5)).toBeCloseTo(0.5);
    expect(o.has(1)).toBe(false);
    expect(o.has(4)).toBe(false);
    expect(total(o)).toBeCloseTo(1);
  });
});

const team = (id: number, record: string, ppg: number) => ({
  id, name: 'T' + id, isMe: false, avatar: null, record, wins: Number(record.split('-')[0]),
  pointsFor: ppg * 14, expectedPoints: ppg * 14, maxPoints: ppg * 16, swing: 20,
});
const season = {
  weeks: 14, lastWeek: 14, hasMax: true, hasExpected: true,
  // The best record on the weakest team left, and the reverse.
  teams: [team(1, '12-2', 95), team(2, '9-5', 110), team(3, '8-6', 112), team(4, '7-7', 130), team(5, '7-7', 100), team(6, '6-8', 100)],
} as unknown as FraudReport;

describe('chipReport', () => {
  it('names the record that will not hold up, and who is slept on', () => {
    const rep = chipReport(season, six(), null)!;
    expect(rep.teams[0].id).toBe(1);
    expect(rep.teams[5].id).toBe(4);
    expect(rep.teams.reduce((a, t) => a + t.gap, 0)).toBeCloseTo(0);
    expect(rep.games.map(g => [g.a, g.b])).toEqual([[4, 5], [3, 6]]);
  });
  it('drops the beaten, and a lineup that has fallen apart loses its chance', () => {
    const b = six({ 1: { w: 4, l: 5 }, 2: { w: 3, l: 6 }, 3: { t2: 4 }, 4: { t2: 3 } });
    const well = new Map([1, 2, 3, 4, 5, 6].map(i => [i, 110]));
    const hurt = new Map(well).set(4, 60);
    const at = (now: Map<number, number>) => chipReport(season, b, now)!.teams.find(t => t.id === 4)!.real;
    expect(chipReport(season, b, well)!.out).toEqual(['T5', 'T6']);
    expect(at(hurt)).toBeLessThan(at(well));
  });
  it('has nothing to say before the bracket is drawn, and names the champion after', () => {
    expect(chipReport(season, [], null)).toBeNull();
    expect(chipReport(season, six().map(g => ({ ...g, t1: null, t2: null })), null)).toBeNull();
    expect(chipReport(season, six({ 6: { t1: 1, t2: 2, w: 2, l: 1 } }), null)!.champion).toBe('T2');
  });
});

it('bestProjected fills the tight slots first and leaves the hurt man out', () => {
  const players = { a: { position: 'RB' }, b: { position: 'RB' }, c: { position: 'WR' }, q: { position: 'QB' }, r: { position: 'QB' } } as unknown as PlayerCatalog;
  expect(bestProjected(['a', 'b', 'c', 'q', 'r'], ['FLEX', 'QB', 'RB', 'BN'], players, { a: 10, b: 14, c: 12, q: 0, r: 15 })).toBe(41);
});
