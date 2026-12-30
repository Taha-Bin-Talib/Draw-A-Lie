// Chat lives behind a button in the bottom-left corner, so it never covers the table or the brush tools.
import { useEffect, useRef, useState } from 'react';
import type { ChatMessage, GameEvent, PublicPlayer } from '../../../shared/types.ts';
import { Chat } from './common.tsx';

interface Props {
  chat: ChatMessage[];
  events: GameEvent[];
  players: PublicPlayer[];
  youId: string;
  /** Impostor discussion is on: the button says so. */
  discussing: boolean;
}

export function ChatDock({ chat, events, players, youId, discussing }: Props) {
  const [open, setOpen] = useState(false);
  const seen = useRef(chat.length ? chat[chat.length - 1].id : 0);
  const lastId = chat.length ? chat[chat.length - 1].id : 0;
  useEffect(() => {
    if (open) seen.current = lastId;
  }, [open, lastId]);
  const unread = open ? 0 : chat.filter((m) => m.id > seen.current && m.playerId && m.playerId !== youId).length;

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  return (
    <>
      {open && (
        <section className="dock-panel" role="dialog" aria-label="Chat">
          <header className="dock-head">
            <b className="dock-title">Chat</b>
            <button className="dock-close" onClick={() => setOpen(false)} aria-label="Close chat">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </header>
          <Chat chat={chat} players={players} youId={youId} highlight={discussing} />
        </section>
      )}
      <button
        className={`dock-button ${discussing ? 'discussing' : ''} ${open ? 'open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Close chat' : 'Open chat'}
        aria-expanded={open}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 5h16v11H9l-5 4z" />
        </svg>
        {discussing && !open && <span className="dock-label">Discuss here</span>}
        {unread > 0 && <span className="dock-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>
    </>
  );
}
