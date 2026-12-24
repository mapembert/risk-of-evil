const { Game } = require('../../game.js');
const S = require('../../public/shared.js');
let G; const room = { sendTo(id, m) { if (m.t === 'tp' && G) { const q = G.players.get(id); q.x = m.x; q.y = m.y; } }, broadcast() {}, endGame() {}, clients: new Map(), saveRun() {} };
let pass = 0, fail = 0; const t = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', n, x); };
for (const k of ['throne-rain', 'throne-combo']) {
  const g = new Game(room, [{ id: 1, name: 'A', cls: 'gunner' }], 1, null, { k, stage: 12 }); G = g;
  const p = g.players.get(1); let hits = 0, low = 1e9; const H = g.hurtPlayer;
  const kn = g.enemies.find((e) => e.type === 'knight'); const cs = {}; let hov = 0;
  for (let i = 0; i < 60 * 40; i++) {
    g.tick(); if (g.splash) g.onSplashOk(1);
    if (kn.hover) hov++; if (kn.lastCombo) cs[kn.lastCombo] = 1;
    for (const f of g.fx) if (f[0] === 'pd' || f[0] === 'boom') hits++;
    g.fx.length = 0; low = Math.min(low, p.hp);
    if (!kn.dormant) { p.x = kn.x + 30; p.y = kn.y + kn.h - p.h; }
  }
  t(k + ': one of every item', S.ITEM_KEYS.every((i) => p.items[i] >= 1) && p.items.feather >= 1, S.ITEM_KEYS.length + ' items');
  t(k + ': no relics', S.RELIC_KEYS.every((i) => !p.items[i]));
  t(k + ': invincible', !p.dead && low > 0 && p.hp >= g.stats(p).maxhp - 1, `low ${low} hp ${p.hp}`);
  t(k + ': he is awake and fighting', !kn.dormant && hits > 5, 'hits ' + hits);
  if (k === 'throne-rain') t('ultimate fires', kn.ults & 1 && hov > 60, 'hover ticks ' + hov);
  else t('combos', Object.keys(cs).length >= 2, Object.keys(cs).join(', '));
}
console.log(`${pass}/${pass + fail}`);
