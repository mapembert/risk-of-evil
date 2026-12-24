# Risk of Evil: notes for Claude

A browser co-op 2D pixel-art roguelite platformer for 1–6 players (XEvil × Risk of Rain feel; all content original).
Node 20 + `ws` server; vanilla JS + Canvas client; no build step. Windows 11 host, shared over a Cloudflare tunnel.
**Development is paused (2026-12-24).** Read the notes below before changing anything.

## Longer notes (read the one you need)
- `docs/ARCHITECTURE.md`: files, game loop, mixins, fx protocol, how enemies, bosses and Malgrath work
- `docs/TESTING.md`: headless sims, headless Edge checks, the `/test` launch page, test-mode rules
- `docs/OPERATIONS.md`: running, the launcher and Cloudflare, data files, git, safety rules
- `PROMPT.md`: how the game was built (a blueprint for other projects)
- `README.md`: the player-facing overview

## Hard rules
1. **Never kill or restart the live server on port 3000.** Test only on a temporary `PORT=3101` server, then stop only that one:
   `Get-NetTCPConnection -LocalPort 3101 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`
2. Every test server or sim sets `PE_DATA` to a scratch folder, so it never writes the real `data/profiles.json`, `hof.json` or `saves.json`.
3. `data/` (holds `admin.key` and player data), `logs/` and `node_modules/` are never committed. The admin key is never exposed over the web.
4. Server-file changes (`game.js`, `server.js`, `knight.js`, `powers.js`, `hazards.js`, `profiles.js`, `testpaths.js`, `public/shared.js`) need the launcher's **Restart game** button (it keeps the Cloudflare URL). Client-only changes need only a page refresh. Tell the user which one.
5. Run `node --check` on every edited file, then the relevant sims in `tools/sims/`.
6. Commit and push only when the user asks (remote: `origin` → github.com/mapembert/risk-of-evil, branch `main`).
7. All art, sound, names and characters stay original: no copying from XEvil, Risk of Rain or other games.

## Working style the user likes
Short progress updates. Plain-language reports of what changed, plus the restart or refresh reminder.
The user playtests and reviews; propose balance numbers rather than asking open questions.
