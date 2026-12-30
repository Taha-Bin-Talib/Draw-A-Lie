import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card } from '../../shared/types.ts';
import { ArtOfLying, POINTS, buildDeck } from '../src/games/artOfLying.ts';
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

describe('Art of Lying (turn by turn)', () => {
  let host: ReturnType<typeof fakeHost>;
  let g: ArtOfLying;
  const ink = { ...stroke, color: '#2b2622' };
  beforeEach(() => {
    host = fakeHost();
    g = new ArtOfLying(host, ['a', 'b', 'c'], { hardMode: false, render, rng: mulberry(7) });
    g.start();
  });
  /** Put cards down and finish painting straight away. */
  const playNow = (who: string, ids: number[]) => {
    expect(g.handle(who, { type: 'play', cardIds: ids, rank: 1 })).toBeNull();
    g.handle(who, { type: 'paintDone', all: true });
    host.expire(); // the minimum pause
  };
  const fakeOf = (who: string) => g.view(who).you.hand.find((c) => c.rank !== g._debug().targetRank)!;
  const realFor = (who: string, id: number) => {
    const card: Card = { id, rank: g._debug().targetRank, suit: 'H' };
    g._debug().hands.get(who)!.push(card);
    return card;
  };

  it('deals evenly with extras on the pile and lets the leader call the target', () => {
    const v = g.view('a');
    expect(v.handCounts).toEqual({ a: 17, b: 17, c: 17 });
    expect(v.pileCount).toBe(1);
    expect(v.targetCalled).toBe(false);
    expect(v.phase).toBe('lead');
    expect(v.activeId).toBe('a');
    expect(v.you.canLead).toBe(true);
    expect(g.view('b').you.canLead).toBe(false);
  });

  it('only the leader can play, 1–4 cards they hold', () => {
    const hand = g.view('a').you.hand;
    expect(g.handle('b', { type: 'play', cardIds: [g.view('b').you.hand[0].id], rank: 1 })).toMatch(/turn/);
    expect(g.handle('a', { type: 'play', cardIds: [], rank: 1 })).toMatch(/1 to 4/);
    expect(g.handle('a', { type: 'play', cardIds: hand.slice(0, 5).map((c) => c.id), rank: 1 })).toMatch(/1 to 4/);
    expect(g.handle('a', { type: 'play', cardIds: [9999], rank: 1 })).toMatch(/hold/);
  });

  it('after a play only the next player may respond; the cards stay hidden until they land', () => {
    const fake = fakeOf('a');
    g.handle('a', { type: 'play', cardIds: [fake.id], rank: 1 });
    expect(g.view('b').phase).toBe('paint');
    expect(g.hidesTimerFrom('b')).toBe(true);
    expect(JSON.stringify(g.view('b').play)).not.toContain(`"id":${fake.id}`);
    g.handle('a', { type: 'stroke', stroke: ink });
    g.handle('a', { type: 'paintDone' });
    expect(g.view('a').you.waiting).toBe(true);
    host.expire();
    const v = g.view('b');
    expect(v.phase).toBe('respond');
    expect(v.activeId).toBe('b');
    expect(v.play!.images).toEqual([`${fake.rank}${fake.suit}:1`]);
    expect(v.you).toMatchObject({ canCall: true, canPass: true, canAdd: true });
    expect(g.view('c').you.canCall).toBe(false);
    expect(g.handle('c', { type: 'call', index: 0 })).toMatch(/Only the player in turn/);
  });

  it('keeps eraser strokes that slide off the card, in the card paper colour, whatever colour was sent', () => {
    g._debug().eraserReady.a = true;
    g.handle('a', { type: 'play', cardIds: [fakeOf('a').id], rank: 1 });
    const offCard = { color: '#ffffff', width: 30, points: [-60, 40, 30, 40, 80, -15], erase: true };
    expect(g.handle('a', { type: 'stroke', stroke: offCard })).toBeNull();
    const saved = g._debug().play!.strokes[0][0];
    expect(saved).toEqual({ color: '#ece6d8', width: 30, points: [0, 40, 30, 40, 80, 0], erase: true });
    expect(g.handle('a', { type: 'stroke', stroke: { ...ink, color: '#ff00ff' } })).toMatch(/Invalid/);
  });

  it('a correct call: the liar picks up the pile and the caller leads the next target', () => {
    playNow('a', [fakeOf('a').id]);
    expect(g.handle('b', { type: 'call', index: 0 })).toBeNull();
    const v = g.view('c');
    expect(v.play!.revealed!.painted).toBe(true);
    expect(v.handCounts.a).toBe(16 + 2); // 1 extra + the played card
    expect(host.scores.b).toBe(POINTS.correctCall);
    host.expire(); // reveal
    expect(g.view('a')).toMatchObject({ phase: 'lead', activeId: 'b', targetCalled: false });
  });

  it('a wrong call: the accuser picks up and the honest player leads', () => {
    const ace = realFor('a', 500);
    playNow('a', [ace.id]);
    g.handle('b', { type: 'call', index: 0 });
    expect(g.view('b').play!.revealed!.painted).toBe(false);
    expect(g.view('b').handCounts.b).toBe(17 + 2);
    expect(host.scores.b).toBe(POINTS.wrongCall);
    host.expire();
    expect(g.view('a')).toMatchObject({ phase: 'lead', activeId: 'a' });
  });

  it('adding cards lets the previous play stand and keeps the same target', () => {
    playNow('a', [fakeOf('a').id]);
    playNow('b', [fakeOf('b').id]);
    expect(host.scores.a).toBe(POINTS.uncaughtFake);
    const v = g.view('c');
    expect(v).toMatchObject({ phase: 'respond', activeId: 'c', trick: { plays: 2, passes: 0 } });
    expect(v.target.rank).toBe(1);
    expect(v.play!.playerId).toBe('b');
  });

  it('after n+1 passes in a row the pile is cleared and the last player leads the next target', () => {
    playNow('a', [fakeOf('a').id]);
    expect(g.handle('b', { type: 'pass' })).toBeNull();
    expect(g.view('c')).toMatchObject({ phase: 'respond', activeId: 'c' });
    g.handle('c', { type: 'pass' });
    // n+1 = 4 passes: the turn comes back to a, who may add on top of their own play but not call it
    expect(g.view('a')).toMatchObject({ phase: 'respond', activeId: 'a' });
    expect(g.view('a').you).toMatchObject({ canPass: true, canAdd: true, canCall: false });
    expect(g.handle('a', { type: 'call', index: 0 })).toMatch(/own/);
    g.handle('a', { type: 'pass' });
    expect(g.view('b')).toMatchObject({ phase: 'respond', activeId: 'b' });
    g.handle('b', { type: 'pass' });
    expect(g.view('a').phase).toBe('trickEnd');
    expect(g.view('a').pileCount).toBe(0);
    expect(g.view('a').discarded).toBe(2);
    host.expire();
    expect(g.view('a')).toMatchObject({ phase: 'lead', activeId: 'a', targetCalled: false });
  });

  it('the leader must call a target rank, and the trick uses it', () => {
    const card = g.view('a').you.hand[0];
    expect(g.handle('a', { type: 'play', cardIds: [card.id] })).toMatch(/target/);
    expect(g.handle('a', { type: 'play', cardIds: [card.id], rank: 14 as never })).toMatch(/target/);
    expect(g.handle('a', { type: 'play', cardIds: [card.id], rank: 7 })).toBeNull();
    expect(g.view('b')).toMatchObject({ targetCalled: true, target: { rank: 7 } });
    expect(g._debug().play!.fakes).toEqual(card.rank === 7 ? [] : [0]);
  });

  it('the eraser is earned by winning 3 tricks, works for one play, then the count restarts', () => {
    const trickFor = (who: string) => {
      while (g.view('a').activeId !== who || g.view('a').phase !== 'lead') host.expire();
      playNow(who, [g.view(who).you.hand[0].id]);
      while (g.view('a').phase === 'respond') g.handle(g.view('a').activeId, { type: 'pass' });
      expect(g.view('a').phase).toBe('trickEnd');
      host.expire();
    };
    const rub = { ...stroke, color: '#ece6d8', width: 25, erase: true };
    g.handle('a', { type: 'play', cardIds: [g.view('a').you.hand[0].id], rank: 1 });
    expect(g.handle('a', { type: 'stroke', stroke: rub })).toMatch(/Win 3 tricks/);
    expect(g.handle('a', { type: 'stroke', stroke: { ...ink, color: '#ece6d8' } })).toMatch(/Invalid/); // paper is no paint
    g.handle('a', { type: 'paintDone', all: true });
    host.expire();
    while (g.view('a').phase === 'respond') g.handle(g.view('a').activeId, { type: 'pass' });
    host.expire(); // a won trick 1
    expect(g.view('a').you.eraser).toEqual({ ready: false, inUse: false, progress: 1 });
    trickFor('a');
    trickFor('a');
    expect(g.view('a').you.eraser).toMatchObject({ ready: true, progress: 3 });
    g.handle('a', { type: 'play', cardIds: g.view('a').you.hand.slice(0, 2).map((c) => c.id), rank: 1 });
    expect(g.handle('a', { type: 'stroke', stroke: rub })).toBeNull();
    expect(g.view('a').you.eraser).toEqual({ ready: false, inUse: true, progress: 0 });
    g.handle('a', { type: 'paintDone' });
    expect(g.handle('a', { type: 'stroke', stroke: rub })).toBeNull(); // still this play: second card
    g.handle('a', { type: 'paintDone' });
    host.expire();
    while (g.view('a').phase === 'respond') g.handle(g.view('a').activeId, { type: 'pass' });
    host.expire();
    g.handle('a', { type: 'play', cardIds: [g.view('a').you.hand[0].id], rank: 1 });
    expect(g.handle('a', { type: 'stroke', stroke: rub })).toMatch(/Win 3 tricks/);
    expect(g.view('a').you.eraser.progress).toBe(1); // the trick after spending it counts afresh
  });

  it('one minute covers painting the whole play', () => {
    const times: number[] = [];
    const h = { ...fakeHost() };
    const orig = h.setTimer;
    h.setTimer = (sec, cb) => { times.push(sec); orig(sec, cb); };
    const t = new ArtOfLying(h, ['a', 'b'], { hardMode: false, render });
    t.start();
    t.handle(t.view('a').activeId, { type: 'play', cardIds: t.view(t.view('a').activeId).you.hand.slice(0, 3).map((c) => c.id), rank: 2 });
    t.handle(t.view('a').activeId, { type: 'paintDone' });
    expect(times.slice(1)).toEqual([60]);
  });

  it('running out of time while responding counts as a pass', () => {
    playNow('a', [fakeOf('a').id]);
    host.expire();
    expect(g.view('a').activeId).toBe('c');
  });

  it('emptying your hand wins the round once the next player lets it stand; two rounds win the match', () => {
    const win = (who: string, nextUp: string) => {
      while (g.view('a').activeId !== who || g.view('a').phase !== 'lead') host.expire();
      const card = realFor(who, 900 + g.view('a').round);
      g._debug().hands.set(who, [card]);
      playNow(who, [card.id]);
      expect(g.view('a').activeId).toBe(nextUp);
      expect(g.view(nextUp).you.canAdd).toBe(false); // their last card is down: call or pass
      g.handle(nextUp, { type: 'pass' });
    };
    win('a', 'b');
    expect(g.view('a')).toMatchObject({ phase: 'roundEnd', roundWinnerId: 'a' });
    host.expire();
    win('a', 'b');
    expect(g.view('b')).toMatchObject({ phase: 'matchEnd', matchWinnerId: 'a' });
    expect(host.finishedCalled).toBe(true);
    expect(host.scores.a).toBeGreaterThanOrEqual(2 * POINTS.roundWin);
  });

  it('supports 8 players: two decks, 13 cards each', () => {
    const h = fakeHost();
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
    const big = new ArtOfLying(h, ids, { hardMode: false, render });
    big.start();
    expect(Object.values(big.view('p1').handCounts)).toEqual(Array(8).fill(13));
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
