// End-to-end smoke test against a running server: three bots join a room and play a lying turn.
// Usage: npm run dev -w server   (in one terminal), then: npx tsx server/scripts/smoke.ts
import { io, type Socket } from 'socket.io-client';
import type { Ack, ClientState, LieState } from '../../shared/types.ts';

const URL = process.env.URL ?? 'http://localhost:3001';

interface Bot { name: string; s: Socket; state: ClientState | null; raw: string[] }

const call = <T = any>(s: Socket, ev: string, payload?: unknown) =>
  new Promise<Ack<T>>((res) => s.emit(ev, payload, (a: Ack<T>) => res(a)));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(pred: () => boolean, label: string, ms = 15000) {
  const t = Date.now();
  while (!pred()) {
    if (Date.now() - t > ms) throw new Error(`Timed out waiting for: ${label}`);
    await wait(50);
  }
}
function bot(name: string): Bot {
  const s = io(URL, { transports: ['websocket'] });
  const b: Bot = { name, s, state: null, raw: [] };
  s.on('state', (st: ClientState) => {
    b.state = st;
    b.raw.push(JSON.stringify(st));
  });
  return b;
}
const lie = (b: Bot) => b.state?.game as LieState;

async function main() {
  const [a, b, c] = ['Ana', 'Bilal', 'Chen'].map(bot);
  const created = await call(a.s, 'room:create', { name: a.name });
  if (!created.ok) throw new Error(created.error);
  const code = created.data.code;
  console.log('room', code);
  for (const x of [b, c]) {
    const r = await call(x.s, 'room:join', { code, name: x.name });
    if (!r.ok) throw new Error(r.error);
  }
  await until(() => a.state?.players.length === 3, 'three players');
  console.log('non-host start ->', (await call(b.s, 'room:start')).error);
  console.log('host start ->', (await call(a.s, 'room:start')).ok);
  await until(() => lie(a)?.phase === 'lead', 'lead phase');

  const g = lie(a);
  const bots = [a, b, c];
  const leader = bots.find((x) => x.state!.youId === g.activeId)!;
  const responder = bots[(bots.indexOf(leader) + 1) % 3];
  const others = bots.filter((x) => x !== leader);
  const fake = lie(leader).you.hand.find((card) => card.rank !== g.target.rank)!;
  console.log(`${leader.name} leads, target ${g.target.rank}, faking with ${fake.rank}${fake.suit} (id ${fake.id})`);
  console.log('play ->', (await call(leader.s, 'action', { type: 'play', cardIds: [fake.id], rank: g.target.rank })).ok);
  await until(() => bots.every((x) => lie(x).phase === 'paint'), 'paint phase');
  console.log('others see endsAt hidden during paint:', others.every((o) => o.state!.endsAt === null));
  console.log('bad stroke ->', (await call(leader.s, 'action', { type: 'stroke', stroke: { color: '#00ff00', width: 10, points: [1, 1, 2, 2] } })).error);
  for (let i = 0; i < 5; i++) {
    await call(leader.s, 'action', { type: 'stroke', stroke: { color: '#2b2622', width: 30, points: [20 + i * 40, 40, 40 + i * 40, 300] } });
  }
  console.log('paintDone ->', (await call(leader.s, 'action', { type: 'paintDone', all: true })).ok);
  await until(() => lie(a).phase === 'respond', 'respond phase', 10000);
  const img = lie(responder).play!.images![0];
  console.log('next player is', responder.name, '| got a flattened PNG:', img.startsWith('data:image/png;base64,'), Math.round(img.length / 1024), 'KB');
  const leaked = others.some((o) => o.raw.some((r) => { const p = JSON.parse(r).game?.play; return p && JSON.stringify(p).includes(`"id":${fake.id}`); }));
  console.log('real identity leaked before the call:', leaked);
  const third = bots.find((x) => x !== leader && x !== responder)!;
  console.log('out-of-turn call ->', (await call(third.s, 'action', { type: 'call', index: 0 })).error);
  const before = lie(a).handCounts[leader.state!.youId];
  console.log('call ->', (await call(responder.s, 'action', { type: 'call', index: 0 })).ok);
  await until(() => lie(a).phase === 'reveal', 'reveal');
  const rev = lie(a).play!.revealed!;
  console.log('revealed', rev.card.rank + rev.card.suit, 'painted:', rev.painted, '| liar hand', before, '->', lie(a).handCounts[leader.state!.youId]);
  await until(() => lie(a).phase === 'lead', 'next trick', 8000);
  console.log('caller leads next:', lie(a).activeId === responder.state!.youId, 'target', lie(a).target.rank);
  const lb = await (await fetch(`${URL}/api/leaderboard`)).json();
  console.log('leaderboard', JSON.stringify(lb));

  for (const x of [a, b, c]) x.s.close();
  console.log('SMOKE OK');
}

main().catch((e) => {
  console.error('SMOKE FAILED', e);
  process.exit(1);
});
