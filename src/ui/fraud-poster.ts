import { CLOSE, type FraudReport } from '../model/fraud';

/** The page in its own units, three by four; drawn at SCALE of them. */
const W = 900;
const H = 1200;
const SCALE = 2;
export const POSTER = { w: W * SCALE, h: H * SCALE };

const NAVY = '#00205B';
const RED = '#C8102E';
const INK = '#14172B';
const SOFT = '#5C6278';

const pts = (n: number | null) => (n == null ? '—' : Math.round(n).toLocaleString('en-US'));

/** A wait with an end: a picture or a font that never answers must not hold
 *  the whole page blank. */
const within = <T,>(ms: number, p: Promise<T>, otherwise: T): Promise<T> =>
  Promise.race([p, new Promise<T>(ok => setTimeout(() => ok(otherwise), ms))]);

function load(url: string): Promise<HTMLImageElement | null> {
  return within(6000, new Promise<HTMLImageElement | null>(ok => {
    const img = new Image();
    // Without this a picture off another host makes the page unreadable, and
    // a page that cannot be read back cannot be saved.
    img.crossOrigin = 'anonymous';
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = url;
  }), null);
}

/** Never quite 0 or 100: these are odds, and odds are not certain. */
const mark = (score: number) => String(Math.min(99, Math.max(1, Math.round(score))));

/** Dark red at 100, pale by the average, dark green at 0. */
function barColor(score: number): string {
  const far = Math.min(1, Math.abs(score - 50) / 40);
  return score >= 50 ? `hsl(0, 62%, ${Math.round(80 - 48 * far)}%)` : `hsl(145, 38%, ${Math.round(74 - 46 * far)}%)`;
}

