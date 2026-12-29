import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LIE_PALETTE, RANK_LABEL, cardImageUrl, SUIT_NAME, SUIT_SYMBOL, TIMES, cardCode,
  type Card, type ClientState, type LieState, type Stroke,
} from '../../../shared/types.ts';
import { act, emit } from '../net.ts';
import { Avatar, CardBack, Timer, sfx } from './common.tsx';
import type { Mood } from './clay.tsx';
import { PaintCanvas } from './PaintCanvas.tsx';

const cardUrl = (c: Card) => cardImageUrl(c);

export function LieTable({ state, seconds }: { state: ClientState; seconds: number | null }) {
  const g = state.game as LieState;
  const name = (id: string | null) => state.players.find((p) => p.id === id)?.name ?? '';
  const me = state.youId;
  const isActive = g.activeId === me;
  const target = `${RANK_LABEL[g.target.rank]}${g.target.suit ? SUIT_SYMBOL[g.target.suit] : ''}`;
  const targetWords = `${RANK_LABEL[g.target.rank]}${g.target.suit ? ` of ${SUIT_NAME[g.target.suit]}` : ''}`;
  const isHost = state.players.find((p) => p.id === me)?.isHost;
  const moodOf = (id: string): Mood => {
    const rev = g.play?.revealed;
    if (g.phase === 'reveal' && rev && g.play) {
      if (id === g.play.playerId) return rev.painted ? 'shock' : 'happy';
      if (id === g.play.call?.by) return rev.painted ? 'happy' : 'shock';
    }
    if ((g.phase === 'roundEnd' && id === g.roundWinnerId) || (g.phase === 'matchEnd' && id === g.matchWinnerId)) return 'happy';
    if ((g.phase === 'paint' || g.phase === 'inspect') && id === g.activeId) return 'sly';
    return 'neutral';
  };

  // sounds
  const lastPhase = useRef(g.phase);
  useEffect(() => {
    if (lastPhase.current !== g.phase) {
      if (g.phase === 'inspect') sfx('play');
      if (g.phase === 'reveal') sfx(g.play?.revealed?.painted ? 'liar' : 'truth');
      if (g.phase === 'roundEnd' || g.phase === 'matchEnd') sfx('win');
      lastPhase.current = g.phase;
    }
  }, [g.phase, g.play?.revealed?.painted]);
  useEffect(() => {
    if (seconds !== null && seconds <= 3 && seconds > 0 && (g.phase === 'inspect' || (g.phase === 'paint' && isActive))) sfx('tick');
  }, [seconds === null ? null : Math.ceil(seconds)]); // eslint-disable-line react-hooks/exhaustive-deps

  const total =
    g.phase === 'choose' ? TIMES.choose
    : g.phase === 'paint' ? (g.you.waiting ? TIMES.minPaint : TIMES.paintPerCard)
    : g.phase === 'inspect' ? TIMES.inspect
    : g.phase === 'reveal' ? TIMES.reveal
    : TIMES.roundEnd;

  return (
    <div className="lie-table">
      <div className="opponents">
        {state.players.map((p) => (
          <div key={p.id} className={`opp ${p.id === g.activeId ? 'active' : ''} ${p.connected ? '' : 'away'} ${p.id === me ? 'me' : ''}`}>
            <Avatar player={p} size={44} mood={moodOf(p.id)} />
            <div className="opp-info">
              <b>{p.name}{p.id === me ? ' (you)' : ''}</b>
              <span className="opp-meta">
                <span className="mini-back" /> {g.handCounts[p.id] ?? 0}
                <span className="stars">{'★'.repeat(g.roundWins[p.id] ?? 0)}{'☆'.repeat(Math.max(0, 2 - (g.roundWins[p.id] ?? 0)))}</span>
                <span className="pts">{p.score}</span>
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="felt">
        <div className="felt-side">
          <div className="target">
            <span>Target</span>
            <b className={g.target.suit === 'H' || g.target.suit === 'D' ? 'red' : ''}>{target}</b>
          </div>
          <div className="pile">
            <div className="pile-stack">
              {Array.from({ length: Math.min(6, Math.ceil(g.pileCount / 3)) }, (_, i) => (
                <div key={i} className="pile-card" style={{ transform: `rotate(${(i * 37) % 24 - 12}deg) translate(${i}px, ${-i * 2}px)` }} />
              ))}
            </div>
            <span>{g.pileCount} in the pile</span>
          </div>
          <div className="round-label">Round {g.round} · best of 3</div>
          <Timer seconds={seconds} total={total} />
        </div>

        <div className="stage">
          {g.phase === 'choose' && (
            <div className="stage-msg">
              {isActive ? (
                <>
                  <h2>Your turn</h2>
                  <p>Pick 1–4 cards from your hand and claim they are all <b>{targetWords}s</b>. Fakes need a disguise; you can paint the real ones too.</p>
                </>
              ) : (
                <>
                  <h2>{name(g.activeId)} is choosing cards…</h2>
                  <p>They'll claim to play <b>{targetWords}s</b>.</p>
                </>
              )}
            </div>
          )}

          {g.phase === 'paint' && isActive && g.you.paint && <Painter key={`${g.round}-${g.you.paint.card.id}`} g={g} targetWords={targetWords} />}
          {g.phase === 'paint' && isActive && g.you.waiting && (
            <div className="stage-msg">
              <h2>Keep a straight face…</h2>
              <p>Your cards go down in a moment. Nobody can tell whether you were painting.</p>
            </div>
          )}
          {g.phase === 'paint' && !isActive && (
            <div className="stage-msg">
              <div className="painting-anim">
                <svg viewBox="0 0 80 80" width="56" height="56" aria-hidden>
                  <line x1="14" y1="66" x2="54" y2="26" stroke="#c9a27a" strokeWidth="7" strokeLinecap="round" />
                  <path d="M52 28 C60 12 74 16 64 34 Z" fill="#900020" />
                </svg>
              </div>
              <h2>{name(g.activeId)} is putting down {g.play?.count} card{g.play && g.play.count > 1 ? 's' : ''}…</h2>
              <p>Get ready to look closely.</p>
            </div>
          )}

          {(g.phase === 'inspect' || g.phase === 'reveal') && g.play?.images && <PlayedCards g={g} me={me} name={name} targetWords={targetWords} />}

          {g.phase === 'roundEnd' && (
            <div className="stage-msg big">
              <h2>{g.roundWinnerId === me ? 'You win' : `${name(g.roundWinnerId)} wins`} round {g.round}!</h2>
              <p>Next round starts in a moment. First to two rounds takes the match.</p>
            </div>
          )}

          {g.phase === 'matchEnd' && (
            <div className="stage-msg big">
              <h2>🏆 {g.matchWinnerId === me ? 'You win the match!' : `${name(g.matchWinnerId)} wins the match!`}</h2>
              <ol className="final">
                {[...state.players].sort((a, b) => b.score - a.score).map((p) => (
                  <li key={p.id}>
                    <span>{p.name}</span> <b>{p.score} pts</b>
                  </li>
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
          )}
        </div>
      </div>

      <Hand g={g} isActive={isActive} targetWords={targetWords} />
    </div>
  );
}

function Painter({ g, targetWords }: { g: LieState; targetWords: string }) {
  const paint = g.you.paint!;
  const [strokes, setStrokes] = useState<Stroke[]>(paint.strokes);
  const [undone, setUndone] = useState<Stroke[]>([]);
  const onStroke = (s: Stroke) => {
    setStrokes((x) => [...x, s]);
    setUndone([]);
    act({ type: 'stroke', stroke: s });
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
    act({ type: 'stroke', stroke: s });
  };
  return (
    <div className="painter">
      <div className="painter-head">
        <span className={`paint-tag ${paint.isReal ? 'real' : 'fake'}`}>
          Card {paint.index + 1} of {paint.total} · {paint.isReal ? 'really a ' + targetWords : 'needs a disguise'}
        </span>
        {paint.isReal ? (
          <>
            <h2>This one is honest — add a decoy stroke or two?</h2>
            <p className="muted">Real cards can be painted too, so a brush in your hand doesn't give you away. Skip it if you like.</p>
          </>
        ) : (
          <>
            <h2>
              Make this {RANK_LABEL[paint.card.rank]}{SUIT_SYMBOL[paint.card.suit]} look like a <span className="hl">{targetWords}</span>
            </h2>
            <p className="muted">Rub out the printed rank and suit with the eraser, then paint the target's rank in the corner and its suit in the frame.</p>
          </>
        )}
      </div>
      <PaintCanvas
        background={cardUrl(paint.card)}
        overlay={cardImageUrl(paint.card, 'border')}
        strokes={strokes}
        palette={LIE_PALETTE}
        editable
        onStroke={onStroke}
        onUndo={onUndo}
        onRedo={onRedo}
        canRedo={undone.length > 0}
        layout="studio"
        className="big"
        extraTools={
          <>
            {paint.index + 1 < paint.total && (
              <button className="btn small" onClick={() => act({ type: 'paintDone' })}>
                Next card →
              </button>
            )}
            <button className={`btn small ${paint.index + 1 < paint.total ? 'ghost' : ''}`} onClick={() => act({ type: 'paintDone', all: true })}>
              {paint.index + 1 < paint.total ? 'Put them all down' : 'Put it down ✓'}
            </button>
          </>
        }
      />
    </div>
  );
}

function PlayedCards({ g, me, name, targetWords }: { g: LieState; me: string; name: (id: string | null) => string; targetWords: string }) {
  const play = g.play!;
  const [zoom, setZoom] = useState<number | null>(null);
  const canCall = g.phase === 'inspect' && play.playerId !== me && !play.call;
  const revealed = play.revealed;
  const call = async (i: number) => {
    const ack = await act({ type: 'call', index: i });
    if (!ack.ok) console.warn(ack.error);
  };
  return (
    <div className="played">
      <div className="played-head">
        {g.phase === 'inspect' ? (
          <h2>
            {name(play.playerId)} says: "{play.count > 1 ? `${play.count} × ` : ''}{targetWords}"
          </h2>
        ) : revealed ? (
          <div className={`verdict ${revealed.painted ? 'bluff' : 'truth'}`} role="status">
            <svg className="verdict-stroke" viewBox="0 0 600 150" preserveAspectRatio="none" aria-hidden>
              <path d="M18 62 C60 30 140 22 230 26 C330 18 450 20 560 30 C590 34 596 52 580 64 C596 78 590 104 560 112 C470 128 360 130 250 126 C160 132 70 126 30 108 C6 98 4 80 22 74 C6 70 6 66 18 62 Z" />
            </svg>
            <strong>{revealed.painted ? 'BLUFF!' : 'HONEST!'}</strong>
            <span>
              {revealed.painted
                ? `${name(play.call!.by)} caught ${name(play.playerId)} painting a ${RANK_LABEL[revealed.card.rank]}${SUIT_SYMBOL[revealed.card.suit]}`
                : `${name(play.playerId)}'s card was real. ${name(play.call!.by)} takes the pile`}
            </span>
          </div>
        ) : null}
        {g.phase === 'inspect' && <p className="muted">{canCall ? 'Click a card to zoom. Spot a fake? Call it.' : play.playerId === me ? 'Hold your nerve…' : ''}</p>}
      </div>
      <div className="played-row">
        {play.images!.map((src, i) => {
          const isRevealed = revealed?.index === i;
          return (
            <div key={i} className={`played-card ${isRevealed ? 'revealed' : ''}`} style={{ animationDelay: `${i * 90}ms` }}>
              <div className="card-frame" onClick={() => setZoom(i)}>
                {isRevealed && <img className="under" src={revealed.realImage} alt="real card" />}
                <img className={isRevealed && revealed.painted ? 'peel' : ''} src={src} alt={`played card ${i + 1}`} draggable={false} />
                {isRevealed && <div className={`stamp ${revealed.painted ? 'liar' : 'truth'}`}>{revealed.painted ? 'FAKE' : 'REAL'}</div>}
              </div>
              {canCall && (
                <button className="btn liar" onClick={() => call(i)}>
                  Liar!
                </button>
              )}
            </div>
          );
        })}
      </div>
      {zoom !== null && (
        <div className="zoom" onClick={() => setZoom(null)}>
          <img src={play.images![zoom]} alt="zoomed card" />
          <div className="zoom-actions" onClick={(e) => e.stopPropagation()}>
            {canCall && (
              <button
                className="btn liar big"
                onClick={() => {
                  call(zoom);
                  setZoom(null);
                }}
              >
                Liar!
              </button>
            )}
            <button className="btn ghost" onClick={() => setZoom(null)}>Close</button>
            <button
              className="link"
              onClick={() => {
                act({ type: 'report', targetId: play.playerId, reason: 'inappropriate drawing' });
                setZoom(null);
              }}
            >
              Report drawing
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Hand({ g, isActive, targetWords }: { g: LieState; isActive: boolean; targetWords: string }) {
  const [sel, setSel] = useState<number[]>([]);
  const [err, setErr] = useState('');
  const choosing = g.phase === 'choose' && isActive;
  useEffect(() => {
    if (!choosing) setSel([]);
  }, [choosing]);
  const hand = g.you.hand;
  const isTarget = (c: Card) => c.rank === g.target.rank && (!g.target.suit || c.suit === g.target.suit);
  const fakes = useMemo(() => sel.filter((id) => { const c = hand.find((x) => x.id === id); return c && !isTarget(c); }).length, [sel, hand, g.target]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (id: number) => {
    if (!choosing) return;
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 4 ? s : [...s, id]));
  };
  const play = async () => {
    const ack = await act({ type: 'play', cardIds: sel });
    if (!ack.ok) setErr(ack.error ?? '');
    else setErr('');
  };
  // Fan the hand so it always fits the tray width.
  const handRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const el = handRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const CARD = 96;
  const step = hand.length > 1 ? Math.max(16, Math.min(CARD + 6, (width - 64 - CARD) / (hand.length - 1))) : CARD;
  return (
    <div className={`hand-tray ${choosing ? 'choosing' : ''}`}>
      <div className="hand-bar">
        <span className="muted">Your hand · {hand.length} card{hand.length === 1 ? '' : 's'}</span>
        {choosing && (
          <>
            <span className="sel-info">
              {sel.length ? `${sel.length} selected${fakes ? ` · ${fakes} to disguise` : ' · all real'}` : 'Select up to 4 cards'}
            </span>
            <button className="btn" disabled={!sel.length} onClick={play}>
              Claim {sel.length || ''} × {targetWords}
            </button>
          </>
        )}
        {err && <span className="error">{err}</span>}
      </div>
      <div className="hand" ref={handRef}>
        {hand.map((c, i) => (
          <button
            key={c.id}
            className={`hand-card ${sel.includes(c.id) ? 'sel' : ''} ${choosing && isTarget(c) ? 'match' : ''}`}
            style={{ marginLeft: i === 0 ? 0 : step - CARD, ['--fan' as string]: `${fanAngle(i, hand.length)}deg`, ['--lift' as string]: `${fanLift(i, hand.length)}px` }}
            onClick={() => toggle(c.id)}
            disabled={!choosing}
          >
            <img src={cardUrl(c)} alt={cardCode(c)} draggable={false} />
          </button>
        ))}
        {hand.length === 0 && <CardBack small />}
      </div>
    </div>
  );
}

/** Cards in the hand are held as a gentle fan: tilted outward, edges a little lower than the middle. */
function fanAngle(i: number, n: number) {
  if (n < 2) return 0;
  const spread = Math.min(18, n * 1.4);
  return -spread / 2 + (spread * i) / (n - 1);
}
function fanLift(i: number, n: number) {
  if (n < 2) return 0;
  const t = (i / (n - 1)) * 2 - 1; // -1 … 1
  return Math.round(t * t * 10);
}
