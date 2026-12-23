import { useCallback, useEffect, useMemo, useState } from 'react';
import { expectedPoints } from '../model/expected';
import { countedScores, fraudReport } from '../model/fraud';
import type { Model } from '../model/types';
import type { App } from '../state/useApp';
import { drawFraud } from '../ui/fraud-poster';
import { PosterPage } from '../ui/PosterPage';
import { Empty, Segmented, type SegOption } from '../ui/primitives';
import { cardNote } from '../ui/styles';
import { useSeasonStats } from '../ui/useSeasonStats';
import { ChipWatch } from './ChipWatch';

const PAGES: SegOption<'season' | 'chip'>[] = [
  { key: 'season', label: 'Season' },
  { key: 'chip', label: 'Winning the chip' },
];

/**
 * The league by how little its records are deserved, as one page to pass
 * around, and beside it the same question asked of the title race.
 */
export function FraudWatch({ app, m }: { app: App; m: Model }) {
  const upTo = Math.max(app.week ?? 1, app.nflWeek ?? 1);
  useEffect(() => { void app.fetchWeekScores(upTo); }, [app.fetchWeekScores, upTo]);
  const playoffStart = Number(m.league.settings?.playoff_week_start) || 15;
  const counted = useMemo(
    () => countedScores(m.leagueRows, app.weekScores, playoffStart),
    [m.leagueRows, app.weekScores, playoffStart],
  );
  const weeks = useMemo(() => [...new Set(counted.map(s => s.week))].sort((a, b) => a - b), [counted]);
  const { stats, done, read } = useSeasonStats(m.league.season, weeks);
  const players = app.data?.players;
  // Not before every stat line is in: a ranking that changes under the reader
  // is one he has already sent to somebody.
  const rep = useMemo(
    () => (done && players
      ? fraudReport(m.leagueRows, app.weekScores, playoffStart,
        expectedPoints(counted, stats, players, m.league.scoring_settings))
      : null),
    [done, stats, players, counted, m.leagueRows, m.league.scoring_settings, app.weekScores, playoffStart],
  );

  const [page, setPage] = useState<'season' | 'chip'>('season');
  const draw = useCallback(
    (c: HTMLCanvasElement) => (rep ? drawFraud(c, rep, m.league.name) : Promise.resolve()),
    [rep, m.league.name],
  );

  if (!rep) {
    if (app.powerState === 'loading') {
      return <div style={{ ...cardNote, padding: '4px 2px' }}>Reading every week of the season…</div>;
    }
    if (app.powerState === 'fail') {
      return <div style={{ ...cardNote, padding: '4px 2px' }}>Sleeper did not return this season&apos;s scores.</div>;
    }
    if (weeks.length > 1 && !done) {
      return (
        <div style={{ ...cardNote, padding: '4px 2px' }}>
          Reading every player’s targets, carries and red-zone chances… week {read} of {weeks.length}
        </div>
      );
    }
    return <Empty title="Too early to call anyone a fraud" body="It takes two finished weeks." />;
  }
  return (
    <div className="fw">
      <Segmented options={PAGES} value={page} onChange={setPage} size="sm" />
      {page === 'chip' ? <ChipWatch app={app} m={m} season={rep} playoffStart={playoffStart} /> : (
        <PosterPage draw={draw} name={'fraud-watch-week-' + rep.lastWeek}
          alt={'Fraud ranking: ' + rep.teams.map(t => t.rank + ' ' + t.name + ' ' + t.luck.toFixed(1)).join(', ')} />
      )}
    </div>
  );
}
