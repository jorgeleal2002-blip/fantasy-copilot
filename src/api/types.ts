/** Shapes we actually read off the Sleeper public API. Everything is optional
 *  where Sleeper may omit it — the catalog in particular is sparse. */

export type Pos = 'QB' | 'RB' | 'WR' | 'TE';

/**
 * The two a roster has to fill and nobody agonises over.
 *
 * They are deliberately NOT part of `Pos`, and the reason is data rather than
 * taste: the Rating is built from market value, snap share, targets, yards
 * per touch, red-zone looks and an age curve. FantasyCalc does not price a
 * kicker — nobody trades one — and there is no snap count for a team defence.
 * Widening `Pos` would force all eleven metrics to be invented for them. They are
 * draftable, they occupy a starting spot, and that is the whole of what the
 * model can honestly say about them.
 */
export type FillPos = 'K' | 'DEF';
/** Anything a draft board can hold. */
export type DraftPos = Pos | FillPos;
/** The board's category picker: every draftable position, plus "all of them". */
export type PosFilter = 'ALL' | DraftPos;

export interface SleeperPlayer {
  player_id?: string;
  position?: string;
  full_name?: string;
  first_name?: string;
  last_name?: string;
  age?: number | null;
  team?: string | null;
  years_exp?: number | null;
  /** Inches as a string ("77"), or occasionally already written out. */
  height?: string | null;
  /** Pounds, as a string. */
  weight?: string | null;
  birth_date?: string | null;
  number?: number | string | null;
  /** Sleeper's internal SEARCH ordering over the whole catalogue — a relevance
   *  index, not an ADP. Only a last-resort fallback behind the market's rank. */
  search_rank?: number | null;
  injury_status?: string | null;
  active?: boolean;
  status?: string;
  /** 1 = starter on their NFL depth chart; higher means somebody is ahead of them */
  depth_chart_order?: number | null;
}

export type PlayerCatalog = Record<string, SleeperPlayer>;

export interface SleeperUser {
  user_id: string;
  display_name?: string;
  avatar?: string | null;
  metadata?: { team_name?: string; avatar?: string } | null;
}

export interface SleeperRoster {
  roster_id: number;
  /** The manager Sleeper considers the owner. Can be null on an orphan team. */
  owner_id: string;
  /** Anyone sharing the team. A co-owner never appears in `owner_id`, so a
   *  roster is only "yours" if you check both. */
  co_owners?: string[] | null;
  players?: string[] | null;
  starters?: string[] | null;
  /** On injured reserve or the taxi squad: held outside the roster's count. */
  reserve?: string[] | null;
  taxi?: string[] | null;
  /** The standings, as Sleeper keeps them. `fpts` is whole points and
   *  `fpts_decimal` the hundredths, stored apart. */
  settings?: {
    wins?: number;
    losses?: number;
    ties?: number;
    fpts?: number;
    fpts_decimal?: number;
    fpts_against?: number;
    fpts_against_decimal?: number;
    /** Potential points: the best lineup of every week, Sleeper's "Max PF". */
    ppts?: number;
    ppts_decimal?: number;
  } | null;
}

export interface SleeperLeague {
  league_id: string;
  name: string;
  season: string;
  avatar?: string | null;
  total_rosters?: number;
  roster_positions?: string[];
  scoring_settings?: Record<string, number>;
  settings?: {
    /** 0 redraft · 1 keeper · 2 dynasty */
    type?: number;
    taxi_slots?: number;
    max_keepers?: number;
    draft_rounds?: number;
    waiver_budget?: number;
    /** First week of THIS league's playoffs — the weeks it is actually decided
     *  in, which is not always the 15 everybody assumes. */
    playoff_week_start?: number;
    /** How many teams make them, which is how many weeks they run. */
    playoff_teams?: number;
    [k: string]: number | undefined;
  };
}

export interface SleeperDraft {
  draft_id: string;
  status?: string;
  type?: string;
  season?: string;
  settings?: { rounds?: number; [k: string]: number | undefined };
  /** user_id → draft slot */
  draft_order?: Record<string, number> | null;
  /** draft slot → roster_id */
  slot_to_roster_id?: Record<string, number> | null;
}

