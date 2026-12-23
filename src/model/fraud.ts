import { finishedWeeks, type WeekScore } from './power';
import type { LeagueRow } from './types';

/**
 * Who has the record he does not deserve.
 *
 * Everything counted here is Sleeper's: weekly scores, records and Max PF, and
 * none of it this app's opinion of a player. Three readings of how often a
 * team should win, each in the same unit, a share of games:
 *
 *  - all-play: how much of the league each of its scores would have beaten
 *    that week, which takes the schedule out of it;
 *  - scoring: the chance its normal week beats the league's, from its average
 *    and its spread, so a team that swings wildly is pulled toward a coin toss
 *    however good its average is;
 *  - potential: the same chance for its Max PF, the best lineup of every week,
 *    which is how good the team is in theory.
 *
 * Blended, times the games played, they are the wins expected. The score is
 * where the real wins fall among all the seasons such a team could have had:
 * 95 is a record luckier than 95 in 100 of them, 50 is exactly what it earned.
 */
export const FRAUD_WEIGHTS = { allPlay: 0.4, scoring: 0.35, potential: 0.25 };
/** A game this close could have gone either way. */
export const CLOSE = 10;

export interface FraudTeam {
  id: number;
  name: string;
  isMe: boolean;
  avatar: string | null;
  /** 0..100: the share of such seasons with a worse record than this one */
  score: number;
  rank: number;
  record: string;
  wins: number;
  expected: number;
  /** wins over expected */
  luck: number;
  /** chance of a record at least this good, and at least this bad */
  orBetter: number;
  orWorse: number;
  /** record in games decided by ten points or fewer; null with no pairings */
  close: string | null;
  pointsFor: number;
  /** null where Sleeper did not send it for the whole league */
  maxPoints: number | null;
  /** how far a normal week lands from the average, in points */
  swing: number;
}

export interface FraudReport {
  teams: FraudTeam[];
  weeks: number;
  lastWeek: number;
  /** false when Max PF was missing, and the other two carried its weight */
  hasMax: boolean;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sdOf = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map(x => (x - m) ** 2)));
};

/** The normal curve's area below z (Abramowitz & Stegun 26.2.17). */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI);
  const tail = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - tail : tail;
}

/** The chance of exactly 0, 1, … n wins in n games at p each. */
export function winChances(n: number, p: number): number[] {
  let at = [1];
  for (let g = 0; g < n; g++) {
    const next = new Array<number>(at.length + 1).fill(0);
    at.forEach((x, k) => { next[k] += x * (1 - p); next[k + 1] += x * p; });
    at = next;
  }
  return at;
}

/** Null until there are two finished weeks: a spread needs more than one. */
export function fraudReport(rows: LeagueRow[], raw: WeekScore[], playoffStart: number): FraudReport | null {
  // The regular season only: it is what the record is made of.
  const done = finishedWeeks(raw, rows.length);
  const scores = raw.filter(s => done.has(s.week) && s.week < playoffStart);
  const weeks = new Set(scores.map(s => s.week));
  if (weeks.size < 2 || rows.length < 2) return null;

  const of = new Map(rows.map(r => [r.id, scores.filter(s => s.rosterId === r.id)]));
  const pointsOf = (id: number) => (of.get(id) || []).map(s => s.points);
  const league = mean(scores.map(s => s.points));
  // What one team's week varies by, not how far the teams are apart.
  const typical = Math.max(1, mean(rows.map(r => sdOf(pointsOf(r.id)))));
  const hasMax = rows.every(r => (r.record.maxPoints ?? 0) > 0);
  const leagueMax = hasMax ? mean(rows.map(r => r.record.maxPoints as number)) / weeks.size : 0;

  const teams = rows.map((r): FraudTeam => {
    const mine = of.get(r.id) || [];
    const pts = pointsOf(r.id);
    const swing = sdOf(pts);

    let beaten = 0, met = 0;
    let cw = 0, cl = 0, paired = false;
    for (const s of mine) {
      for (const o of scores) {
        if (o.week !== s.week || o.rosterId === r.id) continue;
        met++;
        beaten += s.points > o.points ? 1 : s.points === o.points ? 0.5 : 0;
        if (s.matchup != null && o.matchup === s.matchup) {
          paired = true;
          const by = s.points - o.points;
          if (by && Math.abs(by) <= CLOSE) { if (by > 0) cw++; else cl++; }
        }
      }
    }
    const allPlay = met ? beaten / met : 0.5;
    const scoring = normalCdf((mean(pts) - league) / Math.hypot(swing, typical));
    const potential = hasMax
      ? normalCdf(((r.record.maxPoints as number) / weeks.size - leagueMax) / Math.hypot(typical, typical))
      : null;
    const w = FRAUD_WEIGHTS;
    const share = potential == null
      ? (w.allPlay * allPlay + w.scoring * scoring) / (w.allPlay + w.scoring)
      : w.allPlay * allPlay + w.scoring * scoring + w.potential * potential;

    const games = r.record.wins + r.record.losses + r.record.ties;
    const wins = r.record.wins + r.record.ties / 2;
    const at = winChances(games, Math.min(0.98, Math.max(0.02, share)));
    const sum = (keep: (k: number) => boolean) => at.reduce((a, x, k) => a + (keep(k) ? x : 0), 0);
    return {
      id: r.id, name: r.name, isMe: r.isMe, avatar: r.avatar, rank: 0,
      // Half of the seasons exactly this good on each side, so a record that
      // is dead on what was expected comes out in the middle.
      score: 100 * (sum(k => k < wins) + sum(k => k === wins) / 2),
      record: r.record.label, wins,
      expected: share * games, luck: wins - share * games,
      orBetter: sum(k => k >= wins), orWorse: sum(k => k <= wins),
      close: paired ? cw + '-' + cl : null,
      pointsFor: r.record.pointsFor,
      maxPoints: hasMax ? r.record.maxPoints as number : null,
      swing,
    };
  }).sort((a, b) => b.score - a.score || b.luck - a.luck);
  teams.forEach((t, i) => { t.rank = i + 1; });
  return { teams, weeks: weeks.size, lastWeek: Math.max(...weeks), hasMax };
}
