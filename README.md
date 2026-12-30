# Draw a Lie

A multiplayer bluffing card game for 2–8 players in the browser. Every card goes down face up, so a lie only works if you **paint** it convincingly.

Two modes:

- **The Art of Lying**: claim your cards are the target rank. The leader of each trick calls the target. Any card that isn't, you get a minute to paint over so it looks like one; the eraser has to be earned by winning tricks. The next player may shout **Bluff!**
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
- **Fair painting:** cards are cream paper with a thin double border, a framed suit in the middle and a painted rank in the top-left, all generated as SVG paths in `server/src/render.ts` (no fonts or card libraries). The rank uses the same 10px round brush and the same red, black and paper colours a painter gets, and the eraser paints the card's own paper colour (paper is not one of the paints, so covering ink always takes the eraser). Brush and eraser sizes are set with a slider. The cut edge and the printed border sit above the paint, so they can't be erased.
- **No timing tells:** every played card gets a paint turn, real ones included, so honest players can add decoy strokes and picking up the brush doesn't mean lying. Every play also lasts at least 6 seconds, and other players never see the per-card paint timer.
- **3D table:** The Art of Lying plays in a 3D card room built with Three.js (`@react-three/fiber`): a round maroon felt table with a padded wooden rim under a hanging lamp, clay people in chairs who breathe, lean in on their turn, turn their heads toward whoever is playing and react to calls, and real 3D cards that are thrown from the player's seat onto the table and lift and flip to show what was under the paint. You see it all in first person: the camera sits in your chair and your own cards are fanned in a clay hand at the bottom of the screen (tap cards to pick them, drag to see the rest). Who's the Impostor? uses the same room: everyone holds up a sketch board that fills in live as they draw, your own board is in your hands, and in the discussion you can vote by tapping a player. Everything is modelled in code (`client/src/three/`), so there are no model files. The 3D code loads on demand, lowers its resolution and drops shadows on devices that struggle, and the **2D** button (or a device without WebGL) switches to the flat table.
- **Look:** a dim clay card room: warm brown walls, a round maroon felt table with a pale painted rim, cream cards, clay people with googly eyes whose faces react to calls, chunky display type, a paint studio (paint pots down the side, undo / redo / brush size / eraser tiles) and a BLUFF! banner when a call lands. Chat sits behind a button in the bottom-left corner.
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
client/src/three/           the 3D table, room, cards and clay people
```

### Tests

```bash
npm test                         # rules engine unit tests
npm run typecheck
npx tsx server/scripts/smoke.ts  # with the server running: three bots play a turn online
```

## Rules summary

**The Art of Lying.** One deck for 2–4 players, two for 5–8; cards are dealt evenly and extras start the pile. Play goes round the table one player at a time, like Bluff. The leader of each trick calls its target rank, then puts down 1–4 cards and claims they are all that rank; the target lies on the table as a card. They get one minute to paint any that aren't (real cards may be painted too, as decoys); the cards then lie flat on the table. The eraser is earned: win 3 tricks (everyone passes on your play, or you win a Bluff call) and you may erase during one play, then the count starts again. The next player may call **Bluff** on one of those cards, pass, or add 1–4 of their own claimed as the same target. Painted: the liar picks up the pile. Real: the caller does. The winner of a call leads the next trick. After n+1 passes in a row (n = number of players) the pile is cleared and the last player who played leads: the turn goes all the way round, that player may add more on top of their own claim or pass, and one more pass ends the trick. Empty your hand and have the next player let it stand to win the round; best of 3.
Points: +3 per fake that stands, +2 correct call, −2 wrong call, +10 round win. *Hard mode* (lobby option) fixes the target suit too.

**Who's the Impostor?** 1 impostor for 3–4 players, 2 for 5–8. Impostors see the category and a hint close to the word (`server/src/words.json` holds a hint for every word). Three drawing rounds of one minute each, then 90 seconds to discuss and vote at the same time (votes can change until time runs out); ties mean nobody is out. A caught impostor may guess the word to win. With two impostors, catching one leads to another discussion and vote.
Points: +5 innocent who voted for an impostor, +8 impostor who survives, +4 correct guess.

## Roadmap

Done: paint prototype, local rules, online multiplayer with join codes and reconnects, Impostor mode, weekly leaderboard, moderation reports, sound effects.

Next: accounts (Firebase or Supabase Auth) and PostgreSQL profiles, Redis for room state and the leaderboard when running more than one server, clay character art and outfits, voice chat (LiveKit), tutorial, Steam build via Electron.
