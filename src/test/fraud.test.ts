import { describe, expect, it } from 'vitest';
import { fraudReport } from '../model/fraud';
import type { LeagueRow } from '../model/types';

const row = (id: number, wins: number, losses: number, maxPoints: number) => ({
  id, name: 'T' + id, isMe: false, avatar: null,
  // The app's own numbers point the other way: they must not count.
  fit: 100 - maxPoints, now: 100 - maxPoints,
  record: { wins, losses, ties: 0, label: wins + '-' + losses, pointsFor: id * 100, pointsAgainst: 0, maxPoints },
}) as unknown as LeagueRow;
const week = (w: number, pts: number[]) => pts.map((points, i) => ({ rosterId: i + 1, week: w, points }));

describe('fraudReport', () => {
  // Team 1: best record, worst scores, worst roster, wildest. Team 4 the reverse.
  const rows = [row(1, 3, 0, 50), row(2, 2, 1, 60), row(3, 1, 2, 70), row(4, 0, 3, 80)];
  const scores = [
    ...week(1, [40, 95, 108, 130]), ...week(2, [90, 105, 112, 131]), ...week(3, [60, 96, 110, 130]),
  ];

  it('puts the best record on the worst team at 100 and the reverse at 0', () => {
    const rep = fraudReport(rows, scores, 15)!;
    expect(rep.teams.map(t => t.id)).toEqual([1, 2, 3, 4]);
    expect(rep.teams[0].score).toBeCloseTo(100);
    expect(rep.teams[3].score).toBeCloseTo(0);
    expect(rep.teams[0].luck).toBeCloseTo(3);
    expect(rep.hasMax).toBe(true);
    expect(rep.teams[0].earned).toBe('0-3');
  });
  it('always averages 50', () => {
    const rep = fraudReport(rows, scores, 15)!;
    expect(rep.teams.reduce((a, t) => a + t.score, 0) / 4).toBeCloseTo(50);
  });
  it('leaves out the playoffs and any week still being played', () => {
    const more = [...scores, ...week(4, [0, 90, 90, 90]), ...week(15, [200, 1, 1, 1])];
    const rep = fraudReport(rows, more, 15)!;
    expect(rep.weeks).toBe(3);
    expect(rep.lastWeek).toBe(3);
    expect(rep.teams[0].allPlay).toBe(0);
  });
  it('falls back to points scored when Sleeper sends no Max PF for a team', () => {
    const some = rows.map((r, i) => (i ? r : { ...r, record: { ...r.record, maxPoints: undefined } }));
    const rep = fraudReport(some, scores, 15)!;
    expect(rep.hasMax).toBe(false);
    expect(rep.teams.every(t => t.maxPoints === null)).toBe(true);
    expect(rep.teams[0].score).toBeCloseTo(100);
  });
  it('says nothing after a single week', () => {
    expect(fraudReport(rows, week(1, [1, 2, 3, 4]), 15)).toBeNull();
  });
});
