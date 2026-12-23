import type {
  BracketGame, LeagueBundle, PlayerCatalog, SleeperDraft, SleeperLeague, SleeperPick,
  SleeperMatchup, SleeperNflState,
  SleeperRoster, SleeperStatLine, SleeperTradedPick, SleeperTransaction, SleeperUser,
} from './types';

const API = 'https://api.sleeper.app/v1';

export async function get<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(API + path, init);
  if (!r.ok) throw new Error(path.split('/')[1] + ' ' + r.status);
  return r.json() as Promise<T>;
}

/** The NFL catalog is several MB, so it is fetched once per session and kept
 *  in module memory — every league view reads the same copy. */
let catalog: PlayerCatalog | null = null;

export async function loadPlayerCatalog(): Promise<PlayerCatalog> {
  if (catalog) return catalog;
  catalog = await get<PlayerCatalog>('/players/nfl');
  return catalog;
}

/**
 * Sleeper publishes every image twice: a thumbnail around 100px, and the full
 * upload. A phone is a 3× screen, so a 34px avatar needs 102 real pixels and a
 * 64px portrait needs 192 — the thumbnail is already being stretched at the
 * smaller size and visibly upscaled at the larger. Avatars are small files and
 * there are only a handful on screen, so they come full size.
 */
export function avatarUrl(a: string | null | undefined): string | null {
  // Sleeper stores an uploaded team logo as a full URL in metadata, and an
  // account avatar as a bare hash. Both reach us through the same field.
  if (!a) return null;
  return /^https?:/.test(a) ? a : 'https://sleepercdn.com/avatars/' + a;
}

export function leagueAvatar(a: string | null | undefined): string | null {
  return a ? 'https://sleepercdn.com/avatars/' + a : null;
}

/**
 * Player portraits are the heavy ones, so this stays a choice: the thumbnail
 * for a 34px roster row, where dozens load at once and 100px is enough for the
 * 102 the row actually needs, and the full image for the 64px one on the sheet,
 * where there is exactly one and the thumbnail is stretched to twice its size.
 */
export const playerPhoto = (id: string, size: 'thumb' | 'full' = 'thumb'): string | null =>
  /^\d+$/.test(String(id))
    ? 'https://sleepercdn.com/content/nfl/players/' + (size === 'full' ? '' : 'thumb/') + id + '.jpg'
    : null;

/**
 * How many pixels of each image a square face actually gets.
 *
 * Not the file's width — the width is the wrong number twice over. Sleeper's
 * portraits are taller than they are wide and a face crops them to a square,
 * so what fills it is the shorter side; and the thumbnail is small enough that
 * a 30px face on a 3x phone was visibly soft, which is 90 pixels it plainly
 * did not have. The first guess here was its nominal width and it was wrong in
 * the expensive direction, so these are deliberately conservative: guessing low
 * costs some bytes, guessing high costs the picture.
 */
export const THUMB_SQ = 64;
export const FULL_SQ = 384;

/**
 * Both portraits offered at once, with what each is actually worth to a
 * square face, so the browser picks.
 *
 * Guessing which one a face needs means guessing the screen it is on, and the
 * same 34px row is 34 real pixels on a laptop and 102 on a phone. Handing over
 * both and saying how wide the face will be drawn moves the arithmetic to the
 * one place that knows the answer. With honest numbers under it that works out
 * as: a plain laptop screen takes the thumbnail, and a retina screen takes the
 * full portrait for anything but a very small face. That is the right trade
 * here — a soft face is the thing being complained about, and a few more
 * kilobytes, loaded only when the face scrolls into view and cached after,
 * is not.
 */
export type PhotoSet = { photo: string | null; srcSet?: string; team?: string | null };

/** An NFL team's logo off Sleeper's own CDN — the badge it puts on every
 *  player's face, and the face itself for a team defence. */
export const teamLogo = (team: string | null | undefined): string | null =>
  team ? 'https://sleepercdn.com/images/team_logos/nfl/' + team.toLowerCase() + '.png' : null;

/** The same logo at 500px, off ESPN, for where it is drawn large: Sleeper's is
 *  a badge-sized file and goes soft when a banner stretches it. */
export const teamLogoLarge = (team: string | null | undefined): string | null =>
  team ? 'https://a.espncdn.com/i/teamlogos/nfl/500/' + (team === 'WAS' ? 'wsh' : team.toLowerCase()) + '.png' : null;

export function playerPhotoSet(id: string): { photo: string; srcSet: string } | null {
  const thumb = playerPhoto(id, 'thumb');
  const full = playerPhoto(id, 'full');
  if (!thumb || !full) return null;
  return { photo: thumb, srcSet: thumb + ' ' + THUMB_SQ + 'w, ' + full + ' ' + FULL_SQ + 'w' };
}

export async function findUser(name: string): Promise<SleeperUser> {
  const user = await get<SleeperUser | null>('/user/' + encodeURIComponent(name));
  if (!user || !user.user_id) throw new Error('nouser');
  return user;
}

export async function currentSeason(): Promise<string> {
  try {
    const st = await get<{ season?: string }>('/state/nfl');
    if (st && st.season) return String(st.season);
  } catch {
    /* fall through to the calendar year */
  }
  return String(new Date().getFullYear());
}

