'use strict';
// Test paths: open /test for a list of scenarios. Each one starts a private solo sandbox run
// (no profile, no Hall of Fame, no save) at the right stage and stages the feature at once,
// so it can be seen without playing for an hour. In a test run the hero is invincible (hits still
// show, but health never drops) and starts with one of every item, so Burnt Feather gives an extra air jump.
// To add a test: add an entry to TESTS (stage, setup, tick), and it appears on /test.
const S = require('./public/shared.js');
const hyp = Math.hypot;

const knightNear = (g) => g.enemies.find((e) => e.type === 'knight' && !e.dead);
const me = (g) => [...g.players.values()][0];

const TESTS = [
  { group: 'Malgrath, the Hell Knight', items: [
    { k: 'knight-intro', name: 'First meeting', desc: 'Stage 1: he steps out of hellfire to introduce himself.', stage: 1,
      setup(g) { g.knSeen = 0; g.kn = { state: 0, at: g.time + 2 }; } },
    { k: 'knight-stalk', name: 'Stalking taunt', desc: 'Stage 5: a mid-descent taunt, then a parting curse spell.', stage: 5,
      setup(g) { g.knSeen = 3; g.kn = { state: 0, at: g.time + 2 }; } },
    { k: 'knight-late', name: 'Last stalk before the duel', desc: 'Stage 11: his final warning, with the strongest spell.', stage: 11,
      setup(g) { g.knSeen = 6; g.kn = { state: 0, at: g.time + 2 }; } },
    { k: 'throne-enter', name: 'The Throne of Malgrath', desc: 'Stage 12: the final chamber. Walk in from the vestibule; he greets you from his throne, and the bars fall behind you.', stage: 12 },
    { k: 'throne-duel', name: 'Phase I: the duel', desc: 'Stage 12: you are put inside the chamber; the bars slam and he rises. Lances, pillars, shadow step, reaping sweep.', stage: 12,
      tick(g, T) { duel(g, T); } },
    { k: 'throne-phase2', name: 'Phase II: brimstone and chains', desc: 'Stage 12: the duel starts with him at 67% - adds brimstone rain, chains of the damned and his Hell Guard.', stage: 12,
      tick(g, T) { duel(g, T); const k = knightNear(g); if (k && !k.dormant && !T.hp) { T.hp = 1; k.hp = k.maxhp * 0.665; } } },
    { k: 'throne-phase3', name: 'Phase III: the eclipse', desc: 'Stage 12: the duel starts with him at 34% - enraged: the hellwave, the abyssal orb and the eclipse.', stage: 12,
      tick(g, T) { duel(g, T); const k = knightNear(g); if (k && !k.dormant && !T.hp) { T.hp = 1; k.hp = k.maxhp * 0.325; k.taunted = 3; } } },
    { k: 'throne-rain', name: 'Rain of the Ninth Circle', desc: 'Stage 12: the duel starts and he goes straight to his ultimate: he rises over the chamber and the whole level burns.', stage: 12,
      tick(g, T) { duel(g, T); const k = knightNear(g); if (k && !k.dormant && !T.hp) { T.hp = 1; k.hp = k.maxhp * 0.745; k.taunted = 0; } } },
    { k: 'throne-combo', name: 'Combos', desc: 'Stage 12, phase III: he only fights in combos (Execution, Damnation, Hellstorm and the rest).', stage: 12,
      tick(g, T) { duel(g, T); const k = knightNear(g); if (k && !k.dormant) { if (!T.hp) { T.hp = 1; k.hp = k.maxhp * 0.3; k.taunted = 7; k.ults = 7; } if (!k.combo && !k.hover && !(k.tw > 0) && k.shootCd > 0 && k.shootCd < 0.5) g.knightCombo(k, 3, 50); if (k.hp < k.maxhp * 0.2) k.hp = k.maxhp * 0.3; } } },
    { k: 'knight-death', name: 'His defeat', desc: 'Stage 12: the duel opens, then he falls a few seconds later: his death speech, and the way down opens.', stage: 12,
      tick(g, T) {
        duel(g, T); const k = knightNear(g);
        if (k && !k.dormant && !T.weak) { T.weak = 1; T.killAt = g.time + 3; k.taunted = 7; } // (game time: stands still while the splash is up)
        if (k && T.killAt && g.time > T.killAt) { T.killAt = 0; g.kill(k, me(g)); }
      } },
    { k: 'knight-back', name: 'He returns', desc: 'Stage 13: the next descent, and his comeback line.', stage: 13,
      setup(g) { g.knSeen = 0; g.knBeaten = 1; g.kn = { state: 0, at: g.time + 2 }; } },
  ] },
];
const BY_KEY = {};
for (const gr of TESTS) for (const t of gr.items) BY_KEY[t.k] = t;

