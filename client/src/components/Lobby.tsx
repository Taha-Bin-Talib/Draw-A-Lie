import { useState } from 'react';
import { MAX_PLAYERS, type ClientState } from '../../../shared/types.ts';
import { emit, setOptions } from '../net.ts';
import { Avatar } from './common.tsx';
import { HowToPlay } from './HowToPlay.tsx';

export function Lobby({ state }: { state: ClientState }) {
  const me = state.players.find((p) => p.id === state.youId)!;
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const isHost = me.isHost;
  const { mode, hardMode } = state.options;
  const min = mode === 'lying' ? 2 : 3;
  const link = `${location.origin}/?room=${state.code}`;

  const start = async () => {
    const ack = await emit('room:start');
    setError(ack.ok ? '' : ack.error ?? 'Could not start.');
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <div className="lobby">
      <section className="panel code-panel">
        <div className="muted">Room code</div>
        <div className="room-code">{state.code}</div>
        <button className="btn ghost small" onClick={copy}>
          {copied ? 'Link copied!' : 'Copy invite link'}
        </button>
      </section>

      <section className="panel seats">
        <h2>Painters ({state.players.length}/{MAX_PLAYERS})</h2>
        <ul>
          {state.players.map((p) => (
            <li key={p.id} className={p.connected ? '' : 'away'}>
              <Avatar player={p} />
              <span className="who">
                {p.name}
                {p.id === state.youId && <em> (you)</em>}
              </span>
              {p.isHost && <span className="tag">host</span>}
              {!p.connected && <span className="tag dim">away</span>}
              {p.score !== 0 && <span className="pts">{p.score} pts</span>}
            </li>
          ))}
          {Array.from({ length: MAX_PLAYERS - state.players.length }, (_, i) => (
            <li key={`empty${i}`} className="empty">
              <span className="avatar empty" /> waiting for a player…
            </li>
          ))}
        </ul>
      </section>

      <section className="panel modes">
        <h2>Game mode</h2>
        <div className="mode-cards">
          <button className={`mode ${mode === 'lying' ? 'on' : ''}`} disabled={!isHost} onClick={() => setOptions({ mode: 'lying' })}>
            <b>The Art of Lying</b>
            <span>Paint fake cards and call out the liars. 2–8 players.</span>
          </button>
          <button className={`mode ${mode === 'impostor' ? 'on' : ''}`} disabled={!isHost} onClick={() => setOptions({ mode: 'impostor' })}>
            <b>Who's the Impostor?</b>
            <span>Draw the secret word. Spot who doesn't know it. 3–8 players.</span>
          </button>
        </div>
        {mode === 'lying' && (
          <label className="check">
            <input type="checkbox" checked={hardMode} disabled={!isHost} onChange={(e) => setOptions({ hardMode: e.target.checked })} />
            Hard mode: the target suit is fixed too ("6 of clubs")
          </label>
        )}
        {isHost ? (
          <button className="btn big" onClick={start} disabled={state.players.length < min}>
            {state.players.length < min ? `Need ${min - state.players.length} more player${min - state.players.length > 1 ? 's' : ''}` : 'Start the game'}
          </button>
        ) : (
          <p className="muted">Waiting for the host to start…</p>
        )}
        {error && <p className="error">{error}</p>}
      </section>
      <div className="lobby-howto">
        <HowToPlay />
      </div>
    </div>
  );
}
