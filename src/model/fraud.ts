import { percentile } from './overall';
import { allPlayRecords, finishedWeeks, type WeekScore } from './power';
import type { LeagueRow } from './types';

/**
 * Who has the record he does not deserve.
 *
 * Everything here is Sleeper's own count, and none of it this app's opinion:
 * no Rating, no market price. The record on one side; on the other what it
 * ought to be, read off three things: the all-play record (every week's score
 * against every team in the league, which takes the schedule out of it), how
 * strong the team is in theory — Sleeper's Max PF, the best lineup of every
 * week — and how steady its scores are from one week to the next. Each is a
 * percentile of the league, so they can be set against each other.
 *
 * The score is 50 for a record that is exactly earned — which is also the
 * league average, always — 100 for the best record on the worst team, and 0
 * for the worst record on the best one.
 */
export const DESERVED_WEIGHTS = { allPlay: 0.5, potential: 0.3, steady: 0.2 };

export interface FraudTeam {
  id: number;
  name: string;
  isMe: boolean;
  avatar: string | null;
  /** 0..100; 50 is a record exactly earned */
  score: number;
  rank: number;
  record: string;
  /** the record the scoring earned: the all-play share over the games played */
  earned: string;
  /** the share of all-play games won, 0..1 */
  allPlay: number;
  /** wins above what the all-play record says, over the games played */
  luck: number;
  pointsFor: number;
  pointsAgainst: number;
  /** null where Sleeper did not send it for the whole league */
  maxPoints: number | null;
  /** how far a normal week lands from the average, in points */
  swing: number;
}

export interface FraudReport {
  teams: FraudTeam[];
  weeks: number;
  lastWeek: number;
  /** false when Max PF was missing and points scored stood in for it */
  hasMax: boolean;
}

/** The standard deviation, and the same as a share of the average: twenty
 *  points either way is a wilder team at 90 a week than at 140. */
function spread(xs: number[]): { sd: number; share: number } {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / xs.length);
  return { sd, share: mean > 0 ? sd / mean : 0 };
}

/** Null until there are two finished weeks: steadiness needs more than one. */
export function fraudReport(rows: LeagueRow[], raw: WeekScore[], playoffStart: number): FraudReport | null {
  // The regular season only: it is what the record is made of.
  const done = finishedWeeks(raw, rows.length);
  const scores = raw.filter(s => done.has(s.week) && s.week < playoffStart);
  const weeks = new Set(scores.map(s => s.week));
  if (weeks.size < 2 || rows.length < 2) return null;

  // All or none: a team measured on another scale than the rest is not ranked.
  const hasMax = rows.every(r => (r.record.maxPoints ?? 0) > 0);
  const all = allPlayRecords(scores);
  const base = rows.map(r => {
    const games = r.record.wins + r.record.losses + r.record.ties;
    const wins = r.record.wins + r.record.ties / 2;
    const allPlay = all.get(r.id)?.pct ?? 0;
    const wk = spread(scores.filter(s => s.rosterId === r.id).map(s => s.points));
    const due = Math.round(allPlay * games);
    return {
      r, allPlay, earned: due + '-' + (games - due),
      won: games ? wins / games : 0,
      luck: wins - allPlay * games,
      // Negated, so that more is better here as in the other two.
      steady: -wk.share,
      swing: wk.sd,
      potential: hasMax ? r.record.maxPoints as number : r.record.pointsFor,
    };
  });
  const col = (f: (b: typeof base[number]) => number) => {
    const xs = base.map(f);
    return (b: typeof base[number]) => percentile(f(b), xs);
  };
  const won = col(b => b.won), play = col(b => b.allPlay), potential = col(b => b.potential), steady = col(b => b.steady);
  const w = DESERVED_WEIGHTS;

  const teams = base.map(b => {
    const deserved = w.allPlay * play(b) + w.potential * potential(b) + w.steady * steady(b);
    return {
      id: b.r.id, name: b.r.name, isMe: b.r.isMe, avatar: b.r.avatar,
      score: 50 + (won(b) - deserved) / 2, rank: 0,
      record: b.r.record.label, earned: b.earned, allPlay: b.allPlay, luck: b.luck,
      pointsFor: b.r.record.pointsFor, pointsAgainst: b.r.record.pointsAgainst,
      maxPoints: hasMax ? b.r.record.maxPoints as number : null, swing: b.swing,
    };
  }).sort((a, b) => b.score - a.score || b.luck - a.luck);
  teams.forEach((t, i) => { t.rank = i + 1; });
  return { teams, weeks: weeks.size, lastWeek: Math.max(...weeks), hasMax };
}
