import { describe, expect, it } from 'vitest';
import { fraudReport, normalCdf, winChances } from '../model/fraud';
import type { LeagueRow } from '../model/types';

const row = (id: number, wins: number, losses: number, maxPoints?: number, fit = 0) => ({
  id, name: 'T' + id, isMe: false, avatar: null, fit, now: fit,
  record: { wins, losses, ties: 0, label: wins + '-' + losses, pointsFor: id * 100, pointsAgainst: 0, maxPoints },
}) as unknown as LeagueRow;
/** Teams 1 v 2 and 3 v 4 every week. */
const week = (w: number, pts: number[]) => pts.map((points, i) => ({ rosterId: i + 1, week: w, points, matchup: Math.floor(i / 2) + 1 }));

describe('the odds under it', () => {
  it('knows the normal curve and the coin toss', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 3);
    expect(winChances(2, 0.5)).toEqual([0.25, 0.5, 0.25]);
  });
});

describe('fraudReport', () => {
  // Team 1: best record, worst scores and potential. Team 4 the reverse.
  const rows = [row(1, 3, 0, 300), row(2, 2, 1, 330), row(3, 1, 2, 360), row(4, 0, 3, 420)];
  const scores = [
    ...week(1, [85, 92, 108, 130]), ...week(2, [90, 105, 112, 131]), ...week(3, [60, 96, 110, 130]),
  ];
  const rep = fraudReport(rows, scores, 15)!;

  it('ranks the best record on the worst team first and the reverse last', () => {
    expect(rep.teams.map(t => t.id)).toEqual([1, 2, 3, 4]);
    expect(rep.teams[0].orBetter).toBeLessThan(0.05);
    expect(rep.teams[3].luck).toBeLessThan(-2);
    expect(rep.teams[3].orWorse).toBeLessThan(0.05);
    expect(rep.teams[0].luck).toBeGreaterThan(2);
  });
  it('puts a record that is just what was expected at no luck at all', () => {
    // Four level teams, two weeks, one win each.
    const even = fraudReport([1, 2, 3, 4].map(i => row(i, 1, 1, 200)),
      [...week(1, [100, 90, 100, 90]), ...week(2, [90, 100, 90, 100])], 15)!;
    even.teams.forEach(t => expect(t.luck).toBeCloseTo(0));
  });
  it('counts the close games, and only those', () => {
    // Weeks 1 and 3 were 7 and 36 apart, week 2 was 15.
    expect(rep.teams.find(t => t.id === 1)!.close).toBe('0-1');
    expect(rep.teams.find(t => t.id === 2)!.close).toBe('1-0');
    expect(rep.teams.find(t => t.id === 4)!.close).toBe('0-0');
  });
  it('pays no attention to the ratings of this app', () => {
    const rated = fraudReport(rows.map(r => ({ ...r, fit: 100 - r.id, now: r.id * 9 })), scores, 15)!;
    expect(rated.teams.map(t => t.luck)).toEqual(rep.teams.map(t => t.luck));
  });
  it('leaves out the playoffs and any week still being played', () => {
    const more = [...scores, ...week(4, [0, 90, 90, 90]), ...week(15, [200, 1, 1, 1])];
    expect(fraudReport(rows, more, 15)).toEqual(rep);
  });
  it('does without Max PF when Sleeper leaves it out for a team', () => {
    const some = fraudReport([row(1, 3, 0), ...rows.slice(1)], scores, 15)!;
    expect(some.hasMax).toBe(false);
    expect(some.teams.every(t => t.maxPoints === null)).toBe(true);
    expect(some.teams[0].id).toBe(1);
  });
  it('says nothing after a single week', () => {
    expect(fraudReport(rows, week(1, [1, 2, 3, 4]), 15)).toBeNull();
  });
});
