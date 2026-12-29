// Draw a Lie game server: Express for the web client and card images, Socket.IO for play.
import express from 'express';
import fs from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { Server, type Socket } from 'socket.io';
import { SUITS, type Ack, type Action, type RoomOptions, type Stroke, type Suit } from '../../shared/types.ts';
import { topThisWeek } from './leaderboard.ts';
import { baseCardPng, borderPng } from './render.ts';
import { Room } from './room.ts';

const PORT = Number(process.env.PORT ?? 3001);
const ROOM_IDLE_MS = 30 * 60_000;

const app = express();
const http = createServer(app);
const io = new Server(http, {
  maxHttpBufferSize: 256 * 1024,
  cors: process.env.NODE_ENV === 'production' ? undefined : { origin: true },
});

const rooms = new Map<string, Room>();

// ---------- HTTP ----------

app.get('/healthz', (_req, res) => res.json({ ok: true, rooms: rooms.size }));
app.get('/api/leaderboard', (_req, res) => res.json(topThisWeek()));

const RANKS: Record<string, number> = { A: 1, J: 11, Q: 12, K: 13 };
// The version segment only busts browser caches; any version serves the current artwork.
app.get(['/cards/:code.png', '/cards/v:version/:code.png'], (req, res) => {
  const m = /^(A|[2-9]|10|J|Q|K)([SHDC])(-border)?$/.exec(req.params.code);
  if (!m) return res.status(404).end();
  const rank = RANKS[m[1]] ?? Number(m[1]);
  const card = { rank, suit: m[2] as Suit };
  const png = m[3] ? borderPng(card) : baseCardPng(card);
  res.set('Cache-Control', 'public, max-age=604800, immutable').type('png').send(png);
});

const clientDist = path.join(import.meta.dirname, '..', '..', 'client', 'dist');
/** The built client's entry file name. A tab still running an older build gets told to reload. */
let clientBuild: string | null = null;
try {
  clientBuild = /assets\/(index-[\w-]+\.js)/.exec(fs.readFileSync(path.join(clientDist, 'index.html'), 'utf8'))?.[1] ?? null;
} catch {
  clientBuild = null;
}
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
  app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

// ---------- rooms ----------

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L, O
function newCode() {
  for (;;) {
    const code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    if (!rooms.has(code)) return code;
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (room.connectedCount === 0 && now - room.lastActivity > 5 * 60_000) close(code);
    else if (now - room.lastActivity > ROOM_IDLE_MS) close(code);
  }
}, 60_000).unref();

function close(code: string) {
  rooms.get(code)?.dispose();
  rooms.delete(code);
}

// ---------- sockets ----------

type Cb = (ack: Ack) => void;
const safe = (cb: unknown): Cb => (typeof cb === 'function' ? (cb as Cb) : () => {});

function current(socket: Socket) {
  const room = rooms.get(socket.data.roomCode);
  const player = room?.players.find((p) => p.id === socket.data.playerId);
  return room && player ? { room, player } : null;
}

function leaveCurrent(socket: Socket) {
  const cur = current(socket);
  if (!cur) return;
  socket.leave(cur.room.code);
  cur.room.detach(socket.id);
  socket.data.roomCode = socket.data.playerId = undefined;
}

io.on('connection', (socket) => {
  if (clientBuild) socket.emit('build', clientBuild);
  socket.on('room:create', (msg: { name: string }, cb) => {
    const ack = safe(cb);
    leaveCurrent(socket);
    const code = newCode();
    const room = new Room(code, io);
    const p = room.addPlayer(msg?.name);
    if (typeof p === 'string') return ack({ ok: false, error: p });
    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.playerId = p.id;
    ack({ ok: true, data: { code, token: p.token, playerId: p.id } });
    room.attach(p, socket.id);
  });

  socket.on('room:join', (msg: { code: string; name?: string; token?: string }, cb) => {
    const ack = safe(cb);
    const code = String(msg?.code ?? '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return ack({ ok: false, error: 'No room with that code.' });
    leaveCurrent(socket);
    let p = msg?.token ? room.byToken(msg.token) : undefined;
    if (p?.socketId && p.socketId !== socket.id) io.sockets.sockets.get(p.socketId)?.disconnect(true);
    if (!p) {
      const added = room.addPlayer(msg?.name ?? '');
      if (typeof added === 'string') return ack({ ok: false, error: added });
      p = added;
    }
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.playerId = p.id;
    ack({ ok: true, data: { code, token: p.token, playerId: p.id } });
    room.attach(p, socket.id);
  });

  socket.on('room:leave', (_: unknown, cb) => {
    const cur = current(socket);
    if (cur) {
      socket.leave(cur.room.code);
      cur.room.remove(cur.player.id);
      if (cur.room.players.length === 0) close(cur.room.code);
    }
    socket.data.roomCode = socket.data.playerId = undefined;
    safe(cb)({ ok: true });
  });

  const roomCall = (name: string, fn: (room: Room, playerId: string, arg: any) => string | null | void) => {
    socket.on(name, (arg: unknown, cb) => {
      const ack = safe(cb);
      const cur = current(socket);
      if (!cur) return ack({ ok: false, error: 'You are not in a room.' });
      const err = fn(cur.room, cur.player.id, arg);
      ack(err ? { ok: false, error: err } : { ok: true });
    });
  };

  roomCall('room:options', (room, id, opts: Partial<RoomOptions>) => room.setOptions(id, opts ?? {}));
  roomCall('room:start', (room, id) => room.start(id));
  roomCall('room:lobby', (room, id) => room.backToLobby(id));
  roomCall('chat', (room, id, text: string) => room.say(id, text));
  roomCall('action', (room, id, action: Action) => room.action(id, action));

  socket.on('live', (stroke: Stroke) => {
    const cur = current(socket);
    if (cur) cur.room.live(cur.player.id, socket.id, stroke);
  });

  socket.on('disconnect', () => {
    const cur = current(socket);
    if (cur) cur.room.detach(socket.id);
  });
});

// Warm the card cache so the first table render is quick.
setTimeout(() => {
  for (const suit of SUITS) for (let rank = 1; rank <= 13; rank++) baseCardPng({ rank, suit });
}, 100).unref();

http.listen(PORT, () => console.log(`Draw a Lie server on http://localhost:${PORT}`));
