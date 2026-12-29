// Rules engine for "The Art of Lying".
// Everything secret lives here on the server: hands, the pile, and which played cards are painted fakes.
import {
  LIE_PALETTE, MAX_PLAYERS, MAX_STROKES_PER_CANVAS, RANK_LABEL, SUITS, SUIT_SYMBOL, TIMES, isValidStroke,
  type Action, type Card, type LiePhase, type LieState, type Rank, type Stroke, type Suit,
} from '../../../shared/types.ts';
import { baseCardPng, tableCardPng, toDataUrl } from '../render.ts';
import { shuffle, type Game, type GameHost, type Rng } from './host.ts';

export const ROUNDS_TO_WIN = 2; // best of 3
export const POINTS = { uncaughtFake: 3, correctCall: 2, wrongCall: -2, roundWin: 10 };

export function buildDeck(players: number): Card[] {
  const decks = players >= 5 ? 2 : 1; // 104 cards still deal 13 each to 8 players
  const cards: Card[] = [];
  let id = 0;
  for (let d = 0; d < decks; d++)
    for (const suit of SUITS)
      for (let rank = 1; rank <= 13; rank++) cards.push({ id: id++, rank: rank as Rank, suit });
  return cards;
}

interface Play {
  playerId: string;
  cards: Card[];
  strokes: Stroke[][];
  /** Indices of cards that are not the target (the lies). */
  fakes: number[];
  /** Every played card can be painted, real ones too, so picking up the brush doesn't give you away. */
  paintPos: number;
  paintStartedAt: number;
  images: string[] | null;
  call: { by: string; index: number } | null;
  revealed: { index: number; card: Card; painted: boolean; realImage: string } | null;
}

export interface LieOptions {
  hardMode: boolean;
  rng?: Rng;
  /** Tests can swap the PNG renderer for something cheap. */
  render?: (card: Card, strokes: Stroke[]) => string;
}

export class ArtOfLying implements Game {
  private hands = new Map<string, Card[]>();
  private pile: Card[] = [];
  private phase: LiePhase = 'choose';
  private round = 0;
  private roundWins: Record<string, number> = {};
  private targetRank: Rank = 1;
  private targetSuit: Suit | null = null;
  private activeIdx = 0;
  private roundStartIdx = -1;
  private play: Play | null = null;
  private roundWinnerId: string | null = null;
  private matchWinnerId: string | null = null;
  private rng: Rng;
  private render: (card: Card, strokes: Stroke[]) => string;

  constructor(private host: GameHost, private players: string[], private opts: LieOptions) {
    if (players.length < 2 || players.length > MAX_PLAYERS) throw new Error(`Art of Lying needs 2–${MAX_PLAYERS} players`);
    this.rng = opts.rng ?? Math.random;
    this.render = opts.render ?? ((c, s) => toDataUrl(tableCardPng(c, s)));
    for (const p of players) this.roundWins[p] = 0;
  }

  start() {
    this.startRound();
  }

  // ---------- flow ----------

  private startRound() {
    this.round++;
    this.roundWinnerId = null;
    const deck = shuffle(buildDeck(this.players.length), this.rng);
    const per = Math.floor(deck.length / this.players.length);
    this.players.forEach((p, i) => this.hands.set(p, sortHand(deck.slice(i * per, (i + 1) * per))));
    this.pile = deck.slice(per * this.players.length); // extras start the pile, face up
    this.targetRank = 1;
    this.roundStartIdx = (this.roundStartIdx + 1) % this.players.length;
    this.activeIdx = this.roundStartIdx;
    this.host.event(`Round ${this.round} — cards dealt${this.pile.length ? `, ${this.pile.length} extra to the pile` : ''}.`);
    this.startTurn();
  }

  private startTurn() {
    this.phase = 'choose';
    this.play = null;
    this.targetSuit = this.opts.hardMode ? SUITS[Math.floor(this.rng() * 4)] : null;
    this.host.setTimer(TIMES.choose, () => this.autoPlay());
    this.host.changed();
  }

  private get activeId() {
    return this.players[this.activeIdx];
  }

  private isTarget(c: Card) {
    return c.rank === this.targetRank && (this.targetSuit === null || c.suit === this.targetSuit);
  }

  targetLabel() {
    return `${RANK_LABEL[this.targetRank]}${this.targetSuit ? SUIT_SYMBOL[this.targetSuit] : ''}`;
  }

  /** The active player ran out of time: play one card for them, a real one if they hold it. */
  private autoPlay() {
    const hand = this.hands.get(this.activeId)!;
    const card = hand.find((c) => this.isTarget(c)) ?? hand[0];
    this.host.event(`${this.host.nameOf(this.activeId)} ran out of time — one card played for them.`, 'bad');
    this.doPlay(this.activeId, [card.id], true);
  }

