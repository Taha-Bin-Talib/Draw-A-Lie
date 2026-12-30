import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  ERASER_TRICKS, LIE_PALETTE, RANK_LABEL, SUIT_NAME, SUIT_SYMBOL, TIMES, cardCode, cardImageUrl,
  type Card, type ClientState, type LieState, type PublicPlayer, type Rank, type Stroke,
} from '../../../shared/types.ts';
import { act, emit } from '../net.ts';
import type { Mood } from './clay.tsx';
import { Avatar, Timer, sfx } from './common.tsx';
import { PaintCanvas } from './PaintCanvas.tsx';
import { Fallback, ViewToggle, useView } from './view3d.tsx';

const Table3D = lazy(() => import('../three/Table3D.tsx'));

type NameOf = (id: string | null) => string;

export function LieTable({ state, seconds }: { state: ClientState; seconds: number | null }) {
  const g = state.game as LieState;
  const me = state.youId;
  const name: NameOf = (id) => state.players.find((p) => p.id === id)?.name ?? '';
  const isHost = state.players.find((p) => p.id === me)?.isHost;
  // The leader calls the target. Until they do, the leader sees their own pick and everyone else a '?'.
  const [callRank, setCallRank] = useState<Rank | null>(null);
  const shownRank: Rank | null = g.targetCalled ? g.target.rank : g.you.canLead ? callRank : null;
  const targetWords = shownRank
    ? `${RANK_LABEL[shownRank]}${g.target.suit ? ` of ${SUIT_NAME[g.target.suit]}` : ''}`
    : 'the target';
  const targetText = shownRank ? `${RANK_LABEL[shownRank]}${g.target.suit ? SUIT_SYMBOL[g.target.suit] : ''}` : null;
  const [zoom, setZoom] = useState<number | null>(null);
  const [picking, setPicking] = useState(false); // choosing which card to call
  const [sel, setSel] = useState<number[]>([]);
  const [err, setErr] = useState('');

  // reset per-turn UI when the turn moves on
  const turnKey = `${g.phase}-${g.activeId}-${g.trick.plays}-${g.round}`;
  useEffect(() => {
    setPicking(false);
    setSel([]);
    setCallRank(null);
    setErr('');
    setZoom(null);
  }, [turnKey]);

  // sounds
  const lastPhase = useRef(g.phase);
  useEffect(() => {
    if (lastPhase.current !== g.phase) {
      if (g.phase === 'respond' && lastPhase.current !== 'respond') sfx('play');
      if (g.phase === 'reveal') sfx(g.play?.revealed?.painted ? 'liar' : 'truth');
      if (g.phase === 'roundEnd' || g.phase === 'matchEnd') sfx('win');
      lastPhase.current = g.phase;
    }
  }, [g.phase, g.play?.revealed?.painted]);
  useEffect(() => {
    if (seconds !== null && seconds <= 3 && seconds > 0 && g.activeId === me) sfx('tick');
  }, [seconds === null ? null : Math.ceil(seconds)]); // eslint-disable-line react-hooks/exhaustive-deps

  const total =
    g.phase === 'lead' ? TIMES.lead
    : g.phase === 'respond' ? TIMES.respond
    : g.phase === 'paint' ? (g.you.waiting ? TIMES.minPaint : TIMES.paint)
    : g.phase === 'reveal' ? TIMES.reveal
    : g.phase === 'trickEnd' ? TIMES.trickEnd
    : TIMES.roundEnd;

  const call = async (index: number) => {
    const ack = await act({ type: 'call', index });
    if (!ack.ok) setErr(ack.error ?? '');
  };
  const pass = async () => {
    const ack = await act({ type: 'pass' });
    if (!ack.ok) setErr(ack.error ?? '');
  };
  const play = async () => {
    const ack = await act(g.you.canLead ? { type: 'play', cardIds: sel, rank: callRank ?? undefined } : { type: 'play', cardIds: sel });
    if (!ack.ok) setErr(ack.error ?? '');
  };
  const onBluff = () => {
    if (!g.play) return;
    if (g.play.count === 1) call(0);
    else setPicking(true);
  };

  const mayChoose = g.you.canLead || g.you.canAdd;
  const { view, choose } = useView();
  const toggleSel = (id: number) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 4 ? s : [...s, id]));

  return (
    <div className="lie-table">
      <TableView state={state} g={g} me={me} name={name} seconds={seconds} total={total} targetWords={targetWords} targetText={targetText}
        picking={picking} onCard={(i) => (picking ? call(i) : setZoom(i))}
        view={view} choose={choose} selectable={mayChoose} selected={sel} onToggle={toggleSel} />

      <ActionBar g={g} me={me} name={name} targetWords={targetWords} sel={sel} picking={picking} callRank={callRank} setCallRank={setCallRank}
        onBluff={onBluff} onPass={pass} onPlay={play} onCancelPick={() => setPicking(false)} err={err} />

      {/* In 3D your cards are in your hand on screen; the flat table keeps the tray. */}
      {view === '2d' && <Hand g={g} selectable={mayChoose} sel={sel} setSel={setSel} />}

      {g.phase === 'paint' && (g.you.paint || g.you.waiting) && (
        <div className="sheet" role="dialog" aria-label="Paint your cards">
          <div className="sheet-inner">
            <Timer seconds={seconds} total={total} />
            {g.you.paint ? (
              <Painter key={`${g.round}-${g.trick.plays}-${g.you.paint.card.id}`} g={g} targetWords={targetWords} />
            ) : (
              <div className="stage-msg">
                <h2>Keep a straight face…</h2>
                <p>Your cards go down in a moment. Nobody can tell whether you were painting.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {zoom !== null && g.play?.images && (
        <div className="zoom" onClick={() => setZoom(null)}>
          <img src={g.play.images[zoom]} alt="zoomed card" />
          <div className="zoom-actions" onClick={(e) => e.stopPropagation()}>
            {g.you.canCall && (
              <button className="btn liar big" onClick={() => { call(zoom); setZoom(null); }}>
                Bluff! This one is painted
              </button>
            )}
            <button className="btn ghost" onClick={() => setZoom(null)}>Close</button>
            <button className="link" onClick={() => { act({ type: 'report', targetId: g.play!.playerId, reason: 'inappropriate drawing' }); setZoom(null); }}>
              Report drawing
            </button>
          </div>
        </div>
      )}

      {g.phase === 'matchEnd' && (
        <div className="sheet">
          <div className="sheet-inner panel end-panel">
            <h2>{g.matchWinnerId === me ? 'You win the match!' : `${name(g.matchWinnerId)} wins the match!`}</h2>
            <ol className="final">
              {[...state.players].sort((a, b) => b.score - a.score).map((p) => (
                <li key={p.id}><span>{p.name}</span> <b>{p.score} pts</b></li>
              ))}
            </ol>
            {isHost ? (
              <div className="row center">
                <button className="btn" onClick={() => emit('room:start')}>Play again</button>
                <button className="btn ghost" onClick={() => emit('room:lobby')}>Back to lobby</button>
              </div>
            ) : (
              <p className="muted">Waiting for the host…</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- the table: 3D when the device can, flat otherwise ----------

type TableProps = {
  state: ClientState; g: LieState; me: string; name: NameOf; seconds: number | null; total: number; targetWords: string; targetText: string | null;
  picking: boolean; onCard: (i: number) => void;
};

function moodFor(g: LieState) {
  return (id: string): Mood => {
    const rev = g.play?.revealed;
    if (g.phase === 'reveal' && rev && g.play) {
      if (id === g.play.playerId) return rev.painted ? 'shock' : 'happy';
      if (id === g.play.call?.by) return rev.painted ? 'happy' : 'shock';
    }
    if ((g.phase === 'roundEnd' && id === g.roundWinnerId) || (g.phase === 'matchEnd' && id === g.matchWinnerId)) return 'happy';
    if (g.phase === 'paint' && id === g.activeId) return 'sly';
    if (g.phase === 'respond' && id === g.play?.playerId) return 'sly';
    return 'neutral';
  };
}

function turnLabelFor(g: LieState) {
  return (id: string) =>
    id === g.activeId && (g.phase === 'lead' || g.phase === 'respond' || g.phase === 'paint')
      ? g.phase === 'respond' ? 'deciding' : g.phase === 'paint' ? 'painting' : 'to play'
      : null;
}

function TableView(props: TableProps & {
  view: '3d' | '2d'; choose: (v: '3d' | '2d') => void; selectable: boolean; selected: number[]; onToggle: (id: number) => void;
}) {
  const { view, choose } = props;
  const toggle = <ViewToggle view={view} choose={choose} />;
  if (view === '2d') return <div className="table-host">{toggle}<RoundTable {...props} /></div>;
  const { state, g, me, name, seconds, total, targetWords, targetText, picking, onCard } = props;
  return (
    <div className="table-host table3d">
      <Fallback onError={() => choose('2d')}>
        <Suspense fallback={<div className="table3d-loading">Setting the table…</div>}>
          <Table3D players={state.players} me={me} g={g} moodOf={moodFor(g)} turnLabel={turnLabelFor(g)} picking={picking} onCard={onCard}
            selectable={props.selectable} selected={props.selected} onToggle={props.onToggle}
            targetText={targetText} targetRed={g.target.suit === 'H' || g.target.suit === 'D'} />
        </Suspense>
      </Fallback>
      <div className="hud-top">
        <div className="felt-meta">
          <span>{g.pileCount} in the pile</span>
          <span>Round {g.round} of 3</span>
        </div>
        <Timer seconds={seconds} total={total} />
      </div>
      <div className="hud-center">
        <TableCenter g={g} me={me} name={name} targetWords={targetWords} picking={picking} onCard={onCard} noCards />
      </div>
      {toggle}
    </div>
  );
}

// ---------- the flat round table with seats around it ----------

function RoundTable({ state, g, me, name, seconds, total, targetWords, targetText, picking, onCard }: TableProps) {
  const players = state.players;
  const myIdx = Math.max(0, players.findIndex((p) => p.id === me));
  const n = players.length;
  const moodOf = moodFor(g);

  return (
    <div className="table-wrap" style={{ ['--seats' as string]: n }}>
      <div className="round-felt">
        <div className="felt-top">
          <div className="felt-meta">
            <span>{g.pileCount} in the pile</span>
            <span>Round {g.round} of 3</span>
          </div>
          <Timer seconds={seconds} total={total} />
        </div>
        {/* The target lies on the felt like a card. */}
        <div className={`felt-target ${targetText ? '' : 'unknown'} ${g.target.suit === 'H' || g.target.suit === 'D' ? 'red' : ''}`} key={targetText ?? '?'} aria-label={`Target: ${targetText ?? 'not called yet'}`}>
          <span>Target</span>
          <b>{targetText ?? '?'}</b>
        </div>
        <div className="felt-center">
          <TableCenter g={g} me={me} name={name} targetWords={targetWords} picking={picking} onCard={onCard} />
        </div>
      </div>
      {players.map((p, i) => {
        // You sit at the bottom; the player to your left (next in turn) sits clockwise from you.
        const k = (i - myIdx + n) % n;
        const angle = Math.PI / 2 + (k * 2 * Math.PI) / n;
        return (
          <Seat key={p.id} p={p} g={g} me={me} mood={moodOf(p.id)}
            style={{ left: `${50 + 47 * Math.cos(angle)}%`, top: `${50 + 45 * Math.sin(angle)}%` }} />
        );
      })}
    </div>
  );
}

function Seat({ p, g, me, mood, style }: { p: PublicPlayer; g: LieState; me: string; mood: Mood; style: React.CSSProperties }) {
  const active = p.id === g.activeId && (g.phase === 'lead' || g.phase === 'respond' || g.phase === 'paint');
  const wins = g.roundWins[p.id] ?? 0;
  return (
    <div className={`seat ${active ? 'active' : ''} ${p.connected ? '' : 'away'} ${p.id === me ? 'me' : ''}`} style={style}>
      <Avatar player={p} size={52} mood={mood} />
      <div className="seat-tag">
        <b>{p.id === me ? 'You' : p.name}</b>
        <span className="seat-meta">
          <span className="mini-back" /> {g.handCounts[p.id] ?? 0}
          {wins > 0 && <span className="stars">{'★'.repeat(wins)}</span>}
        </span>
      </div>
      {active && <span className="seat-turn">{g.phase === 'respond' ? 'deciding' : g.phase === 'paint' ? 'painting' : 'to play'}</span>}
    </div>
  );
}

function TableCenter({ g, me, name, targetWords, picking, onCard, noCards }: {
  g: LieState; me: string; name: NameOf; targetWords: string; picking: boolean; onCard: (i: number) => void;
  /** The 3D table draws the cards itself: only show the words. */
  noCards?: boolean;
}) {
  const play = g.play;
  const rev = play?.revealed;

  if (g.phase === 'roundEnd')
    return (
      <div className="stage-msg big">
        <h2>{g.roundWinnerId === me ? 'You win' : `${name(g.roundWinnerId)} wins`} round {g.round}!</h2>
        <p>First to two rounds takes the match.</p>
      </div>
    );
  if (g.phase === 'trickEnd')
    return (
      <div className="stage-msg">
        <h2>Everyone passed</h2>
        <p>The pile is cleared. {name(play?.playerId ?? null)} leads the next target.</p>
      </div>
    );
  if (g.phase === 'lead')
    return (
      <div className="stage-msg">
        <h2>{g.activeId === me ? 'Your lead' : `${name(g.activeId)} leads`}</h2>
        <p>{g.activeId === me ? 'Call a target rank, then put down 1–4 cards you claim are all that rank.' : "They're calling this trick's target."}</p>
      </div>
    );
  if (g.phase === 'paint')
    return (
      <div className="stage-msg">
        <div className="painting-anim" aria-hidden>
          <svg viewBox="0 0 80 80" width="48" height="48"><line x1="14" y1="66" x2="54" y2="26" stroke="#c9a27a" strokeWidth="7" strokeLinecap="round" /><path d="M52 28 C60 12 74 16 64 34 Z" fill="#c3202b" /></svg>
        </div>
        <h2>{name(g.activeId)} is putting down {play?.count} card{play && play.count > 1 ? 's' : ''}</h2>
        <p>{g.trick.plays > 1 ? 'Adding to the pile' : 'Leading the trick'} · claim: {targetWords}</p>
      </div>
    );

  if (!play?.images) return null;
  return (
    <div className="flat-play">
      {g.phase === 'reveal' && rev ? (
        <div className={`verdict ${rev.painted ? 'bluff' : 'truth'}`} role="status">
          <svg className="verdict-stroke" viewBox="0 0 600 150" preserveAspectRatio="none" aria-hidden>
            <path d="M18 62 C60 30 140 22 230 26 C330 18 450 20 560 30 C590 34 596 52 580 64 C596 78 590 104 560 112 C470 128 360 130 250 126 C160 132 70 126 30 108 C6 98 4 80 22 74 C6 70 6 66 18 62 Z" />
          </svg>
          <strong>{rev.painted ? 'BLUFF!' : 'HONEST!'}</strong>
          <span>
            {rev.painted
              ? `${name(play.call!.by)} caught ${name(play.playerId)} painting a ${RANK_LABEL[rev.card.rank]}${SUIT_SYMBOL[rev.card.suit]}`
              : `${name(play.playerId)}'s card was real. ${name(play.call!.by)} takes the pile`}
          </span>
        </div>
      ) : (
        <p className="flat-caption">
          {play.playerId === me ? 'You' : name(play.playerId)} {play.playerId === me ? 'claim' : 'claims'} {play.count > 1 ? `${play.count} × ` : ''}{targetWords}
        </p>
      )}
      {!noCards && <div className={`flat-row ${picking ? 'picking' : ''}`}>
        {play.images.map((src, i) => {
          const isRevealed = rev?.index === i;
          return (
            <button key={i} className={`flat-card ${isRevealed ? 'revealed' : ''}`} style={{ ['--tilt' as string]: `${((i * 37) % 9) - 4}deg`, animationDelay: `${i * 80}ms` }}
              onClick={() => onCard(i)} aria-label={picking ? `Call Bluff on card ${i + 1}` : `Look closely at card ${i + 1}`}>
              {isRevealed && <img className="under" src={rev.realImage} alt="" />}
              <img className={isRevealed && rev.painted ? 'peel' : ''} src={src} alt={`played card ${i + 1}`} draggable={false} />
              {isRevealed && <span className={`stamp ${rev.painted ? 'liar' : 'truth'}`}>{rev.painted ? 'FAKE' : 'REAL'}</span>}
            </button>
          );
        })}
      </div>}
    </div>
  );
}

// ---------- what you can do this turn ----------

function ActionBar({ g, me, name, targetWords, sel, picking, callRank, setCallRank, onBluff, onPass, onPlay, onCancelPick, err }: {
  g: LieState; me: string; name: NameOf; targetWords: string; sel: number[]; picking: boolean;
  callRank: Rank | null; setCallRank: (r: Rank) => void;
  onBluff: () => void; onPass: () => void; onPlay: () => void; onCancelPick: () => void; err: string;
}) {
  const y = g.you;
  let body: React.ReactNode;
  if (y.canLead) {
    body = (
      <>
        <div className="call-rank" role="radiogroup" aria-label="Call the target">
          <span className="bar-hint">Call a target</span>
          <div className="rank-chips">
            {(Object.keys(RANK_LABEL).map(Number) as Rank[]).map((r) => (
              <button key={r} role="radio" aria-checked={callRank === r} className={`rank-chip ${callRank === r ? 'on' : ''}`} onClick={() => setCallRank(r)}>
                {RANK_LABEL[r]}
              </button>
            ))}
          </div>
        </div>
        <span className="bar-hint">{sel.length ? `${sel.length} card${sel.length > 1 ? 's' : ''} picked` : 'then pick 1–4 cards from your hand'}</span>
        <button className="btn" disabled={!sel.length || !callRank} onClick={onPlay}>
          {callRank ? `Claim ${sel.length || ''} × ${targetWords}` : 'Call a target first'}
        </button>
      </>
    );
  } else if (y.canCall && picking) {
    body = (
      <>
        <span className="bar-hint">Tap the card you think is painted</span>
        <button className="btn ghost small" onClick={onCancelPick}>Cancel</button>
      </>
    );
  } else if (y.canPass) {
    const last = g.play;
    const own = last?.playerId === me;
    const lastWasFinal = last && g.handCounts[last.playerId] === 0;
    body = (
      <>
        <span className="bar-hint">
          {own ? `Everyone passed on your ${last?.count ?? 0} × ${targetWords}. Add more on top, or pass` : lastWasFinal ? `${name(last!.playerId)} just played their last card!` : `Your move: ${name(last?.playerId ?? null)} claimed ${last?.count ?? 0} × ${targetWords}`}
        </span>
        <div className="bar-buttons">
          {y.canCall && <button className="btn liar" onClick={onBluff}>Bluff!</button>}
          <button className="btn ghost" onClick={onPass}>{lastWasFinal ? 'Let it go' : 'Pass'}</button>
          {y.canAdd && (
            <button className="btn" disabled={!sel.length} onClick={onPlay} title="Pick cards from your hand first">
              {sel.length ? `Add ${sel.length} × ${targetWords}` : 'Add cards'}
            </button>
          )}
        </div>
      </>
    );
  } else {
    const who = name(g.activeId);
    const text =
      g.phase === 'respond' ? `${who} is deciding: Bluff, pass or add`
      : g.phase === 'paint' ? `${who} is painting`
      : g.phase === 'lead' ? `${who} is calling a target`
      : g.phase === 'reveal' ? 'Turning the card over…'
      : '';
    body = <span className="bar-hint muted">{text}{g.phase === 'respond' && g.play?.playerId === me ? ' — hold your nerve' : ''}</span>;
  }
  const mine = y.canLead || y.canPass;
  return (
    <div className={`action-bar ${mine ? 'mine' : ''}`}>
      {body}
      {err && <span className="error">{err}</span>}
    </div>
  );
}

// ---------- painting (shown on a sheet in front of the table) ----------

function Painter({ g, targetWords }: { g: LieState; targetWords: string }) {
  const paint = g.you.paint!;
  const y = g.you;
  const canErase = y.eraser.ready || y.eraser.inUse;
  const [strokes, setStrokes] = useState<Stroke[]>(paint.strokes);
  const [undone, setUndone] = useState<Stroke[]>([]);
  const [lost, setLost] = useState(false);
  /** Strokes show straight away; if the server refuses one, it comes off again so you see what others will. */
  const send = async (s: Stroke) => {
    const ack = await act({ type: 'stroke', stroke: s });
    if (!ack.ok) {
      setStrokes((x) => x.filter((t) => t !== s));
      setLost(true);
    }
  };
  const onStroke = (s: Stroke) => {
    setStrokes((x) => [...x, s]);
    setUndone([]);
    send(s);
  };
  const onUndo = () => {
    const last = strokes[strokes.length - 1];
    if (!last) return;
    setStrokes((x) => x.slice(0, -1));
    setUndone((u) => [...u, last]);
    act({ type: 'undo' });
  };
  const onRedo = () => {
    const s = undone[undone.length - 1];
    if (!s) return;
    setUndone((u) => u.slice(0, -1));
    setStrokes((x) => [...x, s]);
    send(s);
  };
  const more = paint.index + 1 < paint.total;
  return (
    <div className="painter">
      <div className="painter-head">
        <span className={`paint-tag ${paint.isReal ? 'real' : 'fake'}`}>
          Card {paint.index + 1} of {paint.total} · {paint.isReal ? 'really a ' + targetWords : 'needs a disguise'}
        </span>
        {paint.isReal ? (
          <h2>Honest card — add a decoy stroke?</h2>
        ) : (
          <h2>
            Make this {RANK_LABEL[paint.card.rank]}{SUIT_SYMBOL[paint.card.suit]} look like a <span className="hl">{targetWords}</span>
          </h2>
        )}
        <p className="muted">
          {paint.isReal
            ? "Real cards can be painted too, so a brush in your hand doesn't give you away."
            : canErase
              ? "Rub out the rank and suit with the eraser, then paint the target's rank in the corner and its suit in the frame."
              : "Paint the target's rank in the corner and its suit in the frame, over the old ink. Win more tricks to earn the eraser."}
        </p>
        <p className={`eraser-meter ${canErase ? 'ready' : ''}`}>
          {y.eraser.inUse ? 'Eraser in use: it works on every card of this play.'
            : y.eraser.ready ? 'You earned the eraser: one play\'s worth. It\'s spent the moment you rub.'
            : `Eraser: ${y.eraser.progress}/${ERASER_TRICKS} tricks won`}
        </p>
        {lost && <p className="error" role="alert">One stroke didn't save and was taken off. Please redo it.</p>}
      </div>
      <PaintCanvas
        background={cardImageUrl(paint.card)}
        overlay={cardImageUrl(paint.card, 'border')}
        strokes={strokes}
        palette={LIE_PALETTE}
        eraser={{
          enabled: canErase,
          hint: canErase ? 'Eraser: rubs ink back to bare card' : `Win ${ERASER_TRICKS} tricks to earn the eraser (${y.eraser.progress}/${ERASER_TRICKS})`,
          badge: canErase ? undefined : `${y.eraser.progress}/${ERASER_TRICKS}`,
        }}
        editable
        onStroke={onStroke}
        onUndo={onUndo}
        onRedo={onRedo}
        canRedo={undone.length > 0}
        layout="studio"
        className="big"
        extraTools={
          <>
            {more && <button className="btn" onClick={() => act({ type: 'paintDone' })}>Next card →</button>}
            <button className={`btn ${more ? 'ghost' : ''}`} onClick={() => act({ type: 'paintDone', all: true })}>
              {more ? 'Put them all down' : 'Put it down'}
            </button>
          </>
        }
      />
    </div>
  );
}

// ---------- your hand ----------

function Hand({ g, selectable, sel, setSel }: { g: LieState; selectable: boolean; sel: number[]; setSel: (f: (s: number[]) => number[]) => void }) {
  const hand = g.you.hand;
  const isTarget = (c: Card) => g.targetCalled && c.rank === g.target.rank && (!g.target.suit || c.suit === g.target.suit);
  const toggle = (id: number) => {
    if (!selectable) return;
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 4 ? s : [...s, id]));
  };
  // Fan the hand to fit, but never squeeze cards so tight that they're hard to tap: past that, scroll.
  const handRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const el = handRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const narrow = width < 600;
  const CARD = narrow ? 84 : 96;
  const minStep = narrow ? 46 : 30;
  const step = hand.length > 1 ? Math.max(minStep, Math.min(CARD + 6, (width - 64 - CARD) / (hand.length - 1))) : CARD;
  const fanned = step < CARD;
  return (
    <div className={`hand-tray ${selectable ? 'choosing' : ''}`}>
      <div className="hand-bar">
        <span className="muted">Your hand · {hand.length} card{hand.length === 1 ? '' : 's'}</span>
        {selectable && <span className="muted">Tap up to 4 cards</span>}
      </div>
      <div className="hand" ref={handRef} style={{ ['--card' as string]: `${CARD}px` }}>
        {hand.map((c, i) => (
          <button
            key={c.id}
            className={`hand-card ${sel.includes(c.id) ? 'sel' : ''} ${selectable && isTarget(c) ? 'match' : ''}`}
            style={{
              marginLeft: i === 0 ? 0 : step - CARD,
              ['--fan' as string]: `${fanned ? fanAngle(i, hand.length) : 0}deg`,
              ['--lift' as string]: `${fanned ? fanLift(i, hand.length) : 0}px`,
            }}
            onClick={() => toggle(c.id)}
            disabled={!selectable}
            aria-pressed={sel.includes(c.id)}
          >
            <img src={cardImageUrl(c)} alt={cardCode(c)} draggable={false} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Cards in the hand are held as a gentle fan: tilted outward, edges a little lower than the middle. */
function fanAngle(i: number, n: number) {
  if (n < 2) return 0;
  const spread = Math.min(16, n * 1.2);
  return -spread / 2 + (spread * i) / (n - 1);
}
function fanLift(i: number, n: number) {
  if (n < 2) return 0;
  const t = (i / (n - 1)) * 2 - 1; // -1 … 1
  return Math.round(t * t * 8);
}
