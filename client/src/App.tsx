import { useState } from 'react';
import { Chat, Toasts } from './components/common.tsx';
import { Home } from './components/Home.tsx';
import { ImpostorTable } from './components/ImpostorTable.tsx';
import { LieTable } from './components/LieTable.tsx';
import { Lobby } from './components/Lobby.tsx';
import { leaveRoom, useCountdown, useGame } from './net.ts';

export function App() {
  const { state, chat, events, connected, live, endsAt, offset, clear } = useGame();
  const seconds = useCountdown(endsAt, offset);
  const [log, setLog] = useState(false);

  if (!state) return <Home connected={connected} />;

  const leave = async () => {
    if (state.game && !confirm('Leave this game? Your seat stays until the game ends, but your turns will time out.')) return;
    await leaveRoom();
    clear();
    history.replaceState(null, '', '/');
  };

  const g = state.game;
  return (
    <div className="app">
      <header className="topbar">
        <span className="logo">
          Draw <span className="lie">a Lie</span>
        </span>
        <span className="room-pill">Room {state.code}</span>
        {!connected && <span className="tag bad">reconnecting…</span>}
        <span className="spacer" />
        <button className="link" onClick={() => setLog((l) => !l)}>{log ? 'Chat' : 'Game log'}</button>
        <button className="btn ghost small" onClick={leave}>Leave</button>
      </header>
      <main className="main">
        <div className="board-area">
          {!g && <Lobby state={state} />}
          {g?.kind === 'lying' && <LieTable state={state} seconds={seconds} />}
          {g?.kind === 'impostor' && <ImpostorTable state={state} seconds={seconds} live={live} />}
        </div>
        <aside className="side">
          {log ? (
            <div className="log">
              {events.slice().reverse().map((e) => (
                <div key={e.id} className={`log-line ${e.tone}`}>{e.text}</div>
              ))}
            </div>
          ) : (
            <Chat chat={chat} players={state.players} youId={state.youId} highlight={g?.kind === 'impostor' && g.phase === 'discuss'} />
          )}
        </aside>
      </main>
      <Toasts events={events} />
    </div>
  );
}
