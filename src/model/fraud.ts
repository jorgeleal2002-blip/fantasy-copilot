import { key, type Expected } from './expected';
import { finishedWeeks, type WeekScore } from './power';
import type { LeagueRow } from './types';

/**
 * Who has the record he does not deserve.
 *
 * Everything counted here is Sleeper's: weekly scores, stat lines, records and
 * Max PF, and none of it this app's opinion of a player. Four readings of how
 * often a team should win, each in the same unit, a share of games:
 *
 *  - expected points: what its starters' chances were worth each week (see
 *    `expectedPoints`), set against every other team's that week. Touchdown
 *    luck and the schedule are both out of it, so it counts for the most;
 *  - all-play: how much of the league each of its scores would have beaten
 *    that week, which takes the schedule out of it;
 *  - scoring: the chance its normal week beats the league's, from its average
 *    and its spread, so a team that swings wildly is pulled toward a coin toss
 *    however good its average is;
 *  - potential: the same chance for its Max PF, the best lineup of every week,
 *    which is how good the team is in theory.
 *
 * Blended, times the games played, they are the wins expected; the ranking is
 * the wins a team has over them. It is given in wins because a score out of a
 * hundred had to be explained every time, and "+2.5 lucky wins" does not.
 */
export const FRAUD_WEIGHTS = { expected: 0.5, allPlay: 0.2, scoring: 0.15, potential: 0.15 };
/** A game this close could have gone either way. */
export const CLOSE = 10;

export interface FraudTeam {
  id: number;
  name: string;
  isMe: boolean;
  avatar: string | null;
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
  /** null without the stat lines to work them out from */
  expectedPoints: number | null;
  /** touchdowns scored over the ones the chances were worth */
  tdLuck: number | null;
  /** points its own opponents scored over what their chances were worth. Not
   *  in the ranking: it says where the luck came from */
  rivalLuck: number | null;
  /** null where Sleeper did not send it for the whole league */
  maxPoints: number | null;
  /** how far a normal week lands from the average, in points */
  swing: number;
}

export interface FraudReport {
  teams: FraudTeam[];
  weeks: number;
  lastWeek: number;
  /** false when one was missing, and the others carried its weight */
  hasMax: boolean;
  hasExpected: boolean;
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

/** The regular season only, and only what is finished: it is what the record
 *  is made of. */
export function countedScores(rows: LeagueRow[], raw: WeekScore[], playoffStart: number): WeekScore[] {
  const done = finishedWeeks(raw, rows.length);
  return raw.filter(s => done.has(s.week) && s.week < playoffStart);
}

/** Null until there are two finished weeks: a spread needs more than one. */
export function fraudReport(rows: LeagueRow[], raw: WeekScore[], playoffStart: number, exp: Expected | null = null): FraudReport | null {
  const scores = countedScores(rows, raw, playoffStart);
  const weeks = new Set(scores.map(s => s.week));
  if (weeks.size < 2 || rows.length < 2) return null;

  const of = new Map(rows.map(r => [r.id, scores.filter(s => s.rosterId === r.id)]));
  const pointsOf = (id: number) => (of.get(id) || []).map(s => s.points);
  const league = mean(scores.map(s => s.points));
  // What one team's week varies by, not how far the teams are apart.
  const typical = Math.max(1, mean(rows.map(r => sdOf(pointsOf(r.id)))));
  const hasMax = rows.every(r => (r.record.maxPoints ?? 0) > 0);
  const leagueMax = hasMax ? mean(rows.map(r => r.record.maxPoints as number)) / weeks.size : 0;

  /* The rates are the whole NFL's and these are the players worth starting, so
     lineups beat them by a little across the board. Scaled so the league's
     expected points add up to its real ones, what is left is each team's own. */
  const xOf = (s: WeekScore) => exp?.points.get(key(s.rosterId, s.week)) ?? 0;
  const xTotal = scores.reduce((a, s) => a + xOf(s), 0);
  const scale = xTotal > 0 ? scores.reduce((a, s) => a + s.points, 0) / xTotal : 0;
  const hasExpected = scale > 0;
  // How far a real week lands from what was expected of it.
  const miss = Math.max(1, Math.sqrt(mean(scores.map(s => (s.points - xOf(s) * scale) ** 2))));

  const teams = rows.map((r): FraudTeam => {
    const mine = of.get(r.id) || [];
    const pts = pointsOf(r.id);
    const swing = sdOf(pts);

    let beaten = 0, met = 0, due = 0;
    let cw = 0, cl = 0, paired = false, over = 0;
    for (const s of mine) {
      for (const o of scores) {
        if (o.week !== s.week || o.rosterId === r.id) continue;
        met++;
        due += normalCdf(((xOf(s) - xOf(o)) * scale) / Math.hypot(miss, miss));
        beaten += s.points > o.points ? 1 : s.points === o.points ? 0.5 : 0;
        if (s.matchup != null && o.matchup === s.matchup) {
          paired = true;
          over += o.points - xOf(o) * scale;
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
    const parts: [number, number][] = [[w.allPlay, allPlay], [w.scoring, scoring]];
    if (hasExpected && met) parts.push([w.expected, due / met]);
    if (potential != null) parts.push([w.potential, potential]);
    const share = parts.reduce((a, [k, x]) => a + k * x, 0) / parts.reduce((a, [k]) => a + k, 0);
    const td = exp?.tds.get(r.id);

    const games = r.record.wins + r.record.losses + r.record.ties;
    const wins = r.record.wins + r.record.ties / 2;
    const at = winChances(games, Math.min(0.98, Math.max(0.02, share)));
    const sum = (keep: (k: number) => boolean) => at.reduce((a, x, k) => a + (keep(k) ? x : 0), 0);
    return {
      id: r.id, name: r.name, isMe: r.isMe, avatar: r.avatar, rank: 0,
      record: r.record.label, wins,
      expected: share * games, luck: wins - share * games,
      orBetter: sum(k => k >= wins), orWorse: sum(k => k <= wins),
      close: paired ? cw + '-' + cl : null,
      pointsFor: r.record.pointsFor,
      expectedPoints: hasExpected ? mine.reduce((a, s) => a + xOf(s) * scale, 0) : null,
      rivalLuck: hasExpected && paired ? over : null,
      tdLuck: hasExpected && td ? td.got - td.due : null,
      maxPoints: hasMax ? r.record.maxPoints as number : null,
      swing,
    };
  }).sort((a, b) => b.luck - a.luck);
  teams.forEach((t, i) => { t.rank = i + 1; });
  return { teams, weeks: weeks.size, lastWeek: Math.max(...weeks), hasMax, hasExpected };
}
