import type { Action, GameState, Stroke } from '../../../shared/types.ts';

/** What a game needs from the room that runs it. Keeps the rules engines free of networking code. */
export interface GameHost {
  isConnected(playerId: string): boolean;
  nameOf(playerId: string): string;
  /** Start the phase timer. Replaces any running timer. The room broadcasts ticks to everyone. */
  setTimer(seconds: number, onExpire: () => void): void;
  clearTimer(): void;
  /** Something changed: send fresh state to every client. */
  changed(): void;
  event(text: string, tone?: 'info' | 'good' | 'bad'): void;
  award(playerId: string, points: number, reason: string): void;
  /** The game reached its final screen. */
  finished(): void;
}

export interface Game {
  view(viewerId: string): GameState;
  /** Returns an error message, or null when the action was accepted. */
  handle(playerId: string, action: Action): string | null;
  /** Optional live stroke preview (Impostor drawing). Returns true when it may be relayed. */
  live?(playerId: string, stroke: Stroke): boolean;
  /** Strokes a player has drawn, for moderation reports. */
  strokesOf?(playerId: string): Stroke[][];
  /** True when this viewer must not see the phase timer. */
  hidesTimerFrom?(viewerId: string): boolean;
  dispose(): void;
}

export type Rng = () => number;

export function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
