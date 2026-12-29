import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card } from '../../shared/types.ts';
import { ArtOfLying, POINTS as LIE_POINTS, buildDeck } from '../src/games/artOfLying.ts';
import type { GameHost } from '../src/games/host.ts';
import { Impostor, POINTS as IMP_POINTS, impostorCount, normalizeWord } from '../src/games/impostor.ts';

function fakeHost() {
  const scores: Record<string, number> = {};
  let timer: { cb: () => void } | null = null;
  const host: GameHost & { scores: typeof scores; expire: () => void; finishedCalled: boolean } = {
    scores,
    finishedCalled: false,
    isConnected: () => true,
    nameOf: (id) => id,
    setTimer: (_s, cb) => (timer = { cb }),
    clearTimer: () => (timer = null),
    changed: () => {},
    event: () => {},
    award: (id, pts) => (scores[id] = (scores[id] ?? 0) + pts),
    finished: () => (host.finishedCalled = true),
    expire: () => {
      const t = timer;
      timer = null;
      t?.cb();
    },
  };
  return host;
}

const stroke = { color: '#111111', width: 10, points: [10, 10, 50, 60] };
const render = (c: Card, s: unknown[]) => `${c.rank}${c.suit}:${s.length}`;

describe('deck', () => {
  it('uses one deck for 2–4 players and two for 5–8', () => {
    expect(buildDeck(4)).toHaveLength(52);
    expect(buildDeck(5)).toHaveLength(104);
    expect(buildDeck(8)).toHaveLength(104);
  });
});

