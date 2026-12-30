// Rules engine for "The Art of Lying", played turn by turn like Bluff.
//
// A trick starts when the player in turn leads: they put down 1–4 cards and claim they are all the
// target rank, which they call themselves. Then the turn moves to the left, one player at a time. The player in turn may:
//   - call Bluff on one card of the most recent play,
//   - pass, or
//   - add 1–4 cards of their own, claimed as the same target.
// The trick ends after n+1 passes in a row (n = players): the turn goes all the way round, the last
// player who played may add more on top of their own claim or pass, and one more pass after that ends it.
// Then the pile is cleared and that player leads the next trick and calls a new target. Whoever wins a trick (everyone passes on
// their play, or they win a Bluff call) moves one step toward the eraser: three wins earn one use. A call ends the trick too: the loser picks
// up the pile and the winner leads.
//
// Everything secret lives here on the server: hands, the pile, and which played cards are fakes.
import {
  CARD_COLORS, ERASER_TRICKS, LIE_PALETTE, MAX_PLAYERS, cleanStroke, MAX_STROKES_PER_CANVAS, RANK_LABEL, SUITS, SUIT_SYMBOL, TIMES, isValidStroke,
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
  /** Fake points are paid once, when the next player lets the play stand. */
  settled: boolean;
  /** The player spent their eraser on this play, so they may erase on any of its cards. */
  erasing: boolean;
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
  private discarded = 0;
  private phase: LiePhase = 'lead';
  private round = 0;
  private roundWins: Record<string, number> = {};
  private targetRank: Rank = 1;
  private targetSuit: Suit | null = null;
  private targetCalled = false;
  /** Tricks won toward the next eraser, and whether an eraser is waiting to be used. */
  private eraserWins: Record<string, number> = {};
  private eraserReady: Record<string, boolean> = {};
  private activeIdx = 0;
  private leaderIdx = 0;
  private roundStartIdx = -1;
  private play: Play | null = null;
  private trickPlays = 0;
  private passes = 0;
  private roundWinnerId: string | null = null;
  private matchWinnerId: string | null = null;
  private rng: Rng;
  private render: (card: Card, strokes: Stroke[]) => string;

  constructor(private host: GameHost, private players: string[], private opts: LieOptions) {
    if (players.length < 2 || players.length > MAX_PLAYERS) throw new Error(`Art of Lying needs 2–${MAX_PLAYERS} players`);
    this.rng = opts.rng ?? Math.random;
    this.render = opts.render ?? ((c, s) => toDataUrl(tableCardPng(c, s)));
    for (const p of players) {
      this.roundWins[p] = 0;
      this.eraserWins[p] = 0;
      this.eraserReady[p] = false;
    }
  }

  start() {
    this.startRound();
  }

  // ---------- flow ----------

  private get activeId() {
    return this.players[this.activeIdx];
  }

  private next(idx: number) {
    return (idx + 1) % this.players.length; // play passes left
  }

  private isTarget(c: Card) {
    return c.rank === this.targetRank && (this.targetSuit === null || c.suit === this.targetSuit);
  }

  targetLabel() {
    return `${RANK_LABEL[this.targetRank]}${this.targetSuit ? SUIT_SYMBOL[this.targetSuit] : ''}`;
  }

  private startRound() {
    this.round++;
    this.roundWinnerId = null;
    const deck = shuffle(buildDeck(this.players.length), this.rng);
    const per = Math.floor(deck.length / this.players.length);
    this.players.forEach((p, i) => this.hands.set(p, sortHand(deck.slice(i * per, (i + 1) * per))));
    this.pile = deck.slice(per * this.players.length); // extras start the pile, face up
    this.discarded = 0;
    this.roundStartIdx = this.next(this.roundStartIdx);
    this.host.event(`Round ${this.round} — cards dealt${this.pile.length ? `, ${this.pile.length} extra to the pile` : ''}.`);
    this.startTrick(this.roundStartIdx);
  }

  /** A trick win counts toward the eraser. Once it's earned, wins don't stack until it's used. */
  private winTrick(playerId: string) {
    if (this.eraserReady[playerId]) return;
    this.eraserWins[playerId]++;
    if (this.eraserWins[playerId] >= ERASER_TRICKS) {
      this.eraserReady[playerId] = true;
      this.host.event(`${this.host.nameOf(playerId)} won ${ERASER_TRICKS} tricks and earned the eraser.`, 'good');
    }
  }

  /** A new trick led by the given seat. The leader calls its target when they play. */
  private startTrick(leaderIdx: number) {
    this.targetCalled = false;
    this.targetSuit = this.opts.hardMode ? SUITS[Math.floor(this.rng() * 4)] : null;
    this.leaderIdx = leaderIdx;
    this.activeIdx = leaderIdx;
    this.trickPlays = 0;
    this.passes = 0;
    this.play = null;
    this.phase = 'lead';
    this.host.setTimer(TIMES.lead, () => this.autoLead());
    this.host.changed();
  }

  /** The leader ran out of time: play one card for them, a real one if they hold it. */
  private autoLead() {
    const hand = this.hands.get(this.activeId)!;
    const card = hand[0];
    this.targetRank = card.rank; // call what they hold, honestly
    this.targetCalled = true;
    this.host.event(`${this.host.nameOf(this.activeId)} ran out of time — one card played for them.`, 'bad');
    this.doPlay(this.activeId, [card.id], true);
  }

  /** Someone puts cards down (leading or adding). */
  private doPlay(playerId: string, cardIds: number[], skipPaint = false) {
    if (this.play && !this.play.settled) this.settle(this.play); // adding lets the previous play stand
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
      settled: false,
      erasing: false,
    };
    this.trickPlays++;
    this.passes = 0;
    if (skipPaint || !this.host.isConnected(playerId)) return this.cardsDown();
    // Every play goes through the paint phase, honest ones included, and every card can be painted.
    this.phase = 'paint';
    this.host.setTimer(TIMES.paint, () => this.nextPaint(true));
    this.host.changed();
  }

  /** One timer covers the whole play: moving to the next card doesn't reset it. */
  private nextPaint(all = false) {
    const play = this.play!;
    play.paintPos = all ? play.cards.length : play.paintPos + 1;
    if (play.paintPos < play.cards.length) {
      this.host.changed();
      return;
    }
    const left = TIMES.minPaint - (Date.now() - play.paintStartedAt) / 1000;
    if (left > 0.25) {
      this.host.setTimer(left, () => this.cardsDown());
      this.host.changed();
    } else this.cardsDown();
  }

  /** The play hits the table face up; the next player decides what to do about it. */
  private cardsDown() {
    const play = this.play!;
    play.images = play.cards.map((c, i) => this.render(c, play.strokes[i]));
    this.pile.push(...play.cards);
    const n = play.cards.length;
    this.host.event(`${this.host.nameOf(play.playerId)} plays ${n} card${n > 1 ? 's' : ''}: "${n > 1 ? 'all ' : ''}${this.targetLabel()}".`);
    this.giveTurn(this.next(this.players.indexOf(play.playerId)));
  }

  /** Hand the turn to a seat that responds to the most recent play. */
  private giveTurn(idx: number) {
    const play = this.play!;
    this.activeIdx = idx;
    this.phase = 'respond';
    if (!this.host.isConnected(this.activeId)) {
      this.host.setTimer(1, () => this.pass(this.activeId, true));
    } else this.host.setTimer(TIMES.respond, () => this.pass(this.activeId, true));
    this.host.changed();
  }

  /** The most recent play stands: pay its uncaught fakes. */
  private settle(play: Play, except = -1) {
    if (play.settled) return;
    play.settled = true;
    const uncaught = play.fakes.filter((i) => i !== except).length;
    if (uncaught) this.host.award(play.playerId, POINTS.uncaughtFake * uncaught, 'fakes nobody caught');
  }

  private pass(playerId: string, timedOut = false) {
    const play = this.play!;
    this.host.event(`${this.host.nameOf(playerId)} ${timedOut ? 'ran out of time and passed' : 'passes'}.`);
    this.settle(play);
    // The last player to play emptied their hand and the play stood: they win the round.
    if (this.hands.get(play.playerId)!.length === 0) return this.winRound(play.playerId);
    this.passes++;
    if (this.passes >= this.players.length + 1) return this.endTrick(); // n+1 passes in a row
    this.giveTurn(this.next(this.activeIdx));
  }

  private endTrick() {
    const last = this.play!.playerId;
    this.discarded += this.pile.length;
    this.host.event(`Everyone passed. ${this.pile.length} cards are cleared and ${this.host.nameOf(last)} leads.`);
    this.pile = [];
    this.phase = 'trickEnd';
    this.winTrick(last);
    this.host.setTimer(TIMES.trickEnd, () => this.startTrick(this.players.indexOf(last)));
    this.host.changed();
  }

  private resolveCall(by: string, index: number) {
    const play = this.play!;
    play.call = { by, index };
    const card = play.cards[index];
    const painted = !this.isTarget(card);
    play.revealed = { index, card, painted, realImage: toDataUrl(baseCardPng(card)) };
    const liar = play.playerId;
    const loser = painted ? liar : by;
    const winner = painted ? by : liar;
    const pileSize = this.pile.length;
    this.hands.set(loser, sortHand([...this.hands.get(loser)!, ...this.pile]));
    this.pile = [];
    if (painted) {
      this.host.award(by, POINTS.correctCall, 'correct call');
      this.host.event(`"Bluff!" — ${this.host.nameOf(by)} was right. ${this.host.nameOf(liar)} picks up ${pileSize} cards.`, 'good');
    } else {
      this.host.award(by, POINTS.wrongCall, 'wrong call');
      this.host.event(`"Bluff!" — but it was real. ${this.host.nameOf(by)} picks up ${pileSize} cards.`, 'bad');
    }
    this.settle(play, index);
    this.winTrick(winner);
    this.phase = 'reveal';
    this.host.setTimer(TIMES.reveal, () => {
      if (this.hands.get(liar)!.length === 0) return this.winRound(liar); // a true last play wins
      this.startTrick(this.players.indexOf(winner)); // whoever won the call leads
    });
    this.host.changed();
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

  // ---------- what the player in turn may do ----------

  private canAdd(playerId: string) {
    return this.phase === 'respond' && playerId === this.activeId && !!this.play && this.hands.get(this.play.playerId)!.length > 0;
  }

  handle(playerId: string, action: Action): string | null {
    const play = this.play;
    switch (action.type) {
      case 'play': {
        const leading = this.phase === 'lead' && playerId === this.activeId;
        if (!leading && !this.canAdd(playerId)) {
          if (playerId !== this.activeId) return "It's not your turn.";
          if (this.phase === 'respond') return 'Their last card is down: call Bluff or pass.';
          return 'Not the time to play cards.';
        }
        const ids = action.cardIds;
        if (!Array.isArray(ids) || ids.length < 1 || ids.length > 4) return 'Play 1 to 4 cards.';
        if (new Set(ids).size !== ids.length) return 'Duplicate cards.';
        const hand = this.hands.get(playerId)!;
        if (!ids.every((id) => hand.some((c) => c.id === id))) return "You don't hold those cards.";
        if (leading) {
          const r = action.rank;
          if (!Number.isInteger(r) || (r as number) < 1 || (r as number) > 13) return 'Call a target rank for this trick.';
          this.targetRank = r as Rank;
          this.targetCalled = true;
        }
        this.doPlay(playerId, ids);
        return null;
      }
      case 'pass': {
        if (this.phase !== 'respond' || playerId !== this.activeId) return "It's not your turn.";
        this.pass(playerId);
        return null;
      }
      case 'call': {
        if (this.phase !== 'respond' || !play) return 'Nothing to call right now.';
        if (playerId !== this.activeId) return 'Only the player in turn can call Bluff.';
        if (playerId === play.playerId) return "You can't call your own cards.";
        if (!Number.isInteger(action.index) || action.index < 0 || action.index >= play.cards.length) return 'No such card.';
        this.resolveCall(playerId, action.index);
        return null;
      }
      case 'stroke': {
        if (this.phase !== 'paint' || !play || playerId !== play.playerId) return 'Not painting now.';
        if (play.paintPos >= play.cards.length) return 'Nothing left to paint.';
        if (!isValidStroke(action.stroke, LIE_PALETTE)) return 'Invalid stroke.';
        const strokes = play.strokes[play.paintPos];
        if (strokes.length >= MAX_STROKES_PER_CANVAS) return 'Too many strokes.';
        if (action.stroke.erase && !play.erasing) {
          if (!this.eraserReady[playerId]) return `Win ${ERASER_TRICKS} tricks to earn the eraser.`;
          // Spend it: erasing is open for the rest of this play, then the count starts again.
          this.eraserReady[playerId] = false;
          this.eraserWins[playerId] = 0;
          play.erasing = true;
        }
        strokes.push(cleanStroke(action.stroke, CARD_COLORS.paper));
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
    const myTurn = viewerId === this.activeId;
    return {
      kind: 'lying',
      phase: this.phase,
      round: this.round,
      roundWins: { ...this.roundWins },
      target: { rank: this.targetRank, suit: this.targetSuit },
      targetCalled: this.targetCalled,
      activeId: this.activeId,
      leaderId: this.players[this.leaderIdx],
      handCounts: Object.fromEntries(this.players.map((p) => [p, this.hands.get(p)?.length ?? 0])),
      pileCount: this.pile.length,
      discarded: this.discarded,
      trick: { plays: this.trickPlays, passes: this.passes },
      // During painting the new play isn't on the table yet: keep showing nothing until it lands.
      play: play && play.images
        ? { playerId: play.playerId, count: play.cards.length, images: play.images, call: play.call, revealed: play.revealed }
        : play
          ? { playerId: play.playerId, count: play.cards.length, images: null, call: null, revealed: null }
          : null,
      roundWinnerId: this.roundWinnerId,
      matchWinnerId: this.matchWinnerId,
      you: {
        hand: this.hands.get(viewerId) ?? [],
        paint,
        waiting: painting && !paint,
        canLead: this.phase === 'lead' && myTurn,
        canCall: this.phase === 'respond' && myTurn && play?.playerId !== viewerId, // never on your own play
        canPass: this.phase === 'respond' && myTurn,
        canAdd: this.canAdd(viewerId),
        eraser: {
          ready: this.eraserReady[viewerId] ?? false,
          inUse: painting && !!play?.erasing,
          progress: this.eraserWins[viewerId] ?? 0,
        },
      },
    };
  }

  // test helpers
  _debug() {
    return { hands: this.hands, pile: this.pile, play: this.play, targetRank: this.targetRank, eraserWins: this.eraserWins, eraserReady: this.eraserReady, phase: this.phase, activeIdx: this.activeIdx };
  }

  dispose() {
    this.host.clearTimer();
  }
}

function sortHand(cards: Card[]) {
  return cards.sort((a, b) => a.rank - b.rank || a.suit.localeCompare(b.suit));
}
