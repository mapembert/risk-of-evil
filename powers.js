'use strict';
// Round-two powers, mixed into the Game class: hero ultimates (charged by kills), mastery alternate abilities,
// drones, reviving fallen friends, shrines, the Second Descent's stacking curses, end-of-run awards and
// the hooks that feed player profiles (run history, achievements, Hall of Fame).
const S = require('./public/shared.js');
const P = require('./profiles.js');
const { TILE, DT } = S;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const hyp = Math.hypot;
const REVIVE_TIME = 3, REVIVE_R = 22;

function install(Game, ctx) {
  const { BK, EDEF } = ctx;
  const G = Game.prototype;
  const ecx = (e) => e.x + e.w / 2, ecy = (e) => e.y + e.h / 2;
  const near = (g, x, y, r) => g.enemies.filter((e) => !e.dead && hyp(ecx(e) - x, ecy(e) - y) < r).sort((a, b) => hyp(ecx(a) - x, ecy(a) - y) - hyp(ecx(b) - x, ecy(b) - y));

  // ---------- Second Descent: curses stack each time the biomes loop ----------
  G.curseN = function (id) { let n = 0; for (const c of this.curses || []) if (c === id) n++; return n; };
  G.curseMul = function (id, k) { return k ** this.curseN(id); };
  G.descentStage = function () {
    this.curses = this.curses || [];
    const want = S.descentOf(this.stage) - 1; // one curse per loop past the first
    let added = null;
    while (this.curses.length < want) {
      const fresh = S.CURSES.filter((c) => !this.curses.includes(c.id) && c.id !== 'greed');
      const c = fresh.length ? pick(fresh) : pick(S.CURSES.filter((q) => q.id !== 'greed'));
      this.curses.push(c.id); added = c;
      if (this.curses.length % 2 === 0) this.curses.push('greed'); // every other loop the pit pays a little more
    }
    if (added) {
      this.fx.push(['descent', S.descentOf(this.stage), added.id]);
      this.msg(`DESCENT ${S.descentOf(this.stage)}: the pit grows crueler - ${added.name} (${added.desc})`);
    }
  };

  // ---------- profiles ----------
  G.profOf = function (p) { return p && p.prof ? p.prof : null; };
  G.profSync = function (p, force) {
    const pr = this.profOf(p); if (!pr) return;
    const r = P.sync(pr, p, this.stage, this.time - (p.joinT || 0));
    if (r.fresh.length || force) this.room.sendTo(p.id, { t: 'prof', p: P.view(pr), fresh: r.fresh });
  };
  G.runOf = function (p, left) {
    const curve = (p.curve || []).concat([Math.round(p.dmg - (p.dmgAt || 0))]);
    return {
      at: Date.now(), mode: this.modeIdx, cls: p.cls, stage: this.stage, kills: p.kills | 0, dmg: Math.round(p.dmg), taken: Math.round(p.taken || 0),
      gold: p.goldTotal | 0, items: Object.values(p.items).reduce((a, b) => a + b, 0), time: Math.round(this.time), t6: p.t6 || 0,
      st0: p.st0 || 1, curve, party: this.players.size, score: this.scoreOf(p), aw: p.aw || [], left: left ? 1 : 0, revs: p.revs | 0, deaths: p.deaths | 0,
    };
  };
  G.scoreOf = function (p) { return Math.round(p.kills * 25 + p.dmg / 5 + p.stages * 400 + p.goldTotal); };
  G.recordRun = function (p, left) {
    const pr = this.profOf(p); if (!pr || p.recorded) return;
    if (this.time - (p.joinT || 0) < 15) return; // too short to count
    p.recorded = true;
    P.sync(pr, p, this.stage, this.time - (p.joinT || 0));
    const fresh = P.recordRun(pr, this.runOf(p, left));
    this.room.sendTo(p.id, { t: 'prof', p: P.view(pr), fresh });
  };
  G.onLore = function (id, m) {
    const p = this.players.get(id), T = this.tablet, i = m.i | 0;
    if (!p || !T || T.i !== i || !this.profOf(p)) return;
    if (T.sec >= 0 && this.hz && this.hz[T.sec] && !this.hz[T.sec].st) return;
    if (hyp(p.x + p.w / 2 - T.x, p.y + p.h - T.y) > 70) return;
    const fresh = P.addLore(p.prof, i);
    if (fresh) this.room.sendTo(p.id, { t: 'prof', p: P.view(p.prof), fresh });
  };
  // per-stage bookkeeping for run history (damage per stage) and mastery XP
  G.stageBook = function () {
    for (const p of this.players.values()) {
      if (this.stage > 1 && (p.st0 || 1) < this.stage) {
        (p.curve = p.curve || []).push(Math.round(p.dmg - (p.dmgAt || 0)));
        p.dmgAt = p.dmg;
        if (!p.dead) this.addXp(p, 25);
      }
      if (this.stage === 6 && !p.t6 && (p.st0 || 1) === 1) p.t6 = Math.round(this.time);
      this.profSync(p);
      // checkpoint the Hall of Fame as each stage is reached, so a server restart mid-run loses nothing
      const pr = this.profOf(p);
      if (pr && this.stage > 1 && this.time - (p.joinT || 0) >= 15) P.checkpoint(pr, this.runOf(p, false));
    }
  };
  G.addXp = function (p, n) { (p.xpBy = p.xpBy || {})[p.cls] = (p.xpBy[p.cls] || 0) + n; };

  // ---------- ultimates ----------
  G.ultCharge = function (p, e) { p.ultC = Math.min(S.ULT_N, (p.ultC || 0) + (EDEF[e.type].boss ? 10 : e.horde ? 0.5 : 1)); };
  G.onUlt = function (id) {
    const p = this.players.get(id);
    if (!p || p.dead || (p.ultC || 0) < S.ULT_N) return;
    p.ultC = 0;
    const st = this.stats(p), dm = st.dmgMul * st.altPow, cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    const U = S.ULTS[p.cls];
    if (p.invis > 0) p.invis = 0;
    this.fx.push(['ult', p.id, p.cls, cx | 0, cy | 0]);
    this.msg(`${p.name} unleashes ${U.name}!`);
    p.iframe = Math.max(p.iframe, 0.6);
    switch (p.cls) {
      case 'brute':
        for (const e of near(this, cx, cy, 260)) {
          this.hurt(e, 150 * dm, p, st, { noKb: true });
          if (!e.dead && !EDEF[e.type].boss && EDEF[e.type].move !== 'ghost') { e.vy = -320; e.vx = Math.sign(ecx(e) - cx) * 80; e.kbT = 0.4; }
        }
        break;
      case 'stalker': case 'gunner': p.ultT = U.time; p.ultK = p.cls; p.invDirty = true; break;
      case 'wisp': this.explode(cx, cy, 150, 180 * dm, p, st, 2); for (const e of near(this, cx, cy, 150)) { e.burn = 4; e.burnDps = Math.max(e.burnDps, 14 * st.dmgMul); e.burnBy = p.id; } break;
      case 'ninja': {
        const list = near(this, cx, cy, 260).filter((e) => S.los(this.map, cx, cy, ecx(e), ecy(e))).slice(0, 12);
        list.forEach((e) => { this.fx.push(['line', cx | 0, cy | 0, ecx(e) | 0, ecy(e) | 0, 1]); this.hurt(e, 90 * dm, p, st); });
        p.iframe = 1.2;
        break;
      }
      case 'tinker':
        for (const dx of [-36, 0, 36]) {
          let x = cx + dx; if (S.rectHits(this.map, x - 4.5, p.y + p.h - 8, 9, 8)) x = cx;
          this.allies.push({ id: this.id(), owner: p.id, turret: true, siege: true, x: x - 4.5, y: p.y + p.h - 8, w: 9, h: 8, vx: 0, vy: 0, life: 20, hp: 300, cd: 0.2, face: Math.cos(p.aim) >= 0 ? 1 : -1 });
        }
        break;
      case 'hexer':
        for (const e of near(this, cx, cy, 320)) { e.curse = 10; e.burn = 6; e.burnDps = Math.max(e.burnDps, 12 * st.dmgMul); e.burnBy = p.id; this.hurt(e, 60 * dm, p, st); }
        this.fx.push(['ring', cx | 0, cy | 0, 320, 4]);
        break;
      case 'archer':
        for (const e of near(this, cx, cy, 340).slice(0, 6)) {
          const tx = ecx(e), ty = ecy(e);
          for (let k = 0; k < 12; k++) {
            const x0 = tx + rand(-26, 26); let y0 = ty;
            for (let h = 0; h < 110 && !S.pointSolid(this.map, x0, y0 - 4); h += 4) y0 -= 4;
            this.shoot(p, x0, y0 - rand(0, 6), Math.PI / 2 + rand(-0.1, 0.1), rand(240, 340), 20 * dm, { life: 0.9, kind: BK.ARROW, pierce: true });
          }
          this.fx.push(['rain', tx | 0, ty | 0]);
        }
        break;
      case 'lumberjack':
        for (let k = 0; k < 12; k++) this.shoot(p, cx, cy, (k / 12) * Math.PI * 2, 300, 55 * dm, { life: 0.9, kind: BK.AXE, pierce: true, kb: 220 });
        break;
    }
  };

  // ---------- mastery: the alternate ability ----------
  G.alt2On = function (p) { const pr = this.profOf(p); return !!(pr && pr.mast[p.cls] && (pr.xp[p.cls] || 0) >= S.MAST_XP); };
  G.alt2 = function (p, st, dm, cx, cy) {
    const dir = Math.cos(p.aim) >= 0 ? 1 : -1;
    this.fx.push(['alt2', p.id, p.cls, cx | 0, cy | 0, dir]);
    switch (p.cls) {
      case 'brute': p.pounce = 0.35; p.pounceHit = new Set(); p.pounceDmg = 38 * st.altPow; p.rush = dir; break;
      case 'stalker':
        p.shred = 3; p.shredT = 0; break;
      case 'wisp': for (let k = 0; k < 10; k++) this.shoot(p, cx, cy, (k / 10) * Math.PI * 2, 230, 22 * dm, { life: 0.9, kind: BK.EMBER, burn: true }); break;
      case 'gunner': for (const o of [-0.15, 0, 0.15]) this.shoot(p, cx, cy, (dir > 0 ? 0 : Math.PI) + o, 260, 0, { life: 1.2, kind: BK.ROCKET, boom: [38, 45 * dm] }); break;
      case 'ninja':
        p.invis = 3;
        for (const e of near(this, cx, cy, 110)) { e.atkCd = Math.max(e.atkCd, 2.5); e.wind = 0; e.dash = 0; e.aggro = false; this.hurt(e, 15 * dm, p, st, { noKb: true }); }
        this.fx.push(['ring', cx | 0, cy | 0, 110, 2]);
        break;
      case 'tinker':
        for (const o of [-0.35, -0.75, -1.15]) this.shoot(p, cx, cy, dir > 0 ? o : Math.PI - o, 190, 0, { life: 2.2, kind: BK.GRENADE, grav: 0.8, bounce: true, mine: true, boom: [40, 55 * dm] });
        break;
      case 'hexer': {
        const list = near(this, cx, cy, 120);
        for (const e of list) { this.hurt(e, 26 * dm, p, st, { noKb: true }); this.fx.push(['line', ecx(e) | 0, ecy(e) | 0, cx | 0, cy | 0, 2]); }
        if (list.length) { p.hp = Math.min(st.maxhp, p.hp + Math.min(8, list.length) * 0.04 * st.maxhp * st.healMul); this.fx.push(['heal', p.id]); }
        this.fx.push(['ring', cx | 0, cy | 0, 120, 4]);
        break;
      }
      case 'archer': this.shoot(p, cx, cy, p.aim, 620, 130 * dm, { life: 0.9, kind: BK.GOLD_ARROW, arrow: true, pierce: true, kb: 120 }); break;
      case 'lumberjack':
        for (const e of near(this, cx, cy, 60)) this.hurt(e, 48 * dm, p, st, { kb: 300, dir: Math.sign(ecx(e) - cx) || dir, kbMul: 1.4 });
        this.fx.push(['ring', cx | 0, cy | 0, 60, 0]);
        break;
    }
  };
  // things the alternate abilities keep doing over a few ticks
  G.alt2Step = function (p, st) {
    if (p.shred > 0 && (p.shredT -= DT) <= 0) {
      p.shred--; p.shredT = 0.18;
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
      for (const e of near(this, cx, cy, 46)) this.hurt(e, 20 * st.dmgMul * st.altPow, p, st, { noKb: true });
      this.fx.push(['ring', cx | 0, cy | 0, 46, 2]);
    }
    if (p.rush && p.pounce <= 0) p.rush = 0;
    if (p.rush) for (const e of this.enemies) if (!e.dead && !EDEF[e.type].boss && p.pounceHit && p.pounceHit.has(e) && !e.rushed) { e.rushed = true; e.vx = p.rush * 260; e.vy = -180; e.kbT = 0.35; }
  };

  // ---------- drones ----------
  G.droneStep = function (p, st) {
    const E = p.eq && S.EQUIP[p.eq];
    if (!E || !E.drone) { p.dr = null; return; }
    const face = Math.cos(p.aim) >= 0 ? 1 : -1;
    let tx = p.x + p.w / 2 - face * 12, ty = p.y - 8, prey = null;
    const d = p.dr || (p.dr = { x: tx, y: ty, cd: 1, k: E.drone });
    if (d.k !== E.drone) { d.k = E.drone; d.cd = 1; }
    if (E.drone === 3) { // the magpie flies out to hunt anything within ~10 tiles of its owner
      prey = near(this, p.x + p.w / 2, p.y + p.h / 2, S.MAGPIE_R)[0] || null;
      if (prey) { tx = ecx(prey); ty = ecy(prey) - 6; }
    }
    const sp = prey ? 7 : 6;
    d.x += (tx - d.x) * Math.min(1, DT * sp); d.y += (ty - d.y) * Math.min(1, DT * sp);
    if (p.drT > 0) p.drT -= DT;
    d.cd -= DT;
    if (d.cd > 0) return;
    if (E.drone === 1) { // Mender Wisp: a little healing every second for you and friends close by
      d.cd = 1;
      for (const q of this.players.values()) {
        if (q.dead || (q !== p && hyp(q.x - p.x, q.y - p.y) > 90)) continue;
        const s2 = q === p ? st : this.stats(q);
        q.hp = Math.min(s2.maxhp, q.hp + s2.maxhp * (q === p ? 0.015 : 0.01) * s2.healMul);
      }
    } else if (E.drone === 2) { // Gun Drone
      d.cd = p.drT > 0 ? 0.14 : 0.55;
      const t = near(this, d.x, d.y, 230).find((e) => S.los(this.map, d.x, d.y, ecx(e), ecy(e)));
      if (t) this.shoot(p, d.x, d.y, Math.atan2(ecy(t) - d.y, ecx(t) - d.x), 420, 11 * st.dmgMul, { life: 0.6, kind: BK.SMG, noProc: true });
      else d.cd = 0.2;
    } else if (E.drone === 3) { // Magpie: pecks whatever gets close
      d.cd = 0.8;
      const t = near(this, d.x, d.y, 36)[0];
      if (!t) d.cd = 0.1;
      if (t) { this.hurt(t, 8 * st.dmgMul, p, st, { noProc: true, noKb: true }); this.fx.push(['peck', p.id, ecx(t) | 0, ecy(t) | 0]); }
    }
  };
  G.droneUse = function (p, st, cx, cy) {
    const k = S.EQUIP[p.eq].drone;
    if (k === 1) {
      for (const q of this.players.values()) {
        if (q.dead || hyp(q.x - p.x, q.y - p.y) > 130) continue;
        const s2 = this.stats(q); q.hp = Math.min(s2.maxhp, q.hp + s2.maxhp * 0.3 * s2.healMul); this.fx.push(['heal', q.id]);
      }
      this.fx.push(['ring', cx | 0, cy | 0, 130, 1]);
    } else if (k === 2) { p.drT = 6; this.fx.push(['ring', cx | 0, cy | 0, 24, 0]); }
    else if (k === 3) { p.plunder = this.time + 10; this.fx.push(['ring', cx | 0, cy | 0, 30, 1]); }
  };
  G.goldMulOf = function (p) {
    let m = this.curseMul('greed', 1.5);
    if (p.eq && S.EQUIP[p.eq] && S.EQUIP[p.eq].drone === 3) m *= 1.3;
    if (p.plunder && this.time < p.plunder) m *= 2;
    return m;
  };

  // ---------- revive: stand on a fallen friend for 3s ----------
  G.reviveStep = function (p) {
    const fx = p.x + p.w / 2, fy = p.y + p.h;
    const helper = this.alive().find((q) => q !== p && hyp(q.x + q.w / 2 - fx, q.y + q.h - fy) < REVIVE_R);
    p.rev = helper ? (p.rev || 0) + DT : Math.max(0, (p.rev || 0) - DT * 0.5);
    if (!helper || p.rev < REVIVE_TIME) return false;
    p.rev = 0; p.dead = false; p.iframe = 2;
    p.hp = this.stats(p).maxhp * 0.5;
    helper.revs = (helper.revs | 0) + 1;
    this.placePlayer(p, fx, fy);
    this.fx.push(['revive', p.id, fx | 0, fy | 0, helper.id]);
    this.msg(`${helper.name} pulled ${p.name} back from the brink!`);
    return true;
  };

  // ---------- shrines ----------
  G.placeShrines = function () {
    this.shrines = [];
    if (this.kind !== 'grid') return;
    const m = this.map, B = m.boxes && m.boxes[m.boxes.length - 1];
    const keep = [{ x: this.spawn.x, y: this.spawn.y, d: 120 }, { x: this.exit.x, y: this.exit.y, d: 80 }, { x: this.gate.x, y: this.gate.y, d: 70 }]
      .concat(this.chests.map((c) => ({ x: c.x, y: c.y, d: 46 })))
      .concat((this.hz || []).filter((h) => h.k === 0).map((h) => ({ x: h.x, y: h.y, d: 40 })));
    if (this.tablet) keep.push({ x: this.tablet.x, y: this.tablet.y, d: 50 });
    const open = (s) => { const tx = Math.floor(s.x / TILE), ty = Math.floor(s.y / TILE) - 1; return m.tiles[ty * m.W + tx] !== 1 && m.tiles[(ty - 1) * m.W + tx] !== 1 && m.tiles[(ty - 2) * m.W + tx] !== 1; };
    const spots = m.spots.filter((s) => s.solid && open(s) && !(B && s.x >= B.x0 && s.x <= B.x1 && s.y >= B.y0 && s.y <= B.y1 + TILE)).sort(() => Math.random() - 0.5);
    const kinds = [0, 1, 2].sort(() => Math.random() - 0.5).slice(0, this.players.size >= 3 || this.stage >= 3 ? 2 : 1);
    for (const s of spots) {
      if (this.shrines.length >= kinds.length) break;
      if (!keep.every((k) => hyp(k.x - s.x, k.y - s.y) > k.d) || this.shrines.some((q) => hyp(q.x - s.x, q.y - s.y) < 200)) continue;
      this.shrines.push({ id: this.id(), x: s.x, y: s.y, kind: kinds[this.shrines.length], uses: 0, used: false, by: new Set() });
    }
  };
  G.gambleCost = function (sh) { return Math.round(30 * (1 + 0.5 * (this.stage - 1)) * (1 + 0.5 * sh.uses)); };
  G.shrineNear = function (cx, fy) {
    let best = null, bd = 26;
    for (const sh of this.shrines || []) { const d = hyp(sh.x - cx, sh.y - fy); if (d < bd) { bd = d; best = sh; } }
    return best;
  };
  G.useShrine = function (p, sh) {
    const say = (t, ok) => this.fx.push(['shrine', sh.id, sh.kind, ok ? 1 : 0, p.id, t]);
    if (sh.used) return say('The shrine is spent', false);
    if (sh.kind === 0) { // gamble
      const cost = this.gambleCost(sh);
      if (p.gold < cost) { this.fx.push(['nogold', p.id]); return; }
      p.gold -= cost; sh.uses++;
      if (Math.random() < 0.4) return say('The shrine laughs at you...', false);
      const relic = Math.random() < 0.08;
      const key = relic ? pick(S.RELIC_KEYS) : pick(S.ITEM_KEYS);
      this.pickups.push({ id: this.id(), type: 'i', key, x: sh.x, y: sh.y - 2, mk: 1, grp: 0 });
      if (sh.uses >= 3) sh.used = true;
      return say(relic ? 'JACKPOT! A relic!' : 'The shrine pays out', true);
    }
    if (sh.kind === 1) { // Wrath
      if (this.gate.state >= 2) return say('Too late: the Hellgate is already awake', false);
      sh.used = true; this.wrath = true;
      this.msg(`${p.name} angered the pit! The big bad will be enraged - and rich`);
      return say('The pit is angry. Double loot from the big bad!', true);
    }
    // Blood: once per player per shrine
    if (sh.by.has(p.id)) return say('The shrine has had its taste of you', false);
    const own = Object.keys(p.items).filter((k) => p.items[k] > 0 && !S.ITEMS[k].relic);
    if (!own.length) return say('You have nothing to reroll', false);
    const st = this.stats(p), cost = Math.round(st.maxhp * 0.2);
    if (p.hp <= cost + 1) { this.fx.push(['noblood', p.id]); return; }
    p.hp -= cost; sh.by.add(p.id);
    this.fx.push(['pd', (p.x + p.w / 2) | 0, p.y | 0, cost, p.id]);
    const from = pick(own), to = pick(S.ITEM_KEYS.filter((k) => k !== from));
    const before = this.synOf(p);
    if (--p.items[from] <= 0) delete p.items[from];
    p.items[to] = (p.items[to] || 0) + 1; p.invDirty = true;
    p.hp = Math.min(this.stats(p).maxhp, p.hp);
    this.checkSyn(p, before);
    return say(`${S.ITEMS[from].name} became ${S.ITEMS[to].name}`, true);
  };
  G.wrathBoss = function (e) {
    e.hp = e.maxhp = e.maxhp * 1.6; e.dmg *= 1.25; e.wrath = true;
    let b; do b = 1 << Math.floor(Math.random() * S.AFFIXES.length); while (b === 2); // never Splitting on a boss
    e.aff |= b; if (b & 1) e.sh = e.shMax = e.maxhp * 0.5;
  };
  G.wrathLoot = function (e) {
    const n = Math.max(1, this.players.size) * 2;
    for (let i = 0; i < n; i++) this.pickups.push({ id: this.id(), type: 'i', key: Math.random() < 0.15 ? pick(S.RELIC_KEYS) : pick(S.ITEM_KEYS), x: ecx(e) + (i - (n - 1) / 2) * 14, y: e.y + e.h - 2, mk: 1, grp: 0 });
    this.msg('The enraged big bad spills its treasure!');
  };

  // ---------- end-of-run awards ----------
  G.giveAwards = function () {
    const ps = [...this.players.values()];
    const top = (f, id, min = 1) => {
      let best = null, bv = min - 1e-9;
      for (const p of ps) { const v = f(p); if (v > bv) { bv = v; best = p; } }
      if (best) (best.aw = best.aw || []).push(id);
    };
    for (const p of ps) p.aw = [];
    top((p) => this.scoreOf(p), 'mvp', 0);
    top((p) => p.taken || 0, 'shield');
    top((p) => Object.values(p.items).reduce((a, b) => a + b, 0), 'rat');
    top((p) => p.kills, 'butcher');
    top((p) => p.goldTotal, 'cat');
    top((p) => p.revs | 0, 'angel');
    top((p) => p.bigHit || 0, 'heavy');
    top((p) => p.deaths | 0, 'ghost', 2);
  };
}
module.exports = { install, REVIVE_TIME };