describe('Art of Lying', () => {
  let host: ReturnType<typeof fakeHost>;
  let g: ArtOfLying;
  beforeEach(() => {
    host = fakeHost();
    g = new ArtOfLying(host, ['a', 'b', 'c'], { hardMode: false, render, rng: mulberry(7) });
    g.start();
  });

  it('deals evenly with extras on the pile', () => {
    const v = g.view('a');
    expect(v.handCounts).toEqual({ a: 17, b: 17, c: 17 });
    expect(v.pileCount).toBe(1);
    expect(v.target.rank).toBe(1);
    expect(v.activeId).toBe('a');
  });

  it('only the active player can play, 1–4 cards they hold', () => {
    const hand = g.view('a').you.hand;
    expect(g.handle('b', { type: 'play', cardIds: [g.view('b').you.hand[0].id] })).toMatch(/turn/);
    expect(g.handle('a', { type: 'play', cardIds: [] })).toMatch(/1 to 4/);
    expect(g.handle('a', { type: 'play', cardIds: hand.slice(0, 5).map((c) => c.id) })).toMatch(/1 to 4/);
    expect(g.handle('a', { type: 'play', cardIds: [9999] })).toMatch(/hold/);
  });

  it('never leaks the real identity of played cards to other players', () => {
    const fake = g.view('a').you.hand.find((c) => c.rank !== 1)!;
    g.handle('a', { type: 'play', cardIds: [fake.id] });
    expect(g.view('a').phase).toBe('paint');
    expect(g.view('b').you.paint).toBeNull();
    expect(JSON.stringify(g.view('b').play)).not.toContain(`"id":${fake.id}`);
    g.handle('a', { type: 'stroke', stroke: { ...stroke, color: '#2b2622' } });
    g.handle('a', { type: 'paintDone' });
    // The minimum pause hides how long the painting took.
    expect(g.view('b').phase).toBe('paint');
    expect(g.hidesTimerFrom('b')).toBe(true);
    expect(g.view('a').you.waiting).toBe(true);
    host.expire();
    const v = g.view('b');
    expect(v.phase).toBe('inspect');
    expect(v.play!.images).toHaveLength(1);
    expect(v.play!.revealed).toBeNull();
  });

  it('a correct call makes the liar pick up the pile', () => {
    const fake = g.view('a').you.hand.find((c) => c.rank !== 1)!;
    g.handle('a', { type: 'play', cardIds: [fake.id] });
    g.handle('a', { type: 'paintDone' });
    host.expire();
    expect(g.handle('a', { type: 'call', index: 0 })).toMatch(/own/);
    expect(g.handle('b', { type: 'call', index: 0 })).toBeNull();
    expect(g.handle('c', { type: 'call', index: 0 })).not.toBeNull(); // only the first call counts
    const v = g.view('c');
    expect(v.play!.revealed!.painted).toBe(true);
    expect(v.handCounts.a).toBe(16 + 2); // pile had 1 extra + the played card
    expect(v.pileCount).toBe(0);
    expect(host.scores.b).toBe(LIE_POINTS.correctCall);
    host.expire(); // reveal done
    expect(g.view('a').activeId).toBe('b');
    expect(g.view('a').target.rank).toBe(2);
  });

  it('a wrong call makes the accuser pick up, and uncaught fakes score', () => {
    // Give 'a' a real Ace and a fake.
    const dbg = g._debug();
    const hand = dbg.hands.get('a')!;
    const ace: Card = { id: 500, rank: 1, suit: 'S' };
    hand.push(ace);
    const fake = hand.find((c) => c.rank !== 1)!;
    g.handle('a', { type: 'play', cardIds: [ace.id, fake.id] });
    // The real Ace can be painted too, as a decoy.
    expect(g.view('a').you.paint!.isReal).toBe(true);
    expect(g.handle('a', { type: 'stroke', stroke: { ...stroke, color: '#2b2622' } })).toBeNull();
    g.handle('a', { type: 'paintDone' });
    expect(g.view('a').you.paint!.isReal).toBe(false);
    g.handle('a', { type: 'paintDone' });
    host.expire();
    expect(g.view('b').play!.images![0]).toBe('1S:1'); // the decoy paint shows on the table
    expect(g.handle('b', { type: 'call', index: 0 })).toBeNull();
    const v = g.view('b');
    expect(v.play!.revealed!.painted).toBe(false);
    expect(v.handCounts.b).toBe(17 + 3);
    expect(host.scores.b).toBe(LIE_POINTS.wrongCall);
    expect(host.scores.a).toBe(LIE_POINTS.uncaughtFake);
  });

  it('timers advance the game when nobody acts', () => {
    host.expire(); // choose timeout → auto-play (skips paint) → inspect
    expect(g.view('a').phase).toBe('inspect');
    host.expire(); // nobody calls
    expect(g.view('a').activeId).toBe('b');
  });

  it('a player who wins two rounds wins the match', () => {
    const win = () => {
      const dbg = g._debug();
      // make 'a' the active player with one real card
      while (g.view('a').activeId !== 'a') {
        host.expire();
        host.expire();
      }
      dbg.hands.set('a', [{ id: 990 + Math.floor(Math.random() * 9), rank: g._debug().targetRank, suit: 'H' }]);
      g.handle('a', { type: 'play', cardIds: [dbg.hands.get('a')![0].id] });
      expect(g.view('b').phase).toBe('paint'); // honest plays pause too
      g.handle('a', { type: 'paintDone', all: true });
      host.expire(); // minimum pause
      host.expire(); // nobody calls
    };
    win();
    expect(g.view('a').phase).toBe('roundEnd');
    host.expire();
    win();
    const v = g.view('b');
    expect(v.phase).toBe('matchEnd');
    expect(v.matchWinnerId).toBe('a');
    expect(host.finishedCalled).toBe(true);
    expect(host.scores.a).toBeGreaterThanOrEqual(2 * LIE_POINTS.roundWin);
  });

  it('supports 8 players: two decks, 13 cards each', () => {
    const h = fakeHost();
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
    const big = new ArtOfLying(h, ids, { hardMode: false, render });
    big.start();
    const v = big.view('p1');
    expect(Object.values(v.handCounts)).toEqual(Array(8).fill(13));
    expect(v.pileCount).toBe(0);
    expect(() => new ArtOfLying(h, [...ids, 'p9'], { hardMode: false, render })).toThrow();
  });

  it('hard mode fixes the suit too', () => {
    const h = fakeHost();
    const hg = new ArtOfLying(h, ['a', 'b'], { hardMode: true, render, rng: mulberry(3) });
    hg.start();
    expect(hg.view('a').target.suit).not.toBeNull();
  });
});

