import type { BracketGame, PlayerCatalog } from '../api/types';
import { normalCdf, type FraudReport } from './fraud';

/**
 * Who is the biggest fraud left in the title race.
 *
 * The bracket is worked out twice. Once believing the records and nothing
 * else, which is how a league talks about its favourites; once on how good
 * each team is, from Sleeper's own numbers. The fraud is the team whose chance
 * falls the furthest from the first to the second.
 *
 * Strength is in points a week against the league's average:
 *  - expected points: what the season's targets, carries and red-zone chances
 *    were worth;
 *  - points: what it actually scored;
 *  - Max PF: what its best lineup would have scored;
 *  - this week: Sleeper's projection of the best lineup it can start now, the
 *    only one of the four that knows who is hurt.
 */
export const CHIP_WEIGHTS = { expected: 0.3, points: 0.2, potential: 0.15, now: 0.35 };

export interface ChipTeam {
  id: number;
  name: string;
  isMe: boolean;
  avatar: string | null;
  rank: number;
  record: string;
  /** chance of the title if the records told the truth, and on the team itself */
  says: number;
  real: number;
  /** says − real; positive is a fraud */
  gap: number;
  perWeek: number;
  expectedPerWeek: number | null;
  /** projected for its best lineup this week */
  now: number | null;
  swing: number;
}

export interface ChipGame { round: number; final: boolean; a: number; b: number; aWins: number }

export interface ChipReport {
  /** still alive, biggest fraud first */
  teams: ChipTeam[];
  /** in the bracket and beaten */
  out: string[];
  /** games on the way to the title whose two teams are known */
  games: ChipGame[];
  names: Map<number, string>;
  champion: string | null;
  uses: { expected: boolean; potential: boolean; now: boolean };
}

type Odds = Map<number, number>;
type Beat = (a: number, b: number) => number;

const finalOf = (bracket: BracketGame[]): BracketGame | undefined => {
  const named = bracket.find(g => g.p === 1);
  if (named) return named;
  const last = Math.max(...bracket.map(g => g.r));
  return bracket.find(g => g.r === last);
};

/** The games that lead to the final, and not the ones for third or fifth. */
function road(bracket: BracketGame[]): BracketGame[] {
  const by = new Map(bracket.map(g => [g.m, g]));
  const out = new Map<number, BracketGame>();
  const walk = (g: BracketGame | undefined) => {
    if (!g || out.has(g.m)) return;
    out.set(g.m, g);
    for (const from of [g.t1_from, g.t2_from]) if (from?.w != null) walk(by.get(from.w));
  };
  walk(finalOf(bracket));
  return [...out.values()].sort((a, b) => a.r - b.r || a.m - b.m);
}

/** Every team's chance of the title. Exact, not simulated: two sides of a
 *  bracket never share a team, so their chances simply multiply. */
export function titleOdds(bracket: BracketGame[], beat: Beat): Odds {
  const by = new Map(bracket.map(g => [g.m, g]));
  const seen = new Map<number, Odds>();
  const side = (known: number | null | undefined, from: BracketGame['t1_from']): Odds => {
    if (known != null) return new Map([[known, 1]]);
    const g = from?.w != null ? by.get(from.w) : undefined;
    return g ? winner(g) : new Map();
  };
  const winner = (g: BracketGame): Odds => {
    const kept = seen.get(g.m);
    if (kept) return kept;
    const out: Odds = new Map();
    seen.set(g.m, out);
    if (g.w != null) { out.set(g.w, 1); return out; }
    const a = side(g.t1, g.t1_from), b = side(g.t2, g.t2_from);
    const add = (id: number, p: number) => out.set(id, (out.get(id) || 0) + p);
    // One side empty is a bye.
    if (!a.size || !b.size) { (a.size ? a : b).forEach((p, id) => add(id, p)); return out; }
    a.forEach((pa, ia) => b.forEach((pb, ib) => {
      const w = beat(ia, ib);
      add(ia, pa * pb * w);
      add(ib, pa * pb * (1 - w));
    }));
    return out;
  };
  const last = bracket.length ? finalOf(bracket) : undefined;
  return last ? winner(last) : new Map();
}

