import { useMemo } from 'react';
import { BAD, GOOD, MID } from '../model/constants';
import { seasonOutlook, teamStrength, type OutlookTeam, type TeamOutlook } from '../model/outlook';
import { leagueProjectionScale, projectedPoints, scoringAverage } from '../model/team-points';
import type { Model } from '../model/types';
import type { App } from '../state/useApp';
import { cardTitle } from '../ui/styles';

/**
 * The rest of the regular season, simulated: every team's weekly strength is
 * its own average leaning on its best lineup's projection while the sample is
 * small, and the pairings still to come are Sleeper's own. Shared by the Team
 * page (your projected finish) and the League page (everybody's odds); the
 * simulation itself keeps its last answers, so the two cost one run.
 */
export function useOutlook(app: App, m: Model) {
  const scale = leagueProjectionScale(m.leagueRows);
  const playoffTeams = Math.min(m.teamCount, Number(m.league.settings?.playoff_teams) || 6);
  const out = useMemo(() => {
    if (!app.schedule.length) return null;
    const avgs = m.leagueRows.map(r => scoringAverage(r.record)).filter((x): x is number => x != null);
    const fallback = avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : 100;
    const teams: OutlookTeam[] = m.leagueRows.map(r => {
      const games = r.record.wins + r.record.losses + r.record.ties;
      return {
        id: r.id, wins: r.record.wins, losses: r.record.losses, ties: r.record.ties, pf: r.record.pointsFor,
        strength: teamStrength(scoringAverage(r.record), projectedPoints(r.proj, scale), games, fallback),
      };
    });
    return seasonOutlook(teams, app.schedule, playoffTeams);
  }, [app.schedule, m.leagueRows, scale, playoffTeams]);
  return { out, playoffTeams };
}

/** Every team's chance of making the playoffs, with the line where the
 *  bracket stops and the top seed's chance beside each. */
export function PlayoffChances({ app, m, out, playoffTeams }: {
  app: App; m: Model; out: Record<number, TeamOutlook>; playoffTeams: number;
}) {
        const rows = m.leagueRows
          .map(r => ({ r, o: out[r.id] }))
          .filter(x => x.o)
          .sort((a, b) => b.o.playoffPct - a.o.playoffPct || b.o.firstPct - a.o.firstPct || a.o.place - b.o.place);
        const pct = (x: number) => (x >= 0.995 ? '>99%' : x > 0 && x < 0.005 ? '<1%' : Math.round(x * 100) + '%');
        return (
          <div className="card po">
            <div className="po-head">
              <div style={cardTitle}>Playoff chances</div>
              <div className="po-sub">{playoffTeams} of {m.teamCount} make it · 2,000 simulated seasons</div>
            </div>
            <div className="po-cols"><span>Team</span><span>Proj</span><span>#1 seed</span><span>Playoffs</span></div>
            {rows.map(({ r, o }, i) => {
              const tone = o.playoffPct >= 0.6 ? GOOD : o.playoffPct >= 0.3 ? MID : BAD;
              return (
                <div key={r.id}>
                  {i === playoffTeams ? <div className="po-line"><span>Playoff line</span></div> : null}
                  <button type="button" className={'po-row' + (r.isMe ? ' is-me' : '')} onClick={() => app.setDetail('team-' + r.id)}>
                    <span className="po-team">
                      {r.avatar ? <img src={r.avatar} alt="" /> : <span className="po-blank" />}
                      <span className="po-name">
                        <b>{r.isMe ? 'You' : r.name}</b>
                        <i>{r.record.label}</i>
                      </span>
                    </span>
                    <span className="po-proj">{Math.round(o.wins)}-{Math.round(o.losses)}</span>
                    <span className="po-first">{pct(o.firstPct)}</span>
                    <span className="po-pct">
                      <b style={{ color: tone }}>{pct(o.playoffPct)}</b>
                      <span className="po-bar"><span style={{ width: Math.round(o.playoffPct * 100) + '%', background: tone }} /></span>
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        );
      }
