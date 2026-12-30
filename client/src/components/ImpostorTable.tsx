import { Suspense, lazy, useEffect, useState } from 'react';
import { IMPOSTOR_PALETTE, TIMES, type ClientState, type ImpostorState, type Stroke } from '../../../shared/types.ts';
import { act, emit, socket, type LiveStroke } from '../net.ts';
import { Avatar, Timer, sfx } from './common.tsx';
import { PaintCanvas } from './PaintCanvas.tsx';
import { Fallback, ViewToggle, useView } from './view3d.tsx';

const Impostor3D = lazy(() => import('../three/Impostor3D.tsx'));

export function ImpostorTable({ state, seconds, live }: { state: ClientState; seconds: number | null; live: LiveStroke | null }) {
  const g = state.game as ImpostorState;
  const me = state.youId;
  const player = (id: string | null) => state.players.find((p) => p.id === id);
  const name = (id: string | null) => player(id)?.name ?? '';
  const isHost = player(me)?.isHost;
  const iAmOut = g.out.includes(me);
  const [guess, setGuess] = useState('');
  const { view, choose } = useView();
  const canVoteFor = (id: string) => g.phase === 'discuss' && !iAmOut && id !== me && !g.out.includes(id);
  const vote = (id: string) => act({ type: 'vote', targetId: id });

  useEffect(() => {
    if (g.phase === 'voteResult') sfx(g.lastVote?.wasImpostor ? 'truth' : 'liar');
    if (g.phase === 'end') sfx('win');
  }, [g.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = { roles: TIMES.roles, draw: TIMES.drawTurn, discuss: g.out.length ? TIMES.rediscuss : TIMES.discuss, voteResult: TIMES.voteResult, guess: TIMES.guess, end: 1 }[g.phase];

  const headline = (() => {
    switch (g.phase) {
      case 'roles':
        return g.you.role === 'impostor' ? 'You are the IMPOSTOR. Fake it.' : 'You are an innocent painter.';
      case 'draw':
        return g.drawerId === me ? `Your turn — add to your drawing (round ${g.drawRound}/3)` : `${name(g.drawerId)} is drawing… (round ${g.drawRound}/3)`;
      case 'discuss':
        return iAmOut
          ? 'The others are discussing and voting…'
          : g.you.votedFor
            ? `You voted for ${name(g.you.votedFor)} — keep talking, you can change it`
            : 'Discuss and vote: click who you think is an impostor';
      case 'voteResult':
        return g.lastVote?.targetId ? `${name(g.lastVote.targetId)} was ${g.lastVote.wasImpostor ? 'an IMPOSTOR!' : 'innocent.'}` : 'Tie — nobody is out.';
      case 'guess':
        return g.guessBy === me ? 'Caught! Guess the secret word to steal the win.' : `${name(g.guessBy)} gets one guess at the word…`;
      case 'end':
        return g.winner === 'innocents' ? 'The innocent painters win!' : 'The impostors win!';
    }
  })();

  return (
    <div className="imp">
      <div className="imp-top">
        <div className={`role-card ${g.you.role}`}>
          <span className="muted">{g.you.role === 'impostor' ? 'Impostor · your hint' : 'Secret word'}</span>
          <b>{g.you.role === 'impostor' ? g.you.hint : g.you.word}</b>
          <span className="cat">Category: {g.category}</span>
        </div>
        <div className="imp-head">
          <h2>{headline}</h2>
          {g.phase === 'draw' && g.drawerId === me && <p className="muted">30 seconds per turn. Drawings build up over three rounds.</p>}
          {g.phase === 'discuss' && <p className="muted">Talk it out in the chat (bottom left). Voting closes when time runs out or everyone has voted.</p>}
          {g.phase === 'roles' && g.you.role === 'impostor' && <p className="muted">You don't know the word, only a hint close to it. Watch what the others draw, blend in, and work it out.</p>}
          {g.phase === 'end' && (
            <p>
              The word was <b>{g.word}</b>. Impostor{(g.impostorIds?.length ?? 0) > 1 ? 's' : ''}: <b>{g.impostorIds?.map(name).join(' & ')}</b>
              {g.lastGuess?.correct && ` — ${name(g.lastGuess.by)} guessed it!`}
            </p>
          )}
        </div>
        <Timer seconds={g.phase === 'end' ? null : seconds} total={total} />
      </div>

      {g.phase === 'guess' && g.guessBy === me && (
        <form
          className="guess panel"
          onSubmit={(e) => {
            e.preventDefault();
            act({ type: 'guess', text: guess });
          }}
        >
          <input value={guess} onChange={(e) => setGuess(e.target.value)} placeholder={`A kind of ${g.category}…`} autoFocus maxLength={40} />
          <button className="btn" type="submit">Guess</button>
        </form>
      )}

      {view === '3d' ? (
        <>
          <div className="table-host table3d imp3d">
            <Fallback onError={() => choose('2d')}>
              <Suspense fallback={<div className="table3d-loading">Setting the table…</div>}>
                <Impostor3D players={state.players} me={me} g={g} live={live} canVote={canVoteFor} onVote={vote} />
              </Suspense>
            </Fallback>
            <ViewToggle view={view} choose={choose} />
          </div>
          {g.phase === 'discuss' && !iAmOut && (
            <div className="action-bar mine vote-bar">
              <span className="bar-hint">Vote — tap a player at the table or here:</span>
              <div className="bar-buttons">
                {g.order.filter(canVoteFor).map((id) => (
                  <button key={id} className={`btn ${g.you.votedFor === id ? 'liar' : 'ghost'} small`} onClick={() => vote(id)}>
                    {name(id)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {g.phase === 'draw' && g.drawerId === me && (
            <div className="sheet" role="dialog" aria-label="Your drawing">
              <div className="sheet-inner">
                <Timer seconds={seconds} total={total} />
                <div className="painter-head">
                  <h2>Your turn — add to your drawing</h2>
                  <p className="muted">Round {g.drawRound} of 3 · {g.you.role === 'impostor' ? `hint: ${g.you.hint}` : `word: ${g.you.word}`}</p>
                </div>
                <DrawTile id={me} me={me} g={g} live={live} />
              </div>
            </div>
          )}
        </>
      ) : (
      <>
      <div className="row"><ViewToggle view={view} choose={choose} /></div>
      <div className="canvases">
        {g.order.map((id) => {
          const p = player(id);
          if (!p) return null;
          const drawing = g.phase === 'draw' && g.drawerId === id;
          const canVote = g.phase === 'discuss' && !iAmOut && id !== me && !g.out.includes(id);
          const isImp = g.impostorIds?.includes(id);
          return (
            <div
              key={id}
              className={`canvas-tile ${drawing ? 'drawing' : ''} ${canVote ? 'votable' : ''} ${g.phase === 'discuss' && g.you.votedFor === id ? 'voted' : ''} ${g.out.includes(id) ? 'out' : ''} ${isImp ? 'imp-reveal' : ''}`}
              onClick={canVote ? () => act({ type: 'vote', targetId: id }) : undefined}
            >
              <div className="tile-head">
                <Avatar player={p} size={32} mood={isImp ? 'sly' : g.phase === 'voteResult' && g.lastVote?.targetId === id ? 'shock' : g.phase === 'draw' && g.drawerId === id ? 'happy' : 'neutral'} />
                <b>{p.name}{id === me ? ' (you)' : ''}</b>
                {g.voted.includes(id) && g.phase === 'discuss' && <span className="tag">voted</span>}
                {g.out.includes(id) && <span className="tag bad">caught</span>}
                {isImp && <span className="tag bad">impostor</span>}
                {g.phase === 'voteResult' && g.lastVote?.tally[id] ? <span className="tag">{g.lastVote.tally[id]} vote{g.lastVote.tally[id] > 1 ? 's' : ''}</span> : null}
              </div>
              <DrawTile id={id} me={me} g={g} live={live} />
              {canVote && <div className="vote-hint">Vote</div>}
              {g.phase !== 'draw' && id !== me && (
                <button
                  className="report link"
                  title="Report this drawing"
                  onClick={(e) => {
                    e.stopPropagation();
                    act({ type: 'report', targetId: id, reason: 'inappropriate drawing' });
                  }}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
                  </svg>
                </button>
              )}
            </div>
          );
        })}
      </div>
      </>
      )}

      {g.phase === 'end' && isHost && (
        <div className="row center">
          <button className="btn" onClick={() => emit('room:start')}>Play again</button>
          <button className="btn ghost" onClick={() => emit('room:lobby')}>Back to lobby</button>
        </div>
      )}
    </div>
  );
}

function DrawTile({ id, me, g, live }: { id: string; me: string; g: ImpostorState; live: LiveStroke | null }) {
  const mine = g.phase === 'draw' && g.drawerId === id && id === me;
  const server = g.canvases[id] ?? [];
  const [local, setLocal] = useState<Stroke[]>(server);
  // Server copy wins whenever it grows (another tab, reconnect); keep local strokes while drawing.
  useEffect(() => {
    if (!mine || server.length >= local.length) setLocal(server);
  }, [server.length, mine]); // eslint-disable-line react-hooks/exhaustive-deps
  const liveStroke = live && live.playerId === id && g.drawerId === id ? live.stroke : null;
  return (
    <PaintCanvas
      strokes={mine ? local : server}
      liveStroke={mine ? null : liveStroke}
      palette={IMPOSTOR_PALETTE}
      editable={mine}
      onStroke={async (s) => {
        setLocal((x) => [...x, s]);
        const ack = await act({ type: 'stroke', stroke: s });
        if (!ack.ok) setLocal((x) => x.filter((t) => t !== s)); // keep your view the same as everyone else's
      }}
      onLive={(s) => socket.emit('live', s)}
      tools={mine}
      extraTools={
        <button className="btn small" onClick={() => act({ type: 'drawDone' })}>
          Done ✓
        </button>
      }
      onUndo={undefined}
      className={mine ? 'big' : ''}
    />
  );
}
