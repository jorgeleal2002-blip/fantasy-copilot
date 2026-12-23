import type { FraudReport } from '../model/fraud';

/** The page in its own units, three by four; drawn at SCALE of them. */
const W = 900;
const H = 1200;
const SCALE = 2;
export const POSTER = { w: W * SCALE, h: H * SCALE };

const NAVY = '#00205B';
const RED = '#C8102E';
const INK = '#14172B';
const SOFT = '#5C6278';

const ordinal = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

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
  const box = (x: number, y: number, w: number, h: number, r: number, color: string) => {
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

  /** Text the average line runs behind: a patch of the card under it. */
  const overLine = (s: string, x: number, y: number, px: number, weight: number, color: string) => {
    g.font = `${weight} ${px}px Inter, system-ui, sans-serif`;
    g.fillStyle = '#FFFFFF';
    g.fillRect(x - 3, y - px * 0.6, g.measureText(s).width + 6, px * 1.2);
    text(s, x, y, px, weight, color);
  };

  g.fillStyle = '#F1F3F8';
  g.fillRect(0, 0, W, H);
  g.fillStyle = NAVY;
  g.fillRect(0, 0, W, 88);
  text('Who’s the biggest fraud?', 36, 34, 30, 800, '#FFFFFF');
  text(`${league} · record vs. what the team deserves · ${rep.weeks} weeks played`, 36, 65, 14, 500, '#C9D3E8', 'left', W - 72);

  // The table.
  const top = 106, bottom = 1052;
  box(36, top, W - 72, bottom - top, 10, '#FFFFFF');
  const row = Math.min(84, (bottom - top - 44) / rep.teams.length);
  const y0 = top + 12;
  const barX = 356, full = 420;
  const avgX = barX + full / 2;
  const end = y0 + row * rep.teams.length;

  g.strokeStyle = '#9AA0B0';
  g.lineWidth = 1.2;
  g.setLineDash([6, 6]);
  g.beginPath(); g.moveTo(avgX, y0); g.lineTo(avgX, end + 6); g.stroke();
  g.setLineDash([]);
  text('League average (50) · right of it, more fraud', avgX, end + 18, 12, 500, SOFT, 'center');

  const face = Math.min(40, row - 12);
  rep.teams.forEach((t, i) => {
    const y = y0 + row * i, mid = y + row / 2;
    if (i) { g.fillStyle = '#E6E8EF'; g.fillRect(52, y, W - 104, 1); }
    text(String(t.rank), 78, mid, 16, 500, SOFT, 'right');
    const img = faces[i];
    g.save();
    g.beginPath(); g.arc(92 + face / 2, mid, face / 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#DDE2EE';
    g.fillRect(92, mid - face / 2, face, face);
    if (img) g.drawImage(img, 92, mid - face / 2, face, face);
    g.restore();
    if (!img) text([...t.name][0]?.toUpperCase() || '?', 92 + face / 2, mid, face * 0.45, 800, NAVY, 'center');

    const tx = 92 + face + 12, room = barX - tx - 12;
    const two = row >= 44;
    text(t.name, tx, two ? mid - 9 : mid, 18, 800, INK, 'left', room);
    if (two) {
      text(`${t.record} · all-play ${Math.round(t.allPlay * 100)}%`, tx, mid + 11, 12, 500, SOFT, 'left', room);
    }
    const len = Math.max(6, (full * t.score) / 100);
    const bh = Math.min(26, row * 0.5);
    const by = row >= 60 ? mid - 9 : mid;
    box(barX, by - bh / 2, len, bh, 5, barColor(t.score));
    overLine(String(Math.round(t.score)), barX + len + 10, by, 20, 800, INK);
    if (row >= 60) {
      const by1 = Math.abs(t.luck).toFixed(1);
      const luck = by1 === '0.0' ? 'no luck either way' : by1 + (t.luck > 0 ? ' lucky wins' : ' wins robbed');
      overLine(`Roster ${ordinal(t.rosterRank)} · steadiness ${ordinal(t.steadyRank)} · ${luck}`,
        barX, mid + 17, 12, 500, SOFT);
    }
  });

  // How it is worked out, so it can be argued with.
  text('Fraud score: record percentile against 50% all-play (your score vs. every team, every week),', W / 2, 1076, 12, 500, SOFT, 'center');
  text('30% roster strength on paper and 20% week-to-week steadiness. 50 = the record is exactly earned.', W / 2, 1094, 12, 500, SOFT, 'center');

  g.fillStyle = RED;
  g.fillRect(0, H - 84, W, 84);
  if (logo) g.drawImage(logo, 36, H - 74, 64, 64);
  text('Powered by Doctors', logo ? 114 : 36, H - 42, 26, 800, '#FFFFFF');
  text(`THROUGH WEEK ${rep.lastWeek}`, W - 36, H - 42, 14, 800, '#FFFFFF', 'right');
}
