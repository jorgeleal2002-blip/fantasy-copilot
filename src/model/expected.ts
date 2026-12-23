import type { PlayerCatalog, SleeperStatLine } from '../api/types';
import type { WeekScore } from './power';
import { scoreProjection, scoringKind } from './projections';

/**
 * What a lineup should have scored from the chances it got.
 *
 * A player's points are his opportunities and then what became of them, and
 * the second half is where most of the luck is: two tosses from the one-yard
 * line are two touchdowns one week and none the next. So every starter's week
 * is priced again from its opportunities alone — carries and targets, inside
 * the twenty and out, air yards, pass attempts — at the rate the whole NFL
 * turned the same ones into catches, yards and touchdowns this season, and
 * paid at this league's scoring.
 *
 * Every rate is fitted from the weeks handed in. There is no constant here and
 * nothing of this app's opinion of a player.
 */
type Line = SleeperStatLine & Record<string, number | undefined>;
type Skill = 'QB' | 'RB' | 'WR' | 'TE';
const SKILL: Skill[] = ['QB', 'RB', 'WR', 'TE'];

/** What two kinds of chance are worth each: y ≈ a·p + b·q. */
interface Pair { a: number; b: number }

/** Least squares through the origin. Where the two cannot be told apart, or
 *  one comes out worth less than nothing, both are worth the plain average. */
function fit(rows: [number, number, number][], flat: (p: number, q: number) => number): Pair & { flat: number | null } {
  let pp = 0, qq = 0, pq = 0, py = 0, qy = 0, y = 0, n = 0;
  for (const [p, q, v] of rows) {
    pp += p * p; qq += q * q; pq += p * q; py += p * v; qy += q * v; y += v; n += flat(p, q);
  }
  const det = pp * qq - pq * pq;
  if (rows.length >= 30 && det > 1e-6 * pp * qq) {
    const a = (qq * py - pq * qy) / det;
    const b = (pp * qy - pq * py) / det;
    if (a >= 0 && b >= 0) return { a, b, flat: null };
  }
  return { a: 0, b: 0, flat: n ? y / n : 0 };
}
const at = (f: Pair & { flat: number | null }, p: number, q: number, n: number) =>
  (f.flat == null ? f.a * p + f.b * q : f.flat * n);

const num = (st: Line, k: string) => (Number.isFinite(st[k]) ? st[k] as number : 0);
const split = (all: number, near: number): [number, number] => {
  const rz = Math.min(Math.max(near, 0), all);
  return [rz, all - rz];
};

/** Everything priced from its own opportunity below; the rest of what a
 *  league pays for (first downs, fumbles, two-point tries) goes by the touch. */
const PRICED = ['rec', 'rec_yd', 'rec_td', 'rush_yd', 'rush_td', 'pass_yd', 'pass_td', 'pass_att', 'rush_att', 'rec_tgt'];

function rates(lines: Line[], paid: string[]) {
  const over = (f: (st: Line) => [number, number, number]) => lines.map(f).filter(([p, q]) => p > 0 || q > 0);
  const sum = (k: string) => lines.reduce((a, st) => a + num(st, k), 0);
  const add = (p: number, q: number) => p + q;
  const touches = lines.reduce((a, st) => a + chances(st), 0);
  return {
    recTd: fit(over(st => [...split(num(st, 'rec_tgt'), num(st, 'rec_rz_tgt')), num(st, 'rec_td')]), add),
    rushTd: fit(over(st => [...split(num(st, 'rush_att'), num(st, 'rush_rz_att')), num(st, 'rush_td')]), add),
    passTd: fit(over(st => [...split(num(st, 'pass_att'), num(st, 'pass_rz_att')), num(st, 'pass_td')]), add),
    // A target and the yards it was thrown. A deep one is caught less and
    // gains more, so both are priced on the two together.
    recYd: fit(over(st => [num(st, 'rec_tgt'), Math.max(0, num(st, 'rec_air_yd')), num(st, 'rec_yd')]), p => p),
    rec: sum('rec_tgt') ? sum('rec') / sum('rec_tgt') : 0,
    rushYd: sum('rush_att') ? sum('rush_yd') / sum('rush_att') : 0,
    passYd: sum('pass_att') ? sum('pass_yd') / sum('pass_att') : 0,
    rest: Object.fromEntries(paid.filter(k => !PRICED.includes(k)).map(k => [k, touches ? sum(k) / touches : 0])),
  };
}
const chances = (st: Line) => num(st, 'pass_att') + num(st, 'rush_att') + num(st, 'rec_tgt');

