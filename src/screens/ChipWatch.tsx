import { useCallback, useEffect, useMemo, useState } from 'react';
import { getWeekProjections, getWinnersBracket } from '../api/sleeper';
import type { BracketGame } from '../api/types';
import { bestProjected, chipReport } from '../model/chip';
import type { FraudReport } from '../model/fraud';
import { readProjections } from '../model/projections';
import type { Model } from '../model/types';
import type { App } from '../state/useApp';
import { drawChip } from '../ui/chip-poster';
import { PosterPage } from '../ui/PosterPage';
import { Empty } from '../ui/primitives';
import { cardNote } from '../ui/styles';

/** The biggest fraud among the teams still in the title race. */
export function ChipWatch({ app, m, season, playoffStart }: {
  app: App; m: Model; season: FraudReport; playoffStart: number;
}) {
  const week = app.nflWeek ?? app.week ?? 1;
  const { league_id: lid, season: year, scoring_settings: scoring, roster_positions: slots } = m.league;
  const [got, setGot] = useState<{ bracket: BracketGame[]; proj: Record<string, number> } | 'fail' | null>(null);
  const [tries, setTries] = useState(0);
  const started = week >= playoffStart;
  useEffect(() => {
    if (!started) return;
    let live = true;
    setGot(null);
    void Promise.all([
      getWinnersBracket(lid),
      // The page stands without them, and says so on it. Asked for here and not
      // taken from the scoreboard, which may be paged to another week.
      getWeekProjections(year || String(new Date().getFullYear()), week)
        .then(raw => readProjections(raw, scoring)).catch(() => ({})),
    ]).then(([bracket, proj]) => { if (live) setGot({ bracket: bracket || [], proj }); })
      .catch(() => { if (live) setGot('fail'); });
    return () => { live = false; };
  }, [lid, year, week, scoring, started, tries]);

  const data = app.data;
  const rep = useMemo(() => {
    if (!got || got === 'fail' || !data) return null;
    const now = new Map(data.rosters.map(r => {
      const away = new Set([...(r.reserve || []), ...(r.taxi || [])]);
      return [r.roster_id, bestProjected((r.players || []).filter(id => !away.has(id)), slots || [], data.players, got.proj)] as [number, number];
    }));
    return chipReport(season, got.bracket, now);
  }, [got, data, season, slots]);
  const draw = useCallback(
    (c: HTMLCanvasElement) => (rep ? drawChip(c, rep, m.league.name, week) : Promise.resolve()),
    [rep, m.league.name, week],
  );

  if (!started) return <Empty title="The playoffs have not started" body={`This page opens in week ${playoffStart}, once the bracket is set.`} />;
  if (got === 'fail') {
    return (
      <div style={cardNote}>
        Sleeper did not return the bracket.{' '}
        <button type="button" className="btn btn-secondary" onClick={() => setTries(n => n + 1)}>Try again</button>
      </div>
    );
  }
  if (!got) return <div style={cardNote}>Reading the bracket…</div>;
  if (!rep) return <Empty title="No bracket yet" body="Sleeper has not put any teams in it." />;
  if (rep.champion) return <Empty title={rep.champion + ' won the chip'} body="Nobody left to call a fraud." />;
  return (
    <PosterPage draw={draw} name={'chip-frauds-week-' + week}
      alt={'Title race, biggest fraud first: ' + rep.teams.map(t => `${t.rank} ${t.name}, ${Math.round(t.says * 100)}% by record, ${Math.round(t.real * 100)}% really`).join('; ')} />
  );
}