describe("Who's the Impostor", () => {
  const players = ['a', 'b', 'c', 'd', 'e'];
  let host: ReturnType<typeof fakeHost>;
  let g: Impostor;
  beforeEach(() => {
    host = fakeHost();
    g = new Impostor(host, players, { rng: mulberry(11), word: { category: 'buildings', word: 'lighthouse' } });
    g.start();
  });
  afterEach(() => vi.restoreAllMocks());

  it('assigns the right number of impostors and hides the word from them', () => {
    expect(impostorCount(3)).toBe(1);
    expect(impostorCount(5)).toBe(2);
    const imps = [...g._debug().impostors];
    expect(imps).toHaveLength(2);
    for (const p of players) {
      const v = g.view(p);
      expect(v.category).toBe('buildings');
      expect(v.you.word).toBe(imps.includes(p) ? null : 'lighthouse');
      expect(v.you.hint).toBe(imps.includes(p) ? 'ships at night' : null);
      expect(v.impostorIds).toBeNull();
    }
  });

  const skipDrawing = () => {
    host.expire(); // roles
    for (let i = 0; i < 3 * players.length; i++) host.expire();
  };

  it('runs three drawing rounds in seat order, only the drawer can draw', () => {
    host.expire();
    expect(g.view('a').drawerId).toBe('a');
    expect(g.handle('b', { type: 'stroke', stroke })).toMatch(/turn/);
    expect(g.handle('a', { type: 'stroke', stroke })).toBeNull();
    expect(g.view('b').canvases.a).toHaveLength(1);
    g.handle('a', { type: 'drawDone' });
    expect(g.view('a').drawerId).toBe('b');
    for (let i = 0; i < 3 * players.length - 1; i++) host.expire();
    expect(g.view('a').phase).toBe('discuss');
  });

  it('innocents win when every impostor is voted out and none guesses', () => {
    skipDrawing();
    expect(g.view('a').phase).toBe('discuss'); // discussion and voting share one phase
    const [i1, i2] = [...g._debug().impostors];
    const innocents = players.filter((p) => p !== i1 && p !== i2);
    const voteAll = (target: string) => {
      const live = players.filter((p) => !g.view('a').out.includes(p));
      for (const p of live) g.handle(p, { type: 'vote', targetId: p === target ? live.find((x) => x !== target)! : target });
    };
    voteAll(i1);
    expect(g.view('a').lastVote!.wasImpostor).toBe(true);
    host.expire(); // vote result → guess
    expect(g.view('a').phase).toBe('guess');
    g.handle(i1, { type: 'guess', text: 'castle' });
    expect(g.view('a').phase).toBe('discuss');
    voteAll(i2);
    host.expire();
    g.handle(i2, { type: 'guess', text: 'pyramid' });
    const v = g.view('a');
    expect(v.winner).toBe('innocents');
    expect(v.word).toBe('lighthouse');
    for (const p of innocents) expect(host.scores[p]).toBe(2 * IMP_POINTS.votedImpostor);
  });

  it('a caught impostor who guesses the word wins for the impostors', () => {
    skipDrawing();
    const [i1, i2] = [...g._debug().impostors];
    for (const p of players) g.handle(p, { type: 'vote', targetId: p === i1 ? i2 : i1 });
    host.expire();
    g.handle(i1, { type: 'guess', text: ' Light-House ' });
    expect(g.view('a').winner).toBe('impostors');
    expect(host.scores[i1]).toBe(IMP_POINTS.guessed);
    expect(host.scores[i2]).toBe(IMP_POINTS.survived);
  });

  it('a tie means nobody is out and the impostors survive', () => {
    skipDrawing();
    host.expire(); // discussion time runs out with no votes
    expect(g.view('a').lastVote!.targetId).toBeNull();
    host.expire();
    expect(g.view('a').winner).toBe('impostors');
  });

  it('players can vote and change their vote while the discussion runs', () => {
    skipDrawing();
    expect(g.handle('a', { type: 'vote', targetId: 'b' })).toBeNull();
    expect(g.view('a').you.votedFor).toBe('b');
    expect(g.handle('a', { type: 'vote', targetId: 'c' })).toBeNull();
    expect(g.view('a').you.votedFor).toBe('c');
    expect(g.view('a').phase).toBe('discuss');
  });

  it('supports 8 players with 2 impostors', () => {
    const h = fakeHost();
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
    const big = new Impostor(h, ids);
    expect(big._debug().impostors.size).toBe(2);
    expect(() => new Impostor(h, [...ids, 'p9'])).toThrow();
  });

  it('normalizes guesses', () => {
    expect(normalizeWord('Hot Air-Balloon!')).toBe(normalizeWord('hot air balloon'));
  });
});

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
