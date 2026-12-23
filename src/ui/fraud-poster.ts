import { CLOSE, FRAUD_WEIGHTS, type FraudReport } from '../model/fraud';

import { INK, load, RED, sheet, SOFT, W } from './poster-kit';

const H = 1200;

const pts = (n: number | null) => (n == null ? '—' : Math.round(n).toLocaleString('en-US'));

/** "+2.5", "−1.4"; a team dead on its due is "0.0", with no sign. */
const signed = (luck: number) => {
  const n = Math.abs(luck).toFixed(1);
  return n === '0.0' ? n : (luck > 0 ? '+' : '−') + n;
};

/** Red for wins not earned, green for wins owed, darker the more of them. */
function barColor(luck: number, most: number): string {
  const far = Math.abs(luck) / most;
  return luck >= 0 ? `hsl(0, 65%, ${Math.round(74 - 36 * far)}%)` : `hsl(145, 42%, ${Math.round(66 - 34 * far)}%)`;
}

/** The fraud table as a page to print or post, on the canvas given. */
export async function drawFraud(canvas: HTMLCanvasElement, rep: FraudReport, league: string): Promise<void> {
  const [logo, ...faces] = await Promise.all([
    load('./icon-round-d7-256.png'),
    ...rep.teams.map(t => (t.avatar ? load(t.avatar) : Promise.resolve(null))),
  ]);
  const { g, text, box, portrait, header, footer, slope } = await sheet(canvas, H);
  const n = rep.teams.length;

  header('FRAUD WATCH', league, `THROUGH WEEK ${rep.lastWeek}`, 'Whose record is a lie');

  // The two ends of the table, large: the fraud, and the one he robbed.
  const hero = (x: number, w: number, label: string, i: number, from: string, to: string) => {
    const t = rep.teams[i];
    const y = 104, h = 176;
    box(x, y, w, h, 16, slope(x, y, w, h, from, to));
    const r = 46, cx = x + 24 + r;
    portrait(faces[i], t.name, cx, y + 104, r, '#FFFFFF', 4);
    text(label, x + 24, y + 28, 13, 800, '#FFFFFF');
    text(signed(t.luck), x + w - 24, y + 36, 46, 800, '#FFFFFF', 'right');
    text(i === 0 ? 'LUCKY WINS' : 'WINS ROBBED', x + w - 24, y + 66, 12, 800, '#FFFFFF', 'right');
    const tx = cx + r + 20, room = x + w - 20 - tx;
    text(t.name, tx, y + 86, 22, 800, '#FFFFFF', 'left', room);
    text(`Record ${t.record}`, tx, y + 113, 15, 600, '#FFFFFF', 'left', room);
    text(`Expected ${t.expected.toFixed(1)} wins`, tx, y + 135, 14, 600, '#FFFFFF', 'left', room);
    // The odds of it, on the side of the record that is the story.
    const odd = i === 0 ? t.orBetter : t.orWorse;
    const pc = odd < 0.01 ? 'under 1%' : Math.round(odd * 100) + '%';
    text(`Odds of a record this ${i === 0 ? 'good' : 'bad'}: ${pc}`, tx, y + 155, 14, 600, '#FFFFFF', 'left', room);
  };
  hero(36, 440, 'BIGGEST FRAUD', 0, '#A30D22', '#E0314A');
  hero(488, 376, 'MOST ROBBED', n - 1, '#0C6B3C', '#2BA468');

  // The table.
  const top = 296, bottom = 1058;
  box(36, top, W - 72, bottom - top, 16, '#FFFFFF');
  const y0 = top + 44;
  const row = Math.min(72, (bottom - y0 - 12) / n);
  const REC = 312, EXP = 370, zero = 500, half = 56, CLOSE_X = 624, PF = 664, XPF = 706, TD = 746, RIV = 790, MAX = 839;
  const headY = top + 25;
  text('TEAM', 128, headY, 11, 800, SOFT);
  text('RECORD', REC, headY, 11, 800, SOFT, 'center');
  text('EXP. W', EXP, headY, 11, 800, SOFT, 'center');
  text('← ROBBED  ·  LUCKY →', zero, headY, 11, 800, SOFT, 'center');
  text('PF', PF, headY, 11, 800, SOFT, 'center');
  text('CLOSE', CLOSE_X, headY, 11, 800, SOFT, 'center');
  text('MAX PF', MAX, headY, 11, 800, SOFT, 'center');
  text('xPF', XPF, headY, 11, 800, SOFT, 'center');
  text('TD ±', TD, headY, 11, 800, SOFT, 'center');
  text('RIVALS', RIV, headY, 11, 800, SOFT, 'center');

  const face = Math.min(20, row / 2 - 7);
  const px = row >= 44 ? 17 : 14;
  // The longest bar is the luckiest or the unluckiest team, whichever is more.
  const most = Math.max(1, ...rep.teams.map(t => Math.abs(t.luck)));
  rep.teams.forEach((t, i) => {
    const y = y0 + row * i, mid = y + row / 2;
    g.fillStyle = i % 2 ? '#FFFFFF' : '#F6F8FC';
    g.fillRect(36, y, W - 72, row);
    text(String(t.rank), 60, mid, 15, 800, i === 0 ? RED : SOFT, 'center');
    portrait(faces[i], t.name, 98, mid, face, '#D5DBE8', 1);
    text(t.name, 128, mid, px, 800, INK, 'left', REC - 128 - 28);
    text(t.record, REC, mid, 15, 800, INK, 'center');
    text(t.expected.toFixed(1), EXP, mid, 15, 500, SOFT, 'center');
    const bh = Math.min(22, row * 0.45);
    const len = Math.max(3, (half * Math.abs(t.luck)) / most);
    const up = t.luck >= 0;
    box(up ? zero : zero - len, mid - bh / 2, len, bh, 4, barColor(t.luck, most));
    text(signed(t.luck), up ? zero + len + 7 : zero - len - 7, mid, 16, 800, INK, up ? 'left' : 'right');
    text(t.close ?? '—', CLOSE_X, mid, 13, 600, INK, 'center');
    text(pts(t.pointsFor), PF, mid, 13, 600, INK, 'center');
    text(pts(t.maxPoints), MAX, mid, 13, 600, INK, 'center');
    text(pts(t.expectedPoints), XPF, mid, 13, 600, INK, 'center');
    text(t.tdLuck == null ? '—' : signed(t.tdLuck), TD, mid, 13, 600, INK, 'center');
    // Whole points, and in colour: a plus here is points that went against him.
    const riv = t.rivalLuck == null ? null : Math.round(t.rivalLuck);
    text(riv == null ? '—' : riv === 0 ? '0' : (riv > 0 ? '+' : '−') + Math.abs(riv), RIV, mid, 13, 800,
      !riv ? INK : riv > 0 ? '#17824B' : RED, 'center');
  });
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.setLineDash([5, 5]);
  g.beginPath(); g.moveTo(zero, y0 + 2); g.lineTo(zero, y0 + row * n - 2); g.stroke();
  g.setLineDash([]);

  text('Wins above or below what each team should have. +2.5 = two and a half wins it did not earn.', W / 2, 1072, 13, 600, INK, 'center');
  const w = FRAUD_WEIGHTS;
  const used: [number, string][] = [
    ...(rep.hasExpected ? [[w.expected, 'expected points'] as [number, string]] : []),
    [w.allPlay, 'all-play'], [w.scoring, 'scoring and swing'],
    ...(rep.hasMax ? [[w.potential, 'Max PF'] as [number, string]] : []),
  ];
  const all = used.reduce((a, [k]) => a + k, 0);
  text('Expected wins: ' + used.map(([k, name]) => `${Math.round((k / all) * 100)}% ${name}`).join(', ')
    + `. Close = games within ${CLOSE} points. All Sleeper data.`, W / 2, 1089, 11, 500, SOFT, 'center');
  text(rep.hasExpected
    ? 'xPF = points its starters’ chances were worth. TD ± = touchdowns over expected. Rivals = points opponents scored over their xPF.'
    : 'Player stat lines could not be read, so expected points are left out.', W / 2, 1104, 11, 500, SOFT, 'center');

  footer(logo, `${rep.weeks} WEEKS · ${n} TEAMS`);
}
