# Architecture

## Files

| File | Role |
|---|---|
| `server.js` | HTTP static server + WebSocket rooms (4-digit codes). Routes: `/`, `/test` (test launcher), `/info`, `/admin/clear-hof` (needs `data/admin.key`). Messages: `create`, `join`, `rejoin`, `test`, `cls`, `skin`, `st` (player state), `alt`, `eq`, `sw`, `use`, `ult`, `ping`, `prof`, `hof`, `runs`, `pause`… |
| `game.js` | The authoritative 60 Hz simulation: stages, map generation (`genThrone` etc.), enemies, bullets, chests, items, the Hellgate, splash freeze, save and resume. Ends by installing the mixins. |
| `powers.js`, `knight.js`, `testpaths.js` | Mixins: `require('./x.js').install(Game, ctx)` adds methods to `Game.prototype`. `knight.js` gets `{ BK, EDEF }`. |
| `hazards.js` | Server-side stage hazards and secret walls. |
| `profiles.js` | Persistent profiles, Hall of Fame, saved runs (JSON in `data/`, or in `PE_DATA` when set). |
| `public/shared.js` | Shared constants used by both sides: `CLASSES`, `ENEMIES`, items (`ITEM_KEYS`, `RELIC_KEYS`), `GUNS`, themes, `DESCENT` (12), physics (`moveBody`, `pointSolid`, `GRAV`, `JUMPV`). |
| `public/client.js` | The client: input, client-authoritative player movement, rendering, HUD, the fx switch, banners and splashes. |
| `public/candy.js` | Backdrops, weather, lighting (`addLight`), the darkness overlay (`DARK[]`). |
| `public/sprites.js` | Procedural pixel sprites (`SPR.get(name, frame)`, tier tints, skins). |
| `public/audio.js`, `jukebox.js` | Web Audio synthesis (`SFX.play(name, x, y, gain)`) and music. |
| `public/codex.js`, `menu.js`, `controls.js`, `profile.js`, `touch.js`, … | Menus, codex, control layouts, the profile UI, touch. |

## Model

- The server owns enemies, bullets, loot and damage. **Player movement is client-authoritative**: the client sends `st`. The server moves a player with `room.sendTo(id, {t:'tp', x, y})` and roots one with `{t:'kroot', d}`.
- Visual events are pushed as tuples into `this.fx` and handled by the `switch` in `client.js` (around line 660). Examples: `['boom', x, y, r, 3]`, `['ring', …]`, `['kt', x, y, text, followId]` (speech bubble), `['kn', code, x, y]` (knight effects: 1 arrive, 3 leave, 4 laugh, 5 staff, 6 death, 7 duel).
- Warnings: `this.warn(shape, x, y, p1, p2, dur)` → client `'tg'`. Shape 0 is a line (angle, len), 1 a floor strip (half-width), 2 a ring (radius). **Every big attack must be warned first**: it's a core design rule.
- Enemy wind-ups: set `e.tw` (seconds) and `e.twGo` (callback). `windUp(e)` runs them.
- Centred messages use the client `banner = {text, sub, t, color}`. Display time is doubled, with a 3.5 s minimum, where it is drawn.
- Stages: `stageKind()`. Every `stage % S.DESCENT === 0` (12, 24…) is the **Throne of Malgrath** (`genThrone`, `startThrone`, theme `S.THRONE_TI` = 6).

## Malgrath (knight.js)

- **Out of the throne:** he stalks, taunts and curses the party (`knightPlan`, `updateKnight`). He can't be hurt then.
- **On the throne:** he is dormant until the bars close (`throneTick`), then fights. His HP is ×1.35, damage ×1.25 and speed ×2.6 there.
  - Phases at 66% and 33% (`knightPhase`).
  - `knightAttack` picks a move or a combo; `knightAgile` adds leaps.
  - `MOVES`: lances, pillars, step, sweep, rain, chains, wave, orb, eclipse, blink, slash, charge, uppercut, ult.
  - `COMBOS`: Execution, Reaper's Dance, Hellrush, The Ninth Gate, Chain and Cleave, Damnation, Hellstorm. A combo is a queue in `e.combo`, with a callout bubble.
  - The ult "Rain of the Ninth Circle" fires at 75%, 45% and 15% (`e.ults` bit mask). He hovers via `e.hover` in `updateEnemy`. It is driven by `knLater` timers.
  - Timers and walls: `knQ` (`knLater`), `knW` (hellwave walls), processed in `knightWorld`.
- **Client fx:** `km` (meteor, optional big flag), `kch`, `kw`, `ksw`, `ksl` (slash), `kds` (charge), `kcb` (combo flash), `kult`, `ke` (eclipse), `kph` (phase), all drawn in `drawKnightFx`.

## Items

`p.items[key]` holds counts. Set `p.invDirty = true` after changing them. `stats(p)` derives max HP, armour, jumps and so on. Relics have downsides.