/** The z a normal curve has p of its area below. */
function zOf(p: number): number {
  let lo = -4, hi = 4;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (normalCdf(mid) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

const TAKES: Record<string, string[]> = {
  WRRB_FLEX: ['RB', 'WR'], REC_FLEX: ['WR', 'TE'], FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'],
};
const BENCH = new Set(['BN', 'IR', 'TAXI']);

/** The most a roster is projected for: tight slots first, flexes with what is
 *  left. Not the lineup he has set, which may still have last week's injured
 *  man in it days before kickoff. */
export function bestProjected(ids: string[], slots: string[], players: PlayerCatalog, proj: Record<string, number>): number {
  const free = ids.filter(id => proj[id] > 0).sort((a, b) => proj[b] - proj[a]);
  const takes = (s: string) => TAKES[s] || [s];
  let total = 0;
  for (const s of slots.filter(x => !BENCH.has(x)).sort((a, b) => takes(a).length - takes(b).length)) {
    const i = free.findIndex(id => takes(s).includes(players[id]?.position || ''));
    if (i >= 0) total += proj[free.splice(i, 1)[0]];
  }
  return total;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Null while there is no bracket with teams in it. `now` is each roster's
 *  projection for the week, or null when Sleeper's could not be read. */
export function chipReport(season: FraudReport, bracket: BracketGame[], now: Map<number, number> | null): ChipReport | null {
  const path = bracket.length ? road(bracket) : [];
  const entered = new Set(path.flatMap(g => [g.t1, g.t2]).filter((x): x is number => x != null));
  if (entered.size < 2) return null;

  const all = season.teams;
  const by = new Map(all.map(t => [t.id, t]));
  const usesNow = !!now && all.every(t => (now.get(t.id) ?? 0) > 0);
  const reads: [number, (id: number) => number][] = [[CHIP_WEIGHTS.points, id => by.get(id)!.pointsFor / season.weeks]];
  if (season.hasExpected) reads.push([CHIP_WEIGHTS.expected, id => by.get(id)!.expectedPoints! / season.weeks]);
  if (season.hasMax) reads.push([CHIP_WEIGHTS.potential, id => by.get(id)!.maxPoints! / season.weeks]);
  if (usesNow) reads.push([CHIP_WEIGHTS.now, id => now!.get(id)!]);
  const weight = reads.reduce((a, [w]) => a + w, 0);
  const strength = new Map(all.map(t => [t.id, 0]));
  for (const [w, read] of reads) {
    // Each against its own average: Max PF runs higher than points do.
    const par = mean(all.map(t => read(t.id)));
    all.forEach(t => strength.set(t.id, strength.get(t.id)! + (w / weight) * (read(t.id) - par)));
  }

  const typical = Math.max(1, mean(all.map(t => t.swing)));
  // Fourteen weeks say something about how wild a team is, not everything.
  const wild = (id: number) => (by.get(id)!.swing + typical) / 2;
  const really: Beat = (a, b) => (by.has(a) && by.has(b)
    ? normalCdf((strength.get(a)! - strength.get(b)!) / Math.hypot(wild(a), wild(b))) : 0.5);
  // A record as the strength it takes to have it, one win and one loss added
  // so that nobody is unbeatable.
  const form = new Map(all.map(t => {
    const [w, l, d = 0] = t.record.split('-').map(Number);
    return [t.id, zOf((t.wins + 1) / (w + l + d + 2))] as [number, number];
  }));
  const record: Beat = (a, b) => normalCdf((form.get(a) ?? 0) - (form.get(b) ?? 0));

  const says = titleOdds(bracket, record), real = titleOdds(bracket, really);
  const last = finalOf(bracket);
  const names = new Map(all.map(t => [t.id, t.name]));
  const teams = all.filter(t => (real.get(t.id) || 0) > 0).map((t): ChipTeam => ({
    id: t.id, name: t.name, isMe: t.isMe, avatar: t.avatar, rank: 0, record: t.record,
    says: says.get(t.id) || 0, real: real.get(t.id) || 0, gap: (says.get(t.id) || 0) - (real.get(t.id) || 0),
    perWeek: t.pointsFor / season.weeks,
    expectedPerWeek: t.expectedPoints == null ? null : t.expectedPoints / season.weeks,
    now: usesNow ? now!.get(t.id)! : null,
    swing: t.swing,
  })).sort((a, b) => b.gap - a.gap);
  teams.forEach((t, i) => { t.rank = i + 1; });
  return {
    teams,
    out: all.filter(t => entered.has(t.id) && !real.get(t.id)).map(t => t.name),
    games: path.filter(g => g.w == null && g.t1 != null && g.t2 != null)
      .map(g => ({ round: g.r, final: g === last, a: g.t1!, b: g.t2!, aWins: really(g.t1!, g.t2!) })),
    names,
    champion: last?.w != null ? names.get(last.w) ?? null : null,
    uses: { expected: season.hasExpected, potential: season.hasMax, now: usesNow },
  };
}
