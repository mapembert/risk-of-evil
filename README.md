<p align="center">
  <img src="docs/art/banner.png" alt="Risk of Evil" width="100%">
</p>

<p align="center">
  <b>A real-time co-op descent into hell for 1–6 players, right in the browser.</b><br>
  Dodge everything. Stack everything. Go deeper.
</p>

---

## What it is

**Risk of Evil** is a fast 2D pixel-art action platformer: a co-op roguelite where your party fights down through stage after stage of an ever-deepening pit. The game is built around two ideas:

- **Attack avoidance.** Every big attack is marked in red before it lands. Read it, move, live.
- **Stacking buffs.** Chests offer an item you can *Take* or *Leave*. Items stack, and stacks change how you play.

A host starts a game and shares a **4-digit room code**. Friends join from any browser, and each player keeps their own gold, loot and buffs.

Everything is original: every sprite is drawn in code, and every sound and song is synthesised live with the Web Audio API. There are no image or audio files.

<p align="center">
  <img src="docs/art/heroes.png" alt="The nine heroes" width="100%">
</p>

## The heroes

| Hero | Style |
|---|---|
| **Brute** | Tough walker with a pump shotgun; Quake Slam shockwave |
| **Stalker** | Crawls on walls and ceilings; wide-reaching claws |
| **Wisp** | Hovers in bursts and throws burning fireballs |
| **Gunner** | Double jump, rapid rifle, bouncing grenades |
| **Ninja** | The fastest hero; Shadow Step cuts through everything |
| **Tinker** | Piercing nailgun and auto-turrets |
| **Hexer** | Homing hex bolts; curses make monsters take more damage |
| **Archer** | Longbow that builds Focus on one target |
| **Lumberjack** | Spinning axes that punch monsters back |

Every hero has a weapon, an alternate ability and an ultimate.

## The descent

<p align="center">
  <img src="docs/art/stage.png" alt="A stage in the pit" width="100%">
</p>

- **Clear the stage, wake the Hellgate, survive the horde.** A 90-second siege plus a boss, then the way down opens.
- **Elites** come in colour tiers: green → yellow → red → purple, each nastier than the last.
- **Hazards, relic altars, secret walls,** corridors and themed biomes.
- **Gun upgrades** from Mk I to Mk X, and corpses you can raise to fight for you.
- **Every 12 stages is one descent.** After that the biomes loop and the curses stack.

<p align="center">
  <img src="docs/art/bosses.png" alt="The bosses" width="100%">
</p>

## Malgrath, the Hell Knight

Your nemesis. All through each descent he steps out of hellfire to taunt you and curse you. On the last stage of every descent (12, 24, 36…) you reach **the Throne of Malgrath**, the darkest room in the pit. The bars slam shut behind you, and he rises.

<p align="center">
  <img src="docs/art/throne.png" alt="Fighting Malgrath on his throne" width="100%">
</p>

He fights in three phases and he is **agile**: he leaps after you, **Hellblinks** behind you, cuts with the **Hellblade**, and tears across the floor in a **Rending Charge**. He chains his moves into named combos and shouts each one: *Execution*, *Reaper's Dance*, *Hellrush*, *The Ninth Gate*, *Chain and Cleave*, *Damnation*, *Hellstorm*.

Three times in the fight he rises above the party for his ultimate, **Rain of the Ninth Circle**: seven seconds of burning rock falling on the whole chamber.

<p align="center">
  <img src="docs/art/rain.png" alt="Rain of the Ninth Circle" width="100%">
</p>

## Also in the box

- **Profiles and the Hall of Fame:** persistent stats, achievements, hero skins and leaderboards.
- **Run resume:** a run survives a server restart.
- **Codex:** every hero, item, monster and boss explained in game.
- **Jukebox:** the whole synthesised soundtrack.
- **Controls:** Xbox controller support with selectable button layouts, keyboard layouts, mouse aim and touch.

## Running it

You need **Node.js 20** or later.

```bash
npm install
npm start            # serves the game on http://localhost:3000
```

Open `http://localhost:3000`, create a room and share the code. Set `PORT` to use another port.

On Windows, **`launch.ps1`** starts the server and a free **Cloudflare Tunnel** (needs `cloudflared`) and shows a public link to send to your friends. Its **Restart game** button restarts the server and keeps the same link.

### Test paths

Open **`/test`** for a launch page that jumps straight to a feature, such as Malgrath's entrance, each throne phase, his ultimate or his combos, without playing for an hour. In test runs your hero is invincible and starts with one of every item.

## Default controls (Classic layout)

| Action | Keys |
|---|---|
| Move | WASD or arrows |
| Jump | Space |
| Fire | J / Z / left click |
| Ability | K / X / Shift / right click |
| Equipment | C / Q / L |
| Use, take or leave | E |
| Stats and menu | Esc |

Other layouts (Arrows, WASD + mouse aim) and the controller mappings can be chosen in the menu.

## How it's built

| Part | Choice |
|---|---|
| Server | Node.js + [`ws`](https://github.com/websockets/ws), with an authoritative 60 Hz simulation (`game.js`) |
| Client | Vanilla JavaScript + HTML5 Canvas 2D: no framework, no build step |
| Art | Procedural pixel sprites defined in code (`public/sprites.js`) |
| Audio | Web Audio synthesis (`public/audio.js`, `public/jukebox.js`) |
| Storage | JSON files in `data/` (kept out of git) |

Built with [Claude Code](https://claude.com/claude-code). `PROMPT.md` explains how, for anyone who wants to make their own original game the same way.

---

<p align="center"><i>"Every hero who came before you is still here, in the walls. Come in."</i></p>
