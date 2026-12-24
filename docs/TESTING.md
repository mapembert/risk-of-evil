# Testing

Never test against the live server on port 3000. Always set `PE_DATA` to a scratch folder, so no real profiles, Hall of Fame or saves are written.

## 1. Syntax
`node --check <file>` on every edited file.

## 2. Headless sims (`tools/sims/`)
Node scripts that `require('../../game.js')`, fake a room and players, tick the game and print `passed/total`.

```bash
PE_DATA=<scratch> node -r ./tools/sims/autoc.js tools/sims/swap-sim.js
```

| Script | Checks | Notes |
|---|---|---|
| `throne-sim.js` | 22 checks: the whole Malgrath throne fight (every move, three ultimates, combos, phases, death, exit, next stage) | Mock room; runs about 260 s of game time |
| `kit-sim.js` | /test kit: invincible hero, one of every item, no relics, ult and combo tests | The mock room applies `tp` messages |
| `resume-sim.js`, `swap-sim.js`, `hz3-sim.js` | Run resume, hero swap, hazards | Run **with** `-r autoc.js` (auto-presses splash Continue) |
| `splash-sim.js` | The splash freeze until every player clicks Continue | Run **without** `autoc.js` |

Mock-room gotcha: the server teleports players with `room.sendTo(id, {t:'tp'})`. A mock that ignores it leaves heroes where they were (see `kit-sim.js` for the fix).

## 3. Headless Edge (real client)
1. Start a temporary server: `PORT=3101 PE_DATA=<scratch> node server.js`.
2. Run `tools/sims/th-test.js` (throne paths) or `tools/sims/art.js` (README art). They drive Edge over CDP on port 9333, take screenshots and count JS errors.
3. Stop **only** port 3101 afterwards.

## 4. The /test page
`http://<host>/test` lists launch cards defined in `testpaths.js`: knight-intro, knight-stalk, knight-late, throne-enter, throne-duel, throne-phase2, throne-phase3, throne-rain, throne-combo, knight-death, knight-back.
- Each card starts a private solo sandbox run at `/?test=<key>&cls=<hero>`. These runs are never saved.
- In test runs the hero is **invincible** (hits show, but HP is restored) and starts with **one of every regular item** (relics excluded).
- To add a test, add `{ k, name, desc, stage, setup?(g,T), tick?(g,T) }` to the list in `testpaths.js`.
