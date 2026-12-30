// Types and constants shared by the server and the client.
// The server is authoritative: clients only ever send `Action`s and render `ClientState`.

/** Seats per room. Art of Lying plays 2–8, Who's the Impostor 3–8. */
export const MAX_PLAYERS = 8;

export type Suit = 'S' | 'H' | 'D' | 'C';
export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const SUIT_NAME: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };

/** 1 = Ace … 11 = Jack, 12 = Queen, 13 = King */
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
export const RANK_LABEL: Record<number, string> = {
  1: 'A', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K',
};

export interface Card {
  /** Unique within a match (two decks give two copies of each face). */
  id: number;
  rank: Rank;
  suit: Suit;
}

export const cardCode = (c: { rank: number; suit: Suit }) => `${RANK_LABEL[c.rank]}${c.suit}`;

/** Bump whenever the card artwork changes, so browsers stop showing cached copies of the old design. */
export const CARD_ART_VERSION = 5;
/** Public URL of a card face (or just its border, used by the paint canvas). */
export const cardImageUrl = (c: { rank: number; suit: Suit } | string, part: 'face' | 'border' = 'face') =>
  `/cards/v${CARD_ART_VERSION}/${typeof c === 'string' ? c : cardCode(c)}${part === 'border' ? '-border' : ''}.png`;

// ---------- Painting ----------

/** Card canvas is a fixed coordinate space so painted cards match real ones exactly. */
export const CARD_W = 250;
export const CARD_H = 350;

/** The exact inks printed on the cards. `paper` is what the eraser paints with. */
export const CARD_COLORS = { red: "#c3202b", ink: "#2b2622", green: "#3fae49", paper: "#ece6d8" } as const;
/** The paper colour is not a paint: covering ink takes the eraser, which has to be earned. */
export const LIE_PALETTE = [CARD_COLORS.red, CARD_COLORS.ink, CARD_COLORS.green] as const;
export const IMPOSTOR_PALETTE = [
  '#111111', '#ffffff', '#c8102e', '#f08a24', '#f2c12e', '#2e9e5b', '#2a6fdb', '#7b4bc4', '#8b5a2b',
] as const;
/** Brush and eraser widths can be anything in this range. 10 matches the ink of the printed rank. */
export const BRUSH_MIN = 2;
export const BRUSH_MAX = 40;
export const BRUSH_DEFAULT = 10;
/** Tricks you must win to earn one use of the eraser in The Art of Lying. */
export const ERASER_TRICKS = 3;
export const MAX_POINTS_PER_STROKE = 600;
export const MAX_STROKES_PER_CANVAS = 400;

export interface Stroke {
  color: string;
  width: number;
  /** Flat list [x0, y0, x1, y1, …] in canvas coordinates. */
  points: number[];
  /** An eraser stroke: the server paints it in the surface's own paper colour, whatever colour was sent. */
  erase?: boolean;
}

// ---------- Rooms ----------

export type GameMode = 'lying' | 'impostor';

export interface RoomOptions {
  mode: GameMode;
  /** Art of Lying house rule: the target suit is fixed too. */
  hardMode: boolean;
}

export interface PublicPlayer {
  id: string;
  name: string;
  seat: number;
  connected: boolean;
  isHost: boolean;
  /** Points earned in this room (both modes). */
  score: number;
}

export interface ChatMessage {
  id: number;
  playerId: string | null; // null = system
  name: string;
  text: string;
  at: number;
}

export interface GameEvent {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
}

// ---------- Art of Lying ----------

/**
 * Turn by turn, like Bluff:
 * - lead: the player in turn starts a trick: they call a target rank and play 1–4 cards claimed as it.
 * - respond: the next player calls Bluff on the last play, passes, or adds their own cards.
 * - trickEnd: everyone passed; the pile is cleared and the last player to play leads.
 */
export type LiePhase = 'lead' | 'respond' | 'paint' | 'reveal' | 'trickEnd' | 'roundEnd' | 'matchEnd';

export interface LiePlayView {
  playerId: string;
  count: number;
  /** Flattened PNGs of every played card, real and painted alike. Sent once painting is done. */
  images: string[] | null;
  call: { by: string; index: number } | null;
  revealed: { index: number; card: Card; painted: boolean; realImage: string } | null;
}

