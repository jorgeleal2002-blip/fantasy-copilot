/** What the pages to print and post are drawn with: a canvas in the page's own
 *  units, its type, its boxes, its pictures, and the band along both ends. */
export const W = 900;
const SCALE = 2;

export const NAVY = '#00205B';
export const RED = '#C8102E';
export const INK = '#14172B';
export const SOFT = '#5C6278';

/** A wait with an end: a picture or a font that never answers must not hold
 *  the whole page blank. */
const within = <T,>(ms: number, p: Promise<T>, otherwise: T): Promise<T> =>
  Promise.race([p, new Promise<T>(ok => setTimeout(() => ok(otherwise), ms))]);

export function load(url: string): Promise<HTMLImageElement | null> {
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

/** A blank page of the height given, and the tools to draw on it. */
export async function sheet(canvas: HTMLCanvasElement, H: number) {
  try { await within<unknown>(3000, Promise.all(['500', '800'].map(w => document.fonts.load(w + ' 20px Inter'))), null); } catch { /* the system face will do */ }
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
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

  const header = (title: string, league: string, when: string, line: string) => {
    g.fillStyle = '#EEF1F7';
    g.fillRect(0, 0, W, H);
    const sky = g.createLinearGradient(0, 0, W, 210);
    sky.addColorStop(0, NAVY);
    sky.addColorStop(1, '#0B3A8F');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, 210);
    text(title, 36, 42, 38, 800, '#FFFFFF');
    text(league, 36, 76, 17, 600, '#C9D3E8', 'left', 560);
    text(when, W - 36, 42, 15, 800, '#FFFFFF', 'right');
    text(line, W - 36, 72, 14, 500, '#C9D3E8', 'right');
  };
  const footer = (logo: HTMLImageElement | null, right: string) => {
    g.fillStyle = RED;
    g.fillRect(0, H - 84, W, 84);
    if (logo) g.drawImage(logo, 36, H - 74, 64, 64);
    text('Powered by Doctors', logo ? 114 : 36, H - 42, 26, 800, '#FFFFFF');
    text(right, W - 36, H - 42, 14, 800, '#FFFFFF', 'right');
  };
  const slope = (x: number, y: number, w: number, h: number, from: string, to: string) => {
    const fill = g.createLinearGradient(x, y, x + w, y + h);
    fill.addColorStop(0, from);
    fill.addColorStop(1, to);
    return fill;
  };
  return { g, text, box, portrait, header, footer, slope };
}
