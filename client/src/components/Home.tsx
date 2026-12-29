import { useEffect, useState } from 'react';
import { createRoom, joinRoom, savedName } from '../net.ts';
import { ClayPainter } from './clay.tsx';
import { HowToPlay } from './HowToPlay.tsx';

interface Board {
  week: string;
  entries: { name: string; points: number }[];
}

export function Home({ connected }: { connected: boolean }) {
  const params = new URLSearchParams(location.search);
  const [name, setName] = useState(savedName());
  const [code, setCode] = useState((params.get('room') ?? '').toUpperCase());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [board, setBoard] = useState<Board | null>(null);

  useEffect(() => {
    fetch('/api/leaderboard')
      .then((r) => r.json())
      .then(setBoard)
      .catch(() => {});
  }, []);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    if (!name.trim()) return setError('Pick a name first.');
    setBusy(true);
    setError('');
    const ack = await fn();
    setBusy(false);
    if (!ack.ok) setError(ack.error ?? 'Something went wrong.');
  };

  return (
    <div className="home">
      <header className="hero">
        <span className="pill coral">Clay-painter bluffing party game · 2–8 players</span>
        <h1>
          DRAW <span className="lie">A LIE</span>
        </h1>
        <p>Face-up card forgeries and secret-word sketching. Paint your lies, spot everyone else's.</p>
      </header>

      <div className="scene" aria-hidden>
        <div className="scene-figure">
          <ClayPainter seat={0} variant="forger" size={150} />
          <span className="scene-label coral">Bluff forger</span>
        </div>
        <div className="scene-cards">
          <div className="scene-card">
            <span className="scene-tag mint">Real card</span>
            <img src="/cards/AH.png" alt="" />
          </div>
          <div className="scene-card fake">
            <span className="scene-tag coral">Painted fake?</span>
            <img src="/cards/AD.png" alt="" />
            <svg viewBox="0 0 250 350">
              <path d="M138 252 C130 268 120 276 110 282" stroke="#900020" strokeWidth="8" fill="none" strokeLinecap="round" opacity=".9" />
              <circle cx="182" cy="96" r="6" fill="#fff" />
            </svg>
          </div>
        </div>
        <div className="scene-figure">
          <ClayPainter seat={1} variant="detective" size={150} />
          <span className="scene-label sky">Lie spotter</span>
        </div>
      </div>

      <div className="home-grid">
        <section className="panel join">
          <label>
            Your name
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={16} placeholder="e.g. Picasso" autoFocus />
          </label>
          <button className="btn big" disabled={busy || !connected} onClick={() => run(() => createRoom(name))}>
            Create a room
          </button>
          <div className="or">or join with a code</div>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => joinRoom(code, name));
            }}
          >
            <input
              className="code-input"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))}
              placeholder="ABCD"
            />
            <button className="btn" disabled={busy || !connected || code.length !== 4} type="submit">
              Join
            </button>
          </form>
          {error && <p className="error">{error}</p>}
          {!connected && <p className="muted">Connecting to the game server…</p>}
          <a className="link" href="#how-to-play">How to play ↓</a>
        </section>

        <section className="panel board">
          <h2>This week's best liars</h2>
          {board && board.entries.length ? (
            <ol>
              {board.entries.map((e, i) => (
                <li key={e.name}>
                  <span className="rank">{i + 1}</span>
                  <span className="who">{e.name}</span>
                  <span className="pts">{e.points}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">No scores yet this week. Be the first.</p>
          )}
        </section>
      </div>

      <div id="how-to-play">
        <HowToPlay />
      </div>
    </div>
  );
}