export interface LieState {
  kind: 'lying';
  phase: LiePhase;
  round: number;
  roundWins: Record<string, number>;
  target: { rank: Rank; suit: Suit | null };
  /** False while the leader is still choosing which rank to call for this trick. */
  targetCalled: boolean;
  activeId: string;
  /** Who started the current trick. */
  leaderId: string;
  handCounts: Record<string, number>;
  pileCount: number;
  /** Cards cleared from the game when everyone passed. */
  discarded: number;
  /** Plays and passes in the current trick. */
  trick: { plays: number; passes: number };
  /** The most recent play: the one the player in turn may call. */
  play: LiePlayView | null;
  roundWinnerId: string | null;
  matchWinnerId: string | null;
  /** Only filled for the viewer. */
  you: {
    hand: Card[];
    /** isReal: this card really is the target, so painting it is optional (a decoy). */
    paint: { card: Card; index: number; total: number; strokes: Stroke[]; isReal: boolean } | null;
    /** The active player has nothing (left) to paint and is waiting out the pause that hides it. */
    waiting: boolean;
    /** What the viewer may do right now. */
    canLead: boolean;
    canCall: boolean;
    canPass: boolean;
    canAdd: boolean;
    /** The eraser is earned: win ERASER_TRICKS tricks for one use (one painting turn). */
    eraser: { ready: boolean; inUse: boolean; progress: number };
  };
}

// ---------- Who's the Impostor ----------

/** 'discuss' is discussion and voting at once: chat, change your vote, it closes when time is up or everyone has voted. */
export type ImpostorPhase = 'roles' | 'draw' | 'discuss' | 'voteResult' | 'guess' | 'end';

export interface ImpostorState {
  kind: 'impostor';
  phase: ImpostorPhase;
  category: string;
  drawRound: number; // 1..3
  drawerId: string | null;
  order: string[];
  canvases: Record<string, Stroke[]>;
  voted: string[]; // who has voted (targets stay hidden until the result)
  out: string[]; // caught impostors
  lastVote: { targetId: string | null; tally: Record<string, number>; wasImpostor: boolean } | null;
  guessBy: string | null;
  lastGuess: { by: string; text: string; correct: boolean } | null;
  winner: 'innocents' | 'impostors' | null;
  /** Revealed at the end only. */
  impostorIds: string[] | null;
  word: string | null;
  /** Impostors get a hint close to the word instead of the word itself. */
  you: { role: 'innocent' | 'impostor'; word: string | null; hint: string | null; votedFor: string | null };
}

export type GameState = LieState | ImpostorState;

export interface ClientState {
  code: string;
  youId: string;
  players: PublicPlayer[];
  options: RoomOptions;
  game: GameState | null;
  chat: ChatMessage[];
  /** Phase deadline in server time (ms) and the server clock when this state was sent. */
  endsAt: number | null;
  serverNow: number;
}

// ---------- Actions (client -> server) ----------

export type Action =
  /** When leading, rank is the target you call for the trick. */
  | { type: 'play'; cardIds: number[]; rank?: Rank }
  | { type: 'stroke'; stroke: Stroke }
  | { type: 'undo' }
  /** Finish this card; with all: true, put every remaining card down unpainted. */
  | { type: 'paintDone'; all?: boolean }
  | { type: 'call'; index: number }
  | { type: 'pass' }
  | { type: 'drawDone' }
  | { type: 'vote'; targetId: string }
  | { type: 'guess'; text: string }
  | { type: 'report'; targetId: string; reason: string };

export interface Ack<T = unknown> {
  ok: boolean;
  error?: string;
  data?: T;
}

// ---------- Timing (seconds) ----------

export const TIMES = {
  lead: 30,
  respond: 25,
  trickEnd: 3,
  /** One minute to paint the whole play, however many cards. */
  paint: 60,
  /** Every play pauses at least this long, so an honest play can't be told apart from a quick paint job. */
  minPaint: 6,
  reveal: 4,
  roundEnd: 6,
  roles: 6,
  drawTurn: 60,
  /** Discussion and voting share one window. */
  discuss: 90,
  rediscuss: 45,
  voteResult: 5,
  guess: 25,
};

/**
 * Checks a stroke's shape. A stroke that wanders off the card is fine (a finger easily slides past
 * the edge while erasing a corner): `cleanStroke` pins those points to the edge instead of throwing
 * the whole stroke away.
 */
export const isValidStroke = (s: unknown, palette: readonly string[]): s is Stroke => {
  if (!s || typeof s !== 'object') return false;
  const st = s as Stroke;
  if (!st.erase && !palette.includes(st.color)) return false;
  if (typeof st.width !== 'number' || !Number.isFinite(st.width) || st.width < BRUSH_MIN || st.width > BRUSH_MAX) return false;
  if (!Array.isArray(st.points) || st.points.length < 2 || st.points.length % 2 !== 0) return false;
  if (st.points.length > MAX_POINTS_PER_STROKE * 2) return false;
  for (let i = 0; i < st.points.length; i++) {
    const v = st.points[i];
    if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 5000) return false;
  }
  return true;
};

/** The stroke as the server stores it: eraser strokes in the given paper colour, points kept on the card. */
export const cleanStroke = (s: Stroke, paper: string): Stroke => ({
  color: s.erase ? paper : s.color,
  width: Math.round(s.width * 10) / 10,
  points: s.points.map((v, i) => Math.round(Math.min(i % 2 ? CARD_H : CARD_W, Math.max(0, v)) * 10) / 10),
  ...(s.erase ? { erase: true } : {}),
});
