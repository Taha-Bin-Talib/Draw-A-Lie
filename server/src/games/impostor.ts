// Rules engine for "Who's the Impostor?".
import {
  IMPOSTOR_PALETTE, MAX_PLAYERS, MAX_STROKES_PER_CANVAS, TIMES, isValidStroke,
  type Action, type ImpostorPhase, type ImpostorState, type Stroke,
} from '../../../shared/types.ts';
import words from '../words.json' with { type: 'json' };
import { shuffle, type Game, type GameHost, type Rng } from './host.ts';

export const DRAW_ROUNDS = 3;
export const POINTS = { votedImpostor: 5, survived: 8, guessed: 4 };
/** category -> word -> hint shown to the impostors */
export const WORDS = words as Record<string, Record<string, string>>;

/** 1 impostor for 3–4 players, 2 for 5–8. */
export const impostorCount = (players: number) => (players >= 5 ? 2 : 1);
export const normalizeWord = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export interface ImpostorOptions {
  rng?: Rng;
  /** Force a word, for tests. */
  word?: { category: string; word: string; hint?: string };
}

export class Impostor implements Game {
  private phase: ImpostorPhase = 'roles';
  private impostors: Set<string>;
  private category: string;
  private word: string;
  private hint: string;
  private order: string[];
  private drawRound = 1;
  private drawPos = 0;
  private canvases = new Map<string, Stroke[]>();
  private votes = new Map<string, string>();
  private out = new Set<string>();
  private lastVote: ImpostorState['lastVote'] = null;
  private guessBy: string | null = null;
  private lastGuess: ImpostorState['lastGuess'] = null;
  private winner: ImpostorState['winner'] = null;

  constructor(private host: GameHost, private players: string[], opts: ImpostorOptions = {}) {
    if (players.length < 3 || players.length > MAX_PLAYERS) throw new Error(`Who's the Impostor needs 3–${MAX_PLAYERS} players`);
    const rng = opts.rng ?? Math.random;
    this.impostors = new Set(shuffle(players, rng).slice(0, impostorCount(players.length)));
    if (opts.word) {
      this.category = opts.word.category;
      this.word = opts.word.word;
      this.hint = opts.word.hint ?? WORDS[this.category]?.[this.word] ?? this.category;
    } else {
      const cats = Object.keys(WORDS);
      this.category = cats[Math.floor(rng() * cats.length)];
      const list = Object.keys(WORDS[this.category]);
      this.word = list[Math.floor(rng() * list.length)];
      this.hint = WORDS[this.category][this.word];
    }
    this.order = players.slice();
    for (const p of players) this.canvases.set(p, []);
  }

  start() {
    this.phase = 'roles';
    const n = this.impostors.size;
    this.host.event(`${n} impostor${n > 1 ? 's are' : ' is'} hiding among you. Category: ${this.category}.`);
    this.host.setTimer(TIMES.roles, () => this.beginDrawTurn());
    this.host.changed();
  }

  private get drawerId() {
    return this.order[this.drawPos];
  }

  private beginDrawTurn() {
    this.phase = 'draw';
    if (!this.host.isConnected(this.drawerId)) return this.nextDrawer();
    this.host.setTimer(TIMES.drawTurn, () => this.nextDrawer());
    this.host.changed();
  }

  private nextDrawer() {
    this.drawPos++;
    if (this.drawPos >= this.order.length) {
      this.drawPos = 0;
      this.drawRound++;
      if (this.drawRound > DRAW_ROUNDS) return this.beginDiscussion(TIMES.discuss);
    }
    this.beginDrawTurn();
  }

  /** Discussion and voting happen together. Votes can change until time runs out or everyone has voted. */
  private beginDiscussion(seconds: number) {
    this.phase = 'discuss';
    this.votes.clear();
    this.host.event('Discuss and vote — who is faking it?');
    this.host.setTimer(seconds, () => this.tally());
    this.host.changed();
  }

  private voters() {
    return this.players.filter((p) => !this.out.has(p));
  }

  private tally() {
    const tally: Record<string, number> = {};
    for (const t of this.votes.values()) tally[t] = (tally[t] ?? 0) + 1;
    const max = Math.max(0, ...Object.values(tally));
    const top = Object.keys(tally).filter((k) => tally[k] === max);
    const targetId = max > 0 && top.length === 1 ? top[0] : null;
    const wasImpostor = !!targetId && this.impostors.has(targetId);
    this.lastVote = { targetId, tally, wasImpostor };
    if (wasImpostor) {
      for (const [voter, t] of this.votes)
        if (t === targetId && !this.impostors.has(voter)) this.host.award(voter, POINTS.votedImpostor, 'voted for an impostor');
    }
    if (!targetId) this.host.event('The vote is tied — nobody is out.', 'bad');
    else this.host.event(`${this.host.nameOf(targetId)} was ${wasImpostor ? 'an IMPOSTOR!' : 'innocent.'}`, wasImpostor ? 'good' : 'bad');
    this.phase = 'voteResult';
    this.host.setTimer(TIMES.voteResult, () => {
      if (wasImpostor) {
        this.phase = 'guess';
        this.guessBy = targetId;
        this.host.setTimer(TIMES.guess, () => this.failGuess(''));
        this.host.changed();
      } else this.end('impostors');
    });
    this.host.changed();
  }

