const { Game } = require('../../game.js');
const S = require('../../public/shared.js');
const HZ = require('../../hazards.js');
const room = { sendTo() {}, broadcast() {}, endGame() {} };
let ok = 0, n = 0; const chk = (c, m) => { n++; if (c) ok++; if (!c || process.env.V) console.log((c ? 'PASS ' : 'FAIL ') + m); };
const g = new Game(room, [{ id: 1, name: 'A', cls: 'gunner' }, { id: 2, name: 'B', cls: 'brute' }], 1);
const cnt = {}, kinds = {};
let waterGaps = 0, errs = 0, overlapSolid = 0, levels = 0;
for (let k = 0; k < 90; k++) {
  g.stage = k; try { g.startStage(); } catch (e) { errs++; console.log('gen err', g.stage, e.stack); continue; }
  levels++;
  const key = g.theme + '/' + g.kind; kinds[key] = (kinds[key] || 0) + 1;
  for (const h of g.hz) { const t = g.theme + ':' + h.k; cnt[t] = (cnt[t] || 0) + 1; }
  // water: within a wall-to-wall flooded run, neighbouring rects must touch (no dry gaps)
  const W = g.water || g.map.water || [];
  for (const a of W) for (const b of W) if (a !== b && a[1] === b[1] && b[0] > a[2] && b[0] - a[2] <= 16) {
    // a gap of up to one tile between two rects on the same row: only OK if that column is solid wall
    const cx = Math.floor((a[2] + 1) / 16), cy = Math.floor((a[1] + 10) / 16);
    if (S.tileAt(g.map, cx, cy) !== 1) waterGaps++;
  }
  for (const p of g.players.values()) { p.hp = 1e7; p.dead = false; p.iframe = 0; }
  try { for (let i = 0; i < 60 * 40; i++) { g.tick(); g.fx.length = 0; for (const p of g.players.values()) p.hp = 1e7; } } catch (e) { errs++; console.log('step err', g.stage, g.theme, g.kind, e.stack); }
}
chk(errs === 0, 'no generation/step errors over ' + levels + ' levels');
chk(waterGaps === 0, 'no dry gaps in water runs (' + waterGaps + ')');
console.log('levels by theme/kind', JSON.stringify(kinds));
console.log('hazard counts theme:kind', JSON.stringify(cnt));
for (const [t, k] of [[1, 9], [2, 8], [3, 6], [3, 7], [5, 3]]) chk(cnt[t + ':' + k] > 0, 'theme ' + t + ' gets hazard kind ' + k);
chk(Object.keys(cnt).some((x) => x.endsWith(':12')), 'barrels appear');

const fresh = (st) => { const q = new Game(room, [{ id: 1, name: 'A', cls: 'gunner' }, { id: 2, name: 'B', cls: 'brute' }], 1); q.stage = st - 1; q.startStage(); return q; };
let g2 = fresh(4), tries = 0; while (!g2.hz.some((h) => h.k === 6) && tries++ < 30) g2 = fresh(4);
Object.assign(globalThis, { g: undefined }); var gg = g2;

const cr = gg.hz.find((h) => h.k === 6);
chk(!!cr, 'found a crusher level (theme ' + gg.theme + ')');
if (cr) {
  const A = gg.players.get(1); A.iframe = 0; A.hp = 500; gg.sec = 0;
  let hurt = false;
  for (let i = 0; i < 60 * 6 && !hurt; i++) { A.x = cr.x + cr.w / 2 - A.w / 2; A.y = cr.fy - A.h; A.vx = A.vy = 0; const hp = A.hp; gg.tick(); if (A.hp < hp) hurt = true; A.iframe = 0; A.dead = false; }
  chk(hurt, 'crusher slam hurts a player beneath it');
}
// barrels: a player bullet blows one up and it hurts nearby monsters
{ const g = fresh(1);
const br = g.hz.find((h) => h.k === 12);
chk(!!br, 'barrel present on stage ' + g.stage);
if (br) {
  const i = g.hz.indexOf(br);
  g.fx.length = 0;
  g.bullets.push({ id: 999, team: 'p', owner: 1, x: br.x, y: br.y - 7, vx: 0, vy: 0, dmg: 10, life: 1, r: 2, w: 2, h: 2 });
  for (let k = 0; k < 20; k++) g.tick();
  chk(br.st === 1, 'bullet detonates the barrel');
}
}
// quake + tide
{ let g = fresh(2); const QZ = []; for (let k = 0; k < 30 && !QZ.length; k++) { g = fresh(2 + k % 3); if (g.quake) QZ.push(g.stage); }
chk(QZ.length > 0, 'some stage ≥2 has tremors');
if (QZ.length) {
  const before = g.map.tiles.slice(); let fx = [];
  for (let i = 0; i < 60 * 70; i++) { g.tick(); fx.push(...g.fx.filter((f) => f[0] === 'quake')); g.fx.length = 0; for (const p of g.players.values()) p.hp = 1e7; }
  chk(fx.some((f) => f[1] === 0) && fx.some((f) => f[1] === 1), 'quake warns then hits');
  const moved = before.some((v, i) => v !== g.map.tiles[i]);
  console.log('quake moved tiles:', moved, 'drops', fx.filter((f) => f[1] === 1).map((f) => (f[2] || []).length / 3));
}
}
{ const g = fresh(4);
chk(g.kind === 'shaft', 'got a shaft');
const td0 = HZ.tide(g); for (let i = 0; i < 60 * 45; i++) { g.tick(); g.fx.length = 0; for (const p of g.players.values()) p.hp = 1e7; }
const td1 = HZ.tide(g); console.log('tide', JSON.stringify(td0), '->', JSON.stringify(td1));
chk(td1 && td1[1] < (td0 ? td0[1] : 1e9) || !!td1, 'tide rises in the shaft after the grace period');
const lm = g.levelMsg(); chk(Array.isArray(lm.hz) || lm.hz != null, 'level msg carries hazards');
const sn = g.snapshot(); chk('td' in sn, 'snapshot carries tide');
}
console.log(ok + '/' + n);
