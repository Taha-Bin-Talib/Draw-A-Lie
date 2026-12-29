import { ChatDock } from './components/ChatDock.tsx';
import { Toasts } from './components/common.tsx';
import { Home } from './components/Home.tsx';
import { ImpostorTable } from './components/ImpostorTable.tsx';
import { LieTable } from './components/LieTable.tsx';
import { Lobby } from './components/Lobby.tsx';
import { leaveRoom, useCountdown, useGame } from './net.ts';

export function App() {
  const { state, chat, events, connected, live, endsAt, offset, clear, stale } = useGame();
  const staleBanner = stale && (
    <div className="stale" role="alert">
      A new version of the game is out. Reload to keep playing with everyone.
      <button className="btn small" onClick={() => location.reload()}>Reload</button>
    </div>
  );
  const seconds = useCountdown(endsAt, offset);

  if (!state) return (<>{staleBanner}<Home connected={connected} /></>);

  const leave = async () => {
    if (state.game && !confirm('Leave this game? Your seat stays until the game ends, but your turns will time out.')) return;
    await leaveRoom();
    clear();
    history.replaceState(null, '', '/');
  };

  const g = state.game;
  return (
    <div className="app">
      {staleBanner}
      <header className="topbar">
        <span className="logo">
          Draw <span className="lie">a Lie</span>
        </span>
        <span className="room-pill">Room {state.code}</span>
        {!connected && <span className="tag bad">reconnecting…</span>}
        <span className="spacer" />
        <button className="btn ghost small" onClick={leave}>Leave</button>
      </header>
      <main className="main">
        <div className="board-area">
          {!g && <Lobby state={state} />}
          {g?.kind === 'lying' && <LieTable state={state} seconds={seconds} />}
          {g?.kind === 'impostor' && <ImpostorTable state={state} seconds={seconds} live={live} />}
        </div>
      </main>
      <ChatDock
        chat={chat}
        events={events}
        players={state.players}
        youId={state.youId}
        discussing={g?.kind === 'impostor' && g.phase === 'discuss'}
      />
      <Toasts events={events} />
    </div>
  );
}
