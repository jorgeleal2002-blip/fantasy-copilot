import { useEffect, useMemo, type CSSProperties } from 'react';
import { Nick } from '../ui/Nick';
import { ACCENT, BAD, GOOD, MID, PEAK, POS, POS_COLOR } from '../model/constants';
import { overallRatings } from '../model/overall';
import { seasonOutlook, teamStrength, type OutlookTeam } from '../model/outlook';
import { gameLine } from '../model/game-clock';
import { ageCurve, grade, num } from '../model/math';
import type { Model, RosterPlayer } from '../model/types';
import type { App, TeamView } from '../state/useApp';
import { ord, pct } from '../ui/format';
import { Meter, SERIES, markFor } from '../ui/charts';
import { Card, CardHead, DividedRow, Screen, Segmented, type SegOption, Face } from '../ui/primitives';
import { capsule, cardNote, cardTitle, dim, ellipsis, heroCard, kicker, placeColor, placeMark } from '../ui/styles';
import {
  leagueProjectionScale, leagueScoringAverage, projectLineup, projectedPoints, scoringAverage,
} from '../model/team-points';

const POS_FILTERS: SegOption<'ALL' | 'QB' | 'RB' | 'WR' | 'TE'>[] =
  [{ key: 'ALL', label: 'All' }, ...POS.map(p => ({ key: p, label: p }))];

export function TeamTab({ app, m }: { app: App; m: Model }) {
  const views: SegOption<TeamView>[] = [
    { key: 'resumen', label: 'Summary' },
    { key: 'lineup', label: 'Lineup' },
    { key: 'roster', label: 'Roster' },
    ...(m.isDynasty ? [{ key: 'activos' as TeamView, label: 'Assets' }] : []),
  ];
  const view = m.isDynasty || app.teamView !== 'activos' ? app.teamView : 'resumen';

  return (
    <Screen>
      <Segmented options={views} value={view} onChange={app.setTeamView} size="sm" />
      {view === 'resumen' && <Summary app={app} m={m} />}
      {view === 'lineup' && <Lineup app={app} m={m} />}
      {view === 'roster' && <Roster app={app} m={m} />}
      {view === 'activos' && <Assets app={app} m={m} />}
    </Screen>
  );
}

/* ── Summary ─────────────────────────────────────────────────────────────── */