  private doPlay(playerId: string, cardIds: number[], skipPaint = false) {
    const hand = this.hands.get(playerId)!;
    const cards = cardIds.map((id) => hand.find((c) => c.id === id)!);
    this.hands.set(playerId, hand.filter((c) => !cardIds.includes(c.id)));
    this.play = {
      playerId,
      cards,
      strokes: cards.map(() => []),
      fakes: cards.map((c, i) => (this.isTarget(c) ? -1 : i)).filter((i) => i >= 0),
      paintPos: 0,
      paintStartedAt: Date.now(),
      images: null,
      call: null,
      revealed: null,
    };
    if (skipPaint || !this.host.isConnected(playerId)) return this.toInspect();
    // Every play goes through the paint phase, honest ones included, and every card can be painted.
    this.phase = 'paint';
    this.host.setTimer(TIMES.paintPerCard, () => this.nextPaint());
    this.host.changed();
  }

  private nextPaint(all = false) {
    const play = this.play!;
    play.paintPos = all ? play.cards.length : play.paintPos + 1;
    if (play.paintPos < play.cards.length) {
      this.host.setTimer(TIMES.paintPerCard, () => this.nextPaint());
      this.host.changed();
      return;
    }
    const left = TIMES.minPaint - (Date.now() - play.paintStartedAt) / 1000;
    if (left > 0.25) {
      this.host.setTimer(left, () => this.toInspect());
      this.host.changed();
    } else this.toInspect();
  }

  private toInspect() {
    const play = this.play!;
    play.images = play.cards.map((c, i) => this.render(c, play.strokes[i]));
    this.pile.push(...play.cards);
    this.phase = 'inspect';
    const n = play.cards.length;
    this.host.event(`${this.host.nameOf(play.playerId)} plays ${n} card${n > 1 ? 's' : ''}: "${n > 1 ? 'all ' : ''}${this.targetLabel()}".`);
    this.host.setTimer(TIMES.inspect, () => this.resolveNoCall());
    this.host.changed();
  }

  private resolveNoCall() {
    const play = this.play!;
    if (play.fakes.length) this.host.award(play.playerId, POINTS.uncaughtFake * play.fakes.length, 'fakes nobody caught');
    this.host.event('Nobody called. The cards stay in the pile.');
    this.afterTurn();
  }

  private resolveCall(by: string, index: number) {
    const play = this.play!;
    play.call = { by, index };
    const card = play.cards[index];
    const painted = !this.isTarget(card);
    play.revealed = { index, card, painted, realImage: toDataUrl(baseCardPng(card)) };
    const liar = play.playerId;
    const pickedUpBy = painted ? liar : by;
    const pileSize = this.pile.length;
    this.hands.set(pickedUpBy, sortHand([...this.hands.get(pickedUpBy)!, ...this.pile]));
    this.pile = [];
    const uncaught = play.fakes.filter((i) => i !== index).length;
    if (painted) {
      this.host.award(by, POINTS.correctCall, 'correct call');
      this.host.event(`"Liar!" — ${this.host.nameOf(by)} was right. ${this.host.nameOf(liar)} picks up ${pileSize} cards.`, 'good');
    } else {
      this.host.award(by, POINTS.wrongCall, 'wrong call');
      this.host.event(`"Liar!" — but it was real. ${this.host.nameOf(by)} picks up ${pileSize} cards.`, 'bad');
    }
    if (uncaught) this.host.award(liar, POINTS.uncaughtFake * uncaught, 'fakes nobody caught');
    this.phase = 'reveal';
    this.host.setTimer(TIMES.reveal, () => this.afterTurn());
    this.host.changed();
  }

  private afterTurn() {
    const liar = this.play!.playerId;
    if (this.hands.get(liar)!.length === 0) return this.winRound(liar);
    this.targetRank = ((this.targetRank % 13) + 1) as Rank;
    this.activeIdx = (this.activeIdx + 1) % this.players.length; // play passes left
    this.startTurn();
  }

  private winRound(winner: string) {
    this.roundWins[winner]++;
    this.roundWinnerId = winner;
    this.host.award(winner, POINTS.roundWin, 'won the round');
    this.host.event(`${this.host.nameOf(winner)} got rid of every card and wins round ${this.round}!`, 'good');
    if (this.roundWins[winner] >= ROUNDS_TO_WIN) {
      this.phase = 'matchEnd';
      this.matchWinnerId = winner;
      this.host.clearTimer();
      this.host.event(`${this.host.nameOf(winner)} wins the match!`, 'good');
      this.host.changed();
      this.host.finished();
      return;
    }
    this.phase = 'roundEnd';
    this.host.setTimer(TIMES.roundEnd, () => this.startRound());
    this.host.changed();
  }

