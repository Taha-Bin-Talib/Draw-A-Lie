// A room: seats, lobby options, chat, the phase timer, and the running game.
import { randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import {
  MAX_PLAYERS, type Action, type ChatMessage, type ClientState, type GameEvent, type PublicPlayer, type RoomOptions, type Stroke,
} from '../../shared/types.ts';
import { ArtOfLying } from './games/artOfLying.ts';
import type { Game, GameHost } from './games/host.ts';
import { Impostor } from './games/impostor.ts';
import { addPoints, appendReport } from './leaderboard.ts';

const LOBBY_DROP_MS = 30_000;
/** Speeds up every phase timer, for local testing: TIME_SCALE=0.2 npm run dev */
const TIME_SCALE = Number(process.env.TIME_SCALE ?? 1) || 1; // a player who leaves the lobby loses their seat after this

export interface Player {
  id: string;
  token: string;
  name: string;
  seat: number;
  socketId: string | null;
  score: number;
  dropTimer: NodeJS.Timeout | null;
}

export class Room {
  players: Player[] = [];
  hostId: string | null = null;
  options: RoomOptions = { mode: 'lying', hardMode: false };
  game: Game | null = null;
  gameOver = false;
  chat: ChatMessage[] = [];
  private msgId = 0;
  private eventId = 0;
  private endsAt: number | null = null;
  private timer: NodeJS.Timeout | null = null;
  private ticker: NodeJS.Timeout | null = null;
  lastActivity = Date.now();

  constructor(public code: string, private io: Server) {}

  // ---------- seats ----------

  addPlayer(name: string): Player | string {
    if (this.game && !this.gameOver) return 'That game has already started.';
    if (this.players.length >= MAX_PLAYERS) return `That room is full (${MAX_PLAYERS} players).`;
    const clean = cleanName(name);
    if (!clean) return 'Pick a name first.';
    if (this.players.some((p) => p.name.toLowerCase() === clean.toLowerCase())) return 'Someone in this room already has that name.';
    const taken = new Set(this.players.map((p) => p.seat));
    let seat = 0;
    while (taken.has(seat)) seat++;
    const p: Player = { id: randomUUID().slice(0, 8), token: randomUUID(), name: clean, seat, socketId: null, score: 0, dropTimer: null };
    this.players.push(p);
    this.players.sort((a, b) => a.seat - b.seat);
    this.hostId ??= p.id;
    this.system(`${p.name} joined.`);
    return p;
  }

  byToken(token: string) {
    return this.players.find((p) => p.token === token);
  }

  attach(p: Player, socketId: string) {
    if (p.dropTimer) clearTimeout(p.dropTimer);
    p.dropTimer = null;
    const was = p.socketId;
    p.socketId = socketId;
    if (was === null && this.game && !this.gameOver) this.system(`${p.name} reconnected.`);
    this.touch();
    this.broadcast();
  }

  detach(socketId: string) {
    const p = this.players.find((x) => x.socketId === socketId);
    if (!p) return;
    p.socketId = null;
    if (!this.game || this.gameOver) {
      p.dropTimer = setTimeout(() => this.remove(p.id), LOBBY_DROP_MS);
    } else this.system(`${p.name} disconnected.`);
    this.passHostIfNeeded();
    this.broadcast();
  }

  remove(playerId: string) {
    const p = this.players.find((x) => x.id === playerId);
    if (!p) return;
    if (this.game && !this.gameOver) {
      // Mid-game: keep the seat so the rules stay consistent; their turns time out.
      p.socketId = null;
      this.broadcast();
      return;
    }
    if (p.dropTimer) clearTimeout(p.dropTimer);
    this.players = this.players.filter((x) => x.id !== playerId);
    this.system(`${p.name} left.`);
    if (this.hostId === playerId) this.hostId = null;
    this.passHostIfNeeded();
    this.broadcast();
  }

  private passHostIfNeeded() {
    const host = this.players.find((p) => p.id === this.hostId);
    if (host?.socketId) return;
    const next = this.players.find((p) => p.socketId);
    if (next && next.id !== this.hostId) {
      this.hostId = next.id;
      this.system(`${next.name} is now the host.`);
    } else if (!host) this.hostId = this.players[0]?.id ?? null;
  }

  get connectedCount() {
    return this.players.filter((p) => p.socketId).length;
  }

  // ---------- lobby ----------

  setOptions(playerId: string, opts: Partial<RoomOptions>): string | null {
    if (playerId !== this.hostId) return 'Only the host can change the mode.';
    if (this.game && !this.gameOver) return 'A game is running.';
    if (opts.mode === 'lying' || opts.mode === 'impostor') this.options.mode = opts.mode;
    if (typeof opts.hardMode === 'boolean') this.options.hardMode = opts.hardMode;
    this.broadcast();
    return null;
  }

  start(playerId: string): string | null {
    if (playerId !== this.hostId) return 'Only the host can start.';
    if (this.game && !this.gameOver) return 'A game is already running.';
    const ids = this.players.map((p) => p.id);
    const min = this.options.mode === 'lying' ? 2 : 3;
    if (ids.length < min) return `This mode needs at least ${min} players.`;
    this.game?.dispose();
    this.gameOver = false;
    const host = this.makeHost();
    if (this.options.mode === 'lying') {
      const g = new ArtOfLying(host, ids, { hardMode: this.options.hardMode });
      this.game = g;
      g.start();
    } else {
      const g = new Impostor(host, ids);
      this.game = g;
      g.start();
    }
    return null;
  }

  backToLobby(playerId: string): string | null {
    if (playerId !== this.hostId) return 'Only the host can do that.';
    if (this.game && !this.gameOver) return 'Finish the game first.';
    this.game?.dispose();
    this.game = null;
    this.gameOver = false;
    this.endsAt = null;
    // Seats of players who left during the game are freed now.
    for (const p of this.players.filter((x) => !x.socketId)) this.remove(p.id);
    this.broadcast();
    return null;
  }

  // ---------- game plumbing ----------

  private makeHost(): GameHost {
    return {
      isConnected: (id) => !!this.players.find((p) => p.id === id)?.socketId,
      nameOf: (id) => this.players.find((p) => p.id === id)?.name ?? '???',
      setTimer: (seconds, onExpire) => this.setTimer(seconds, onExpire),
      clearTimer: () => this.clearTimer(),
      changed: () => this.broadcast(),
      event: (text, tone = 'info') => this.emitEvent(text, tone),
      award: (id, points, reason) => {
        const p = this.players.find((x) => x.id === id);
        if (!p) return;
        p.score += points;
        addPoints(p.name, points);
        this.emitEvent(`${p.name} ${points > 0 ? '+' : ''}${points} (${reason})`, points > 0 ? 'good' : 'bad');
      },
      finished: () => {
        this.gameOver = true;
        this.broadcast();
      },
    };
  }

  private setTimer(seconds: number, onExpire: () => void) {
    this.clearTimer();
    seconds *= TIME_SCALE;
    this.endsAt = Date.now() + seconds * 1000;
    this.timer = setTimeout(() => {
      this.clearTimer();
      try {
        onExpire();
      } catch (e) {
        console.error(`[room ${this.code}] timer handler failed`, e);
      }
    }, seconds * 1000);
    // Ticks so every client counts down from the server clock, not its own.
    this.ticker = setInterval(() => {
      if (!this.endsAt) return;
      for (const p of this.players) {
        if (!p.socketId || this.game?.hidesTimerFrom?.(p.id)) continue;
        this.io.to(p.socketId).emit('tick', { remaining: Math.max(0, this.endsAt - Date.now()), endsAt: this.endsAt, serverNow: Date.now() });
      }
    }, 1000);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    if (this.ticker) clearInterval(this.ticker);
    this.timer = this.ticker = null;
    this.endsAt = null;
  }

  action(playerId: string, action: Action): string | null {
    this.touch();
    if (!action || typeof action !== 'object') return 'Bad action.';
    if (action.type === 'report') return this.report(playerId, action.targetId, action.reason);
    if (!this.game || this.gameOver) return 'No game running.';
    try {
      return this.game.handle(playerId, action);
    } catch (e) {
      console.error(`[room ${this.code}] action failed`, e);
      return 'Server error.';
    }
  }

  live(playerId: string, socketId: string, stroke: Stroke) {
    if (this.game?.live?.(playerId, stroke)) {
      this.io.to(this.code).except(socketId).emit('live', { playerId, stroke });
    }
  }

  private report(by: string, targetId: string, reason: string) {
    const target = this.players.find((p) => p.id === targetId);
    if (!target) return 'No such player.';
    appendReport({
      at: new Date().toISOString(),
      room: this.code,
      by: this.players.find((p) => p.id === by)?.name,
      target: target.name,
      reason: String(reason ?? '').slice(0, 200),
      strokes: this.game?.strokesOf?.(targetId) ?? [],
    });
    this.emitEvent('Report sent. Thanks for keeping the table friendly.', 'info', by);
    return null;
  }

  // ---------- chat & events ----------

  say(playerId: string, text: string) {
    const p = this.players.find((x) => x.id === playerId);
    const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!p || !clean) return;
    this.pushChat({ id: ++this.msgId, playerId, name: p.name, text: clean, at: Date.now() });
  }

  private system(text: string) {
    this.pushChat({ id: ++this.msgId, playerId: null, name: '', text, at: Date.now() });
  }

  private pushChat(m: ChatMessage) {
    this.chat.push(m);
    if (this.chat.length > 80) this.chat.shift();
    this.io.to(this.code).emit('chat', m);
  }

  private emitEvent(text: string, tone: GameEvent['tone'], onlyTo?: string) {
    const ev: GameEvent = { id: ++this.eventId, text, tone };
    if (onlyTo) {
      const sid = this.players.find((p) => p.id === onlyTo)?.socketId;
      if (sid) this.io.to(sid).emit('event', ev);
    } else this.io.to(this.code).emit('event', ev);
  }

  // ---------- state ----------

  stateFor(p: Player): ClientState {
    const players: PublicPlayer[] = this.players.map((x) => ({
      id: x.id, name: x.name, seat: x.seat, connected: !!x.socketId, isHost: x.id === this.hostId, score: x.score,
    }));
    return {
      code: this.code,
      youId: p.id,
      players,
      options: { ...this.options },
      game: this.game ? this.game.view(p.id) : null,
      chat: this.chat.slice(-40),
      endsAt: this.game?.hidesTimerFrom?.(p.id) ? null : this.endsAt,
      serverNow: Date.now(),
    };
  }

  broadcast() {
    for (const p of this.players) if (p.socketId) this.io.to(p.socketId).emit('state', this.stateFor(p));
  }

  touch() {
    this.lastActivity = Date.now();
  }

  dispose() {
    this.game?.dispose();
    this.clearTimer();
    for (const p of this.players) if (p.dropTimer) clearTimeout(p.dropTimer);
  }
}

export function cleanName(name: unknown) {
  return String(name ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
}
