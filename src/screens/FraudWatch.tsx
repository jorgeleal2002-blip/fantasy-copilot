import { useEffect, useMemo, useState } from 'react';
import { expectedPoints } from '../model/expected';
import { countedScores, fraudReport } from '../model/fraud';
import type { Model } from '../model/types';
import type { App } from '../state/useApp';
import { drawFraud } from '../ui/fraud-poster';
import { jpegPdf } from '../ui/pdf';
import { Empty } from '../ui/primitives';
import { cardNote } from '../ui/styles';
import { useSeasonStats } from '../ui/useSeasonStats';

/**
 * The league by how little its records are deserved, as one page to pass
 * around. What is on screen is the page itself, so what is saved is what was
 * seen.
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

  /** The page as a picture, for the screen: a picture can also be held down
   *  and saved, which a canvas on an iPhone cannot. */
  const [shot, setShot] = useState('');
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot); }, [shot]);
  /* Made as soon as the page is drawn, not on the tap: an iPhone only opens
     its share sheet straight from a tap, and drawing first loses it. */
  const [file, setFile] = useState<File | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!rep) return;
    let live = true;
    setFile(null);
    setFailed(false);
    const page = document.createElement('canvas');
    void drawFraud(page, rep, m.league.name)
      .then(() => new Promise<Blob | null>(ok => page.toBlob(ok, 'image/jpeg', 0.92)))
      .then(async blob => {
        if (!blob) throw new Error('jpeg');
        const jpeg = new Uint8Array(await blob.arrayBuffer());
        // An older page still loading its pictures must not land on a newer.
        if (!live) return;
        setShot(URL.createObjectURL(blob));
        setFile(new File([jpegPdf(jpeg, page.width, page.height, 675)], 'fraud-watch-week-' + rep.lastWeek + '.pdf',
          { type: 'application/pdf' }));
      })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [rep, m.league.name]);

  const download = () => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  /* An app on an iPhone's home screen has nowhere to download to: there the
     share sheet is the way, with "Save to Files" in it. */
  const canShare = !!file && !!navigator.canShare?.({ files: [file] });
  const homeScreen = !!(navigator as { standalone?: boolean }).standalone;
  const share = async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      // Closing the sheet is an answer, not a failure.
      if ((e as Error).name !== 'AbortError') download();
    }
  };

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
      <div className="fw-acts">
        <button type="button" className="btn btn-primary" disabled={!file}
          onClick={() => (homeScreen && canShare ? void share() : download())}>
          {failed ? 'Could not make the PDF' : file ? 'Download PDF' : 'Making the PDF…'}
        </button>
        {canShare ? (
          <button type="button" className="btn btn-secondary" onClick={() => void share()}>Share</button>
        ) : null}
      </div>
      {homeScreen && canShare ? <div style={cardNote}>To keep it on your iPhone, pick “Save to Files”.</div> : null}
      {shot ? (
        <img className="fw-page" src={shot}
          alt={'Fraud ranking: ' + rep.teams.map(t => t.rank + ' ' + t.name + ' ' + t.luck.toFixed(1)).join(', ')} />
      ) : null}
    </div>
  );
}