function Summary({ app, m }: { app: App; m: Model }) {
  const me = m.leagueRows.find(x => x.isMe);

  /* Only when something is wrong with it. The working case used to announce
     itself — two lines naming the four seasons and the four metrics, at the top
     of the screen, every time — and a feed behaving exactly as intended is not
     news. Failing and still loading are, because both mean the numbers below
     are not the ones the screen is for. */
  const usageBadge = app.usageState === 'loading'
    ? 'Loading this season and the three before it…'
    : app.usageState === 'fail' ? 'No real usage: floor and explosiveness fall back to the model' : '';
  const usageColor = app.usageState === 'fail' ? BAD : MID;

  const drafted = m.draft?.status === 'complete' || m.picks.length >= m.rounds * m.teamCount;
  useEffect(() => { void app.fetchSchedule(); }, [app.fetchSchedule, app.nflWeek, m.league.league_id]);
  const weakest = (() => {
    if (!m.leagueHasRosters || !m.myPlayers.length || !me) return { value: '—', sub: 'draft not started' };
    // A position you cannot field at all beats any ranking. Every team with an
    // empty slot ties on strength there, so the ranking scattered them and
    // named a different position weakest while the lineup sat with nobody
    // eligible at this one.
    const hole = POS.find(p => (m.slots[p] || 0) > 0 && !(m.have[p] || 0));
    if (hole) return { value: hole, sub: 'nobody on the roster' };
    const p = POS.slice().sort((a, b) => m.posRankOf(me.id, b) - m.posRankOf(me.id, a))[0];
    return { value: p + ' ' + ord(m.posRankOf(me.id, p)), sub: 'of ' + m.teamCount + ' teams' };
  })();

  /* Once the draft is done the questions change. "Next pick" is a dash and a
   * note saying so, while the two numbers a team actually wants — what it has
   * averaged, and what its lineup is worth on Sunday — were nowhere. */
  const meRow = m.leagueRows.find(r => r.isMe);
  const avg = meRow ? scoringAverage(meRow.record) : null;
  const lgAvg = leagueScoringAverage(m.leagueRows);
  const proj = projectLineup(m.optimal);
  /* Half-PPR lineup points are not this league's points — the projection is
   * put on the same footing as the average beside it, or withheld. */
  const scale = leagueProjectionScale(m.leagueRows);
  const projPts = projectedPoints(proj, scale);

  /* The rest of the season, simulated: every team's weekly strength is its
     own average leaning on its best lineup's projection while the sample is
     small, and the pairings still to come are Sleeper's own. */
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
  const mine = out && meRow ? out[meRow.id] : null;

  /* The three places a manager asks about: how good the lineup is against
     everyone else's, where the table has him now, and where the rest of the
     season, simulated, should leave him. The colour says how good the place
     is — see `placeColor`. */
  const games = meRow ? meRow.record.wins + meRow.record.losses + meRow.record.ties : 0;
  const table = m.leagueRows.slice().sort((x, y) =>
    (y.record.wins + y.record.ties / 2) - (x.record.wins + x.record.ties / 2) || y.record.pointsFor - x.record.pointsFor);
  /* Overall: the lineup's Rating, the roster's market value, the points
     scored and the record, each as a percentile of the league, 35 / 25 / 20 /
     20 — see `overallRatings`. */
  const overall = overallRatings(m.leagueRows.map(r => ({
    id: r.id, fit: r.fit, value: r.now, wins: r.record.wins, losses: r.record.losses, ties: r.record.ties,
    pointsFor: r.record.pointsFor,
  })));
  const myOverall = meRow ? overall[meRow.id] : null;
  const heroRanks = [
    {
      label: 'overall rating',
      rank: myOverall?.rank || 0,
      value: myOverall ? 'Overall ' + Math.round(myOverall.score) + ' / 100' : '—',
    },
    {
      label: 'standings',
      rank: meRow && games ? table.findIndex(r => r.id === meRow.id) + 1 : 0,
      value: meRow && games ? meRow.record.label + ' · ' + num(meRow.record.pointsFor) + ' pts' : 'no games yet',
    },
    {
      label: 'projected finish',
      rank: mine?.place || 0,
      value: mine ? Math.round(mine.wins) + '-' + Math.round(mine.losses) + ' · ' + Math.round(mine.playoffPct * 100) + '% playoffs'
        : app.schedule.length ? 'no games left' : 'reading the schedule…',
    },
  ].map(h => ({ ...h, color: placeColor(h.rank, m.teamCount) || 'var(--color-text)' }));

  const stats = [
    ...(drafted ? [
      {
        label: 'Projected record',
        value: mine ? Math.round(mine.wins) + '-' + Math.round(mine.losses) : '—',
        sub: !mine ? (app.schedule.length ? 'no schedule left' : 'reading the schedule…')
          : meRow ? 'now ' + meRow.record.label + ' · ' + (mine.wins - meRow.record.wins).toFixed(1) + ' more wins' : '',
        color: 'var(--color-text)',
      },
      {
        label: 'Playoff chance',
        value: mine ? Math.round(mine.playoffPct * 100) + '%' : '—',
        sub: 'top ' + playoffTeams + ' of ' + m.teamCount + ' make it',
        color: !mine ? 'var(--color-text)' : mine.playoffPct >= 0.6 ? GOOD : mine.playoffPct >= 0.3 ? MID : BAD,
      },
    ] : []),
    ...(drafted ? [
      {
        label: 'Points per game',
        value: avg == null ? '—' : avg.toFixed(1),
        // The league's own average is the only comparison that means anything:
        // a hundred and ten points is a good week in one league and a bad one
        // in the next.
        sub: avg == null ? 'no games played yet'
          : lgAvg == null ? 'season average'
            : lgAvg === avg ? 'exactly the league average'
              : (avg > lgAvg ? '+' : '−') + Math.abs(avg - lgAvg).toFixed(1) + ' vs league',
        color: avg != null && lgAvg != null && avg >= lgAvg ? GOOD : 'var(--color-text)',
      },
      {
        label: 'Projected',
        // A total summed over part of a lineup, or left in the wrong scoring,
        // is not a smaller number — it is a wrong one, so it is withheld.
        value: projPts == null ? '—' : projPts.toFixed(1),
        sub: projPts == null
          ? (!proj.slots ? 'no lineup to project'
            : proj.counted < proj.slots ? 'only ' + proj.counted + ' of ' + proj.slots + ' starters priced'
              : 'not enough of the league scored yet')
          : avg == null ? 'your best lineup, league scoring'
            : 'best lineup, ' + (projPts >= avg ? '+' : '−') +
              Math.abs(projPts - avg).toFixed(1) + ' vs your average',
        /* Green when your best lineup beats what you have been scoring, plain
           otherwise — the same rule as the tile above it. It was the accent,
           which is the colour of things you can tap and says nothing about
           whether the number is good. */
        color: projPts != null && avg != null && projPts >= avg ? GOOD : 'var(--color-text)',
      },
    ] : []),
    ...(drafted ? [] : [{
      label: 'Next pick',
      // Two ways there is no pick to name, and neither should print one. The
      // fallback used to show whatever round the draft was sitting on — a real
      // -looking slot in a league that had not drafted, and an already-used one
      // in a league that had finished.
      value: !m.myNextOverall
        ? '—'
        : m.myRound + '.' + String(m.myPickInRound).padStart(2, '0'),
      sub: m.myNextOverall ? 'overall ' + m.myNextOverall : 'draft order not set',
      color: ACCENT,
    }]),
    ...(drafted ? [{
      /* How hard the fantasy opponents still to come are, by what each of them
         is expected to score — 1st is the easiest road in the league. */
      label: 'Schedule left',
      value: mine?.sosRank ? ord(mine.sosRank) + ' easiest' : '—',
      sub: mine?.oppStrength != null ? 'opponents avg ' + mine.oppStrength.toFixed(1) + ' a week' : 'of ' + m.teamCount + ' teams',
      color: mine?.sosRank ? placeColor(mine.sosRank, m.teamCount) || 'var(--color-text)' : 'var(--color-text)',
    }] : []),
    { label: 'Weakest position', value: weakest.value, sub: weakest.sub, color: BAD },
  ];

  // Every number on this page is derived from players you own. With none, the
  // page is a grid of dashes and zeros that reads like a failure to load —
  // which is exactly what a redraft league looks like for the weeks before it
  // drafts. Say so instead, and point at the screen that can do something.
  const empty = !m.myPlayers.length;

  return (
    <div className="stack">
      {usageBadge ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10, color: usageColor }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: usageColor, flex: 'none' }} />
          {usageBadge}
        </div>
      ) : null}

      {empty ? (
        <div className="card is-hero" style={heroCard}>
            <div style={{ position: 'relative' }}>
            <div style={kicker}>
              {m.foundMyTeam ? 'Nothing on your roster yet' : 'We could not find your team'}
            </div>
            <div style={{ fontSize: 13, lineHeight: '20px', color: dim(0.75), marginTop: 9, textWrap: 'pretty' }}>
              {!m.foundMyTeam
                ? 'No roster in ' + m.league.name + ' is registered to this Sleeper account.'
                : m.draft?.status === 'drafting'
                  ? 'The draft is running and none of your picks have landed yet.'
                  : 'This league has not drafted yet.'}
            </div>
            <div style={{ fontSize: 12, lineHeight: '18px', color: dim(0.62), marginTop: 8, textWrap: 'pretty' }}>
              {m.foundMyTeam ? 'The board is rated and ready.' : 'Name your team by hand from the You tab.'}
            </div>
            <button
              type="button"
              onClick={() => app.setTab(m.foundMyTeam ? 'draft' : 'settings')}
              className="btn btn-primary"
              style={{ marginTop: 14, borderRadius: 8, padding: '9px 14px' }}
            >
              {m.foundMyTeam ? 'Open the draft board' : 'Pick your team'}
            </button>
          </div>
        </div>
      ) : null}

      {/* Three places: the lineup's Rating against the league's, the table
          as it stands, and the table the simulated season ends on. */}
      {empty ? null : (() => {
        const shown = m.leagueHasRosters && !!me;
        const [ov, now, proj] = heroRanks;
        const place = (h: typeof ov) => (shown && h.rank ? ord(h.rank) : '—');
        const tone = (h: typeof ov) => (shown && h.rank ? h.color : dim(0.52));
        const score = myOverall ? Math.round(myOverall.score) : 0;
        return (
          <div className="card is-hero yp" style={heroCard}>
            <div style={kicker}>Your place in the league</div>
            {/* The overall: a dial with the score, the place it earns, and
                the three things it is made of. */}
            <div className="yp-overall">
              <div className="yp-ring" style={{ '--p': score, '--c': tone(ov) } as CSSProperties}>
                <span className="yp-ring-num">{myOverall ? score : '—'}</span>
                <span className="yp-ring-k">OVR</span>
              </div>
              <div className="yp-ov-body">
                <div className="yp-ov-top">
                  <span className="yp-place" style={{ color: tone(ov) }}>{place(ov)}</span>
                  <span className="yp-of">overall · of {m.teamCount}</span>
                </div>
                {myOverall ? [
                  { k: 'Fit', w: '35%', v: myOverall.fit },
                  { k: 'Value', w: '25%', v: myOverall.value },
                  { k: 'Points', w: '20%', v: myOverall.points },
                  { k: 'Record', w: '20%', v: myOverall.record },
                ].map(x => (
                  <div key={x.k} className="yp-part">
                    <span className="yp-part-k">{x.k}<i>{x.w}</i></span>
                    <span className="yp-bar"><span style={{ width: (x.v ?? 0) + '%' }} /></span>
                    <b>{x.v == null ? '—' : Math.round(x.v)}</b>
                  </div>
                )) : null}
                {myOverall ? <div className="yp-note">vs the rest of the league</div> : null}
              </div>
            </div>
            {/* Where the table has you, and where the season should leave you. */}
            <div className="yp-pair">
              {[{ h: now, k: 'Standings' }, { h: proj, k: 'Projected finish' }].map(({ h, k }) => (
                <div key={k} className="yp-tile" style={{ '--c': tone(h) } as CSSProperties}>
                  <div className="yp-tile-k">{k}</div>
                  <div className="yp-tile-place">
                    <span style={{ color: tone(h) }}>{place(h)}</span>
                    <i>of {m.teamCount}</i>
                  </div>
                  <div className="yp-tile-sub">{h.value}</div>
                  {h === proj && mine ? (
                    <span className="yp-bar is-thin" title="Playoff chance">
                      <span style={{ width: Math.round(mine.playoffPct * 100) + '%' }} />
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Every team's chance of making the playoffs, from the same simulated
          rest of the season as the projected finish: the playoff line drawn
          where the bracket stops, the top seed's chance beside each. */}
      {empty || !out ? null : (() => {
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
      })()}

      {/* A ranking of nothing against nine other teams is four empty bars. */}
      {empty ? null : <Card>
        <div style={{ ...cardTitle, marginBottom: 2 }}>Rank by position</div>
        <div style={{ ...capsule, marginBottom: 9 }}>tap to filter your roster</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {POS.map(p => {
            const rows = m.leagueRows.slice().sort((a, b) => (b.posStrength[p] || 0) - (a.posStrength[p] || 0));
            const best = m.leagueHasRosters ? rows[0] : null;
            const mine = m.leagueHasRosters && me ? m.posRankOf(me.id, p) : 0;
            const color = placeColor(mine, m.leagueRows.length) || 'var(--color-text)';
            const top = Math.max(best?.posStrength[p] || 0, 0.01);
            const width = Math.round((me?.posStrength[p] || 0) / top * 100);
            // The bar alone cannot separate leading by a mile from leading by
            // nothing — everyone who leads draws a full one. The league average
            // sitting on it is what tells the two apart.
            const avg = rows.reduce((a, r) => a + (r.posStrength[p] || 0), 0) / Math.max(rows.length, 1);
            return (
              <div
                key={p}
                role="button"
                tabIndex={0}
                onClick={() => { app.setRosterFilter(p); app.setTeamView('roster'); }}
                onKeyDown={e => { if (e.key === 'Enter') { app.setRosterFilter(p); app.setTeamView('roster'); } }}
                style={{ cursor: 'pointer' }}
              >
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 5 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '.06em', color: POS_COLOR[p] }}>{p}</span>
                    <span style={{ fontSize: 12, fontWeight: 500, color }}>{mine ? ord(mine) : '—'}</span>
                  </div>
                  <span style={{ fontSize: 10, color: dim(0.52) }}>best: {best ? best.name : 'not drafted'}</span>
                </div>
                <Meter
                  pct={width}
                  color={markFor(placeMark(mine, m.leagueRows.length))}
                  mark={(avg / top) * 100}
                  markLabel="league average"
                />
              </div>
            );
          })}
        </div>
      </Card>}

      <div className="tiles">
        {stats.map((s, i) => (
          <div
            key={s.label}
            /* An odd count leaves the last tile alone in half a row, which
               reads as a missing one. It takes the width instead. */
            className={'tile' + (i === stats.length - 1 && stats.length % 2 ? ' is-wide' : '')}
          >
            <div style={{ fontSize: 10, letterSpacing: '.09em', textTransform: 'uppercase', color: dim(0.52) }}>{s.label}</div>
            <div style={{ fontSize: 21, fontWeight: 500, letterSpacing: '-0.03em', marginTop: 4, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: dim(0.52), marginTop: 3 }}>{s.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── Lineup ──────────────────────────────────────────────────────────────── */

function Lineup({ app, m }: { app: App; m: Model }) {
  // The reference every explosiveness meter is read against.
  const boomAvg = m.myPlayers.length
    ? m.myPlayers.reduce((a, b) => a + b.m.boom, 0) / m.myPlayers.length
    : 0.5;
  const swapNames = m.swaps.map(o => o.player!.name).join(', ');
  return (
    <div className="stack">
      <Card>
        <CardHead
          title="Optimal lineup"
          right={
            <div style={{ fontSize: 10, color: m.swaps.length === 0 ? GOOD : ACCENT }}>
              {m.swaps.length === 1 ? '1 change' : m.swaps.length + ' changes'}
            </div>
          }
        />
        <div style={{ ...cardNote, marginBottom: 8 }}>
          {m.swaps.length === 0
            ? 'Your current Sleeper lineup already is the optimal one according to the model.'
            : `${m.swaps.length === 1 ? '1 change' : m.swaps.length + ' changes'} against what you have set in Sleeper: ${swapNames}.`}
        </div>
        {m.optimal.map((o, i) => (
          <DividedRow
            key={o.slot + i}
            first={i === 0}
            onClick={o.player ? () => app.setDetail(o.player!.id) : undefined}
            style={{ display: 'flex', alignItems: 'center', gap: 11 }}
          >
            <div style={{
              width: 40, flex: 'none', fontSize: 10, fontWeight: 600, letterSpacing: '.05em',
              color: o.slot.indexOf('FLEX') >= 0 ? MID : ACCENT,
            }}>
              {o.slot === 'SUPER_FLEX' ? 'SFLX' : o.slot === 'REC_FLEX' ? 'RFLX' : o.slot}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500, letterSpacing: '-0.01em', ...ellipsis }}>
                {o.player ? o.player.name : 'empty'}
              </div>
              <div style={{ fontSize: 10, color: dim(0.52), marginTop: 2 }}>
                {o.player ? `${o.player.pos} · ${o.player.team} · ${o.player.age ?? '?'} yrs` : 'nobody eligible'}
              </div>
            </div>
            <div style={{
              fontSize: 12, fontWeight: 500, flex: 'none',
              color: o.player && o.player.fit >= 72 ? GOOD : o.player && o.player.fit >= 55 ? MID : dim(0.62),
            }}>
              {o.player ? grade(o.player.fit / 100) : '—'}
            </div>
          </DividedRow>
        ))}
      </Card>

      <Card>
        <div style={{ ...cardTitle, marginBottom: 2 }}>Your explosive players</div>
        <div style={{ ...cardNote, marginBottom: 12 }}>
          Highest ceiling on the roster according to the upside model. The line on each meter is
          your roster&apos;s own average, so a long bar means long <em>for you</em>.
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {m.explosive.map(p => (
            <div
              key={p.id}
              role="button"
              tabIndex={0}
              onClick={() => app.setDetail(p.id)}
              onKeyDown={e => { if (e.key === 'Enter') app.setDetail(p.id); }}
              style={{ cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 5 }}>
                <span style={{ fontSize: 12, fontWeight: 500 }}>{p.name}</span>
                <span style={{ fontSize: 10, color: dim(0.62) }}>{Math.round(p.m.boom * 100)} boom</span>
              </div>
              <Meter
                pct={p.m.boom * 100}
                color={SERIES}
                mark={boomAvg * 100}
                markLabel="your roster average"
              />
              <div style={{ fontSize: 10, color: dim(0.52), marginTop: 4 }}>
                {p.pos} · {p.age ?? '?'} yrs · {p.team}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/* ── Roster ──────────────────────────────────────────────────────────────── */

/**
 * How much of his team's work is his — a share, not a snap count.
 *
 * It used to print the snap share, which says he was on the field and nothing
 * about whether the ball came his way. Two receivers can both play 85% of the
 * snaps while one sees a quarter of the targets and the other sees a twentieth,
 * and that difference is the whole of what a receiver is worth. So the number
 * is now the share of his team's targets, of its carries for a back, and
 * attempts per game for a quarterback, who competes with nobody for the ball.
 */
function rosterMeta(p: RosterPlayer): string {
  return [
    p.pos, p.team || 'FA', (p.age ?? '?') + ' yrs',
    p.starter ? 'starter' : null,
    p.injury || null,
    p.use?.shareShort || null,
    p.raw.active === false ? 'inactive' : null,
  ].filter(Boolean).join(' · ');
}

/**
 * How the list orders itself under "Usage".
 *
 * By the PERCENTILE within his own position, not by the share itself. A share
 * cannot be compared across positions — a receiver commanding a quarter of his
 * team's targets is a star, a back with a quarter of the carries is a
 * committee man, and a quarterback has no share at all — so ranking them on
 * one axis put both quarterbacks above every receiver on the roster purely
 * because a snap share is a bigger number than a target share. The percentile
 * asks the only question that survives the comparison: how heavily is he used,
 * for what he is. It falls back to the raw share where a position is too thin
 * to rank.
 */
const usageOf = (p: RosterPlayer): number =>
  p.use?.volPct ?? p.use?.tgt ?? p.use?.snap ?? 0;

function Roster({ app, m }: { app: App; m: Model }) {
  const maxQ = Math.max(...m.myPlayers.map(x => x.q), 1);
  const list = m.myPlayers
    .filter(p => app.rosterFilter === 'ALL' || p.pos === app.rosterFilter)
    .slice()
    .sort((a, b) => {
      if (app.rosterSort === 'age') return (a.age || 99) - (b.age || 99);
      if (app.rosterSort === 'snap') return usageOf(b) - usageOf(a);
      return b.q - a.q;
    });

  return (
    <div className="stack">
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginTop: 2 }}>
        <div style={cardTitle}>Your roster ({m.myPlayers.length})</div>
        <div style={{ fontSize: 10, color: dim(0.52) }}>accent = optimal starter</div>
      </div>
      <Segmented options={POS_FILTERS} value={app.rosterFilter} onChange={app.setRosterFilter} />
      <Segmented
        options={[{ key: 'value', label: 'Value' }, { key: 'age', label: 'Age' }, { key: 'snap', label: 'Usage' }]}
        value={app.rosterSort}
        onChange={app.setRosterSort}
      />

      {m.myPlayers.length === 0 ? (
        <div style={{ background: 'var(--color-surface)', borderRadius: 12, padding: '24px 16px', textAlign: 'center' }}>
          <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>You haven't drafted yet</div>
          <div style={{ fontSize: 12, lineHeight: '18px', color: dim(0.62) }}>
            As soon as the draft starts, every pick of yours lands here and the Rating recomputes against your real holes.
          </div>
        </div>
      ) : null}

      {list.map(p => (
        <div
          key={p.id}
          className="row-tap"
          role="button"
          tabIndex={0}
          onClick={() => app.setDetail(p.id)}
          onKeyDown={e => { if (e.key === 'Enter') app.setDetail(p.id); }}
          style={{ background: 'var(--color-surface)', borderRadius: 12, padding: '11px 12px', cursor: 'pointer' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <Face {...app.photoSet(p.id)} pos={p.pos} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{
                  width: 5, height: 5, borderRadius: '50%', flex: 'none',
                  background: m.optIds.indexOf(p.id) >= 0 ? ACCENT : 'transparent',
                }} />
                <span style={{ fontSize: 13, fontWeight: 500, letterSpacing: '-0.01em', ...ellipsis }}>{p.name}</span>
              </div>
              <Nick app={app} id={p.id} />
              <div style={{ fontSize: 12, color: dim(0.62), marginTop: 2 }}>{rosterMeta(p)}</div>
              {(() => {
                const when = gameLine(p.team, app.week, Number(m.league.season), Date.now(), app.nflGames);
                return when ? (
                  <div className={'ms-pl-game' + (/^(Q\d|OT|Half|Live)/.test(when) ? ' is-live' : '')} style={{ marginTop: 2 }}>
                    {when}
                  </div>
                ) : null;
              })()}
            </div>
            <div style={{ fontSize: 12, color: dim(0.62), flex: 'none' }}>{grade(p.fit / 100)}</div>
          </div>
          <div style={{ height: 4, borderRadius: 4, background: 'rgba(242,253,254,0.07)', marginTop: 9, overflow: 'hidden' }}>
            <div style={{
              height: '100%', borderRadius: 4, width: Math.round(p.q / maxQ * 100) + '%',
              background: m.optIds.indexOf(p.id) >= 0 ? ACCENT : 'color-mix(in srgb, var(--color-accent) 35%, transparent)',
            }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Assets ──────────────────────────────────────────────────────────────── */

function Assets({ app, m }: { app: App; m: Model }) {
  const corr = [
    ...m.stacks.map(x => ({ ...x, mark: '+', color: GOOD })),
    ...m.conflicts.map(x => ({ ...x, mark: '−', color: BAD })),
    ...m.concentration.map(x => ({ ...x, mark: '!', color: MID })),
  ];
  const pickTotal = m.pickAssets.reduce((a, b) => a + b.q, 0);

  return (
    <div className="stack">
      {m.pickAssets.length ? (
        <Card>
          <CardHead
            title="Your rookie picks"
            right={<div style={{ fontSize: 12, color: ACCENT }}>{num(pickTotal * 100)}</div>}
          />
          <div style={{ ...capsule, marginBottom: 8 }}>{m.pickAssets.length} picks · market value</div>
          {m.pickAssets.slice().sort((a, b) => a.season - b.season || a.round - b.round).map(p => (
            <DividedRow key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 38, flex: 'none', fontSize: 10, fontWeight: 600, letterSpacing: '.02em',
                color: p.season === m.seasonNum ? ACCENT : dim(0.52),
              }}>
                {p.season}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 500 }}>{p.label}</div>
                <div style={{ fontSize: 10, color: dim(0.52), marginTop: 2 }}>{p.origin}</div>
              </div>
              <div style={{ fontSize: 12, color: dim(0.75), flex: 'none' }}>{num(p.q * 100)}</div>
            </DividedRow>
          ))}
        </Card>
      ) : null}

      {corr.length ? (
        <Card>
          <div style={{ ...cardTitle, marginBottom: 2 }}>NFL team correlation</div>
          <div style={{ ...cardNote, marginBottom: 10 }}>
            Sharing an offence with your QB adds; sharing the ball with your own player subtracts
          </div>
          {corr.map((c, i) => (
            <DividedRow key={c.team + i} style={{ display: 'flex', gap: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: c.color, width: 12, flex: 'none' }}>{c.mark}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 500 }}>{c.team} · {c.text}</div>
                <div style={{ ...cardNote, marginTop: 2 }}>{c.why}</div>
              </div>
            </DividedRow>
          ))}
        </Card>
      ) : null}

      {m.fading.length ? (
        <Card>
          <div style={{ ...cardTitle, marginBottom: 2 }}>Sell window</div>
          <div style={{ ...cardNote, marginBottom: 10 }}>Past their age peak: worth more today than they will be in March</div>
          {m.fading.map(p => (
            <DividedRow
              key={p.id}
              onClick={() => app.setDetail(p.id)}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '8px 0' }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 500 }}>{p.name}</div>
<Nick app={app} id={p.id} />
                <div style={{ fontSize: 10, color: dim(0.52), marginTop: 2 }}>
                  {p.pos} · {p.age} yrs · past peak ({PEAK[p.pos]})
                </div>
              </div>
              <div style={{ fontSize: 12, color: BAD, flex: 'none' }}>{decayTag(p)}</div>
            </DividedRow>
          ))}
        </Card>
      ) : null}

      {m.buried.length ? (
        <Card>
          <div style={{ ...cardTitle, marginBottom: 2 }}>Bench value: {pct(m.benchQ / m.totalQ)}</div>
          <div style={{ ...cardNote, marginBottom: 10 }}>
            Quality that never reaches your optimal lineup — your raw material for trades
          </div>
          {m.buried.map(p => (
            <DividedRow key={p.id} onClick={() => app.setDetail(p.id)} style={{ padding: '8px 0' }}>
              <div style={{ fontSize: 13, fontWeight: 500 }}>{p.name}</div>
<Nick app={app} id={p.id} />
              <div style={{ fontSize: 10, color: dim(0.52), marginTop: 2 }}>
                {p.pos} · {p.age ?? '?'} yrs · does not make your optimal lineup
              </div>
            </DividedRow>
          ))}
        </Card>
      ) : null}

      <Card>
        <div style={{ ...cardTitle, marginBottom: 2 }}>Relative strength by position</div>
        <div style={{ ...cardNote, marginBottom: 12 }}>
          The quality of your starters against the same slots on every other roster
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {POS.map(p => {
            const rank = m.posRank[p];
            const strong = rank <= Math.ceil(m.teamCount / 3);
            const weak = rank > Math.ceil(m.teamCount * 2 / 3);
            return (
              <div key={p}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '.06em', color: POS_COLOR[p] }}>{p}</span>
                    <span style={{ fontSize: 12, color: dim(0.75) }}>
                      {m.have[p]} on roster · comparing your best {m.slots[p]}
                    </span>
                  </div>
                  <span style={{ fontSize: 12, color: strong ? GOOD : weak ? BAD : MID }}>
                    {ord(rank)} of {m.teamCount}
                  </span>
                </div>
                <Meter
                  pct={Math.max(4, Math.round(m.posPct[p] * 100))}
                  color={markFor(strong ? 'good' : weak ? 'bad' : 'mid')}
                  mark={50}
                  markLabel="middle of the league"
                />
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

/** How much of a fading player's value the age curve takes away by 2028. */
function decayTag(p: RosterPlayer): string {
  const cur = Math.max(ageCurve(p.pos, p.age), 0.01);
  const two = ageCurve(p.pos, (p.age || 25) + 2);
  return Math.round((1 - two / cur) * 100) + '% in 2 years';
}
