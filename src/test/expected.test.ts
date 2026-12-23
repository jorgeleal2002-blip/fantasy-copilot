import { describe, expect, it } from 'vitest';
import type { PlayerCatalog, SleeperStatLine } from '../api/types';
import { expectedPoints, key } from '../model/expected';
import { fraudReport } from '../model/fraud';
import type { WeekScore } from '../model/power';
import type { LeagueRow } from '../model/types';

const scoring = { rec: 1, rec_yd: 0.1, rec_td: 6, rush_yd: 0.1, rush_td: 6, pass_yd: 0.04, pass_td: 4, pass_int: -2 };
const POS = ['QB', 'RB', 'WR', 'TE'] as const;
const players = {
  ...Object.fromEntries(Array.from({ length: 160 }, (_, i) => ['p' + i, { position: POS[i % 4] }])),
  k1: { position: 'K' }, k2: { position: 'K' },
} as unknown as PlayerCatalog;

/** An NFL where a red-zone chance is worth 0.3 of a touchdown and any other
 *  0.02, and every rate is exact, so what comes back can be checked. */
const line = (pos: string, a: number, rz: number): SleeperStatLine => (pos === 'QB'
  ? { pass_att: a, pass_yd: a * 7, pass_td: a * 0.05, pass_int: a * 0.02 }
  : { rush_att: pos === 'RB' ? a : 0, rush_rz_att: pos === 'RB' ? rz : 0, rush_yd: pos === 'RB' ? a * 4 : 0,
    rush_td: pos === 'RB' ? rz * 0.3 + (a - rz) * 0.02 : 0,
    rec_tgt: a, rec_rz_tgt: rz, rec: a * 0.6, rec_yd: a * 8, rec_td: rz * 0.3 + (a - rz) * 0.02 });
const nfl = (w: number) => Object.fromEntries(Array.from({ length: 160 }, (_, i) => {
  const a = 4 + ((i * 7 + w * 3) % 11);
  return ['p' + i, line(POS[i % 4], a, (i + w) % Math.min(5, a))];
})) as Record<string, SleeperStatLine>;

const team = (rosterId: number, week: number, ids: string[], points = 100): WeekScore =>
  ({ rosterId, week, points, matchup: Math.ceil(rosterId / 2), lineup: ids.map(id => ({ id, pts: id[0] === 'k' ? 8 : 10 })) });

describe('expectedPoints', () => {
  it('prices the chances and not what became of them', () => {
    const stats = { 1: nfl(1), 2: nfl(2) };
    // The same six targets, two of them close: one man scored three times.
    const base = { rec_tgt: 6, rec_rz_tgt: 2, rec: 3.6, rec_yd: 48 };
    stats[1].p2 = { ...base, rec_td: 3 };
    stats[1].p6 = { ...base, rec_td: 0 };
    const x = expectedPoints([team(1, 1, ['p2']), team(2, 1, ['p6']), team(1, 2, ['p1']), team(2, 2, ['p5'])],
      stats, players, scoring)!;
    expect(x.points.get(key(1, 1))).toBeCloseTo(x.points.get(key(2, 1))!);
    // 3.6 catches + 48 yards + 0.68 touchdowns, give or take the odd three.
    expect(x.points.get(key(1, 1))!).toBeGreaterThan(11.5);
    expect(x.points.get(key(1, 1))!).toBeLessThan(14);
    const one = x.tds.get(1)!, two = x.tds.get(2)!;
    expect(one.got - two.got).toBeGreaterThan(1.5);
  });
  it('recovers rates that are exact', () => {
    const stats = { 1: nfl(1) };
    const x = expectedPoints([team(1, 1, ['p1', 'p2', 'p3', 'p4'])], stats, players, scoring)!;
    const real = ['p1', 'p2', 'p3', 'p4'].reduce((a, id) => {
      const s = stats[1][id] as Record<string, number>;
      return a + Object.entries(scoring).reduce((b, [k, w]) => b + (s[k] || 0) * w, 0);
    }, 0);
    expect(x.points.get(key(1, 1))!).toBeCloseTo(real, 1);
    const td = x.tds.get(1)!;
    expect(td.got).toBeCloseTo(td.due, 3);
  });
  it('gives a kicker the league average, and a starter who never played nothing', () => {
    const x = expectedPoints([
      { ...team(1, 1, ['k1']), lineup: [{ id: 'k1', pts: 20 }, { id: 'p999', pts: 0 }] },
      { ...team(2, 1, ['k2']), lineup: [{ id: 'k2', pts: 4 }] },
    ], { 1: nfl(1) }, { ...players, p999: { position: 'RB' } } as unknown as PlayerCatalog, scoring)!;
    expect(x.points.get(key(1, 1))).toBeCloseTo(12);
    expect(x.points.get(key(2, 1))).toBeCloseTo(12);
  });
  it('says nothing with a week missing', () => {
    expect(expectedPoints([team(1, 1, ['p1']), team(1, 2, ['p1'])], { 1: nfl(1) }, players, scoring)).toBeNull();
  });
});

describe('the fraud ranking with expected points', () => {
  it('calls the team living off touchdowns luckier than its scores do', () => {
    const rows = [1, 2, 3, 4].map(id => ({
      id, name: 'T' + id, isMe: false, avatar: null,
      record: { wins: 1, losses: 1, ties: 0, label: '1-1', pointsFor: 200, pointsAgainst: 0 },
    })) as unknown as LeagueRow[];
    const scores = [1, 2].flatMap(w => [120, 100, 100, 100].map((p, i) => team(i + 1, w, ['p1'], p)));
    // Team 1 outscored everyone on fewer chances than anyone.
    const exp = { points: new Map(scores.map(s => [key(s.rosterId, s.week), s.rosterId === 1 ? 70 : 100])),
      tds: new Map([[1, { got: 9, due: 4 }]]) };
    const luck = (r: ReturnType<typeof fraudReport>) => r!.teams.find(t => t.id === 1)!;
    const plain = luck(fraudReport(rows, scores, 15)), priced = luck(fraudReport(rows, scores, 15, exp));
    expect(priced.luck).toBeGreaterThan(plain.luck + 0.3);
    expect(priced.tdLuck).toBe(5);
    expect(plain.expectedPoints).toBeNull();
    // The league's expected points add up to its real ones.
    const all = fraudReport(rows, scores, 15, exp)!;
    expect(all.teams.reduce((a, t) => a + t.expectedPoints!, 0)).toBeCloseTo(840);
    // With 1 v 2 and 3 v 4 both weeks, team 2 is who team 1's touchdowns beat.
    const met = fraudReport(rows, scores.map(s => ({ ...s, matchup: s.rosterId < 3 ? 1 : 2 })), 15, exp)!;
    const rivals = (id: number) => met.teams.find(t => t.id === id)!.rivalLuck!;
    expect(rivals(2)).toBeCloseTo(2 * (120 - 70 * (840 / 740)));
    expect(rivals(1)).toBeCloseTo(2 * (100 - 100 * (840 / 740)));
    const alone = fraudReport(rows, scores.map(s => ({ ...s, matchup: undefined })), 15, exp)!;
    expect(alone.teams[0].rivalLuck).toBeNull();
  });
});
