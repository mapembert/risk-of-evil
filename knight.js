'use strict';
// Malgrath, the Hell Knight: the run's nemesis. Through each 12-stage descent he stalks the party,
// stepping out of hellfire on a nearby ledge to taunt them (and, deeper in, to curse them with a spell),
// then vanishing. He cannot be hurt until the last stage of the descent, where the Hellgate summons him
// for the duel. Beaten, he swears revenge and is waiting again in the next descent.
const S = require('./public/shared.js');
const { DT } = S;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const hyp = Math.hypot;

const NAME = 'Malgrath';
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => (v[k] != null ? v[k] : ''));

const LINES = {
  intro: [
    'So. Fresh meat for the pit. I am Malgrath, Knight of the Ninth Gate. Remember the name.',
    'Welcome, little sinners. I am Malgrath. At the bottom of this pit, I will be waiting.',
  ],
  back: [
    'You thought you had killed me? The pit gave me back. It always does.',
    'Did you miss me? I rose again. I always rise.',
    'Another descent, another grave. This time it is yours.',
  ],
  general: [
    'Deeper, little sinners. Always deeper.',
    'I can smell your fear from the bottom of the pit.',
    'Run, {name}. It makes the ending sweeter.',
    '{left} more stages. Then you are mine.',
    'Your little toys will not save you, {name}.',
    'I have buried a thousand heroes. You will make it a thousand and one.',
    'Every stair you take leads to my throne.',
    'Hah! Is this the best the surface could send?',
    'The pit is patient. So am I.',
    'Keep walking, {name}. I have saved you a seat by the fire.',
    'Such a brave little light. I will enjoy putting it out.',
  ],
  died: ['I felt you fall, {dead}. Do it again for me.', 'You died, {dead}. How does the floor taste?'],
  rich: ['{rich}, all that gold, and still so poor in courage.', 'Carry your gold down to me, {rich}. I will melt it into your coffin.'],
  loot: ['Such pretty trinkets, {loot}. I will wear them on my collar.', '{loot} carries {n} trinkets. The pit takes them all in the end.'],
  boss: ['{boss} was my pet. You will pay for that.', 'You killed {boss}? I have a hundred more where that came from.'],
  hurt: ['Bleeding already, {hurt}?', 'Limping, {hurt}? Let me help you lie down.'],
  last: ['Next stage, we finish this. Bring everything you have.', 'One more gate. Then you face me.'],
  gate: ['Go on. Wake the gate. I am waiting.', 'Knock, and I will answer.'],
  throne: [
    'Welcome to my hall. Every hero who came before you is still here, in the walls. Come in.',
    'So you reached the bottom. Step closer, little sinners. My throne has been cold for too long.',
    'Do you hear them? The screams in the stone? Come in, and add yours.',
  ],
  guard: ['Guards! Tear them apart!', 'Rise, my Hell Guard!', 'Servants, to me!'],
  rain: ['Let the sky burn!', 'Look up, {name}.', 'The roof of Hell falls on you!'],
  wave: ['Jump, little sinners!', 'Dance in the fire!', 'The floor is my weapon.'],
  ult: ['RAIN OF THE NINTH CIRCLE! Burn, all of you!', 'Let the whole pit fall on your heads!', 'Kneel beneath a burning sky!'],
  eclipse: ['Now. Let the dark take you.', 'Can you see me, {name}? I can see you.', 'The lights go out. Forever.'],
  near: ['Not yet, {name}. Not here.', 'Patience. Your end waits at stage {duel}.', 'Touch me? You are not worthy. Yet.'],
  duel: ['At last. Kneel, and I will make it quick.', 'You came all this way to die at my feet. How kind.'],
  h75: ['You sting like gnats. Now feel the weight of Hell!', 'Enough play. Brimstone and chains for you all!'],
  h50: ['Enough games! Rise, my servants!', 'You will bleed for that!'],
  h25: ['IMPOSSIBLE! Then let there be no light at all!', 'No... NO! I will not fall to vermin! DARKNESS, TAKE THEM!'],
  dead: ['This... is not... the end. I will be waiting for you, deeper down.', 'The pit... will give me back... and I will remember your faces.'],
};

