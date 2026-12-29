# Draw a Lie

A multiplayer bluffing card game for 2–8 players in the browser. Every card goes down face up, so a lie only works if you **paint** it convincingly.

Two modes:

- **The Art of Lying**: claim your cards are the target rank. Any card that isn't, you get 20 seconds to paint over so it looks like one. Everyone else gets 10 seconds to zoom in and shout **Liar!**
- **Who's the Impostor?**: everyone draws the secret word except the impostors, who only know the category. Discuss, vote, and catch them before they guess the word.

## Play locally

Needs Node 20 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:5173 in a few browser windows (or on phones on the same Wi-Fi, using your computer's IP), create a room in one and join with the 4-letter code in the others.

Handy while testing: `TIME_SCALE=0.25 npm run dev` runs every timer at quarter length.

## Production

```bash
npm install
npm run build   # builds the client into client/dist
npm start       # one Node process serves the game and the client on $PORT (default 3001)
```

**Deploy on Render:** push this repo to GitHub, then in Render choose *New → Blueprint* and pick the repo. `render.yaml` does the rest. Fly.io or Railway work the same way (build `npm ci --include=dev && npm run build`, start `npm start`).

The free Render plan sleeps when idle and wipes the disk on restart, so the weekly leaderboard resets with it. Set `DATA_DIR` to a persistent disk if you want it kept.

## How it works

```
client (React + Vite)  ──WebSocket──▶  game server (Node + Socket.IO)
  table, hand, zoom       actions up      rooms, join codes, reconnects
  paint canvas            state + ticks   rules engines (both modes)
                            down          timers (server-side only)
                                          hidden state: hands, real cards
                                          card renderer (SVG → PNG)
```

The server is authoritative. Clients only send actions (`play`, `stroke`, `call`, `vote`, …) and draw the state they are sent.

- **Hidden truth:** the server alone knows hands and which played cards are fakes. When cards hit the table, the server flattens every card (real or painted) through the same SVG → PNG renderer (`server/src/render.ts`) and sends only the pictures. The card under the paint never reaches other players until a call reveals it.
- **Fair painting:** every card is drawn like a deck made by hand with thick markers: a wobbly rounded outline, hand-lettered ranks (a smaller upside-down copy bottom-right) and one big, uneven suit, in burgundy `#900020` or black. All of it is generated as SVG paths in `server/src/render.ts` and `server/src/handdrawn.ts`, no fonts or card libraries, with seeded imperfections so each card differs slightly. The lettering uses the same 8px round brush and colours a painter gets. The eraser rubs the printed ink back to white so you can paint a new rank and suit. Fixed 250×350 card canvas and four brush sizes. Strokes are vectors (`{color, width, points}`), validated on the server.
- **No timing tells:** every played card gets a paint turn, real ones included, so honest players can add decoy strokes and picking up the brush doesn't mean lying. Every play also lasts at least 6 seconds, and other players never see the per-card paint timer.
- **Look:** a dim card parlour (warm dark room, green felt table with a wooden rim, cream paper panels, mustard accent) with clay painter avatars whose faces react to calls, and an illustrated how-to-play on the home page and in the lobby. Chat and the game log sit behind a button in the bottom-left corner so they never cover the table on phones.
- **Sync timers:** every timer runs on the server and is broadcast as ticks, so lag can't buy extra time.
- **Moderation:** a report button on drawings appends the report plus the player's strokes to `server/data/reports.jsonl`.

### Project layout

```
shared/types.ts             types, constants, timers and stroke validation used by both sides
server/src/index.ts         Express + Socket.IO entry point, /cards/:code.png, /api/leaderboard
server/src/room.ts          seats, host, lobby options, chat, phase timer, state broadcast
server/src/games/artOfLying.ts   rules engine: deal, target rank, paint, calls, pile pickup, scoring
server/src/games/impostor.ts     rules engine: roles, drawing rounds, discussion, votes, last guess
server/src/render.ts        card faces and paint compositing (resvg)
server/src/leaderboard.ts   weekly leaderboard (JSON file)
server/src/words.json       Impostor categories and words
server/test/rules.test.ts   unit tests for both rules engines
server/scripts/smoke.ts     end-to-end bot test against a running server
client/src/                 React UI (Home, Lobby, LieTable, ImpostorTable, PaintCanvas)
```

### Tests

```bash
npm test                         # rules engine unit tests
npm run typecheck
npx tsx server/scripts/smoke.ts  # with the server running: three bots play a turn online
```

## Rules summary

**The Art of Lying.** One deck for 2–4 players, two for 5–8; cards are dealt evenly and extras start the pile. The target rank goes A, 2 … K, then back to A. Play 1–4 cards and claim they're all the target; paint the fakes (you may paint real cards too, as decoys). Others may call **Liar!** on one card; only the first call counts. Painted: the liar picks up the pile. Real: the accuser does. Empty your hand without being caught to win the round; best of 3.
Points: +3 per fake never caught, +2 correct call, −2 wrong call, +10 round win. *Hard mode* (lobby option) fixes the target suit too.

**Who's the Impostor?** 1 impostor for 3–4 players, 2 for 5–8. Impostors see the category and a hint close to the word (`server/src/words.json` holds a hint for every word). Three drawing rounds of 30 seconds each, then 90 seconds to discuss and vote at the same time (votes can change until time runs out); ties mean nobody is out. A caught impostor may guess the word to win. With two impostors, catching one leads to another discussion and vote.
Points: +5 innocent who voted for an impostor, +8 impostor who survives, +4 correct guess.

## Roadmap

Done: paint prototype, local rules, online multiplayer with join codes and reconnects, Impostor mode, weekly leaderboard, moderation reports, sound effects.

Next: accounts (Firebase or Supabase Auth) and PostgreSQL profiles, Redis for room state and the leaderboard when running more than one server, clay character art and outfits, voice chat (LiveKit), tutorial, Steam build via Electron.
