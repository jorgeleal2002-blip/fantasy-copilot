import { useEffect, useState } from 'react';
import { getWeekStats } from '../api/sleeper';
import type { SleeperStatLine } from '../api/types';

type Week = Record<string, SleeperStatLine>;
/** Finished weeks do not change, so once a visit is enough. Only the players
 *  with a chance to their name are kept: the rest of the feed is most of it. */
const held = new Map<string, Week>();
const AT_ONCE = 3;

async function one(season: string, wk: number): Promise<Week | null> {
  const k = season + ':' + wk;
  const hit = held.get(k);
  if (hit) return hit;
  for (let go = 0; go < 2; go++) {
    try {
      const raw = await getWeekStats(season, wk);
      const map = Object.fromEntries(Object.entries(raw || {})
        .filter(([, s]) => s && ((s.pass_att || 0) > 0 || (s.rush_att || 0) > 0 || (s.rec_tgt || 0) > 0)));
      if (!Object.keys(map).length) return null;
      held.set(k, map);
      return map;
    } catch { /* once more, then without it */ }
  }
  return null;
}

/** Every player's line for each of these weeks. `done` once all have answered,
 *  with whatever could not be read left out. */
export function useSeasonStats(season: string, weeks: number[]): { stats: Record<number, Week>; done: boolean; read: number } {
  const want = weeks.join(',');
  const [got, setGot] = useState<{ want: string; stats: Record<number, Week>; done: boolean; read: number }>(
    { want: '', stats: {}, done: false, read: 0 });
  useEffect(() => {
    if (!want) return;
    let live = true;
    const left = want.split(',').map(Number);
    const stats: Record<number, Week> = {};
    let read = 0;
    setGot({ want, stats: {}, done: false, read: 0 });
    // A few at a time: each is a large answer, and a phone holds them all.
    const worker = async () => {
      for (let wk = left.shift(); wk != null && live; wk = left.shift()) {
        const map = await one(season, wk);
        if (map) stats[wk] = map;
        read++;
        if (live) setGot({ want, stats, done: false, read });
      }
    };
    void Promise.all(Array.from({ length: AT_ONCE }, worker)).then(() => {
      if (live) setGot({ want, stats, done: true, read });
    });
    return () => { live = false; };
  }, [season, want]);
  return got.want === want ? got : { stats: {}, done: false, read: 0 };
}