// put the hero inside the throne chamber, past the bars, so they slam and he rises (heroes move client-side: a 'tp')
function duel(g, T) {
  const p = me(g); if (!p || g.kind !== 'throne' || g.sec !== 0 || !g.pend) return;
  if ((T.tpAt || 0) < g.time && g.time > 1) {
    T.tpAt = g.time + 1.5; const b = g.bars[g.pend.bar];
    g.room.sendTo(p.id, { t: 'tp', x: Math.round(b.land.x + 40), y: Math.round(b.land.y - p.h) });
  }
}

function install(Game) {
  const G = Game.prototype, hurt = G.hurtPlayer;
  G.hurtPlayer = function (q, dmg, src) { // test runs: the hero is invincible (the hit still shows)
    if (!this.test) return hurt.call(this, q, dmg, src);
    const hp = q.hp; q.hp = 1e9; hurt.call(this, q, dmg, src); q.hp = hp;
  };
  G.testTick = function () {
    const t = BY_KEY[this.test.k], T = this.test;
    if (!T.set) {
      T.set = 1;
      for (const p of this.players.values()) { // the test kit: one of every item (not the relics, which all have a drawback)
        for (const k of S.ITEM_KEYS) p.items[k] = Math.max(1, p.items[k] || 0);
        p.invDirty = true;
      }
      if (t.setup) t.setup(this, T);
    }
    for (const p of this.players.values()) { const mx = this.stats(p).maxhp; if (p.hp < mx) p.hp = mx; if (p.dead) p.dead = false; }
    if (t.tick) t.tick(this, T);
  };
}

// the /test page: a launch point into every test path
function page() {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const heroes = Object.entries(S.CLASSES).map(([k, c]) => `<option value="${esc(k)}">${esc(c.name || k)}</option>`).join('');
  const groups = TESTS.map((gr) => `<h2>${esc(gr.group)}</h2><div class="grid">${gr.items.map((t) =>
    `<a class="card" href="/?test=${esc(t.k)}" data-k="${esc(t.k)}"><b>${esc(t.name)}</b><span class="st">Stage ${t.stage}</span><p>${esc(t.desc)}</p><code>/?test=${esc(t.k)}</code></a>`).join('')}</div>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Risk of Evil: test paths</title><link rel="icon" href="/revil.ico"><style>
body{margin:0;background:#0d0608;color:#e8d6c8;font:15px/1.45 'Courier New',monospace;padding:4vh 5vw}
h1{color:#ff4a24;letter-spacing:.2em;margin:0 0 .2em;font-size:clamp(22px,4vw,40px)} .sub{color:#b08a70;margin:0 0 2em}
h2{color:#ffcf40;letter-spacing:.12em;font-size:16px;text-transform:uppercase;border-bottom:1px solid #4a1a1a;padding-bottom:6px;margin-top:2em}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px}
.card{display:block;text-decoration:none;color:inherit;background:#1c0b0e;border:1px solid #5a1a1a;padding:14px 16px;position:relative;transition:.12s}
.card:hover,.card:focus{border-color:#ff4a24;background:#2a0e12;box-shadow:0 0 18px rgba(255,74,36,.3);outline:none}
.card b{color:#ff8a5a;font-size:16px;display:block;padding-right:70px} .card p{margin:.5em 0;color:#c9b2a2} .card code{color:#6f5a50;font-size:12px}
.st{position:absolute;right:12px;top:14px;font-size:11px;color:#ffcf40;letter-spacing:.1em}
.bar{display:flex;gap:18px;align-items:center;flex-wrap:wrap;margin-bottom:1em} select{background:#1c0b0e;color:#e8d6c8;border:1px solid #5a1a1a;padding:5px 8px;font:inherit}
.note{color:#8a7060;font-size:13px;margin-top:3em} a.back{color:#ffcf40}
</style></head><body>
<h1>TEST PATHS</h1><p class="sub">Jump straight to a feature. Test runs are private and solo: no profile, Hall of Fame or save is touched, and your hero can't die.</p>
<div class="bar"><label>Hero: <select id="cls"><option value="">(your current pick)</option>${heroes}</select></label><a class="back" href="/">Back to the game</a></div>
${groups}
<p class="note">Each test also works as a link on its own: add <code>/?test=NAME</code> (and optionally <code>&amp;cls=HERO</code>) to the game's address.</p>
<script>
const sel=document.getElementById('cls');sel.value=localStorage.getItem('pe_testcls')||'';
sel.onchange=()=>{localStorage.setItem('pe_testcls',sel.value);fix();};
function fix(){for(const a of document.querySelectorAll('.card'))a.href='/?test='+a.dataset.k+(sel.value?'&cls='+sel.value:'');}fix();
</script></body></html>`;
}

module.exports = { install, page, BY_KEY };