/** The fraud table as a page to print or post, on the canvas given. */
export async function drawFraud(canvas: HTMLCanvasElement, rep: FraudReport, league: string): Promise<void> {
  const [logo, ...faces] = await Promise.all([
    load('./icon-round-d7-256.png'),
    ...rep.teams.map(t => (t.avatar ? load(t.avatar) : Promise.resolve(null))),
  ]);
  try { await within<unknown>(3000, Promise.all(['500', '800'].map(w => document.fonts.load(w + ' 20px Inter'))), null); } catch { /* the system face will do */ }

  canvas.width = POSTER.w;
  canvas.height = POSTER.h;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('canvas');
  g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  g.textBaseline = 'middle';
  const text = (s: string, x: number, y: number, px: number, weight: number, color: string,
    align: CanvasTextAlign = 'left', max = 0) => {
    g.font = `${weight} ${px}px Inter, system-ui, sans-serif`;
    g.fillStyle = color;
    g.textAlign = align;
    let out = s;
    if (max && g.measureText(out).width > max) {
      // By character, not by code unit: half an emoji is a box.
      const ch = [...out];
      while (ch.length > 1 && g.measureText(ch.join('') + '…').width > max) ch.pop();
      out = ch.join('').trimEnd() + '…';
    }
    g.fillText(out, x, y);
  };
  const box = (x: number, y: number, w: number, h: number, r: number, color: string | CanvasGradient) => {
    const k = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + k, y);
    g.arcTo(x + w, y, x + w, y + h, k);
    g.arcTo(x + w, y + h, x, y + h, k);
    g.arcTo(x, y + h, x, y, k);
    g.arcTo(x, y, x + w, y, k);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  };

  /** A team's picture in a ring, or its initial where there is none. */
  const portrait = (img: HTMLImageElement | null, name: string, cx: number, cy: number, r: number, ring: string, wide: number) => {
    g.beginPath(); g.arc(cx, cy, r + wide, 0, Math.PI * 2); g.fillStyle = ring; g.fill();
    g.save();
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#DDE2EE';
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
    if (img) {
      // Filled, not squashed: not every league's pictures are square.
      const k = Math.max((r * 2) / img.width, (r * 2) / img.height);
      g.drawImage(img, cx - (img.width * k) / 2, cy - (img.height * k) / 2, img.width * k, img.height * k);
    }
    g.restore();
    if (!img) text([...name][0]?.toUpperCase() || '?', cx, cy, r * 0.9, 800, NAVY, 'center');
  };
  const n = rep.teams.length;

  g.fillStyle = '#EEF1F7';
  g.fillRect(0, 0, W, H);
  const sky = g.createLinearGradient(0, 0, W, 210);
  sky.addColorStop(0, NAVY);
  sky.addColorStop(1, '#0B3A8F');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, 210);
  text('FRAUD WATCH', 36, 42, 38, 800, '#FFFFFF');
  text(league, 36, 76, 17, 600, '#C9D3E8', 'left', 560);
  text(`THROUGH WEEK ${rep.lastWeek}`, W - 36, 42, 15, 800, '#FFFFFF', 'right');
  text('Whose record is a lie', W - 36, 72, 14, 500, '#C9D3E8', 'right');

  // The two ends of the table, large: the fraud, and the one he robbed.
  const hero = (x: number, w: number, label: string, i: number, from: string, to: string) => {
    const t = rep.teams[i];
    const y = 104, h = 176;
    const fill = g.createLinearGradient(x, y, x + w, y + h);
    fill.addColorStop(0, from);
    fill.addColorStop(1, to);
    box(x, y, w, h, 16, fill);
    const r = 46, cx = x + 24 + r;
    portrait(faces[i], t.name, cx, y + 104, r, '#FFFFFF', 4);
    text(label, x + 24, y + 28, 13, 800, '#FFFFFF');
    text(mark(t.score), x + w - 24, y + 36, 46, 800, '#FFFFFF', 'right');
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
  const REC = 322, EXP = 386, barX = 424, full = 140, LUCK = 632, CLOSE_X = 682, PF = 733, MAX = 787, WK = 838;
  const headY = top + 25;
  text('TEAM', 128, headY, 11, 800, SOFT);
  text('RECORD', REC, headY, 11, 800, SOFT, 'center');
  text('EXP. W', EXP, headY, 11, 800, SOFT, 'center');
  text('FRAUD SCORE', barX, headY, 11, 800, SOFT);
  text('PF', PF, headY, 11, 800, SOFT, 'center');
  text('LUCK', LUCK, headY, 11, 800, SOFT, 'center');
  text('CLOSE', CLOSE_X, headY, 11, 800, SOFT, 'center');
  text('MAX PF', MAX, headY, 11, 800, SOFT, 'center');
  text('± WK', WK, headY, 11, 800, SOFT, 'center');

  const face = Math.min(20, row / 2 - 7);
  const px = row >= 44 ? 17 : 14;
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
    box(barX, mid - bh / 2, full, bh, bh / 2, '#E8ECF4');
    box(barX, mid - bh / 2, Math.max(bh, (full * t.score) / 100), bh, bh / 2, barColor(t.score));
    text(mark(t.score), barX + full + 10, mid, 18, 800, INK);
    text(pts(t.pointsFor), PF, mid, 13, 600, INK, 'center');
    text((t.luck >= 0 ? '+' : '−') + Math.abs(t.luck).toFixed(1), LUCK, mid, 14, 800, t.luck >= 0 ? RED : '#0C6B3C', 'center');
    text(t.close ?? '—', CLOSE_X, mid, 13, 600, INK, 'center');
    text(pts(t.maxPoints), MAX, mid, 13, 600, INK, 'center');
    text(String(Math.round(t.swing)), WK, mid, 13, 600, INK, 'center');
  });
  // The average, over the bars: which side of it a team ends on is the point.
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.setLineDash([5, 5]);
  g.beginPath(); g.moveTo(barX + full / 2, y0 + 2); g.lineTo(barX + full / 2, y0 + row * n - 2); g.stroke();
  g.setLineDash([]);

  text('Fraud score = how many seasons in 100 this team would have a worse record. Dashed line = 50, exactly earned.', W / 2, 1076, 13, 600, INK, 'center');
  text((rep.hasMax ? 'Expected wins: 40% all-play, 35% scoring and its swing (± WK), 25% Max PF.'
    : 'Expected wins: all-play, and scoring with its swing (± WK).')
    + ` Close = games within ${CLOSE} points. All Sleeper data.`,
    W / 2, 1097, 12, 500, SOFT, 'center');

  g.fillStyle = RED;
  g.fillRect(0, H - 84, W, 84);
  if (logo) g.drawImage(logo, 36, H - 74, 64, 64);
  text('Powered by Doctors', logo ? 114 : 36, H - 42, 26, 800, '#FFFFFF');
  text(`${rep.weeks} WEEKS · ${n} TEAMS`, W - 36, H - 42, 14, 800, '#FFFFFF', 'right');
}
