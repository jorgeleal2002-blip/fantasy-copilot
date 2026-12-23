import { CHIP_WEIGHTS, type ChipReport } from '../model/chip';
import { INK, load, RED, sheet, SOFT, W } from './poster-kit';

const pct = (p: number) => (p > 0 && p < 0.01 ? '<1%' : Math.round(p * 100) + '%');
const avg = (n: number | null) => (n == null ? '—' : n.toFixed(1));
const GREEN = '#17824B';
const GREY = '#B4BBCB';
const ROW = 92;

/** The title race as a page: what each record promises against what the team
 *  is good for. As tall as the teams still alive need. */
export async function drawChip(canvas: HTMLCanvasElement, rep: ChipReport, league: string, week: number): Promise<void> {
  const [logo, ...faces] = await Promise.all([
    load('./icon-round-d7-256.png'),
    ...rep.teams.map(t => (t.avatar ? load(t.avatar) : Promise.resolve(null))),
  ]);
  const n = rep.teams.length;
  const top = 296, y0 = top + 44, bottom = y0 + ROW * n + 10;
  const cards = Math.ceil(rep.games.length / 2);
  const gamesY = bottom + 34;
  const notes = gamesY + (cards ? 22 + cards * 96 : -14) + 14;
  const H = notes + (rep.out.length ? 24 : 0) + 58 + 84;
  const { g, text, box, portrait, header, footer, slope } = await sheet(canvas, H);
  header('CHIP FRAUDS', league, `PLAYOFFS · WEEK ${week}`, 'Who is not winning this thing');

  const hero = (x: number, w: number, label: string, i: number, from: string, to: string) => {
    const t = rep.teams[i];
    const y = 104, h = 176;
    box(x, y, w, h, 16, slope(x, y, w, h, from, to));
    const r = 46, cx = x + 24 + r;
    portrait(faces[i], t.name, cx, y + 104, r, '#FFFFFF', 4);
    text(label, x + 24, y + 28, 13, 800, '#FFFFFF');
    const tx = cx + r + 20, room = x + w - 20 - tx;
    text(t.name, tx, y + 66, 22, 800, '#FFFFFF', 'left', room);
    text(`${t.record} · title chance`, tx, y + 92, 14, 600, '#FFFFFF', 'left', room);
    text(`${pct(t.says)} → ${pct(t.real)}`, tx, y + 124, 34, 800, '#FFFFFF', 'left', room);
    text('by record → by the team', tx, y + 154, 13, 600, '#FFFFFF', 'left', room);
  };
  hero(36, 440, 'BIGGEST CHIP FRAUD', 0, '#A30D22', '#E0314A');
  hero(488, 376, 'MOST SLEPT ON', n - 1, '#0C6B3C', '#2BA468');

  box(36, top, W - 72, bottom - top, 16, '#FFFFFF');
  const headY = top + 25, REC = 350, BAR = 396, LONG = 210, PPG = 700, XPF = 762, NOW = 826;
  text('TEAM', 142, headY, 11, 800, SOFT);
  text('RECORD', REC, headY, 11, 800, SOFT, 'center');
  text('CHANCE OF WINNING THE CHIP', BAR, headY, 11, 800, SOFT);
  text('PTS/WK', PPG, headY, 11, 800, SOFT, 'center');
  text('xPF/WK', XPF, headY, 11, 800, SOFT, 'center');
  text('THIS WK', NOW, headY, 11, 800, SOFT, 'center');
  const most = Math.max(0.01, ...rep.teams.flatMap(t => [t.says, t.real]));
  rep.teams.forEach((t, i) => {
    const y = y0 + ROW * i, mid = y + ROW / 2;
    g.fillStyle = i % 2 ? '#FFFFFF' : '#F6F8FC';
    g.fillRect(36, y, W - 72, ROW);
    text(String(t.rank), 60, mid, 15, 800, i === 0 ? RED : SOFT, 'center');
    portrait(faces[i], t.name, 105, mid, 24, '#D5DBE8', 1);
    text(t.name, 142, mid, 17, 800, INK, 'left', REC - 142 - 30);
    text(t.record, REC, mid, 15, 800, INK, 'center');
    const bar = (by: number, p: number, color: string, name: string) => {
      const len = Math.max(3, (LONG - 60) * (p / most));
      box(BAR, by - 9, len, 18, 4, color);
      text(pct(p), BAR + len + 8, by, 16, 800, INK);
      text(name, BAR + len + 52, by, 11, 600, SOFT);
    };
    bar(mid - 15, t.says, GREY, 'record');
    bar(mid + 15, t.real, t.gap > 0 ? RED : GREEN, 'really');
    text(avg(t.perWeek), PPG, mid, 14, 600, INK, 'center');
    text(avg(t.expectedPerWeek), XPF, mid, 14, 600, INK, 'center');
    text(avg(t.now), NOW, mid, 14, 600, INK, 'center');
  });

  if (cards) text('GAMES LEFT TO PLAY', 36, gamesY, 13, 800, SOFT);
  rep.games.forEach((m, i) => {
    const w = 408, x = 36 + (i % 2) * (w + 12), y = gamesY + 20 + Math.floor(i / 2) * 96;
    box(x, y, w, 84, 12, '#FFFFFF');
    const line = (id: number, p: number, ly: number) => {
      const up = p >= 0.5;
      text(rep.names.get(id) || '?', x + 18, ly, 15, up ? 800 : 600, up ? INK : SOFT, 'left', w - 100);
      text(Math.round(p * 100) + '%', x + w - 18, ly, 16, 800, up ? INK : SOFT, 'right');
    };
    line(m.a, m.aWins, y + 22);
    line(m.b, 1 - m.aWins, y + 48);
    box(x + 18, y + 66, w - 36, 6, 3, '#D5DBE8');
    box(x + 18, y + 66, (w - 36) * m.aWins, 6, 3, '#0B3A8F');
  });

  let y = notes;
  if (rep.out.length) {
    text('Already out: ' + rep.out.join(', '), W / 2, y, 13, 600, INK, 'center', W - 72);
    y += 24;
  }
  const c = CHIP_WEIGHTS;
  const used = ([
    [c.now, 'this week’s projection', rep.uses.now], [c.expected, 'expected points', rep.uses.expected],
    [c.points, 'points', true], [c.potential, 'Max PF', rep.uses.potential],
  ] as [number, string, boolean][]).filter(u => u[2]);
  const all = used.reduce((a, [k]) => a + k, 0);
  text('Really = ' + used.map(([k, name]) => `${Math.round((k / all) * 100)}% ${name}`).join(', ')
    + ', played through the real bracket. All Sleeper data.', W / 2, y, 12, 500, SOFT, 'center', W - 72);
  text('xPF = points its chances were worth.' + (rep.uses.now
    ? ' This wk = Sleeper’s projection for its best healthy lineup.'
    : ' This week’s projections could not be read, so injuries are not counted.'), W / 2, y + 18, 12, 500, SOFT, 'center', W - 72);
  footer(logo, `${n} STILL ALIVE`);
}
