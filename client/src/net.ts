import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Ack, Action, ChatMessage, ClientState, GameEvent, RoomOptions, Stroke } from '../../shared/types.ts';

export const socket: Socket = io({ autoConnect: true, transports: ['websocket', 'polling'] });

export function emit<T = unknown>(event: string, payload?: unknown): Promise<Ack<T>> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ ok: false, error: 'The server did not answer. Check your connection.' }), 8000);
    socket.emit(event, payload, (ack: Ack<T>) => {
      clearTimeout(t);
      resolve(ack);
    });
  });
}

export const act = (action: Action) => emit('action', action);
export const setOptions = (o: Partial<RoomOptions>) => emit('room:options', o);

interface Session {
  code: string;
  token: string;
  name: string;
}
const SESSION_KEY = 'draw-a-lie:session';
const NAME_KEY = 'draw-a-lie:name';

export const savedName = () => localStorage.getItem(NAME_KEY) ?? '';
const loadSession = (): Session | null => {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null');
  } catch {
    return null;
  }
};

type JoinData = { code: string; token: string; playerId: string };

export async function createRoom(name: string) {
  const ack = await emit<JoinData>('room:create', { name });
  if (ack.ok && ack.data) remember({ code: ack.data.code, token: ack.data.token, name });
  return ack;
}

export async function joinRoom(code: string, name: string) {
  const prev = loadSession();
  const token = prev && prev.code === code.toUpperCase() ? prev.token : undefined;
  const ack = await emit<JoinData>('room:join', { code, name, token });
  if (ack.ok && ack.data) remember({ code: ack.data.code, token: ack.data.token, name });
  return ack;
}

export async function leaveRoom() {
  localStorage.removeItem(SESSION_KEY);
  await emit('room:leave');
}

function remember(s: Session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  localStorage.setItem(NAME_KEY, s.name);
}

export interface LiveStroke {
  playerId: string;
  stroke: Stroke;
}

/** Subscribes to the server and keeps the latest room state, chat, events and clock offset. */
export function useGame() {
  const [state, setState] = useState<ClientState | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [connected, setConnected] = useState(socket.connected);
  const [live, setLive] = useState<LiveStroke | null>(null);
  const offset = useRef(0); // serverNow - Date.now()
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const rejoin = async () => {
      const s = loadSession();
      if (!s) return;
      const ack = await emit('room:join', { code: s.code, name: s.name, token: s.token });
      if (!ack.ok) localStorage.removeItem(SESSION_KEY);
    };
    const onConnect = () => {
      setConnected(true);
      rejoin();
    };
    const onDisconnect = () => setConnected(false);
    const onState = (s: ClientState) => {
      offset.current = s.serverNow - Date.now();
      setState(s);
      setChat(s.chat);
      setEndsAt(s.endsAt);
    };
    const onTick = (t: { endsAt: number; serverNow: number }) => {
      offset.current = t.serverNow - Date.now();
      setEndsAt(t.endsAt);
    };
    const onChat = (m: ChatMessage) => setChat((c) => (c.some((x) => x.id === m.id) ? c : [...c.slice(-60), m]));
    const onEvent = (e: GameEvent) => setEvents((ev) => [...ev.slice(-40), e]);
    const onLive = (l: LiveStroke) => setLive(l);
    // After a deploy, a tab that's still open runs the old code against the new server. Ask it to reload.
    const onBuild = (build: string) => {
      if (import.meta.env.PROD && build && !import.meta.url.includes(build)) setStale(true);
    };
    socket.on('build', onBuild);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('state', onState);
    socket.on('tick', onTick);
    socket.on('chat', onChat);
    socket.on('event', onEvent);
    socket.on('live', onLive);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('state', onState);
      socket.off('tick', onTick);
      socket.off('chat', onChat);
      socket.off('event', onEvent);
      socket.off('live', onLive);
      socket.off('build', onBuild);
    };
  }, []);

  const clear = () => {
    setState(null);
    setChat([]);
    setEvents([]);
  };

  return { state, chat, events, connected, live, endsAt, offset, clear, stale };
}

/** Seconds left on the server's phase timer, re-rendering 4× a second. */
export function useCountdown(endsAt: number | null, offset: React.MutableRefObject<number>) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [endsAt]);
  if (!endsAt) return null;
  return Math.max(0, (endsAt - (now + offset.current)) / 1000);
}
