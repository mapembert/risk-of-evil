# PROMPT.md — Build your own browser co-op game like "Risk of Evil"

This file is a hand-off to a new Claude session (or a developer working with one).
It explains how **Risk of Evil** was built: the technology, the model, how it is hosted
over the internet with Cloudflare, and the working rules that kept it fast and stable.
Use it as a blueprint for **your own, original** game. Do not copy Risk of Evil's
content; copy the approach.

---

## 1. What the reference game is

- A real-time **co-op 2D pixel-art action platformer** in the browser, for 1–6 players.
- Inspired by the *feel* of two classics: XEvil (an old Linux side-scrolling shooter)
  and Risk of Rain (a roguelite with stacking items). Every sprite, sound, name, enemy
  and level is **original**; no art, music, names or characters are taken from those
  games.
- A host runs the server. Each lobby gets a **4-digit room code**, and friends join
  with a link plus the code (the "mana.gs"-style flow).
- Each player has their own gold, loot and buffs; nothing is shared. Chests show an item
  that you **Take or Leave**, and a left item stays on the floor for a teammate.
- The design centres on **attack avoidance** (telegraphed attacks) and **stacking
  buffs** that change how you play.
- The loop: clear a stage → wake the Hellgate → survive a 90-second horde plus a boss →
  exit → descend. Every 12 stages is one "descent"; after that, biomes loop and curses
  stack.
- Extras added over time: 9 heroes, about 30 monsters in themed biomes, colour-tier
  elites (green → yellow → red → purple), many bosses, a recurring nemesis who taunts
  you (Malgrath the Hell Knight), environmental hazards, relic altars, gun upgrades
  Mk I–X, corpses that can be raised as allies, persistent profiles and leaderboards,
  run resume after a server restart, a jukebox, an in-game codex, and Xbox controller
  support with selectable button layouts.

## 2. Model and tooling used

- **Claude Code** (CLI) on Windows 11, with the model **Claude Opus** (`claude-opus-5-5`)
  doing all the design and coding. The latest Claude models are a good default: Opus
  for building, Sonnet for cheaper iteration.