function price(st: Line, r: ReturnType<typeof rates>): Record<string, number> {
  const [tz, tn] = split(num(st, 'rec_tgt'), num(st, 'rec_rz_tgt'));
  const [cz, cn] = split(num(st, 'rush_att'), num(st, 'rush_rz_att'));
  const [pz, pn] = split(num(st, 'pass_att'), num(st, 'pass_rz_att'));
  const n = chances(st);
  const out: Record<string, number> = {
    rec_tgt: tz + tn, rush_att: cz + cn, pass_att: pz + pn,
    rec: r.rec * (tz + tn),
    rec_yd: at(r.recYd, tz + tn, Math.max(0, num(st, 'rec_air_yd')), tz + tn),
    rec_td: at(r.recTd, tz, tn, tz + tn),
    rush_yd: r.rushYd * (cz + cn),
    rush_td: at(r.rushTd, cz, cn, cz + cn),
    pass_yd: r.passYd * (pz + pn),
    pass_td: at(r.passTd, pz, pn, pz + pn),
  };
  for (const k of Object.keys(r.rest)) out[k] = r.rest[k] * n;
  return out;
}

export interface Expected {
  /** a team's expected points in a week, by `key(rosterId, week)` */
  points: Map<string, number>;
  /** touchdowns its starters scored, and the ones their chances were worth */
  tds: Map<number, { got: number; due: number }>;
}
export const key = (rosterId: number, week: number) => rosterId + ':' + week;

/** Null unless every one of the weeks scored has its stats: a season priced
 *  over some of its weeks would be set against a record made of all of them. */
export function expectedPoints(
  scores: WeekScore[],
  stats: Record<number, Record<string, SleeperStatLine>>,
  players: PlayerCatalog,
  scoring: Record<string, number> | null | undefined,
): Expected | null {
  const weeks = [...new Set(scores.map(s => s.week))];
  if (!weeks.length || weeks.some(w => !stats[w]) || scores.some(s => !s.lineup?.length)) return null;

  const posOf = (id: string) => {
    const p = String(players[id]?.position || '');
    return p === 'FB' ? 'RB' : p;
  };
  const paid = Object.keys(scoring || {}).filter(k => scoring?.[k]);
  const pool: Record<Skill, Line[]> = { QB: [], RB: [], WR: [], TE: [] };
  for (const w of weeks) {
    for (const [id, st] of Object.entries(stats[w])) {
      const pos = posOf(id) as Skill;
      if (pool[pos] && chances(st as Line) > 0) pool[pos].push(st as Line);
    }
  }
  if (SKILL.some(p => !pool[p].length)) return null;
  const r = Object.fromEntries(SKILL.map(p => [p, rates(pool[p], paid)])) as Record<Skill, ReturnType<typeof rates>>;

  /* A kicker and a defence get no chances anybody counts, and from one week to
     the next they are mostly luck: each is worth what the ones started in this
     league have averaged. */
  const other = new Map<string, { n: number; pts: number }>();
  for (const s of scores) {
    for (const { id, pts } of s.lineup || []) {
      const pos = posOf(id);
      if (pool[pos as Skill]) continue;
      const o = other.get(pos) || { n: 0, pts: 0 };
      o.n++; o.pts += pts;
      other.set(pos, o);
    }
  }

  const kind = scoringKind(scoring);
  const points = new Map<string, number>();
  const tds = new Map<number, { got: number; due: number }>();
  for (const s of scores) {
    const td = tds.get(s.rosterId) || { got: 0, due: 0 };
    let sum = 0;
    for (const { id } of s.lineup || []) {
      const pos = posOf(id);
      const rate = r[pos as Skill];
      if (!rate) {
        const o = other.get(pos);
        sum += o ? o.pts / o.n : 0;
        continue;
      }
      const st = stats[s.week][id] as Line | undefined;
      // Started and never played: no chances, and no points either.
      if (!st) continue;
      const x = price(st, rate);
      sum += scoreProjection(x, scoring, kind) ?? 0;
      td.got += num(st, 'rec_td') + num(st, 'rush_td') + num(st, 'pass_td');
      td.due += x.rec_td + x.rush_td + x.pass_td;
    }
    points.set(key(s.rosterId, s.week), sum);
    tds.set(s.rosterId, td);
  }
  return { points, tds };
}
