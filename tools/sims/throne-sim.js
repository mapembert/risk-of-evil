const { Game } = require('../../game.js');
const S = require('../../public/shared.js');
const sent = []; const room = { sendTo(id, m) { sent.push(m); }, broadcast() {}, endGame() {}, clients: new Map(), saveRun() {} };
const g = new Game(room, [{ id: 1, name: 'Mike', cls: 'gunner' }, { id: 2, name: 'Ann', cls: 'ninja' }], 1);
let pass = 0, fail = 0; const t = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', n, x); };
const lines = [], fxc = {}; let hurts = 0;
g.hurtPlayer = (p, d) => { if (p.iframe > 0) return; hurts++; p.iframe = 0.35; p.hp = 9999; };
const grab = () => { for (const f of g.fx) { fxc[f[0]] = (fxc[f[0]] || 0) + 1; if (f[0] === 'kt') lines.push(f[3]); if (f[0] === 'ks') lines.push('SPLASH ' + f[1]); } };
const step = () => { g.tick(); if (g.splash) for (const id of g.players.keys()) g.onSplashOk(id); grab(); g.fx.length = 0; };
g.stage = 11; g.startStage();
t('stage 12 is the throne', g.stage === 12 && g.kind === 'throne', g.kind);
t('theme is the throne', g.theme === S.THRONE_TI);
const msg = g.levelMsg ? g.levelMsg() : null;
const kn = g.enemies.find((e) => e.type === 'knight');
t('Malgrath alone on his throne, dormant', kn && kn.dormant && g.enemies.length === 1);
t('two vestibule chests', g.chests.length === 2, g.chests.length);
for (let i = 0; i < 60 * 4; i++) step();
t('greets from the throne', lines.some((l) => /hall|throne|screams/.test(l)), lines.join(' | '));
t('still dormant before the bars', kn.dormant);
const hp0 = kn.hp; g.hurt && g.hurt(kn, 500, [...g.players.values()][0]); t('cannot be hurt while dormant', kn.hp === hp0);
// walk the party into the chamber
const B = g.bars[0];
for (let i = 0; i < 60 * 3; i++) { for (const p of g.players.values()) { p.x = B.land.x + 20; p.y = B.land.y - p.h; } step(); }
t('bars slam, he wakes', g.sec === 1 && !kn.dormant, `sec ${g.sec} dormant ${kn.dormant}`);
const moves = {}; const ma = Object.getPrototypeOf(g).knightAttack;
const ph = [], combos = {}; let mtw = false;
hurts = 0;
for (let i = 0; i < 60 * 260 && !kn.dead; i++) {
  // heroes stand in different places: one close, one far
  const ps = [...g.players.values()];
  ps[0].x = kn.x + (i % 600 < 300 ? 40 : 140); ps[0].y = kn.y + kn.h - ps[0].h;
  ps[1].x = kn.x - 120; ps[1].y = kn.y + kn.h - ps[1].h;
  if (i % 60 === 0 && i > 0 && !(kn.ward > 0)) { kn.hp -= kn.maxhp * 0.0075; if (kn.hp <= 0) g.kill(kn, ps[0]); }
  if (ph[ph.length - 1] !== kn.phase) ph.push(kn.phase);
  if (i % 600 === 300) for (const m of g.enemies) if (m !== kn && !m.dead) g.kill(m, ps[1]);
  if (i % 1200 === 0) console.log('t', i / 60, 'hp%', (kn.hp / kn.maxhp * 100).toFixed(1), 'ward', kn.ward, 'tw', kn.tw);
  const lm = kn.lastMv, lc = kn.lastCombo; step(); if (kn.lastMv && (kn.lastMv !== lm || kn.tw > 0 && !mtw)) moves[kn.lastMv] = (moves[kn.lastMv] || 0) + 1; mtw = kn.tw > 0; if (kn.lastCombo && kn.lastCombo !== lc) combos[kn.lastCombo] = 1;
}
console.log('moves seen', JSON.stringify(moves), 'phases', ph.join(','), 'fx', JSON.stringify(fxc));
t('three phases in order', ph.join(',').endsWith('1,2,3'), ph.join(','));
console.log('combos', Object.keys(combos).join(', '));
t('several named combos', Object.keys(combos).length >= 4, Object.keys(combos).length);
t('three ultimates (75/45/15%)', kn.ults === 7 && fxc.kult === 3, `ults ${kn.ults} kult ${fxc.kult}`);
t('fx sent: ksl kds kcb', ['ksl', 'kds', 'kcb'].every((k) => fxc[k]));
t('every move used', ['lances', 'pillars', 'step', 'sweep', 'rain', 'chains', 'wave', 'orb', 'eclipse', 'blink', 'slash', 'charge', 'uppercut', 'ult'].every((m) => moves[m]), Object.keys(moves).join(','));
t('moves hit heroes', hurts > 10, 'hits ' + hurts);
t('fx sent: km kch kw ke kph', ['km', 'kch', 'kw', 'ke', 'kph'].every((k) => fxc[k]));
t('chains root a hero', sent.some((m) => m.t === 'kroot'));
t('hell guard summoned', fxc.summon > 0);
t('knight dead', kn.dead);
t('not left hovering', !kn.hover || kn.dead);
for (let i = 0; i < 60 * 2; i++) step();
t('his guard crumbles, exit opens', g.exitOpen && g.enemies.filter((e) => !e.dead).length === 0, `exit ${g.exitOpen} alive ${g.enemies.filter((e) => !e.dead).length}`);
t('queues cleared', !g.knQ.length && !g.knW.length);
g.startStage(); t('stage 13 is normal', g.stage === 13 && g.kind !== 'throne', g.kind);
console.log(lines.slice(0, 30).join('\n'));
console.log(`${pass}/${pass + fail}`);