  private failGuess(text: string) {
    const by = this.guessBy!;
    this.lastGuess = { by, text, correct: false };
    this.out.add(by);
    this.guessBy = null;
    this.host.event(text ? `${this.host.nameOf(by)} guessed "${text}" — wrong!` : `${this.host.nameOf(by)} didn't guess the word.`, 'good');
    const remaining = [...this.impostors].filter((p) => !this.out.has(p));
    if (remaining.length) this.beginDiscussion(TIMES.rediscuss);
    else this.end('innocents');
  }

  private end(winner: 'innocents' | 'impostors') {
    this.winner = winner;
    this.phase = 'end';
    if (winner === 'impostors')
      for (const p of this.impostors) if (!this.out.has(p)) this.host.award(p, POINTS.survived, 'survived as impostor');
    this.host.event(winner === 'innocents' ? 'The innocent painters win!' : 'The impostors win!', winner === 'innocents' ? 'good' : 'bad');
    this.host.clearTimer();
    this.host.changed();
    this.host.finished();
  }

  handle(playerId: string, action: Action): string | null {
    switch (action.type) {
      case 'stroke': {
        if (this.phase !== 'draw' || playerId !== this.drawerId) return "It's not your turn to draw.";
        if (!isValidStroke(action.stroke, IMPOSTOR_PALETTE)) return 'Invalid stroke.';
        const canvas = this.canvases.get(playerId)!;
        if (canvas.length >= MAX_STROKES_PER_CANVAS) return 'Canvas is full.';
        const { color, width, points } = action.stroke;
        canvas.push({ color, width, points: points.map((n) => Math.round(n * 10) / 10) });
        this.host.changed();
        return null;
      }
      case 'drawDone': {
        if (this.phase !== 'draw' || playerId !== this.drawerId) return "It's not your turn to draw.";
        this.nextDrawer();
        return null;
      }
      case 'vote': {
        if (this.phase !== 'discuss') return 'Voting is not open.';
        if (this.out.has(playerId)) return "You're out.";
        if (playerId === action.targetId) return "You can't vote for yourself.";
        if (!this.players.includes(action.targetId) || this.out.has(action.targetId)) return 'Invalid vote.';
        this.votes.set(playerId, action.targetId);
        const pending = this.voters().filter((p) => !this.votes.has(p) && this.host.isConnected(p));
        if (pending.length === 0) this.tally();
        else this.host.changed();
        return null;
      }
      case 'guess': {
        if (this.phase !== 'guess' || playerId !== this.guessBy) return 'Not your guess.';
        const text = String(action.text ?? '').slice(0, 40).trim();
        if (normalizeWord(text) && normalizeWord(text) === normalizeWord(this.word)) {
          this.lastGuess = { by: playerId, text, correct: true };
          this.host.award(playerId, POINTS.guessed, 'guessed the word');
          this.host.event(`${this.host.nameOf(playerId)} guessed the word "${this.word}"!`, 'bad');
          this.out.add(playerId);
          this.end('impostors');
        } else this.failGuess(text);
        return null;
      }
      default:
        return 'Unknown action.';
    }
  }

  live(playerId: string, stroke: Stroke) {
    return this.phase === 'draw' && playerId === this.drawerId && isValidStroke(stroke, IMPOSTOR_PALETTE);
  }

  strokesOf(playerId: string) {
    return [this.canvases.get(playerId) ?? []];
  }

  view(viewerId: string): ImpostorState {
    const isImp = this.impostors.has(viewerId);
    const ended = this.phase === 'end';
    return {
      kind: 'impostor',
      phase: this.phase,
      category: this.category,
      drawRound: Math.min(this.drawRound, DRAW_ROUNDS),
      drawerId: this.phase === 'draw' ? this.drawerId : null,
      order: this.order,
      canvases: Object.fromEntries(this.canvases),
      voted: [...this.votes.keys()],
      out: [...this.out],
      lastVote: this.lastVote,
      guessBy: this.guessBy,
      lastGuess: this.lastGuess,
      winner: this.winner,
      impostorIds: ended ? [...this.impostors] : null,
      word: ended ? this.word : null,
      you: {
        role: isImp ? 'impostor' : 'innocent',
        word: isImp ? null : this.word,
        hint: isImp ? this.hint : null,
        votedFor: this.votes.get(viewerId) ?? null,
      },
    };
  }

  _debug() {
    return { impostors: this.impostors, word: this.word, phase: this.phase };
  }

  dispose() {
    this.host.clearTimer();
  }
}