export interface SleeperPick {
  player_id: string;
  /** Whoever tapped the button — on a shared team that can be either manager,
   *  so it never identifies the TEAM. `roster_id` does. */
  picked_by?: string;
  roster_id?: number;
  round: number;
  pick_no: number;
  draft_slot?: number;
}

export interface SleeperTradedPick {
  season: string;
  round: number;
  /** roster the pick originally belongs to */
  roster_id: number;
  /** roster that owns it now */
  owner_id: number;
}

/**
 * One entry from /league/{id}/transactions/{week} — a trade, a waiver claim or
 * a free-agent move. Sleeper keys `adds` and `drops` by player id and values
 * them with the roster the player ARRIVES AT and the one he LEAVES, which is
 * the whole of the routing in a trade of any size.
 */
export interface SleeperTransaction {
  transaction_id?: string;
  type?: string;
  status?: string;
  /** The week, as Sleeper actually names it on a transaction. */
  leg?: number;
  week?: number;
  /** ms since epoch, when the trade actually went through */
  status_updated?: number;
  created?: number;
  roster_ids?: number[];
  /** player id → roster that receives him */
  adds?: Record<string, number> | null;
  /** player id → roster that gives him up */
  drops?: Record<string, number> | null;
  draft_picks?: {
    season?: string | number;
    round?: number;
    /** roster the pick originally belongs to */
    roster_id?: number;
    previous_owner_id?: number;
    owner_id?: number;
  }[] | null;
  waiver_budget?: { sender?: number; receiver?: number; amount?: number }[] | null;
}

/** Per-player season totals from /stats/nfl/regular/{year}. */
export interface SleeperStatLine {
  gp?: number;
  off_snp?: number;
  tm_off_snp?: number;
  rec?: number;
  rec_tgt?: number;
  rec_yd?: number;
  rush_att?: number;
  rush_yd?: number;
  pass_att?: number;
  pass_yd?: number;
  rush_rz_att?: number;
  rec_rz_tgt?: number;
  rush_td?: number;
  rec_td?: number;
  pass_td?: number;
  /* Only ever read off a WEEK's stat line, for the line under a player on the
   * scoreboard. A season total has no use for a completion count. */
  pass_cmp?: number;
  pass_int?: number;
  fum_lost?: number;
  fgm?: number;
  fga?: number;
  xpm?: number;
  xpa?: number;
  /** points a defence gave up */
  pts_allow?: number;
  sack?: number;
  int?: number;
  def_st_td?: number;
  pts_half_ppr?: number;
  pos_rank_half_ppr?: number;
}

export interface LeagueBundle {
  league: SleeperLeague;
  users: SleeperUser[];
  rosters: SleeperRoster[];
  draft: SleeperDraft | null;
  picks: SleeperPick[];
  traded: SleeperTradedPick[];
  me: SleeperUser;
  players: PlayerCatalog;
}

/** One row of api.fantasycalc.com/values/current. */
export interface FantasyCalcRow {
  value?: number;
  overallRank?: number;
  positionRank?: number;
  trend30Day?: number;
  player?: { sleeperId?: string; name?: string; position?: string };
}

/** One roster's week, as Sleeper reports it. Teams that face each other share
 *  a `matchup_id`; a team on a bye has one nobody else carries. */
export interface SleeperMatchup {
  roster_id: number;
  matchup_id: number | null;
  points: number | null;
  starters?: string[] | null;
  /** everyone on the roster that week — the bench is this minus the starters */
  players?: string[] | null;
  players_points?: Record<string, number> | null;
}

/** One game of the winners' bracket. */
export interface BracketGame {
  /** round, and the game's own number */
  r: number;
  m: number;
  /** roster ids, null until the game that sends them is over */
  t1?: number | null;
  t2?: number | null;
  w?: number | null;
  l?: number | null;
  /** the game each side is the winner or the loser of */
  t1_from?: { w?: number; l?: number } | null;
  t2_from?: { w?: number; l?: number } | null;
  /** the place it is played for; 1 is the title */
  p?: number | null;
}

/** Where the NFL season currently is. */
export interface SleeperNflState {
  week?: number;
  display_week?: number;
  season?: string;
  season_type?: string;
}
