import { useEffect, useState } from 'react';
import { createRoom, joinRoom, savedName } from '../net.ts';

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
  const [rules, setRules] = useState(false);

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
        <h1>
          Draw <span className="lie">a Lie</span>
        </h1>
        <p>Every card goes down face up. If you want to lie, you'll have to paint it.</p>
      </header>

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
          <button className="link" onClick={() => setRules((r) => !r)}>
            {rules ? 'Hide the rules' : 'How to play'}
          </button>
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

      {rules && <Rules />}
    </div>
  );
}

export function Rules() {
  return (
    <section className="panel rules">
      <div>
        <h2>The Art of Lying</h2>
        <ol>
          <li>Each turn the game sets a target rank: A, 2, 3 … K, then back to A.</li>
          <li>On your turn, put down 1–4 cards and claim they are all the target.</li>
          <li>Every card that isn't really the target must be painted over in 20 seconds to look like one. Real ones need no paint.</li>
          <li>Everyone else gets 10 seconds to zoom in and shout <b>Liar!</b> on one card. Only the first call counts.</li>
          <li>Painted? The liar picks up the whole pile. Real? The accuser does.</li>
          <li>Empty your hand without being caught to win the round. Best of 3.</li>
        </ol>
        <p className="muted">+3 per fake never caught · +2 correct call · −2 wrong call · +10 round win</p>
      </div>
      <div>
        <h2>Who's the Impostor?</h2>
        <ol>
          <li>Everyone gets the secret word except the impostors (1 for 3–4 players, 2 for 5–8), who only get the category and a hint close to the word.</li>
          <li>Three rounds: each player adds strokes to their drawing for 30 seconds.</li>
          <li>90 seconds to discuss and vote at the same time. You can change your vote until time runs out. Ties mean nobody is out.</li>
          <li>A caught impostor can still win by guessing the word.</li>
        </ol>
        <p className="muted">+5 innocent who votes for an impostor · +8 impostor who survives · +4 correct guess</p>
      </div>
    </section>
  );
}