  // ---------- actions ----------

  handle(playerId: string, action: Action): string | null {
    const play = this.play;
    switch (action.type) {
      case 'play': {
        if (this.phase !== 'choose') return 'Not the time to play cards.';
        if (playerId !== this.activeId) return "It's not your turn.";
        const ids = action.cardIds;
        if (!Array.isArray(ids) || ids.length < 1 || ids.length > 4) return 'Play 1 to 4 cards.';
        if (new Set(ids).size !== ids.length) return 'Duplicate cards.';
        const hand = this.hands.get(playerId)!;
        if (!ids.every((id) => hand.some((c) => c.id === id))) return "You don't hold those cards.";
        this.doPlay(playerId, ids);
        return null;
      }
      case 'stroke': {
        if (this.phase !== 'paint' || !play || playerId !== play.playerId) return 'Not painting now.';
        if (play.paintPos >= play.cards.length) return 'Nothing left to paint.';
        if (!isValidStroke(action.stroke, LIE_PALETTE)) return 'Invalid stroke.';
        const strokes = play.strokes[play.paintPos];
        if (strokes.length >= MAX_STROKES_PER_CANVAS) return 'Too many strokes.';
        const { color, width, points } = action.stroke;
        strokes.push({ color, width, points: points.map((n) => Math.round(n * 10) / 10) });
        return null;
      }
      case 'undo': {
        if (this.phase !== 'paint' || !play || playerId !== play.playerId) return 'Not painting now.';
        if (play.paintPos >= play.cards.length) return 'Nothing left to paint.';
        play.strokes[play.paintPos].pop();
        return null;
      }
      case 'paintDone': {
        if (this.phase !== 'paint' || !play || playerId !== play.playerId) return 'Not painting now.';
        if (play.paintPos >= play.cards.length) return 'Hold on — keep a straight face.';
        this.nextPaint(action.all === true);
        return null;
      }
      case 'call': {
        if (this.phase !== 'inspect' || !play) return 'Nothing to call right now.';
        if (playerId === play.playerId) return "You can't call your own cards.";
        if (play.call) return 'Someone already called.';
        if (!Number.isInteger(action.index) || action.index < 0 || action.index >= play.cards.length) return 'No such card.';
        this.resolveCall(playerId, action.index);
        return null;
      }
      default:
        return 'Unknown action.';
    }
  }

  /** Others must not see the per-card paint timer: how long each card took could give a lie away. */
  hidesTimerFrom(viewerId: string) {
    return this.phase === 'paint' && this.play?.playerId !== viewerId;
  }

  strokesOf(playerId: string): Stroke[][] {
    return this.play && this.play.playerId === playerId ? this.play.strokes : [];
  }

  view(viewerId: string): LieState {
    const play = this.play;
    const painting = this.phase === 'paint' && !!play && play.playerId === viewerId;
    const paint =
      painting && play && play.paintPos < play.cards.length
        ? {
            card: play.cards[play.paintPos],
            index: play.paintPos,
            total: play.cards.length,
            strokes: play.strokes[play.paintPos],
            isReal: this.isTarget(play.cards[play.paintPos]),
          }
        : null;
    return {
      kind: 'lying',
      phase: this.phase,
      round: this.round,
      roundWins: { ...this.roundWins },
      target: { rank: this.targetRank, suit: this.targetSuit },
      activeId: this.activeId,
      handCounts: Object.fromEntries(this.players.map((p) => [p, this.hands.get(p)?.length ?? 0])),
      pileCount: this.pile.length,
      play: play
        ? { playerId: play.playerId, count: play.cards.length, images: play.images, call: play.call, revealed: play.revealed }
        : null,
      roundWinnerId: this.roundWinnerId,
      matchWinnerId: this.matchWinnerId,
      you: {
        hand: this.hands.get(viewerId) ?? [],
        paint,
        calledThisTurn: !!play?.call && play.call.by === viewerId,
        waiting: painting && !paint,
      },
    };
  }

  // test helpers
  _debug() {
    return { hands: this.hands, pile: this.pile, play: this.play, targetRank: this.targetRank, phase: this.phase };
  }

  dispose() {
    this.host.clearTimer();
  }
}

function sortHand(cards: Card[]) {
  return cards.sort((a, b) => a.rank - b.rank || a.suit.localeCompare(b.suit));
}
