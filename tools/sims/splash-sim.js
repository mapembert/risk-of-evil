// the splash freezes the whole world: no time passes, enemies and bullets stand still, then it all resumes
const { Game } = require('../../game.js');
let ok = 0, n = 0; const chk = (c, m) => { n++; if (c) ok++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const room = { code: '0000', sendTo() {}, broadcast() {}, saveRun() {}, endGame() {} };
const g = new Game(room, [{ id: 1, name: 'Mike', cls: 'gunner' }, { id: 2, name: 'Raven', cls: 'archer' }], 1);
g.hurtPlayer = (p) => { p.hp = 9999; };
for (let i = 0; i < 120; i++) g.tick();
g.kn = { state: 0, at: g.time }; let fx = [];
for (let i = 0; i < 600 && !g.splash; i++) { g.tick(); fx.push(...g.fx); g.fx.length = 0; }
const ks = fx.find((f) => f[0] === 'ks');
chk(ks && g.splash && g.splash.wait.size === 2, 'stalk taunt opens a splash ' + (ks && JSON.stringify(ks.slice(1, 3).concat(ks.slice(5)))));
chk(!fx.some((f) => f[0] === 'kt'), 'no speech bubble for a splash line');
const t0 = g.time, e0 = g.enemies.map((e) => [e.x, e.y]), kt = g.kn.t;
chk(g.snapshot().sp.length === 2, 'snapshot carries the freeze');
let k = 0; while (k++ < 600) g.tick();
chk(g.splash && g.snapshot().sp.length === 2, 'still frozen after 10s with nobody pressing');
g.onSplashOk(1); for (let i = 0; i < 120; i++) g.tick();
chk(g.splash && JSON.stringify(g.snapshot().sp) === '[2]', 'one press: still waiting for the other player');
chk(g.time === t0, 'game time frozen during the splash');
chk(g.enemies.every((e, i) => !e0[i] || (e.x === e0[i][0] && e.y === e0[i][1])), 'enemies frozen');
chk(g.kn.t === kt, 'knight timer frozen');
g.onSplashOk(2); g.tick();
chk(!g.splash, 'both pressed: unfrozen');
for (let i = 0; i < 30; i++) g.tick();
chk(g.time > t0 && g.snapshot().sp === undefined, 'world moves again afterwards');
console.log(`${ok}/${n}`);