- The human wrote **no code**. They described features in plain English, playtested,
  and reported what felt wrong ("the axe arc makes me miss", "too hard", "a tester's
  bluetooth keyboard is detected as a controller").
- Claude tested its own work using:
  - **Headless simulations**: Node scripts that `require('game.js')`, fake players,
    run thousands of ticks and assert results (e.g. `knight-sim: 11/11`).
  - **Headless Microsoft Edge over the Chrome DevTools Protocol** (port 9333): loads
    the real page from a **temporary test server on port 3101**, plays scripted actions,
    takes screenshots that Claude looks at, and counts JS errors.
  - `node --check` on every edited file.

## 3. Technology stack (deliberately tiny, for speed)

| Layer | Choice | Why |
|---|---|---|
| Server | **Node.js 20** + the **`ws`** WebSocket package (its only dependency) + a plain `http` static file server | Fast start, no build step, one `npm install` |
| Client | **Vanilla JavaScript** + **HTML5 Canvas 2D**, no framework, no bundler | Small, fast, easy for Claude to edit file by file |
| Art | **Procedural pixel sprites in code** (`sprites.js`: rows of characters mapped to a colour palette, pre-rendered to offscreen canvases, including flipped copies) | No image assets, no licensing issues, easy recolours for tiers and skins |
| Sound and music | **Web Audio API synthesis** (`audio.js`, `jukebox.js`): oscillators, noise and envelopes, with music generated from note patterns | No audio files; everything original |
| Input | Keyboard, mouse, **Gamepad API** (standard mapping, Xbox layout), touch | Plays well with friends on any device |
| Storage | JSON files on the server (`data/profiles.json`, `hof.json`, `saves.json`) | Persistent profiles, leaderboards and run resume without a database |
| Hosting | Local machine + **Cloudflare Tunnel** (`cloudflared`) | Free public HTTPS link with no port forwarding |

### Networking model
- The **server is authoritative** for enemies, bullets, damage, loot and gold. It runs
  the simulation at **60 Hz** and broadcasts **snapshots at 30 Hz**.
- **Player movement is client-authoritative**: each client moves its own hero, sends
  its position, and the server sanity-checks it. This makes controls feel instant even
  over a tunnel.
- Snapshots are compact arrays rather than objects, e.g.
  `enemy = [id, typeIndex, x, y, hp%, face, flags, tier, affix, shield%]`.
- One-off effects (explosions, telegraphs, chat lines, sounds) go out as small
  **`fx` event tuples** (e.g. `['tg', shape, x, y, ...]`) that the client turns into
  particles.
- The client **interpolates** between snapshots and does all the eye candy locally,
  so the server never sends particles.
- `public/shared.js` is loaded by **both** the server (`require`) and the browser
  (`<script>`). It holds constants, enemy/item/hero tables, and level-generation
  helpers, so both sides always agree on indices.

### File layout
```
server.js       http static server + WebSocket rooms (4-digit codes) + admin endpoint
game.js         the authoritative simulation: stages, enemies, players, bullets, gate/horde, saves
powers.js       mixin: hero powers / items (installs methods onto Game.prototype)
hazards.js      mixin: environmental hazards (crumbling ledges, water, floats...)
knight.js       mixin: the nemesis who stalks, taunts and duels
profiles.js     persistent profiles, achievements, leaderboards (JSON on disk)
launch.ps1      Windows launcher: starts the server + Cloudflare tunnel, shows the link,
                "Restart game" button, "Clear leaderboards"
public/
  index.html    menu screens + canvas; scripts loaded in order
  shared.js     shared tables/constants (also required by the server)
  sprites.js    procedural pixel art
  audio.js      synthesized sound effects;  jukebox.js  music player
  controls.js   keyboard/gamepad layouts, controller detection and diagrams
  client.js     networking, interpolation, rendering, HUD
  candy.js      particles, screen shake, weather, buff visuals
  hazards.js / dead.js / depths.js   client visuals for hazards, corpses, depth meter
  menu.js / codex.js / profile.js / legacy.js / balance.js / touch.js
  style.css
```
**Mixin pattern:** big features live in their own server file and finish with
`module.exports.install = (Game, deps) => { Game.prototype.foo = function(){...} }`,
which `game.js` calls at its end. This keeps `game.js` from turning into a 10,000-line
file, and Claude can work on one feature at a time.

## 4. Running it locally

```bash
npm install          # installs ws
node server.js       # http://localhost:3000  (PORT env var to change)
```
- Open the URL, pick a hero, and **Host** to get a 4-digit code. Friends on the same
  Wi-Fi use `http://<your-LAN-IP>:3000` (the server prints it) and enter the code.
- **Client-only changes** (anything in `public/`) need only a browser refresh. **Server
  changes** (game.js, server.js, shared.js, mixins) need a server restart.

## 5. Hosting over the internet with Cloudflare (free)

Cloudflare Tunnel makes an outbound connection from your PC to Cloudflare, which gives
you a public `https://` URL. You don't need to open router ports or know your public IP,
and it works behind most home NATs. WebSockets work through it automatically.

### Option A: Quick Tunnel (no account, random URL), which Risk of Evil uses
1. Install cloudflared:
   - Windows: `winget install --id Cloudflare.cloudflared`
     (it installs to `C:\Program Files (x86)\cloudflared\cloudflared.exe`)
   - macOS: `brew install cloudflared`
   - Linux: the package from https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
2. Start the game server: `node server.js`
3. In a second terminal: `cloudflared tunnel --url http://localhost:3000`
4. It prints a link like `https://some-random-words.trycloudflare.com`. Send that link
   to friends.
5. Notes:
   - The URL **changes every time cloudflared restarts**. The trick: restart only the
     **game server** when you change code, and leave the tunnel running. The tunnel
     points at `localhost:3000`, so the same link keeps working. The Risk of Evil
     launcher has a "Restart game" button for exactly this.
   - Quick tunnels are for testing and casual play; they have no uptime guarantee.
   - The client must build its WebSocket URL from the page's address
     (`(location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host`), never a
     hard-coded `localhost`, or remote players can't connect.

### Option B: Named tunnel (stable URL; free Cloudflare account + a domain you own on Cloudflare)
```bash
cloudflared tunnel login
cloudflared tunnel create mygame
cloudflared tunnel route dns mygame game.yourdomain.com
cloudflared tunnel run --url http://localhost:3000 mygame
```
The URL then stays the same forever. You can also install it as a service
(`cloudflared service install`).

### The launcher idea (Windows)
`launch.ps1` plus a desktop shortcut:
- starts `node server.js` hidden and `cloudflared tunnel --url ...` hidden
- reads the `trycloudflare.com` link out of cloudflared's stderr log with a regex and
  shows it with a Copy button
- has "Restart game" (kills and restarts only the node process) and "Stop" (kills both)

Ask Claude for "a desktop icon that launches the server and tunnel and shows me the link".

### Security notes for hosting
- Only serve the `public/` folder statically; guard against `..` path traversal.
- Admin actions (like clearing leaderboards) need a secret key stored in a server-side
  file that is **never** served over the web; only the local launcher sends it, in a
  header compared with `crypto.timingSafeEqual`.
- Treat every client message as untrusted: clamp positions and speeds, rate-limit, and
  cap name lengths.
- Don't store real emails or passwords. Risk of Evil profiles use a nickname plus a
  random secret token kept in the browser's localStorage.

## 6. Controllers (tell your players)
- Use **Chrome or Edge**. A controller is only visible to the page after you **press a
  button while the page has focus**.
- Xbox controllers work over USB or Bluetooth. Firefox and Safari gamepad support is
  patchier.
- Some Bluetooth keyboards and mice also show up as "gamepads". Score devices
  (standard mapping, button/axis count, names like Xbox/045e/054c) and ignore fakes;
  switch to whichever real pad presses a button.

## 7. How to work with Claude on a game like this

**Starting prompt template (adapt it):**
> Build a web-based, real-time co-op multiplayer 2D pixel-art game. One person hosts
> with Node; the server generates a 4-digit room code; 1–6 friends join from their
> browsers. Use Node + `ws`, vanilla JS + Canvas 2D, procedural pixel sprites in code
> and Web Audio synthesized sound, with no frameworks and no build step. Make the
> server authoritative for enemies and damage at 60 Hz with 30 Hz snapshots;
> client-authoritative player movement with interpolation. All content must be
> original. Theme: *<your idea>*. Core loop: *<your loop>*. First milestone: a
> playable level, multiplayer, movable characters, treasure, 8 monster types.

**Habits that worked:**
1. **Ship a playable slice first**, then add one feature per message. Playtest
   between requests.
2. **Give feel-based feedback**: "too hard", "I lose sight of my character under the
   letterbox", "the flyer is overpowered". Claude turns it into numbers.
3. **Ask Claude to brainstorm** ("give me 20 ideas"), then reply with the numbers you
   want ("1, 5, 6, 7, 11").
4. **Protect the live game.** Tell Claude never to kill or restart the server players
   are on. It tests on a **separate port** (3101) with a **separate data folder** (an
   env var like `PE_DATA`) so test runs never touch real saves or leaderboards.
5. **Ask for tests with every feature**: a headless sim for server logic, plus
   headless-browser screenshots and a JS error count for visuals.
6. **Keep a data-driven design**: heroes, enemies, items and biomes as tables in
   `shared.js`, so balance changes are one-line edits and the codex and menus build
   themselves from the same tables.
7. **Telegraph everything**: every boss attack draws a warning (a line, floor marker
   or circle) before it lands. That is what makes "attack avoidance" fun rather than
   cheap.
8. **Difficulty**: offer a difficulty choice at the start, and scale enemies with
   *player power* and depth, but save the nastiest elites for later stages.
9. **Persistence**: save the run at each stage start, so a server restart lets the
   host "Resume stage N".
10. **Originality rule**: describe the *genre* and *mechanics* you like, and ask for
    an original look, names and story. Don't ask Claude to recreate a specific
    existing game's characters, art, music or levels.

## 8. Ideas to make yours unique
- A different setting: underwater station, haunted carnival, orbital junkyard, a
  mushroom kingdom you invent yourself.
- A different core verb: grappling hook, time-rewind dodge, building turrets, a
  shared co-op tether.
- A different progression: a rising lava timer, a map that shrinks, a caravan you
  escort.
- Your own recurring villain who comments on how *your* group is playing (who died
  most, who hoards gold). Players love being taunted by name.

Have fun, and playtest with friends early and often.
