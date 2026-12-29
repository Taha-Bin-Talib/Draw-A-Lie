import { useEffect, useRef, useState } from 'react';
import type { ChatMessage, GameEvent, PublicPlayer } from '../../../shared/types.ts';
import { emit } from '../net.ts';
import { ClayAvatar, clayColour, type Mood } from './clay.tsx';

export function Timer({ seconds, total, label }: { seconds: number | null; total: number; label?: string }) {
  if (seconds === null) return null;
  const frac = Math.max(0, Math.min(1, seconds / total));
  const r = 22;
  const c = 2 * Math.PI * r;
  const urgent = seconds <= 3.2;
  return (
    <div className={`timer ${urgent ? 'urgent' : ''}`} title={label}>
      <svg viewBox="0 0 56 56">
        <circle cx="28" cy="28" r={r} className="track" />
        <circle cx="28" cy="28" r={r} className="fill" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <span>{Math.ceil(seconds)}</span>
      {label && <em>{label}</em>}
    </div>
  );
}

/** Readable text colour for a seat (the clay's darker shade). */
export const seatColour = (seat: number) => `color-mix(in srgb, ${clayColour(seat).main} 55%, #fff)`;

export function Avatar({ player, size = 40, mood = 'neutral' }: { player: PublicPlayer; size?: number; mood?: Mood }) {
  return (
    <span className="avatar" style={{ width: size, height: size }} title={player.name}>
      <ClayAvatar seat={player.seat} size={size} mood={mood} />
    </span>
  );
}

export function CardBack({ small }: { small?: boolean }) {
  return <div className={`card-back ${small ? 'small' : ''}`} />;
}

export function Toasts({ events }: { events: GameEvent[] }) {
  const [visible, setVisible] = useState<GameEvent[]>([]);
  const seen = useRef(0);
  useEffect(() => {
    const fresh = events.filter((e) => e.id > seen.current);
    if (!fresh.length) return;
    seen.current = Math.max(...fresh.map((e) => e.id));
    setVisible((v) => [...v, ...fresh].slice(-1));
    for (const e of fresh) setTimeout(() => setVisible((v) => v.filter((x) => x.id !== e.id)), 3800);
  }, [events]);
  return (
    <div className="toasts">
      {visible.map((e) => (
        <div key={e.id} className={`toast ${e.tone}`}>
          {e.text}
        </div>
      ))}
    </div>
  );
}

export function Chat({ chat, players, youId, highlight }: { chat: ChatMessage[]; players: PublicPlayer[]; youId: string; highlight?: boolean }) {
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [chat.length]);
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    emit('chat', text);
    setText('');
  };
  const seatOf = (id: string | null) => players.find((p) => p.id === id)?.seat ?? 0;
  return (
    <div className={`chat ${highlight ? 'highlight' : ''}`}>
      <div className="chat-list" ref={list}>
        {chat.map((m) =>
          m.playerId ? (
            <div key={m.id} className={`msg ${m.playerId === youId ? 'mine' : ''}`}>
              <b style={{ color: seatColour(seatOf(m.playerId)) }}>{m.name}</b> {m.text}
            </div>
          ) : (
            <div key={m.id} className="msg system">
              {m.text}
            </div>
          ),
        )}
      </div>
      <form onSubmit={send} className="chat-form">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={highlight ? 'Accuse, defend, bluff…' : 'Say something…'} maxLength={200} />
        <button className="btn small" type="submit">
          Send
        </button>
      </form>
    </div>
  );
}

// ---------- tiny synthesized sound effects (no audio files needed) ----------

let audio: AudioContext | null = null;
export function sfx(kind: 'tick' | 'liar' | 'truth' | 'play' | 'win') {
  try {
    audio ??= new AudioContext();
    const a = audio;
    const tone = (freq: number, start: number, dur: number, type: OscillatorType = 'triangle', vol = 0.12) => {
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol, a.currentTime + start);
      g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + start + dur);
      o.connect(g).connect(a.destination);
      o.start(a.currentTime + start);
      o.stop(a.currentTime + start + dur);
    };
    if (kind === 'tick') tone(880, 0, 0.06, 'sine', 0.05);
    if (kind === 'play') tone(520, 0, 0.08), tone(660, 0.06, 0.1);
    if (kind === 'liar') tone(220, 0, 0.25, 'sawtooth', 0.1), tone(180, 0.15, 0.35, 'sawtooth', 0.1);
    if (kind === 'truth') tone(660, 0, 0.12), tone(880, 0.1, 0.2);
    if (kind === 'win') [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.12, 0.3));
  } catch {
    /* audio not available */
  }
}