export async function userLeagues(userId: string): Promise<SleeperLeague[]> {
  const season = await currentSeason();
  let leagues = await get<SleeperLeague[]>('/user/' + userId + '/leagues/nfl/' + season);
  // A brand-new season has no leagues until managers roll over; fall back a year.
  if (!leagues.length) leagues = await get<SleeperLeague[]>('/user/' + userId + '/leagues/nfl/' + (Number(season) - 1));
  if (!leagues.length) throw new Error('noleagues');
  return leagues;
}

export const getRosters = (lid: string) => get<SleeperRoster[]>('/league/' + lid + '/rosters');
export const getUsers = (lid: string) => get<SleeperUser[]>('/league/' + lid + '/users');
export const getTradedPicks = (lid: string) => get<SleeperTradedPick[]>('/league/' + lid + '/traded_picks');
export const getDraftPicks = (draftId: string) => get<SleeperPick[]>('/draft/' + draftId + '/picks');
export const getMatchups = (lid: string, week: number) =>
  // A live score the browser answers from its own cache is a stale one.
  get<SleeperMatchup[]>('/league/' + lid + '/matchups/' + week, { cache: 'no-store' });
export const getWinnersBracket = (lid: string) =>
  get<BracketGame[] | null>('/league/' + lid + '/winners_bracket', { cache: 'no-store' });
export const getNflState = () => get<SleeperNflState>('/state/nfl');
/** Sleeper keeps transactions a week at a time; there is no endpoint for the
 *  season, so a season is that call repeated. */
export const getTransactions = (lid: string, week: number) =>
  get<SleeperTransaction[]>('/league/' + lid + '/transactions/' + week);
export const getSeasonStats = (year: number) =>
  get<Record<string, SleeperStatLine>>('/stats/nfl/regular/' + year);
/** The same feed, one week of it. Every player in the league, so it is asked
 *  for only where a stat line is actually shown. */
export const getWeekStats = (season: string | number, week: number) =>
  get<Record<string, SleeperStatLine>>('/stats/nfl/regular/' + season + '/' + week);

/**
 * Sleeper's own projections for one week.
 *
 * On a different host than the rest of the API and outside the `/v1` prefix,
 * which is why it does not go through `get`. The positions are repeated
 * parameters rather than a joined list — that is the shape the endpoint wants,
 * and a comma-joined one comes back empty.
 *
 * The shape of the response is read defensively in `model/projections`: this
 * is not a documented endpoint, and a scoreboard that loses its projections is
 * a scoreboard, while one that throws is a blank screen.
 */
const PROJ_POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
const PROJ_BASE = 'https://api.sleeper.com/projections/nfl/';

export async function getWeekProjections(season: string | number, week: number): Promise<unknown> {
  const head = PROJ_BASE + season + '/' + week + '?season_type=regular';
  /* Twice, because the filtered form is the one that can go wrong. Repeated
   * `position[]` params are what the endpoint wants today and an endpoint
   * nobody documents is free to stop wanting them — in which case it answers
   * with nothing rather than with an error, and a projection that is missing
   * for no stated reason is the hardest kind of bug to be told about. The bare
   * URL returns every position, which is more rows and always readable. */
  for (const url of [head + '&order_by=ppr&' + PROJ_POS.map(p => 'position[]=' + p).join('&'), head]) {
    try {
      const r = await fetch(url);
      if (!r.ok) continue;
      const body = await r.json();
      const rows = Array.isArray(body) ? body.length : Object.keys(body || {}).length;
      if (rows) return body;
    } catch {
      /* try the next shape before giving up on the week */
    }
  }
  throw new Error('projections unavailable');
}

/**
 * Which manager in this league is the person signed in.
 *
 * It used to fall back to `users[0]` when the username matched nobody, which
 * quietly signed you in AS another manager: their name in the header, their
 * roster as "your team", their holes, their trades. A wrong answer delivered
 * confidently is worse than no answer, and this is one the app cannot detect
 * afterwards — the data all looks valid.
 *
 * So: no match, no identity. The empty `user_id` matches no roster, which the
 * app reads as "we could not find your team" and offers you the picker.
 */
export function matchMe(users: SleeperUser[], username: string): SleeperUser {
  const name = (username || '').toLowerCase();
  const hit = users.find(u => (u.display_name || '').toLowerCase() === name);
  return hit || { user_id: '', display_name: username, avatar: null, metadata: null };
}

/** One pass over everything a league view needs. `onStep` drives the boot log. */
export async function loadLeague(
  leagueId: string,
  username: string,
  onStep: (step: number) => void,
): Promise<LeagueBundle> {
  const league = await get<SleeperLeague>('/league/' + leagueId);
  onStep(1);
  const users = await getUsers(leagueId);
  const rosters = await getRosters(leagueId).catch(() => [] as SleeperRoster[]);
  onStep(2);
  const drafts = await get<SleeperDraft[]>('/league/' + leagueId + '/drafts').catch(() => [] as SleeperDraft[]);
  const draft = drafts && drafts.length ? await get<SleeperDraft>('/draft/' + drafts[0].draft_id) : null;
  const picks = draft ? await getDraftPicks(draft.draft_id).catch(() => [] as SleeperPick[]) : [];
  const traded = await getTradedPicks(leagueId).catch(() => [] as SleeperTradedPick[]);
  onStep(3);
  const players = await loadPlayerCatalog();
  onStep(4);
  return { league, users, rosters, draft, picks, traded, me: matchMe(users, username), players };
}