function install(Game, ctx) {
  const { BK, EDEF } = ctx;
  const G = Game.prototype;

  G.nemesisStage = function (stage = this.stage) { return stage % S.DESCENT === 0; };
  G.gateBossType = function () { return this.nemesisStage() ? 'knight' : this.bossOrder[(this.stage - 1) % this.bossOrder.length]; };

  // his attacks hit like a boss of this depth
  G.onSplashOk = function (id) { if (this.splash) this.splash.wait.delete(id); };
  G.splashHold = function () { // true while the world must stay frozen
    const sp = this.splash; if (!sp) return false;
    sp.min -= DT;
    for (const id of sp.wait) if (!this.players.has(id)) sp.wait.delete(id); // left the game: not waited for
    if (sp.min <= 0 && !sp.wait.size) { this.splash = null; return false; }
    return true;
  };

  G.knightDmg = function (mul = 1) {
    return EDEF.knight.dmg * mul * (1 + 0.25 * (this.diff - 1)) * this.M.dmg * this.defF * this.curseMul('blood', 1.35) * (1 + 0.04 * this.stage);
  };

  // splash: a full-screen moment that freezes the world for every player while he speaks
  // (kind: 'stalk', 'gate', 'duel' or 'dead'); without it the line is just a speech bubble
  G.knightSay = function (key, x, y, follow, extra, splash) {
    const alive = [...this.players.values()];
    const names = alive.map((p) => p.name);
    const byMax = (f) => alive.slice().sort((a, b) => f(b) - f(a))[0];
    const s = (this.stage - 1) % S.DESCENT + 1;
    const v = {
      name: names.length ? pick(names) : 'sinner', left: S.DESCENT - s, duel: (S.descentOf(this.stage)) * S.DESCENT,
      dead: (byMax((p) => p.deaths | 0) || {}).name, rich: (byMax((p) => p.gold | 0) || {}).name,
      loot: (byMax((p) => Object.values(p.items || {}).reduce((a, b) => a + b, 0)) || {}).name, boss: this.lastBossName,
      hurt: (alive.filter((p) => !p.dead && p.hp < this.stats(p).maxhp * 0.4)[0] || {}).name, ...extra,
    };
    v.n = v.loot ? Object.values(alive.find((p) => p.name === v.loot).items || {}).reduce((a, b) => a + b, 0) : 0;
    const text = fill(pick(LINES[key]), v);
    if (splash) {
      // frozen until every player in the party has pressed Continue (the first second can't be skipped)
      this.splash = { min: 1, wait: new Set(this.players.keys()) };
      const s = (this.stage - 1) % S.DESCENT + 1;
      this.fx.push(['ks', text, 0, x | 0, y | 0, splash, S.DESCENT - s]);
    } else this.fx.push(['kt', x | 0, y | 0, text, follow || 0]);
    this.msg(`${NAME}: "${text}"`);
  };

  // pick what he says on a stalking visit
  G.knightLine = function () {
    const s = (this.stage - 1) % S.DESCENT + 1, ps = [...this.players.values()];
    this.knSeen = this.knSeen || 0;
    if (this.knSeen === 0) return S.descentOf(this.stage) > 1 ? 'back' : 'intro';
    if (s === S.DESCENT - 1) return 'last';
    const opts = ['general', 'general', 'general'];
    if (ps.some((p) => (p.deaths | 0) > 0)) opts.push('died');
    if (ps.some((p) => (p.gold | 0) > 400 * this.stage)) opts.push('rich');
    if (ps.some((p) => Object.values(p.items || {}).reduce((a, b) => a + b, 0) >= 8)) opts.push('loot');
    if (this.lastBossName && this.lastBossStage === this.stage - 1) opts.push('boss', 'boss');
    if (ps.some((p) => !p.dead && p.hp < this.stats(p).maxhp * 0.4)) opts.push('hurt');
    return pick(opts);
  };

  // ---------- stalking ----------
  G.knightPlan = function () {
    this.kn = null; this.knAct = null; this.knQ = []; this.knW = [];
    this.thr = this.kind === 'throne' ? { greet: this.time + 2.5 } : null;
    if (this.kind === 'throne') return; // he is already here, on his throne
    if (this.nemesisStage()) { this.kn = { state: 0, gate: true }; return; } // on duel stages he waits at the gate
    const s = (this.stage - 1) % S.DESCENT + 1, first = !this.knSeen;
    if (!first && s !== S.DESCENT - 1 && Math.random() < 0.25) return; // some stages he only watches
    this.kn = { state: 0, at: this.time + (first ? rand(6, 10) : rand(14, 45)) };
  };

  G.knightSpot = function (gate) {
    const m = this.map, alive = [...this.players.values()].filter((p) => !p.dead);
    if (!alive.length || !m.spots) return null;
    const spots = m.spots.filter((sp) => sp.solid && (!this.boxes || this.secAt(sp.x, sp.y) === (this.sec || 0) || gate));
    if (gate) {
      const g = this.gate, near = spots.filter((sp) => hyp(sp.x - g.x, sp.y - g.y) > 40 && hyp(sp.x - g.x, sp.y - g.y) < 140);
      return near.length ? pick(near) : null;
    }
    const p = pick(alive), px = p.x + p.w / 2, py = p.y + p.h;
    const good = spots.filter((sp) => { const d = hyp(sp.x - px, sp.y - py); return d > 90 && d < 190 && Math.abs(sp.y - py) < 110; });
    return good.length ? pick(good) : null;
  };

  G.updateKnight = function () {
    if (this.thr) this.throneTick();
    this.knightWorld();
    const k = this.kn;
    if (this.knAct) { this.knAct.t -= DT; if (this.knAct.t <= 0) { const a = this.knAct; this.knAct = null; a.go(); } }
    if (!k) return;
    const alive = [...this.players.values()].filter((p) => !p.dead);
    if (k.state === 0) {
      if (k.gate ? this.gate.state !== 1 : this.time < k.at) return;
      if (!k.gate && this.gate.state >= 2) { this.kn = null; return; } // not during the horde
      const sp = this.knightSpot(k.gate);
      if (!sp) { k.at = this.time + 3; if (k.gate) this.kn = null; return; }
      Object.assign(k, { state: 1, t: 0.9, x: sp.x, y: sp.y, face: 1, said: false, acted: false, stay: k.gate ? 7 : 6 });
      this.fx.push(['kn', 1, k.x | 0, k.y | 0]);
      return;
    }
    // the gate is woken: the watcher steps into it (and comes out as the boss)
    if (k.gate && this.gate.state >= 2) {
      if (k.state !== 3) this.fx.push(['kn', 3, k.x | 0, k.y | 0]);
      this.kn = null; return;
    }
    const near = alive.slice().sort((a, b) => hyp(a.x - k.x, a.y - k.y) - hyp(b.x - k.x, b.y - k.y))[0];
    if (near) k.face = near.x + near.w / 2 < k.x ? -1 : 1;
    k.t -= DT;
    if (k.state === 1 && k.t <= 0) { k.state = 2; k.t = k.stay; }
    else if (k.state === 2) {
      const el = k.stay - k.t;
      if (!k.said && el > 0.25) {
        k.said = true;
        this.knightSay(k.gate ? 'gate' : this.knightLine(), k.x, k.y - 50, 0, null, k.gate ? 'gate' : 'stalk');
        this.fx.push(['kn', 4, k.x | 0, k.y | 0]); // the laugh
        this.knSeen = (this.knSeen || 0) + 1;
      }
      if (!k.acted && el > 3 && !k.gate) { k.acted = true; this.knightCast(k); }
      // walk right up to him and he leaves, unimpressed
      if (k.said && !k.left && near && hyp(near.x + near.w / 2 - k.x, near.y + near.h - k.y) < 34) {
        k.left = true; this.knightSay('near', k.x, k.y - 50, 0, { name: near.name }); k.t = Math.min(k.t, 1.2);
      }
      if (k.t <= 0) { k.state = 3; k.t = 0.7; this.fx.push(['kn', 3, k.x | 0, k.y | 0]); }
    } else if (k.state === 3 && k.t <= 0) this.kn = null;
  };

  // a parting gift while stalking: stronger the deeper into the descent
  G.knightCast = function (k) {
    const s = (this.stage - 1) % S.DESCENT + 1;
    if (s <= 2 && S.descentOf(this.stage) === 1) return; // early on he only talks
    const act = pick(s <= 4 ? ['summon', 'bolts'] : ['summon', 'bolts', 'pillars', 'pillars']);
    const sx = k.x, sy = k.y - 30;
    const targets = [...this.players.values()].filter((p) => !p.dead && hyp(p.x - sx, p.y - sy) < 320);
    this.fx.push(['kn', 5, k.x | 0, k.y | 0]); // staff raised
    if (act === 'summon' && this.enemies.length < 70) {
      const pool = S.HORDE[this.theme ?? 0] || ['imp'];
      const n = 2 + Math.floor(s / 3) + Math.floor(this.players.size / 2);
      for (let i = 0; i < n; i++) {
        const e = this.spawnEnemy(pick(pool), sx + rand(-40, 40), k.y);
        if (e) { e.aggro = true; e.horde = true; this.fx.push(['summon', (e.x + e.w / 2) | 0, (e.y + e.h) | 0, 0]); }
      }
    } else if (act === 'bolts' && targets.length) {
      const p = pick(targets), a = Math.atan2(p.y + p.h / 2 - sy, p.x + p.w / 2 - sx), n = s <= 4 ? 3 : 5;
      for (let i = 0; i < n; i++) this.warn(0, sx, sy, a + (i - (n - 1) / 2) * 0.14, 170, 0.7);
      this.knAct = { t: 0.7, go: () => { for (let i = 0; i < n; i++) this.shoot(null, sx, sy, a + (i - (n - 1) / 2) * 0.14, 150, this.knightDmg(0.8), { life: 3, kind: BK.BOSS, team: 'e' }); } };
    } else if (targets.length) this.firePillars(targets.map((p) => p.x + p.w / 2), 1.0, this.knightDmg(1));
  };

  // hellfire pillars: a warning line on the floor, then a column of fire erupts there
  G.floorBelow = function (x, y) {
    for (let d = 0; d < 260; d += 4) if (S.pointSolid(this.map, x, y + d)) return y + d;
    return null;
  };
  G.firePillars = function (xs, wait, dmg) {
    const cols = [];
    for (const x of xs) {
      const p = [...this.players.values()].filter((q) => !q.dead).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
      const fy = this.floorBelow(x, p ? p.y + p.h - 4 : 0);
      if (fy == null) continue;
      cols.push([x, fy]); this.warn(1, x, fy, 9, 0, wait);
    }
    const prev = this.knAct;
    this.knAct = { t: wait, go: () => {
      if (prev) prev.go();
      for (const [x, fy] of cols) {
        this.fx.push(['kp', x | 0, fy | 0]);
        for (const p of this.players.values()) if (!p.dead && Math.abs(p.x + p.w / 2 - x) < 10 && p.y + p.h > fy - 80 && p.y < fy) this.hurtPlayer(p, dmg, null);
      }
    } };
  };

  // ---------- the duel: the Throne of Malgrath ----------
  // Three phases. Every move is telegraphed in red first, and is dodged by moving, jumping or climbing.
  //   I   The Knight of the Ninth Gate (100-66%): Hellfire Lances, Hellfire Pillars, Shadow Step, Reaping Sweep
  //   II  Brimstone and Chains (66-33%): adds Brimstone Rain, Chains of the Damned, and Hell Guard summons
  //   III The Eclipse (under 33%): enraged; adds the Hellwave, the Abyssal Orb, and the Eclipse itself
  const PHASES = ['', 'The Knight of the Ninth Gate', 'Brimstone and Chains', 'The Eclipse'];
  G.knLater = function (t, go) { (this.knQ = this.knQ || []).push({ t, go }); };
  G.knHit = function (p, dmg) { if (!p.dead && !(p.iframe > 0)) this.hurtPlayer(p, dmg, null); };
  G.heroes = function () { return [...this.players.values()].filter((p) => !p.dead); };

  // the stage itself: he greets the party from his throne, then wakes when the bars slam shut behind them
  G.throneTick = function () {
    const T = this.thr, k = this.enemies.find((e) => e.type === 'knight' && !e.dead);
    if (!T || !k) return;
    if (k.dormant) {
      if (T.greet && this.time > T.greet) { T.greet = 0; this.knightSay('throne', k.x + k.w / 2, k.y - 6, k.id, null, 'throne'); this.fx.push(['kn', 4, (k.x + k.w / 2) | 0, (k.y + k.h) | 0]); }
      if (this.sec === 1 && !this.pend) {
        k.dormant = false; k.said = true; k.aggro = true; k.phase = 1; k.shootCd = 1.6; k.summonT = 6; k.eclT = 0;
        this.knightSay('duel', k.x + k.w / 2, k.y - 6, k.id, null, 'duel');
        this.fx.push(['kn', 7, (k.x + k.w / 2) | 0, (k.y + k.h) | 0], ['kph', 1, PHASES[1]]);
        this.msg('Malgrath rises from his throne');
        T.seek = this.time + 1.2; // ...and steps out of the fire right in front of them
      }
    } else if (k.tw > 0 && !this.findTarget(k)) this.windUp(k); // (far out of reach: finish the step anyway)
    else if (T.seek && this.time > T.seek && !(k.tw > 0) && !k.hover) {
      // the chamber is huge: when the party is far from him, he shadow-steps to them
      const hs = this.heroes(); let near = null, nd = 1e9;
      for (const p of hs) { const d = hyp(p.x + p.w / 2 - (k.x + k.w / 2), p.y + p.h / 2 - (k.y + k.h / 2)); if (d < nd) { nd = d; near = p; } }
      T.seek = this.time + 3;
      if (near && nd > 300) { MOVES.step.call(this, k, { ecx: k.x + k.w / 2, tcx: near.x + near.w / 2, tcy: near.y + near.h / 2, ph: k.phase || 1, rage: 1 }); k.lastMv = 'step'; }
    }
  };
  // a phase change: he shrugs off damage for a moment, laughs, and changes the fight
  G.knightPhase = function (e, ph, ecx) {
    e.phase = ph; e.ward = 1.6; e.tw = 1.2; e.twGo = null; e.shootCd = Math.max(e.shootCd, 1.4);
    this.fx.push(['kph', ph, PHASES[ph]], ['kn', 4, ecx | 0, (e.y + e.h) | 0], ['ring', ecx | 0, (e.y + e.h / 2) | 0, 90, 3]);
    if (ph === 2 && !(e.taunted & 1)) { e.taunted |= 1; this.knightSay('h75', ecx, e.y - 6, e.id); e.summonT = 0; }
    if (ph === 3) { e.enraged = true; e.eclT = 0; e.speed *= 1.15; if (!(e.taunted & 4)) { e.taunted |= 4; this.knightSay('h25', ecx, e.y - 6, e.id); } }
  };

  // his combos: chains of moves with almost no gap between them. He calls out the name as he starts one.
  const COMBOS = [
    { name: 'Execution', ph: 1, seq: ['blink', 'slash', 'slash', 'uppercut'] },
    { name: "Reaper's Dance", ph: 1, near: true, seq: ['slash', 'charge', 'slash', 'sweep'] },
    { name: 'Hellrush', ph: 1, seq: ['charge', 'blink', 'slash', 'charge'] },
    { name: 'The Ninth Gate', ph: 2, seq: ['blink', 'lances', 'blink', 'lances', 'slash'] },
    { name: 'Chain and Cleave', ph: 2, seq: ['chains', 'blink', 'slash', 'slash', 'uppercut'] },
    { name: 'Damnation', ph: 3, seq: ['blink', 'sweep', 'wave', 'blink', 'slash', 'slash'] },
    { name: 'Hellstorm', ph: 3, seq: ['charge', 'charge', 'rain', 'blink', 'uppercut', 'orb'] },
  ];
  G.knightAttack = function (e, tgt, ecx, ecy, tcx, tcy, dist) {
    e.summonT -= DT; if (e.ward > 0) e.ward -= DT; e.eclT = (e.eclT || 0) - DT; e.jumpT = (e.jumpT || 0) - DT;
    const f = e.hp / e.maxhp;
    if (!e.said) { e.said = true; e.phase = 1; this.knightSay('duel', ecx, e.y - 6, e.id, null, 'duel'); this.fx.push(['kn', 7, ecx | 0, (e.y + e.h) | 0]); }
    const ph = f > 0.66 ? 1 : f > 0.33 ? 2 : 3;
    if ((e.phase | 0) < ph) { this.knightPhase(e, ph, ecx); e.combo = null; }
    if (f < 0.5 && !(e.taunted & 2)) { e.taunted |= 2; this.knightSay('h50', ecx, e.y - 6, e.id); }
    if (this.windUp(e)) { e.vx = 0; return; }
    const rage = ph === 3 ? 0.55 : ph === 2 ? 0.7 : 0.85;
    const o = { e, tgt, ecx, ecy, tcx, tcy, dist, ph, rage, sx: ecx + e.face * 12, sy: e.y + 8 };
    // Rain of the Ninth Circle: at 75%, 45% and 15% health he rises over the chamber and the whole pit burns
    for (const [i, at] of [[0, 0.75], [1, 0.45], [2, 0.15]]) {
      if (f < at && !((e.ults | 0) & (1 << i))) { e.ults = (e.ults | 0) | (1 << i); e.combo = null; e.lastMv = 'ult'; MOVES.ult.call(this, e, o); return; }
    }
    if (ph >= 2 && e.summonT <= 0 && this.enemies.filter((m) => m.horde && !m.dead).length < 4 + 2 * this.players.size) { e.summonT = 22 * rage; this.knightSummon(e, ecx); }
    this.knightAgile(e, o);
    if (e.shootCd > 0) return;
    if (e.combo && e.combo.length) { // the next blow of a combo comes almost at once
      const mv = e.combo.shift(); e.lastMv = mv; e.inCombo = true;
      MOVES[mv].call(this, e, o);
      e.shootCd = e.combo.length ? Math.min(e.shootCd, 0.12 + 0.1 * rage) : Math.max(e.shootCd, 1.1 * rage);
      if (!e.combo.length) { e.combo = null; e.inCombo = false; }
      return;
    }
    e.inCombo = false;
    let mv;
    if (ph === 3 && e.eclT <= 0) mv = 'eclipse';
    else if (dist > 280 && e.lastMv !== 'step' && e.lastMv !== 'blink') mv = Math.random() < 0.5 ? 'step' : 'blink';
    else if (Math.random() < [0, 0.4, 0.5, 0.65][ph]) { this.knightCombo(e, ph, dist); return; } // a combo
    else {
      const pool = ['lances', 'pillars', 'step', 'blink', 'charge', 'charge'];
      if (dist < 90) pool.push('slash', 'slash', 'sweep', 'sweep');
      if (ph >= 2) pool.push('rain', 'chains', 'uppercut');
      if (ph >= 3) pool.push('wave', 'orb', 'wave');
      const opts = pool.filter((m) => m !== e.lastMv);
      mv = pick(opts.length ? opts : pool);
    }
    e.lastMv = mv;
    MOVES[mv].call(this, e, o);
    if (mv === 'blink') e.combo = ['slash']; // a blink always ends in a blade
  };
  G.knightCombo = function (e, ph, dist) {
    const cs = COMBOS.filter((c) => c.ph <= ph && (!c.near || dist < 90) && c.name !== e.lastCombo);
    const c = pick(cs), cx = e.x + e.w / 2; e.lastCombo = c.name; e.combo = c.seq.slice();
    this.fx.push(['kt', cx | 0, (e.y - 6) | 0, c.name.toUpperCase() + '!', e.id], ['kcb', cx | 0, (e.y + e.h / 2) | 0]);
    e.shootCd = 0.25;
  };
  // he is agile: he leaps up to ledges after you, and lunges across the floor
  G.knightAgile = function (e, o) {
    if (!e.onGround || e.jumpT > 0 || e.tw > 0 || !o.tgt) return;
    const t = o.tgt, dx = o.tcx - o.ecx, up = (e.y + e.h) - (t.y + t.h);
    if (up > 30 && Math.abs(dx) < 260) {
      const h = up + 26, vy = -Math.min(560, Math.sqrt(2 * S.GRAV * h)), T = (-vy / S.GRAV) * 1.35;
      e.vy = vy; e.vx = Math.max(-240, Math.min(240, dx / T)); e.leap = true; e.jumpT = 0.9 + 0.6 * o.rage; e.face = Math.sign(dx) || e.face;
      this.fx.push(['ring', o.ecx | 0, (e.y + e.h) | 0, 22, 3]);
    } else if (Math.abs(dx) > 110 && Math.random() < 0.025) {
      e.vy = -230; e.vx = Math.sign(dx) * 260; e.leap = true; e.jumpT = 1.2 * o.rage; e.face = Math.sign(dx);
      this.fx.push(['ring', o.ecx | 0, (e.y + e.h) | 0, 16, 3]);
    }
  };

  G.knightSummon = function (e, ecx) {
    const pool = S.HORDE[S.THRONE_TI];
    this.knightSay('guard', ecx, e.y - 6, e.id);
    this.fx.push(['kn', 5, ecx | 0, (e.y + e.h) | 0]);
    for (let i = 0; i < 2 + this.players.size; i++) {
      const s = this.spawnEnemy(pick(pool), ecx + rand(-90, 90), e.y + e.h);
      if (s) { s.aggro = true; s.horde = true; this.fx.push(['summon', (s.x + s.w / 2) | 0, (s.y + s.h) | 0, 0]); }
    }
  };

  const MOVES = {
    // Hellblink: a red ring marks the spot behind you, and he is there a moment later
    blink(e, o) {
      e.shootCd = 1.6 * o.rage;
      const t = o.tgt; if (!t) { e.shootCd = 0.2; return; }
      const side = Math.sign(o.tcx - o.ecx) || 1, fy0 = t.y + t.h;
      let dest = null;
      for (const s of [side, -side]) {
        const x = o.tcx + s * 30, fy = this.floorBelow(x, fy0 - 10);
        if (fy == null || S.pointSolid(this.map, x, fy - 30) || S.pointSolid(this.map, x - e.w / 2, fy - 10) || S.pointSolid(this.map, x + e.w / 2, fy - 10)) continue;
        dest = [x, Math.floor(fy / 16) * 16]; break;
      }
      if (!dest) { MOVES.step.call(this, e, o); return; }
      const w = o.ph === 3 ? 0.28 : 0.36;
      this.warn(2, dest[0], dest[1] - e.h / 2, 18, 0, w);
      e.tw = w; e.twGo = () => {
        this.fx.push(['kn', 3, (e.x + e.w / 2) | 0, (e.y + e.h) | 0]);
        e.x = dest[0] - e.w / 2; e.y = dest[1] - e.h; e.vx = e.vy = 0; e.leap = false;
        e.face = Math.sign(t.x + t.w / 2 - dest[0]) || -side;
        this.fx.push(['kn', 1, dest[0] | 0, dest[1] | 0]);
      };
    },
    // Hellblade: a fast cut in front of him (the red strip shows its reach)
    slash(e, o) {
      e.shootCd = 1.1 * o.rage;
      e.face = Math.sign(o.tcx - o.ecx) || e.face;
      const face = e.face, w = e.inCombo ? 0.24 : 0.38, fy = e.y + e.h;
      this.warn(1, o.ecx + face * 30, fy, 30, 0, w);
      e.tw = w; e.twGo = () => {
        const cx = e.x + e.w / 2, top = e.y - 12, bot = e.y + e.h + 4;
        this.fx.push(['ksl', cx | 0, (e.y + e.h / 2) | 0, face]);
        for (const p of this.heroes()) {
          const px = p.x + p.w / 2, dx = (px - cx) * face;
          if (dx > -8 && dx < 62 && p.y + p.h > top && p.y < bot) this.knHit(p, e.dmg * 1.5);
        }
        e.x += face * 8;
      };
    },
    // Rending Charge: he shoots along the red line through anyone in the way
    charge(e, o) {
      e.shootCd = 1.6 * o.rage;
      const dir = Math.sign(o.tcx - o.ecx) || e.face, y = e.y + e.h; e.face = dir;
      let L = 0;
      while (L < 260) {
        const nx = o.ecx + dir * (L + 4 + e.w / 2);
        if (S.pointSolid(this.map, nx, y - 8) || S.pointSolid(this.map, nx, y - e.h + 4) || !S.pointSolid(this.map, nx, y + 3)) break;
        L += 4;
      }
      if (L < 40) { e.shootCd = 0.2; e.lastMv = 'charge'; return; }
      const w = e.inCombo ? 0.32 : 0.45;
      this.warn(0, o.ecx, y - e.h / 2, dir > 0 ? 0 : Math.PI, L + e.w / 2, w);
      e.tw = w; e.twGo = () => {
        const x0 = e.x + e.w / 2, x1 = x0 + dir * L;
        this.fx.push(['kds', x0 | 0, (e.y + e.h / 2) | 0, x1 | 0]);
        for (const p of this.heroes()) {
          const px = p.x + p.w / 2;
          if ((px - x0) * dir > -8 && (px - x1) * dir < 10 && p.y + p.h > e.y && p.y < e.y + e.h) this.knHit(p, e.dmg * 1.4);
        }
        e.x = x1 - e.w / 2; e.vx = 0;
      };
    },
    // Hellrise: a fast pillar of fire straight up under one hero
    uppercut(e, o) {
      e.shootCd = 1.4 * o.rage;
      const t = o.tgt; if (!t) return;
      this.fx.push(['kn', 5, o.ecx | 0, (e.y + e.h) | 0]);
      this.firePillars([t.x + t.w / 2], 0.5, e.dmg * 1.4);
    },
    // Rain of the Ninth Circle: he rises over the chamber and the whole level burns.
    // Burning rocks fall everywhere for seven seconds, each on a red ring, and some are hunting you.
    ult(e, o) {
      const B = this.boxes ? this.boxes[e.sec ?? this.boxes.length - 1] : { x0: 0, x1: this.map.W * 16, y0: 0, y1: this.map.H * 16 };
      const hs = this.heroes(), DUR = 7;
      const hx = Math.max(B.x0 + 60, Math.min(B.x1 - 60, hs.length ? hs.reduce((s, p) => s + p.x + p.w / 2, 0) / hs.length : (B.x0 + B.x1) / 2)); // right over the party
      const hy = Math.max(B.y0 + 30, (hs.length ? Math.min(...hs.map((p) => p.y)) : B.y1) - 170); // high, but still in sight
      this.knightSay('ult', o.ecx, e.y - 6, e.id);
      this.fx.push(['kn', 3, o.ecx | 0, (e.y + e.h) | 0], ['kult', DUR + 1], ['kn', 1, hx | 0, (hy + e.h) | 0]);
      e.x = hx - e.w / 2; e.y = hy; e.vx = e.vy = 0; e.hover = [hx, hy]; e.tw = 0; e.twGo = null;
      const spots = this.map.spots.filter((s) => s.x > B.x0 + 8 && s.x < B.x1 - 8 && s.y > B.y0 && s.y <= B.y1 + 2);
      const drop = (x, y, big, wait) => {
        const R = big ? 46 : 28;
        this.warn(2, x, y - 6, R, 0, wait); this.fx.push(['km', x | 0, y | 0, Math.round(wait * 100), big ? 1 : 0]);
        this.knLater(wait, () => {
          this.fx.push(['boom', x | 0, (y - 6) | 0, R, 3]);
          for (const p of this.heroes()) if (hyp(p.x + p.w / 2 - x, p.y + p.h / 2 - (y - 6)) < R + 6) this.knHit(p, e.dmg * (big ? 1.9 : 1.3));
        });
      };
      const n = 70 + 10 * this.players.size;
      for (let i = 0; i < n && spots.length; i++) this.knLater(0.6 + i * (DUR - 1) / n, () => { if (e.dead) return; const s = pick(spots); drop(s.x + rand(-8, 8), s.y, i % 9 === 8, 0.95); });
      for (let t = 1; t < DUR; t += 0.75) this.knLater(t, () => { // and these ones are aimed at you
        if (e.dead) return;
        for (const p of this.heroes()) { const x = p.x + p.w / 2, fy = this.floorBelow(x, p.y + p.h - 4); if (fy != null) drop(x, Math.floor(fy / 16) * 16, false, 0.85); }
      });
      this.knLater(DUR, () => { if (e.dead) return; e.hover = null; e.vy = 200; e.shootCd = 0.8 * o.rage; e.combo = null; this.fx.push(['kn', 4, (e.x + e.w / 2) | 0, (e.y + e.h) | 0]); });
    },
    // Hellfire Lances: a fan of burning lances along the red lines
    lances(e, o) {
      e.shootCd = 2.4 * o.rage;
      const a = Math.atan2(o.tcy - o.sy, o.tcx - o.sx), n = o.ph === 1 ? 3 : o.ph === 2 ? 5 : 7;
      for (let i = 0; i < n; i++) this.warn(0, o.sx, o.sy, a + (i - (n - 1) / 2) * 0.13, 240, 0.6);
      this.fx.push(['kn', 5, o.ecx | 0, (e.y + e.h) | 0]);
      e.tw = 0.6; e.twGo = () => {
        for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) this.shoot(null, e.x + e.w / 2 + e.face * 12, e.y + 8, a + (i - (n - 1) / 2) * 0.13, 170 + j * 30, e.dmg * 0.7, { life: 2.5, kind: BK.BOSS, team: 'e' });
      };
    },
    // Hellfire Pillars: a column of fire erupts under every hero (and either side of them, later on)
    pillars(e, o) {
      e.shootCd = 2.8 * o.rage;
      const xs = [];
      for (const p of this.heroes()) { const x = p.x + p.w / 2; xs.push(x); if (o.ph >= 2) xs.push(x - 36, x + 36); }
      this.fx.push(['kn', 5, o.ecx | 0, (e.y + e.h) | 0]);
      this.firePillars(xs, 0.9, e.dmg * 1.1);
      e.tw = 0.4; e.twGo = null;
    },
    // Shadow Step: he vanishes into hellfire and steps out on a ledge beside you, in a burst of orbs
    step(e, o) {
      e.shootCd = 2.3 * o.rage;
      const spots = this.map.spots.filter((s) => hyp(s.x - o.tcx, s.y - o.tcy) > 50 && hyp(s.x - o.tcx, s.y - o.tcy) < 130 && (!this.boxes || e.sec == null || this.secAt(s.x, s.y) === e.sec));
      const s = spots.length ? pick(spots) : null;
      if (!s) { e.lastMv = 'step'; e.shootCd = 0.2; return; }
      this.warn(2, s.x, s.y - e.h / 2, 26, 0, 0.6);
      this.fx.push(['kn', 3, o.ecx | 0, (e.y + e.h) | 0]);
      e.tw = 0.6; e.twGo = () => {
        e.x = s.x - e.w / 2; e.y = s.y - e.h; e.vx = e.vy = 0;
        this.fx.push(['kn', 1, s.x | 0, s.y | 0]);
        const n = o.ph === 1 ? 10 : o.ph === 2 ? 12 : 16;
        for (let k = 0; k < n; k++) this.shoot(null, s.x, s.y - e.h / 2, k / n * Math.PI * 2, 95, e.dmg * 0.6, { life: 3, kind: BK.ORB, team: 'e' });
      };
    },
    // Reaping Sweep: get too close and he swings the staff in a wide arc around him (jump it, or back off)
    sweep(e, o) {
      e.shootCd = 1.5 * o.rage;
      const fx = o.ecx, fy = e.y + e.h, R = 64;
      this.warn(1, fx, fy, R, 0, 0.55);
      this.fx.push(['kn', 5, fx | 0, fy | 0]);
      e.tw = 0.55; e.twGo = () => {
        const cx = e.x + e.w / 2;
        this.fx.push(['ksw', cx | 0, (e.y + e.h / 2) | 0, R]);
        for (const p of this.heroes()) if (Math.abs(p.x + p.w / 2 - cx) < R && p.y + p.h > fy - 30 && p.y < fy + 4) this.knHit(p, e.dmg * 1.4);
      };
    },
    // Brimstone Rain: burning rocks fall from the vault onto the red rings (one on every hero, more at random)
    rain(e, o) {
      e.shootCd = 3.4 * o.rage;
      const B = this.boxes ? this.boxes[e.sec ?? this.boxes.length - 1] : null, pts = [];
      for (const p of this.heroes()) pts.push([p.x + p.w / 2, p.y + p.h]);
      const spots = this.map.spots.filter((s) => !B || (s.x > B.x0 && s.x < B.x1 && s.y > B.y0 && s.y <= B.y1 + 2));
      for (let i = 0; i < (o.ph === 3 ? 12 : 8) && spots.length; i++) { const s = pick(spots); pts.push([s.x + rand(-6, 6), s.y]); }
      this.fx.push(['kn', 5, o.ecx | 0, (e.y + e.h) | 0]);
      this.knightSay('rain', o.ecx, e.y - 6, e.id);
      pts.forEach(([x, y], i) => {
        const wait = 1.2 + i * 0.12, R = 26;
        this.warn(2, x, y - 6, R, 0, wait); this.fx.push(['km', x | 0, y | 0, Math.round(wait * 100)]);
        this.knLater(wait, () => {
          this.fx.push(['boom', x | 0, (y - 6) | 0, R, 3]);
          for (const p of this.heroes()) if (hyp(p.x + p.w / 2 - x, p.y + p.h / 2 - (y - 6)) < R + 6) this.knHit(p, e.dmg * 1.0);
        });
      });
      e.tw = 0.5; e.twGo = null;
    },
    // Chains of the Damned: a chain lashes out along each red line; caught, you are held fast for a moment
    // while a pillar of fire rises under you
    chains(e, o) {
      e.shootCd = 3.2 * o.rage;
      const sx = o.sx, sy = o.sy, lines = [];
      for (const p of this.heroes()) {
        const px = p.x + p.w / 2, py = p.y + p.h / 2, d = hyp(px - sx, py - sy);
        if (d > 420) continue;
        const a = Math.atan2(py - sy, px - sx); lines.push([a, d + 30]);
        this.warn(0, sx, sy, a, d + 30, 0.8);
      }
      if (!lines.length) { e.shootCd = 0.2; return; }
      this.fx.push(['kn', 5, o.ecx | 0, (e.y + e.h) | 0]);
      e.tw = 0.8; e.twGo = () => {
        const caught = [];
        for (const [a, len] of lines) {
          const ux = Math.cos(a), uy = Math.sin(a);
          this.fx.push(['kch', sx | 0, sy | 0, (sx + ux * len) | 0, (sy + uy * len) | 0]);
          for (const p of this.heroes()) {
            const px = p.x + p.w / 2 - sx, py = p.y + p.h / 2 - sy, along = px * ux + py * uy, off = Math.abs(px * uy - py * ux);
            if (along > 0 && along < len && off < 12 && !caught.includes(p)) caught.push(p);
          }
        }
        for (const p of caught) {
          this.knHit(p, e.dmg * 0.5);
          this.room.sendTo(p.id, { t: 'kroot', d: 1.1 });
          this.fx.push(['kch', sx | 0, sy | 0, (p.x + p.w / 2) | 0, (p.y + p.h / 2) | 0, 1]);
        }
        if (caught.length) this.firePillars(caught.map((p) => p.x + p.w / 2), 0.8, e.dmg * 1.1);
      };
    },
    // Hellwave: he slams the staff down and a wall of fire rolls out along the floor both ways (jump it, or stand on a ledge)
    wave(e, o) {
      e.shootCd = 3.6 * o.rage;
      const fx = o.ecx, fy = e.y + e.h;
      if (!e.onGround) { e.shootCd = 0.2; return; }
      this.warn(1, fx, fy, 40, 0, 0.7);
      this.fx.push(['kn', 5, fx | 0, fy | 0]);
      this.knightSay('wave', fx, e.y - 6, e.id);
      const go = () => {
        const x = e.x + e.w / 2, y = e.y + e.h;
        this.fx.push(['ring', x | 0, (y - 6) | 0, 50, 3]);
        for (const d of [-1, 1]) { (this.knW = this.knW || []).push({ x: x + d * 10, y, d, sp: 175, hit: new Set(), dmg: e.dmg * 1.2 }); this.fx.push(['kw', (x + d * 10) | 0, y | 0, d, 175]); }
      };
      e.tw = 0.7; e.twGo = () => { go(); if (e.enraged) this.knLater(1.1, () => { if (!e.dead) go(); }); };
    },
    // Abyssal Orb: a slow orb of the void that hunts the nearest hero; it bursts on whatever it touches
    orb(e, o) {
      e.shootCd = 2.6 * o.rage;
      const n = this.players.size > 2 ? 2 : 1;
      this.warn(2, o.sx, o.sy, 18, 0, 0.8);
      this.fx.push(['kn', 5, o.ecx | 0, (e.y + e.h) | 0]);
      e.tw = 0.8; e.twGo = () => {
        for (let i = 0; i < n; i++) {
          const a = Math.atan2(o.tcy - o.sy, o.tcx - o.sx) + (i ? 0.8 : 0);
          this.shoot(null, e.x + e.w / 2 + e.face * 12, e.y + 8, a, 55, e.dmg * 1.6, { life: 7, kind: BK.ABYSS, team: 'e' });
          const b = this.bullets[this.bullets.length - 1]; if (b) b.hunt = true;
        }
      };
    },
    // the Eclipse: the braziers gutter and the dark closes in for 8 seconds; he steps out of it more often
    eclipse(e, o) {
      e.eclT = 26; e.shootCd = 1.4; e.eclEnd = this.time + 8;
      this.fx.push(['ke', 8], ['kn', 4, o.ecx | 0, (e.y + e.h) | 0]);
      this.knightSay('eclipse', o.ecx, e.y - 6, e.id);
      e.tw = 1; e.twGo = null;
    },
  };
  // the eclipse speeds up his shadow steps
  const baseAttack = G.knightAttack;
  G.knightAttack = function (e, ...a) {
    const ecl = e.eclEnd && this.time < e.eclEnd;
    baseAttack.call(this, e, ...a);
    if (ecl && e.shootCd > 1.2 && e.lastMv !== 'eclipse') e.shootCd = 1.2;
  };

  // his delayed actions (falling rocks, second waves) and the Hellwaves rolling along the floor
  G.knightWorld = function () {
    if (this.knQ && this.knQ.length) {
      const due = []; for (const q of this.knQ) { q.t -= DT; if (q.t <= 0) due.push(q); }
      if (due.length) { this.knQ = this.knQ.filter((q) => q.t > 0); for (const q of due) q.go(); }
    }
    if (this.knW && this.knW.length) {
      for (const w of this.knW) {
        w.x += w.d * w.sp * DT;
        if (S.pointSolid(this.map, w.x + w.d * 6, w.y - 6) || !S.pointSolid(this.map, w.x, w.y + 2)) { w.dead = true; continue; }
        for (const p of this.heroes()) {
          if (w.hit.has(p.id)) continue;
          if (Math.abs(p.x + p.w / 2 - w.x) < 8 && p.y + p.h > w.y - 20 && p.y < w.y) { w.hit.add(p.id); this.knHit(p, w.dmg); }
        }
      }
      this.knW = this.knW.filter((w) => !w.dead);
    }
  };

  // remember the last boss slain (for taunts), and give the Knight his parting words
  const baseKill = G.kill;
  G.kill = function (e, p) {
    if (!e.dead && EDEF[e.type] && EDEF[e.type].boss) {
      this.lastBossName = EDEF[e.type].name; this.lastBossStage = this.stage;
      if (e.type === 'knight') {
        this.knightSay('dead', e.x + e.w / 2, e.y - 6, 0, null, 'dead');
        this.fx.push(['kn', 6, (e.x + e.w / 2) | 0, (e.y + e.h) | 0]);
        this.knBeaten = (this.knBeaten || 0) + 1; this.knSeen = 0;
        this.knQ = []; this.knW = []; this.fx.push(['ke', 0]);
        if (this.kind === 'throne') for (const m of this.enemies) if (m !== e && !m.dead) { m.dead = true; this.fx.push(['ring', (m.x + m.w / 2) | 0, (m.y + m.h / 2) | 0, 14, 3]); } // his guard crumbles with him
      }
    }
    return baseKill.call(this, e, p);
  };
}

module.exports = { install, NAME };
