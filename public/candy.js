'use strict';
// ===================================================================================================
// Risk of Evil eye candy. All of it is client-only: it reads the same snapshots and fx events everyone gets,
// so it costs the server nothing and adds no network traffic. client.js calls in at a handful of hooks.
//   hit-stop · gibs & elite explosions · themed parallax + weather + fog · chest glow / sky beams / lid
//   rays · pickup fanfare · dynamic lighting · living scenery (grass, vines, chains, torches) · breakable
//   props · water/lava pools · casings, muzzle smoke, tracers, scorch marks · squash & stretch · boss
//   danger glow · respawn pillar · death shatter + ghost · speed lines, air-jump rings ·
//   screen cracks, red sky, gate vortex, exit runes · boss title card + rise from the ground ·
//   iris wipe · kill combo · damage-number pop · CRT filter
// ===================================================================================================
const CANDY = {
  light: localStorage.getItem('pe_light') !== '0',
  crt: localStorage.getItem('pe_crt') === '1',
};
let hitStop = 0, hitStopCd = 0, whiteFlash = 0, whiteFlashCol = '255,255,255';
let shards = [], scorches = [], rays = [], ghosts = [], hudPops = [], streaks = [], circles = [], vortex = [], flashes = [];
let lights = [], weather = [], fogRuns = [], decor = null, bgLayers = null;
let cracks = null, bossCard = null, iris = 0;
const combo = { n: 0, t: 0, pop: 0, endN: 0, endT: 0 };
const sqE = new Map();                  // enemy id -> squash amount (1 = just hit)
const born = new Map();                 // enemy id -> performance.now() when first seen (0 = was already there)
let bornReady = false;
const prevResp = new Map();             // player id -> respawn counter last snapshot (-1 alive)
let bodySq = 0;                         // squash for the body drawBody is about to draw (+ wide, - tall)
const rgbOf = (hex) => { const n = parseInt(hex.slice(1), 16); return `${n >> 16},${(n >> 8) & 255},${n & 255}`; };
const CHEST_RGB = ['255,230,128', '159,216,255', '159,224,128', '255,128,192', '192,128,255'];

function addHitStop(s, force) {
  if (!force && hitStopCd > 0) return;
  hitStop = Math.max(hitStop, s); hitStopCd = force ? 0.05 : 0.22;
}
function addFlash(x, y, r, col, t, a = 1) { flashes.push({ x, y, r, col, t, max: t, a }); }
function addLight(x, y, r, col, a = 1) { if (lights.length < 160) lights.push(x, y, r, col, a); }

// ---------------- level setup ----------------
function candyLevel() {
  shards = []; scorches = []; rays = []; ghosts = []; hudPops = []; streaks = []; circles = []; vortex = []; flashes = [];
  cracks = null; bossCard = null; combo.n = 0; combo.t = 0; combo.endT = 0;
  sqE.clear(); born.clear(); bornReady = false; prevResp.clear();
  iris = 1.1; SFX.play('whoosh');
  buildDecor(); buildWeather();
}

// ---------------- snapshot hook: respawns, monster births ----------------
function candySnap(s) {
  const now = performance.now();
  for (const e of s.e) if (!born.has(e[0])) born.set(e[0], bornReady ? now : 0);
  if (!bornReady) bornReady = true;
  if (born.size > 600) { const live = new Set(s.e.map((e) => e[0])); for (const id of born.keys()) if (!live.has(id)) born.delete(id); }
  for (const p of s.p) {
    const prev = prevResp.get(p[0]);
    if (prev !== undefined && prev >= 0 && p[7] < 0) respawnFx(p);
    prevResp.set(p[0], p[7]);
  }
}
function respawnFx(p) {
  const cls = S.CLASS_KEYS[p[4]], c = S.CLASSES[cls], col = rgbOf(c.color);
  const x = p[1] + c.w / 2, feet = p[2] + c.h;
  beams.push({ x, y: feet, t: 1.1, max: 1.1, col, w: 20 }, { x, y: feet, t: 0.7, max: 0.7, col: '255,255,255', w: 8 });
  circles.push({ x, y: feet, t: 1.4, max: 1.4, col, r: 16 });
  for (let i = 0; i < 26; i++) particles.push({ x: x + rnd(-10, 10), y: feet - rnd(0, 4), vx: rnd(-6, 6), vy: rnd(-120, -40), life: rnd(0.5, 1), max: 1, c: i % 3 ? c.color : '#ffffff', s: 1, g: 0 });
  addFlash(x, feet - 10, 90, col, 0.7);
  if (p[0] !== myId) SFX.play('revive', x, feet, 0.6);
}

// ---------------- fx hook (runs for every server effect event) ----------------
function candyFx(f) {
  switch (f[0]) {
    case 'd': {
      const [, x, y, , crit, owner, src, boss] = f;
      if (src === 1) break;
      if (lastInterp) { // squash whichever monster got hit
        let best = null, bd = 30;
        for (const e of lastInterp.enemies) { const d = Math.abs(e[2] - x) + Math.abs(e[3] - y); if (d < bd + 20) { const def = S.ENEMIES[S.ENEMY_KEYS[e[1]]]; const d2 = Math.hypot(e[2] + def.w / 2 - x, e[3] + def.h / 2 - y); if (d2 < bd + def.w / 2) { bd = d2; best = e; } } }
        if (best) sqE.set(best[0], crit ? 1.3 : 1);
      }
      addFlash(x, y + 4, crit ? 34 : 18, crit ? '255,230,120' : '255,200,160', 0.08);
      if (crit && owner === myId) addHitStop(boss ? 0.05 : 0.035);
      break;
    }
    case 'kill': {
      const [, x, y, ti, tier] = f;
      gibBurst(x, y, ti, tier || 0);
      const boss = isBoss(ti);
      if (boss || tier >= 2) {
        const col = boss ? rgbOf(ENEMY_COLORS[ti]) : S.TIERS[tier].rgb ? S.TIERS[tier].rgb.join(',') : rgbOf(S.TIERS[tier].color);
        const near = nearMe(x, y, 260);
        rings.push({ x, y, r: boss ? 160 : 60, t: boss ? 0.8 : 0.45, max: boss ? 0.8 : 0.45, c: '#ffffff' }, { x, y, r: boss ? 110 : 40, t: boss ? 0.6 : 0.35, max: boss ? 0.6 : 0.35, c: `rgb(${col})` });
        for (let i = 0; i < (boss ? 60 : 22); i++) { const a = Math.random() * Math.PI * 2, v = rnd(80, boss ? 320 : 200); particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.2, 0.5), max: 0.5, c: i % 2 ? '#ffffff' : `rgb(${col})`, s: 1, g: 0 }); }
        addFlash(x, y, boss ? 260 : 110, col, boss ? 1 : 0.45, 1.2);
        if (near) { whiteFlash = Math.max(whiteFlash, boss ? 0.6 : 0.2); whiteFlashCol = boss ? '255,240,220' : col; cam.shake = Math.max(cam.shake, boss ? 14 : 5); }
        if (boss) addHitStop(0.16, true); else if (near) addHitStop(0.06);
        SFX.play('shatter', x, y, boss ? 1 : 0.6);
      } else addFlash(x, y, 40, '255,170,120', 0.2);
      break;
    }
    case 'gold':
      if (f[4] === myId) {
        addHitStop(0.025);
        combo.n = combo.t > 0 ? combo.n + 1 : 1; combo.t = 2.6; combo.pop = 1;
        if ([10, 25, 50, 100, 200].includes(combo.n)) { SFX.play('combo'); combo.pop = 2; }
      }
      break;
    case 'pdie': deathShatter(f); break;
    case 'boom': {
      const col = ['255,170,60', '240,226,198', '255,230,128', '255,60,90'][f[4]] || '255,200,120';
      addFlash(f[1], f[2], f[3] * 3 + 30, col, 0.35, 1.2);
      for (let i = 0; i < 6; i++) scorches.push({ x: f[1] + rnd(-f[3], f[3]) * 0.6, y: f[2] + rnd(-f[3], f[3]) * 0.6, t: 9, max: 9, s: 2 });
      breakPropsNear(f[1], f[2], f[3] + 6);
      kickChains(f[1], f[2], f[3] + 20, 4);
      break;
    }
    case 'ring': addFlash(f[1], f[2], f[3] * 2, '255,220,140', 0.25, 0.6); breakPropsNear(f[1], f[2], f[3]); break;
    case 'slash': breakPropsNear(f[1], f[2], 12); kickChains(f[1], f[2], 14, 3); break;
    case 'spark': { // bullet hit a wall: sparks that bounce, a flash, a scorch mark
      const magic = f[3] >= 4 && f[3] <= 6;
      for (let i = 0; i < 4; i++) particles.push({ x: f[1], y: f[2], vx: rnd(-90, 90), vy: rnd(-110, 10), life: rnd(0.15, 0.4), max: 0.4, c: magic ? '#e090ff' : i % 2 ? '#ffffff' : '#ffc040', s: 1, g: 500 });
      scorches.push({ x: f[1] + rnd(-1, 1), y: f[2] + rnd(-1, 1), t: 7, max: 7, s: 1, hot: !magic });
      if (scorches.length > 260) scorches.splice(0, scorches.length - 260);
      addFlash(f[1], f[2], 22, magic ? '220,120,255' : '255,200,100', 0.08);
      kickChains(f[1], f[2], 8, 2);
      breakPropsNear(f[1], f[2], 5);
      break;
    }
    case 'sh': shotFx(f); break;
    case 'chest': {
      const c = level && level.chests.find((c) => c.id === f[1]);
      if (!c) break;
      const col = CHEST_RGB[c.kind];
      rays.push({ x: c.x, y: c.y - 7, col, t: c.kind === 3 ? 1.4 : 1, max: c.kind === 3 ? 1.4 : 1, n: c.kind === 3 ? 11 : 7, rot: Math.random() });
      rings.push({ x: c.x, y: c.y - 6, r: c.kind === 3 ? 50 : 30, t: 0.5, max: 0.5, c: `rgb(${col})` });
      for (let i = 0; i < (c.kind === 3 ? 26 : 12); i++) particles.push({ x: c.x + rnd(-5, 5), y: c.y - 8, vx: rnd(-40, 40), vy: rnd(-120, -40), life: rnd(0.6, 1.2), max: 1.2, c: i % 3 ? `rgb(${col})` : '#ffffff', s: 1, g: 90, kind: 5 });
      addFlash(c.x, c.y - 8, c.kind === 3 ? 140 : 80, col, 0.6, 1.2);
      break;
    }
    case 'pick': {
      const [, pid, type, key] = f;
      const def = pkDef(type, key); if (!def) break;
      const col = type === 'i' ? '255,240,200' : type === 'g' ? '140,210,255' : '150,255,140';
      const pc = playerCenter(pid);
      if (pc) {
        rings.push({ x: pc[0], y: pc[1] + 6, r: 26, t: 0.5, max: 0.5, c: `rgb(${col})` }, { x: pc[0], y: pc[1] + 6, r: 14, t: 0.35, max: 0.35, c: '#ffffff' });
        for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; particles.push({ x: pc[0] + Math.cos(a) * 10, y: pc[1] + 4 + Math.sin(a) * 4, vx: Math.cos(a + 1.5) * 30, vy: rnd(-90, -50), life: rnd(0.7, 1.2), max: 1.2, c: i % 3 ? `rgb(${col})` : '#ffffff', s: 1, g: 40, kind: 5 }); }
        addFlash(pc[0], pc[1], 70, col, 0.6);
      }
      hudPops.push({ pid, icon: def.icon, name: def.name, col: `rgb(${col})`, t: 0, max: 2.2, wx: pc ? pc[0] : 0, wy: pc ? pc[1] : 0 });
      break;
    }
    case 'gate':
      if (f[1] === 2) { makeCracks(); SFX.play('crack'); }
      break;
    case 'summon':
      if (f[3]) addFlash(f[1], f[2] - 10, 160, '255,60,30', 0.8, 1.2); else addFlash(f[1], f[2] - 6, 40, '255,60,60', 0.3);
      break;
  }
}

// ---------------- gibs: monsters burst into their own pixels, which bounce and settle ----------------
const gibCache = {};
function spritePixels(key, cvs) {
  if (gibCache[key]) return gibCache[key];
  let out = [];
  try {
    const w = cvs.width, h = cvs.height, d = cvs.getContext('2d').getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] > 128) out.push([x - w / 2, y - h / 2, `rgb(${d[i]},${d[i + 1]},${d[i + 2]})`]);
    }
  } catch (e) { out = []; }
  if (!out.length) out = [[0, 0, '#a02020'], [1, 0, '#601010'], [0, 1, '#c03030']];
  return (gibCache[key] = out);
}
function gibBurst(x, y, ti, tier) {
  const type = S.ENEMY_KEYS[ti], boss = isBoss(ti);
  let px;
  try { px = spritePixels(type + tier, boss ? SPR.get(type, 0).r : SPR.tier(type, 0, tier).r); } catch (e) { px = spritePixels('?', null); }
  spawnShards(px, x, y, boss ? 260 : 80, boss ? 1.5 : 1, boss ? 6 : 4);
}
function spawnShards(px, x, y, max, power, life) {
  const step = Math.max(1, Math.ceil(px.length / max));
  for (let i = Math.floor(Math.random() * step); i < px.length; i += step) {
    const [dx, dy, c] = px[i];
    const len = Math.hypot(dx, dy) || 1, sp = rnd(30, 130) * power;
    shards.push({ x: x + dx, y: y + dy, vx: dx / len * sp + rnd(-30, 30), vy: dy / len * sp * 0.6 - rnd(60, 160) * power, c, s: step > 2 && Math.random() < 0.4 ? 2 : 1, rest: false, life: rnd(life * 0.6, life) });
  }
  if (shards.length > 1100) shards.splice(0, shards.length - 1100);
}
// solid for debris: walls, plus the top lip of one-way platforms
function debrisSolid(x, y) {
  if (!level) return false;
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  const v = S.tileAt(level, tx, ty);
  return v === 1 || ((v === 3 || v === 4) && y - ty * TILE < 3);
}
function updateShards(g, dt) {
  for (const p of shards) {
    p.life -= dt;
    if (!p.rest) {
      p.vy += 480 * dt;
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (debrisSolid(nx, p.y)) p.vx *= -0.4; else p.x = nx;
      if (debrisSolid(p.x, ny)) {
        if (p.vy > 0 && p.vy < 70) { p.rest = true; p.y = Math.floor(ny / TILE) * TILE - p.s; }
        else { p.vy *= -0.38; p.vx *= 0.65; }
      } else p.y = ny;
    }
    g.globalAlpha = p.life < 1 ? Math.max(0, p.life) : 1;
    g.fillStyle = p.c; g.fillRect(p.x | 0, p.y | 0, p.s, p.s);
  }
  g.globalAlpha = 1;
  shards = shards.filter((p) => p.life > 0);
}
function deathShatter(f) {
  const [, x, y, ci] = f;
  const cls = S.CLASS_KEYS[ci]; if (!cls) return;
  let px;
  try { px = spritePixels('cls:' + cls, SPR.get(cls, 0).r); } catch (e) { px = spritePixels('?', null); }
  spawnShards(px, x, y, 200, 1.3, 5);
  ghosts.push({ x, y, cls, t: 0, max: 2.4 });
  addFlash(x, y, 90, rgbOf(S.CLASSES[cls].color), 0.6, 1.2);
  rings.push({ x, y, r: 34, t: 0.4, max: 0.4, c: S.CLASSES[cls].color });
  if (nearMe(x, y, 200)) addHitStop(0.08, true);
  SFX.play('shatter', x, y, 0.8);
}

// ---------------- guns: casings, muzzle flash + smoke ----------------
const CASINGS = { pump: 2, scatter: 2, rifle: 1, smg: 1, nailgun: 0, rail: 1, rocket: 0, storm: 0, flamer: 0 };
function shotFx(f) {
  const [, pid, gun, x, y] = f;
  let a = 0;
  if (pid === myId) a = aim;
  else if (lastInterp) { const p = lastInterp.players.find((p) => p[0] === pid); if (p) a = p[3] / 100; }
  const mx = x + Math.cos(a) * 8, my = y + 1 + Math.sin(a) * 8;
  const big = gun === 'pump' || gun === 'scatter' || gun === 'rocket' || gun === 'rail';
  if (gun !== 'claw' && gun !== 'hex' && gun !== 'shuriken' && gun !== 'bow' && gun !== 'axe') {
    addFlash(mx, my, big ? 60 : 36, gun === 'flamer' ? '255,140,40' : gun === 'storm' || gun === 'rail' ? '150,210,255' : '255,220,120', big ? 0.09 : 0.05);
    if (gun !== 'flamer' && gun !== 'ember') flashes.push({ x: mx, y: my, star: true, t: 0.05, max: 0.05, col: '255,240,190', r: big ? 4 : 3 });
  }
  const kind = CASINGS[gun];
  if (kind !== undefined && kind > 0) {
    const back = Math.cos(a) >= 0 ? -1 : 1;
    shards.push({ x, y: y - 1, vx: back * rnd(25, 60), vy: rnd(-130, -80), c: kind === 2 ? '#c8282a' : '#e0b040', s: 1, rest: false, life: rnd(2, 3.5), casing: true });
    if (kind === 2) shards.push({ x, y: y, vx: back * rnd(20, 40), vy: rnd(-110, -70), c: '#e0b040', s: 1, rest: false, life: 2.5 });
  }
  if (big || Math.random() < 0.35) for (let i = 0; i < (big ? 4 : 1); i++)
    particles.push({ x: mx + rnd(-1, 1), y: my + rnd(-1, 1), vx: Math.cos(a) * rnd(5, 25) + rnd(-5, 5), vy: rnd(-22, -8), life: rnd(0.5, 0.9), max: 0.9, c: 'rgba(170,160,160,0.55)', s: 2, g: -15 });
}

// ---------------- scorches, light rays, ghosts, streaks, circles, flashes ----------------
function drawCandyWorld(g, dt, t) {
  // scorch marks on walls/floors
  for (const s of scorches) {
    s.t -= dt;
    const k = s.t / s.max;
    g.fillStyle = `rgba(12,6,6,${0.55 * Math.min(1, k * 2)})`; g.fillRect(s.x | 0, s.y | 0, s.s + 1, s.s);
    if (s.hot && s.max - s.t < 0.5) { g.fillStyle = `rgba(255,${150 - (s.max - s.t) * 200 | 0},40,${1 - (s.max - s.t) * 2})`; g.fillRect(s.x | 0, s.y | 0, 1, 1); }
  }
  scorches = scorches.filter((s) => s.t > 0);
  updateShards(g, dt);
  // lid light rays from opened chests
  g.globalCompositeOperation = 'lighter';
  for (const r of rays) {
    r.t -= dt;
    const k = Math.max(0, r.t / r.max), grow = Math.min(1, (1 - k) * 4);
    for (let i = 0; i < r.n; i++) {
      const a = -Math.PI / 2 + (i - (r.n - 1) / 2) * 0.28 + Math.sin(t / 300 + i + r.rot * 9) * 0.05;
      const len = (40 + ((i * 37) % 23)) * grow, w = 0.07;
      g.fillStyle = `rgba(${r.col},${0.28 * k})`;
      g.beginPath(); g.moveTo(r.x, r.y);
      g.lineTo(r.x + Math.cos(a - w) * len, r.y + Math.sin(a - w) * len);
      g.lineTo(r.x + Math.cos(a + w) * len, r.y + Math.sin(a + w) * len);
      g.closePath(); g.fill();
    }
    addLight(r.x, r.y - 10, 70 * k + 20, r.col, k);
  }
  rays = rays.filter((r) => r.t > 0);
  // short-lived world flashes: muzzle stars drawn here, light-only flashes feed the light map
  for (const f of flashes) {
    f.t -= dt;
    const k = Math.max(0, f.t / f.max);
    if (f.star) { g.fillStyle = `rgba(${f.col},${k})`; g.fillRect(f.x - f.r | 0, f.y | 0, f.r * 2 + 1, 1); g.fillRect(f.x | 0, f.y - f.r + 1 | 0, 1, f.r * 2 - 1); g.fillStyle = `rgba(255,255,255,${k})`; g.fillRect((f.x | 0) - 1, (f.y | 0) - 1, 3, 3); }
    else addLight(f.x, f.y, f.r * (0.6 + 0.4 * k), f.col, f.a * k);
  }
  flashes = flashes.filter((f) => f.t > 0);
  // summoning circles (respawns)
  for (const c of circles) {
    c.t -= dt;
    const k = Math.max(0, c.t / c.max), r = c.r * Math.min(1, (1 - k) * 5);
    g.strokeStyle = `rgba(${c.col},${k})`; g.lineWidth = 1;
    g.beginPath(); g.ellipse(c.x, c.y, r, r * 0.3, 0, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.ellipse(c.x, c.y, r * 0.6, r * 0.18, 0, 0, Math.PI * 2); g.stroke();
    g.fillStyle = `rgba(255,255,255,${k})`;
    for (let i = 0; i < 6; i++) { const a = t / 300 + i * Math.PI / 3; g.fillRect(Math.round(c.x + Math.cos(a) * r * 0.8), Math.round(c.y + Math.sin(a) * r * 0.24), 1, 1); }
    addLight(c.x, c.y - 8, 60, c.col, k);
  }
  circles = circles.filter((c) => c.t > 0);
  g.globalCompositeOperation = 'source-over';
  // speed lines
  for (const s of streaks) {
    s.t -= dt;
    g.fillStyle = `rgba(${s.col},${Math.max(0, s.t / 0.25) * 0.6})`;
    g.fillRect(Math.round(s.x - (s.dir > 0 ? s.len : 0)), s.y | 0, s.len | 0, 1);
  }
  streaks = streaks.filter((s) => s.t > 0);
  // ghosts drifting up from a shattered player
  for (const gh of ghosts) {
    gh.t += dt;
    const k = gh.t / gh.max, s = SPR.get(gh.cls, 0);
    g.globalAlpha = 0.5 * (1 - k) * (0.7 + 0.3 * Math.sin(gh.t * 20));
    g.drawImage(s.w, Math.round(gh.x - s.width / 2 + Math.sin(gh.t * 4) * 3), Math.round(gh.y - s.height / 2 - gh.t * 26));
  }
  g.globalAlpha = 1;
  ghosts = ghosts.filter((gh) => gh.t < gh.max);
}

// ---------------- players: squash & stretch, landing dust, air-jump rings, speed lines ----------------
function candyJump(s, cx, feet, airJump) {
  s.sq = -0.9;
  if (airJump) { // a ring of dust/air where you kicked off
    circles.push({ x: cx, y: feet, t: 0.3, max: 0.3, col: '230,220,210', r: 9 });
    for (let i = 0; i < 6; i++) particles.push({ x: cx + rnd(-4, 4), y: feet, vx: rnd(-50, 50), vy: rnd(5, 30), life: 0.3, max: 0.3, c: '#d8d0c8', s: 1, g: 0 });
  }
}
function candyLand(s, cx, feet, vy) {
  s.sq = Math.min(1, vy / 260);
  for (let i = 0; i < 4 + Math.min(6, vy / 60); i++) particles.push({ x: cx + rnd(-3, 3), y: feet - 1, vx: (i % 2 ? 1 : -1) * rnd(15, 45), vy: rnd(-18, -4), life: rnd(0.2, 0.45), max: 0.45, c: i % 2 ? '#9a8a80' : '#c8b8a8', s: 1, g: 40 });
}
function candyPfx(s, pid, cls, x, y, fl, isMe, dt) {
  s.sq = (s.sq || 0) * Math.max(0, 1 - dt * 10);
  if (Math.abs(s.sq) < 0.02) s.sq = 0;
  if (s.px === undefined || dt <= 0) return;
  const c = S.CLASSES[cls];
  const vx = isMe ? (me.dash > 0 ? me.dvx || me.vx : me.vx) : (x - s.px) / dt;
  s.svx = (s.svx || 0) * 0.6 + vx * 0.4;
  const fast = Math.abs(s.svx) > c.speed * 1.45 || (fl & 128);
  if (fast && !(fl & 32)) {
    s.streakT = (s.streakT || 0) - dt;
    if (s.streakT <= 0) {
      s.streakT = 0.025;
      const dir = s.svx > 0 ? 1 : -1;
      streaks.push({ x: x + (dir > 0 ? 0 : c.w), y: y + rnd(1, c.h - 1), len: rnd(6, 16), dir, t: 0.25, col: rgbOf(c.color) });
    }
  }
}
function sqOf(pid) { const s = pfx[pid]; return s ? s.sq || 0 : 0; }

// ---------------- monsters: squash on hit, rising out of the ground when summoned ----------------
// called by drawEnemy around the body draw; returns true if it pushed a transform (caller restores)
function enemyXform(g, e, def, dx, dy, w, h) {
  const id = e[0];
  const k = sqE.get(id) || 0;
  const b = born.get(id);
  const age = b ? (performance.now() - b) / 1000 : 99;
  const riseDur = def.boss ? 1.5 : 0.45;
  if (!k && age >= riseDur) return false;
  g.save();
  if (age < riseDur) {
    const ground = Math.round(e[3] + def.h);
    const p = age / riseDur, ease = 1 - (1 - p) * (1 - p);
    g.beginPath(); g.rect(dx - 40, ground - 400, w + 80, 400); g.clip();
    g.translate(0, Math.round((1 - ease) * h));
    if (Math.random() < (def.boss ? 0.9 : 0.4)) particles.push({ x: e[2] + rnd(0, def.w), y: ground - 1, vx: rnd(-40, 40), vy: rnd(-90, -30), life: 0.5, max: 0.5, c: Math.random() < 0.5 ? '#6a5048' : level.theme.top, s: Math.random() < 0.3 ? 2 : 1, g: 300 });
    if (def.boss && Math.random() < 0.3) cam.shake = Math.max(cam.shake, 3);
  }
  if (k) {
    const m = def.boss ? 0.12 : 0.28, ax = dx + w / 2, ay = dy + h;
    g.translate(ax, ay); g.scale(1 + m * k, 1 - m * 0.8 * k); g.translate(-ax, -ay);
  }
  return true;
}

// ---------------- per-frame bookkeeping ----------------
function candyBegin(dt) {
  lights.length = 0;
  for (const [id, v] of sqE) { const n = v - dt * 7; if (n <= 0) sqE.delete(id); else sqE.set(id, n); }
  if (combo.t > 0) { combo.t -= dt; if (combo.t <= 0) { if (combo.n >= 5) { combo.endN = combo.n; combo.endT = 1.8; } combo.n = 0; } }
  if (combo.endT > 0) combo.endT -= dt;
  combo.pop = Math.max(0, combo.pop - dt * 6);
}

// ---------------- themed parallax backgrounds ----------------
function seeded(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = s * 16807 % 2147483647) / 2147483647; }
function mkLayer() { const c = document.createElement('canvas'); c.width = 640; c.height = 400; return [c, c.getContext('2d')]; }
function shade(hex, f) { const n = parseInt(hex.slice(1), 16); const ch = (v) => Math.max(0, Math.min(255, Math.round(v * f))); return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`; }
function buildBgLayers() {
  const th = level.theme, ti = S.themeIx(th), r = seeded(1234 + level.stage * 77 + ti * 991);
  const [far, f] = mkLayer(), [mid, m] = mkLayer(), [near, n] = mkLayer();
  const grad = f.createLinearGradient(0, 0, 0, 400);
  grad.addColorStop(0, th.bg); grad.addColorStop(1, th.bg2);
  f.fillStyle = grad; f.fillRect(0, 0, 640, 400);
  const glow = (g, x, y, rad, col, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, hexA(col, a)); gr.addColorStop(1, hexA(col, 0)); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
  const farC = th.far, midC = shade(th.far, 0.75), nearC = shade(th.bg, 0.6);
  const wrapRect = (g, x, y, w, h) => { g.fillRect(x, y, w, h); if (x + w > 640) g.fillRect(x - 640, y, w, h); };
  if (ti === 6) { // The Throne of Malgrath: a colossal black hall, impaled banners, a blood moon through a broken vault
    glow(f, 320, 70, 160, '#ff1020', 0.22); glow(f, 320, 430, 300, '#600008', 0.4);
    f.fillStyle = '#2a0408'; f.beginPath(); f.arc(320, 70, 26, 0, Math.PI * 2); f.fill();
    f.fillStyle = '#0a0002'; f.beginPath(); f.arc(330, 64, 22, 0, Math.PI * 2); f.fill();
    f.fillStyle = farC; // gothic buttresses with pointed windows
    for (let x = 0; x < 640; x += 80) {
      wrapRect(f, x, 60, 26, 340); for (let k = 0; k < 13; k++) { const ww = 26 - k * 2; wrapRect(f, x + (26 - ww) / 2 | 0, 60 - k * 3, ww, 3); }
      f.fillStyle = hexA('#ff2030', 0.18); wrapRect(f, x + 9, 120, 8, 40); wrapRect(f, x + 10, 116, 6, 4); f.fillStyle = farC;
    }
    for (let x = 0; x < 640; x += 2) { const h = 22 + Math.abs(Math.sin(x / 40)) * 30; f.fillRect(x, 0, 2, h); } // vault ribs
    m.fillStyle = midC; // impaled sinners on spikes, hanging cages
    for (let i = 0; i < 14; i++) { const x = r() * 640 | 0, h = 60 + r() * 140 | 0; wrapRect(m, x, 400 - h, 3, h); wrapRect(m, x - 1, 400 - h - 6, 5, 6); if (r() < 0.5) { wrapRect(m, x - 4, 400 - h + 6, 11, 4); wrapRect(m, x - 1, 400 - h + 10, 5, 10); } }
    for (let i = 0; i < 6; i++) { const x = r() * 640 | 0, len = 40 + r() * 110 | 0; wrapRect(m, x, 0, 1, len); for (let k = 0; k < 14; k += 3) { wrapRect(m, x - 6, len + k, 13, 1); } wrapRect(m, x - 6, len, 1, 14); wrapRect(m, x + 6, len, 1, 14); }
    for (let i = 0; i < 5; i++) { const x = r() * 640 | 0, y = 80 + r() * 60 | 0; m.fillStyle = '#3a0408'; wrapRect(m, x, y, 16, 60); for (let k = 0; k < 16; k += 4) wrapRect(m, x + k, y + 60, 2, 6 + (k % 8)); m.fillStyle = hexA('#ff2030', 0.25); wrapRect(m, x + 6, y + 20, 4, 8); m.fillStyle = midC; }
    n.fillStyle = nearC; // a ribcage floor of the fallen
    for (let x = 0; x < 640; x += 3) { const h = 8 + Math.abs(Math.sin(x / 17)) * 12 + r() * 4; n.fillRect(x, 400 - h, 3, h); }
    for (let i = 0; i < 12; i++) { const x = r() * 640 | 0, len = 30 + r() * 140 | 0; for (let y = 0; y < len; y += 4) wrapRect(n, x + (y % 8 ? 0 : -1), y, y % 8 ? 2 : 4, 3); }
  } else if (ti === 0) { // The Furnace: molten horizon, smokestacks, forge towers, hanging chains
    glow(f, 320, 420, 380, '#ff5a1f', 0.35);
    f.fillStyle = farC;
    for (let i = 0; i < 9; i++) { const x = r() * 640 | 0, w = 10 + r() * 14 | 0, h = 120 + r() * 160 | 0; wrapRect(f, x, 400 - h, w, h); wrapRect(f, x - 2, 400 - h, w + 4, 4); for (let k = 0; k < 6; k++) { f.fillStyle = hexA('#3a1a14', 0.25 - k * 0.035); f.beginPath(); f.arc(x + w / 2 + k * 9, 400 - h - 10 - k * 14, 6 + k * 4, 0, Math.PI * 2); f.fill(); f.fillStyle = farC; } }
    for (let i = 0; i < 7; i++) {
      const x = r() * 640 | 0, w = 30 + r() * 40 | 0, h = 80 + r() * 120 | 0;
      m.fillStyle = midC; wrapRect(m, x, 400 - h, w, h);
      for (let k = 0; k < w; k += 6) wrapRect(m, x + k, 400 - h - 4, 3, 4);
      m.fillStyle = hexA('#ff8a3a', 0.6);
      for (let k = 0; k < 6; k++) if (r() < 0.6) wrapRect(m, x + 4 + (r() * (w - 8) | 0), 400 - h + 10 + (r() * (h - 30) | 0), 2, 3);
    }
    n.fillStyle = nearC;
    for (let i = 0; i < 10; i++) { const x = r() * 640 | 0, len = 30 + r() * 120 | 0; for (let y = 0; y < len; y += 4) wrapRect(n, x + (y % 8 ? 0 : -1), y, y % 8 ? 2 : 4, 3); wrapRect(n, x - 3, len, 8, 6); }
    for (let x = 0; x < 640; x += 3) { const h = 12 + Math.sin(x / 23) * 6 + r() * 6; n.fillRect(x, 400 - h, 3, h); }
  } else if (ti === 1) { // Bone Library: endless shelves, a rose window, arches, chandeliers and book stacks
    glow(f, 470, 110, 90, th.glow, 0.18);
    f.fillStyle = hexA(th.glow, 0.25); f.beginPath(); f.arc(470, 110, 34, 0, Math.PI * 2); f.fill();
    f.fillStyle = farC; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; f.fillRect(470 + Math.cos(a) * 18 - 1, 110 + Math.sin(a) * 18 - 1, 3, 3); } f.fillRect(469, 76, 3, 68); f.fillRect(436, 109, 68, 3);
    for (let i = 0; i < 6; i++) {
      const x = i * 110 + (r() * 30 | 0), w = 70, top = 60 + r() * 60 | 0;
      f.fillStyle = farC; wrapRect(f, x, top, w, 400 - top);
      for (let y = top + 8; y < 400; y += 16) {
        f.fillStyle = shade(th.far, 0.6); wrapRect(f, x + 3, y, w - 6, 13);
        for (let k = x + 4; k < x + w - 5; k += 3) { f.fillStyle = hexA(['#6a3a2a', '#3a4a5a', '#5a5030', '#4a2a4a', '#2a4a3a'][r() * 5 | 0], 0.55); const bh = 8 + r() * 4 | 0; wrapRect(f, k, y + 13 - bh, 2, bh); }
      }
    }
    m.fillStyle = midC;
    for (let i = 0; i < 6; i++) { const x = i * 110 + 40; m.fillRect(x, 140, 14, 260); m.fillRect(x - 3, 140, 20, 6); m.beginPath(); m.arc(x + 62, 150, 55, Math.PI, 0); m.lineTo(x + 117, 150); m.arc(x + 62, 150, 48, 0, Math.PI, true); m.closePath(); m.fill(); }
    n.fillStyle = nearC;
    for (let i = 0; i < 4; i++) { const x = r() * 600 | 0, len = 20 + r() * 50 | 0; n.fillRect(x + 10, 0, 1, len); n.fillRect(x, len, 22, 3); for (let k = 0; k < 5; k++) n.fillRect(x + k * 5, len - 4, 2, 4); n.fillStyle = hexA(th.glow, 0.5); for (let k = 0; k < 5; k++) n.fillRect(x + k * 5, len - 6, 1, 2); n.fillStyle = nearC; }
    for (let x = 0; x < 640;) { const w = 14 + r() * 20 | 0, h = 6 + r() * 26 | 0; for (let y = 0; y < h; y += 4) n.fillRect(x + (r() * 4 | 0) - 2, 400 - y - 4, w, 3); x += w + (r() * 30 | 0); }
  } else if (ti === 2) { // Flooded Crypt: drowned arches, a shimmering waterline, tombstones, stalactites
    f.fillStyle = farC;
    for (let i = 0; i < 5; i++) { const x = i * 140 + (r() * 30 | 0); f.fillRect(x, 120, 18, 280); f.beginPath(); f.arc(x + 70, 140, 70, Math.PI, 0); f.lineTo(x + 140, 160); f.arc(x + 70, 160, 58, 0, Math.PI, true); f.closePath(); f.fill(); }
    f.fillStyle = hexA(th.glow, 0.08); f.fillRect(0, 300, 640, 100);
    for (let i = 0; i < 70; i++) { f.fillStyle = hexA(th.glow, 0.15 + r() * 0.2); f.fillRect(r() * 640 | 0, 300 + r() * 100 | 0, 3 + r() * 10 | 0, 1); }
    m.fillStyle = midC;
    for (let i = 0; i < 14; i++) { const x = r() * 640 | 0, w = 8 + r() * 8 | 0, h = 14 + r() * 26 | 0; const y = 330 - h; wrapRect(m, x, y + 3, w, h + 80); wrapRect(m, x + 1, y + 1, w - 2, 2); wrapRect(m, x + 2, y, w - 4, 1); if (r() < 0.4) { wrapRect(m, x + w / 2 - 1 | 0, y - 9, 2, 9); wrapRect(m, x + w / 2 - 4 | 0, y - 6, 8, 2); } }
    n.fillStyle = nearC;
    for (let x = 0; x < 640; x += 4) { const h = (Math.abs(Math.sin(x / 17)) * 30 + r() * 26) | 0; for (let k = 0; k < h; k += 2) n.fillRect(x + (k > h * 0.6 ? 1 : 0), k, Math.max(1, 4 - (k / h * 4 | 0)), 2); if (r() < 0.15) { n.fillStyle = hexA(th.glow, 0.5); n.fillRect(x + 1, h + 1, 1, 1); n.fillStyle = nearC; } }
    for (let x = 0; x < 640; x += 2) { const h = 6 + r() * 16 | 0; n.fillRect(x, 400 - h, 1, h); }
  } else if (ti === 3) { // Clockwork Pit: great gears (live ones turn in front), pipes and valves, hooks
    f.fillStyle = farC;
    for (let i = 0; i < 6; i++) drawGear(f, r() * 640, 80 + r() * 300, 30 + r() * 50, 10 + (r() * 6 | 0), r() * 3, farC, th.bg);
    m.fillStyle = midC;
    for (let i = 0; i < 6; i++) { const y = 120 + r() * 240 | 0; m.fillRect(0, y, 640, 6); m.fillStyle = shade(th.far, 0.95); m.fillRect(0, y, 640, 1); m.fillStyle = midC; for (let k = 0; k < 4; k++) { const x = r() * 640 | 0; m.fillRect(x - 2, y - 2, 6, 10); m.fillRect(x - 4, y - 5, 10, 3); } }
    for (let i = 0; i < 8; i++) { const x = r() * 640 | 0; m.fillRect(x, 0, 5, 400); m.fillRect(x - 1, 100 + r() * 200 | 0, 7, 4); }
    n.fillStyle = nearC;
    for (let i = 0; i < 8; i++) { const x = r() * 640 | 0, len = 20 + r() * 90 | 0; for (let y = 0; y < len; y += 4) n.fillRect(x + (y % 8 ? 0 : -1), y, y % 8 ? 2 : 4, 3); n.fillRect(x - 3, len, 2, 7); n.fillRect(x - 3, len + 6, 7, 2); n.fillRect(x + 3, len + 3, 2, 4); }
    for (let x = 0; x < 640; x += 60 + (r() * 40 | 0)) drawGear(n, x, 400, 18 + r() * 14, 8, 0, nearC, nearC);
  } else if (ti === 5) { // Frozen Throat: aurora curtains, ice spires, hanging icicles, frozen pillars
    for (let i = 0; i < 4; i++) { const y0 = 40 + r() * 90, col = ['#60ffd0', '#80c0ff', '#a080ff', '#60e0ff'][i]; for (let x = 0; x < 640; x += 2) { const y = y0 + Math.sin(x / 70 + i * 2) * 20 + Math.sin(x / 23 + i) * 6, h = 30 + Math.sin(x / 40 + i * 3) * 18; const gr = f.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, hexA(col, 0)); gr.addColorStop(0.3, hexA(col, 0.14)); gr.addColorStop(1, hexA(col, 0)); f.fillStyle = gr; f.fillRect(x, y, 2, h); } }
    for (let i = 0; i < 80; i++) { f.fillStyle = `rgba(230,250,255,${0.2 + r() * 0.5})`; f.fillRect(r() * 640 | 0, r() * 260 | 0, 1, 1); }
    f.fillStyle = farC;
    for (let i = 0; i < 10; i++) { const x = r() * 640 | 0, h = 90 + r() * 200 | 0, w = 14 + r() * 24 | 0; for (let k = 0; k < h; k += 2) { const ww = Math.max(1, w * (k / h)) | 0; wrapRect(f, x - ww / 2 | 0, 400 - h + k, ww, 2); } }
    m.fillStyle = midC;
    for (let x = 0; x < 640; x += 3) { const h = 10 + (r() * 50 | 0) * (r() < 0.3 ? 1 : 0.3); for (let k = 0; k < h; k += 2) m.fillRect(x + (k > h * 0.6 ? 1 : 0), k, Math.max(1, 3 - k / h * 3) | 0, 2); }
    for (let i = 0; i < 6; i++) { const x = r() * 640 | 0, h = 120 + r() * 150 | 0; wrapRect(m, x, 400 - h, 9, h); m.fillStyle = 'rgba(200,240,255,0.08)'; wrapRect(m, x + 1, 400 - h, 2, h); m.fillStyle = midC; }
    n.fillStyle = nearC;
    for (let i = 0; i < 9; i++) { const x = r() * 640 | 0, w = 20 + r() * 40 | 0, h = 20 + r() * 50 | 0; for (let k = 0; k < h; k += 2) { const ww = w * (1 - k / h) | 0; n.fillRect(x - ww / 2 | 0, 400 - k, ww, 2); } }
  } else { // Velvet Abyss: nebula and stars, floating islands, hanging drapes, thorny tendrils
    for (let i = 0; i < 6; i++) glow(f, r() * 640, r() * 300, 60 + r() * 90, ['#d060ff', '#ff40a0', '#6040ff'][i % 3], 0.12);
    for (let i = 0; i < 120; i++) { f.fillStyle = `rgba(255,230,255,${0.2 + r() * 0.6})`; f.fillRect(r() * 640 | 0, r() * 330 | 0, 1, 1); }
    f.fillStyle = farC;
    for (let i = 0; i < 7; i++) { const x = r() * 640 | 0, y = 80 + r() * 200 | 0, w = 20 + r() * 50 | 0; wrapRect(f, x, y, w, 5); for (let k = 0; k < w; k += 2) wrapRect(f, x + k, y + 5, 2, Math.max(1, (Math.sin(k / w * Math.PI) * 16 * (0.6 + r() * 0.4)) | 0)); }
    m.fillStyle = midC;
    for (let x = 0; x < 640; x += 2) { const h = 40 + Math.sin(x / 40) * 30 + Math.sin(x / 9) * 6; m.fillRect(x, 0, 2, h); }
    for (let i = 0; i < 6; i++) { const x = r() * 640 | 0, h = 100 + r() * 140 | 0; wrapRect(m, x, 400 - h, 6, h); wrapRect(m, x - 2, 400 - h, 10, 3); wrapRect(m, x + 2, 400 - h - 8, 2, 8); }
    n.fillStyle = nearC;
    for (let i = 0; i < 9; i++) { let x = r() * 640, y = 400; const h = 40 + r() * 90, ph = r() * 6; for (let k = 0; k < h; k += 2) { const w = Math.max(1, 5 - k / h * 5) | 0; n.fillRect(Math.round(x + Math.sin(k / 14 + ph) * 8), Math.round(y - k), w, 2); } }
  }
  bgLayers = [far, mid, near];
}
function drawGear(g, x, y, r, teeth, ang, col, hole) {
  g.fillStyle = col; g.beginPath();
  for (let i = 0; i < teeth * 2; i++) { const a = ang + i * Math.PI / teeth, rr = i % 2 ? r : r * 1.16; const a2 = a + Math.PI / teeth; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); g.lineTo(x + Math.cos(a2) * rr, y + Math.sin(a2) * rr); }
  g.closePath(); g.fill();
  g.fillStyle = hole; g.beginPath(); g.arc(x, y, r * 0.3, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 4; i++) { const a = ang + i * Math.PI / 2; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.14, 0, Math.PI * 2); g.fill(); }
}
function drawParallax(g, sx, sy, t, dt) {
  const th = level.theme, ti = S.themeIx(th);
  if (!bgLayers) buildBgLayers();
  g.fillStyle = th.bg2; g.fillRect(0, 0, VW, VH);
  const fac = [[0.08, 0.04], [0.2, 0.1], [0.38, 0.18]];
  const L = lastSnap, horde = L && L.gt && L.gt[0] === 2;
  for (let i = 0; i < 3; i++) {
    const bx = -Math.floor(sx * fac[i][0]) % 640, by = clamp(-Math.floor(sy * fac[i][1]), VH - 400, 0);
    for (let x = bx - (bx > 0 ? 640 : 0); x < VW; x += 640) g.drawImage(bgLayers[i], x, by);
    if (i === 0) {
      if (horde) { // the sky bleeds red while the horde rages
        const a = 0.28 + 0.08 * Math.sin(t / 200);
        g.fillStyle = `rgba(150,0,0,${a})`; g.fillRect(0, 0, VW, VH);
        if (Math.random() < 0.01) gateFlash = Math.max(gateFlash, 0.12);
      }
      if (ti === 3) { // turning gears in the middle distance
        const gx = -Math.floor(sx * 0.14) % 900;
        for (let k = 0; k < 3; k++) for (let o = gx; o < VW + 200; o += 900) drawGear(g, o + 120 + k * 300, by + 230 + k * 40, 40 - k * 8, 12 - k * 2, (k % 2 ? -1 : 1) * t / (2600 + k * 700), shade(th.far, 0.9), th.bg2);
      }
      drawWeather(g, sx, sy, t, dt, 0);
    }
  }
  drawWeather(g, sx, sy, t, dt, 1);
}

// ---------------- weather: per-theme particles living at parallax depths ----------------
function buildWeather() {
  const ti = S.themeIx(level.theme);
  const n = [70, 50, 90, 50, 70, 110, 120][ti] || 50;
  weather = Array.from({ length: n }, (_, i) => ({ x: Math.random() * 2000, y: Math.random() * 600, d: 0.15 + Math.random() * 0.75, o: Math.random() * 10, k: Math.random() }));
  bgLayers = null;
  fogRuns = [];
  const { W, H, tiles } = level;
  for (let y = 1; y < H; y++) { let x0 = -1; for (let x = 0; x <= W; x++) { const top = x < W && tiles[y * W + x] === 1 && tiles[(y - 1) * W + x] !== 1; if (top && x0 < 0) x0 = x; if (!top && x0 >= 0) { if (x - x0 >= 3) fogRuns.push({ x0: x0 * TILE, x1: x * TILE, y: y * TILE }); x0 = -1; } } }
}
function drawWeather(g, sx, sy, t, dt, front) {
  const ti = S.themeIx(level.theme), th = level.theme;
  const W = VW + 40, H = VH + 40;
  for (const p of weather) {
    if ((p.d > 0.55) !== !!front) continue;
    let x = ((p.x - sx * p.d) % W + W) % W - 20, y = ((p.y - sy * p.d) % H + H) % H - 20;
    switch (ti) {
      case 0: // embers rising + ash falling
        if (p.k < 0.6) { p.y -= (8 + p.d * 14) * dt; p.x += Math.sin(t / 700 + p.o) * 6 * dt; g.fillStyle = th.glow; g.globalAlpha = 0.35 + 0.35 * Math.sin(t / 200 + p.o); g.fillRect(x | 0, y | 0, 1, 1); }
        else { p.y += (6 + p.d * 10) * dt; p.x += (Math.sin(t / 900 + p.o) * 8 + 4) * dt; g.fillStyle = '#9a8a88'; g.globalAlpha = 0.25 + p.d * 0.3; g.fillRect(x | 0, y | 0, p.d > 0.6 ? 2 : 1, 1); }
        break;
      case 1: // dust motes in the lamplight
        p.y += Math.sin(t / 1300 + p.o) * 3 * dt; p.x += Math.cos(t / 1700 + p.o) * 3 * dt;
        g.fillStyle = th.glow; g.globalAlpha = (0.15 + 0.35 * Math.max(0, Math.sin(t / 500 + p.o * 3))) * p.d; g.fillRect(x | 0, y | 0, 1, 1);
        break;
      case 2: // rain
        p.y += (180 + p.d * 160) * dt; p.x += 30 * p.d * dt;
        g.fillStyle = '#9ad8e8'; g.globalAlpha = 0.12 + p.d * 0.25;
        g.fillRect(x | 0, y | 0, 1, p.d > 0.6 ? 4 : 2);
        break;
      case 3: // drifting brass dust and falling sparks
        if (p.k < 0.8) { p.y += (4 + p.d * 6) * dt; p.x += Math.sin(t / 900 + p.o) * 5 * dt; g.fillStyle = '#c8a050'; g.globalAlpha = 0.2 + p.d * 0.3; g.fillRect(x | 0, y | 0, 1, 1); }
        else { p.y += (60 + p.d * 60) * dt; g.fillStyle = '#ffe080'; g.globalAlpha = 0.5 + 0.5 * Math.sin(t / 40 + p.o); g.fillRect(x | 0, y | 0, 1, 1); }
        break;
      case 5: // snow, big flakes close by
        p.y += (12 + p.d * 26) * dt; p.x += (Math.sin(t / 1100 + p.o) * 10 - 4) * dt;
        g.fillStyle = '#eefaff'; g.globalAlpha = 0.25 + p.d * 0.5;
        g.fillRect(x | 0, y | 0, p.d > 0.7 ? 2 : 1, p.d > 0.7 ? 2 : 1);
        break;
      case 6: // ash raining from the vault, blood-red embers rising
        if (p.k < 0.55) { p.y += (10 + p.d * 14) * dt; p.x += Math.sin(t / 1000 + p.o) * 6 * dt; g.fillStyle = '#4a3a3a'; g.globalAlpha = 0.3 + p.d * 0.4; g.fillRect(x | 0, y | 0, p.d > 0.6 ? 2 : 1, 1); }
        else { p.y -= (12 + p.d * 18) * dt; p.x += Math.sin(t / 500 + p.o) * 10 * dt; g.fillStyle = '#ff1a2a'; g.globalAlpha = 0.3 + 0.5 * Math.max(0, Math.sin(t / 180 + p.o)); g.fillRect(x | 0, y | 0, 1, 1); }
        break;
      default: // glittering motes rising
        p.y -= (5 + p.d * 8) * dt; p.x += Math.sin(t / 800 + p.o) * 6 * dt;
        g.fillStyle = p.k < 0.5 ? '#e0a0ff' : '#ff80d0'; g.globalAlpha = Math.max(0, Math.sin(t / 300 + p.o * 4)) * (0.3 + p.d * 0.5);
        g.fillRect(x | 0, y | 0, 1, 1); if (p.d > 0.7 && Math.sin(t / 300 + p.o * 4) > 0.9) { g.fillRect((x | 0) - 1, y | 0, 3, 1); g.fillRect(x | 0, (y | 0) - 1, 1, 3); }
    }
  }
  g.globalAlpha = 1;
}
// low fog hugging the floors (thickest in the crypt)
function drawFog(g, sx, sy, t) {
  const ti = S.themeIx(level.theme);
  const a = [0.06, 0.08, 0.16, 0.05, 0.1, 0.12, 0.14][ti] || 0.06, col = ['#a07060', '#d8d0c0', '#80e0d0', '#c0a070', '#c080ff', '#d0f0ff', '#6a0a10'][ti];
  g.fillStyle = hexA(col, a);
  for (const r of fogRuns) {
    if (r.x1 < sx || r.x0 > sx + VW || r.y < sy - 10 || r.y > sy + VH + 20) continue;
    for (let x = Math.max(r.x0, sx - 4) & ~3; x < Math.min(r.x1, sx + VW + 4); x += 4) {
      const h = 3 + 2.5 * Math.sin(x / 19 + t / 900) + 2 * Math.sin(x / 7 - t / 600);
      g.fillRect(x, r.y - h, 4, h);
    }
  }
}

// ---------------- decor: grass, vines, chains, torches, breakable props, pools ----------------
function buildDecor() {
  const { W, H, tiles } = level, ti = S.themeIx(level.theme);
  const T = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 1 : tiles[y * W + x];
  decor = { grass: [], vines: [], chains: [], torches: [], props: [], pools: [] };
  const GRASS = [['#5a2a14', '#e0602a'], ['#4a4a3a', '#8a8a60'], ['#1a5a4a', '#46d0bc'], ['#5a4a2a', '#f0b840'], ['#4a1a60', '#e080ff'], ['#4a7090', '#eefaff'], ['#2a0608', '#8a1018']][ti];
  const PROPS = [['crate', 'bucket'], ['books', 'bones'], ['urn', 'bones'], ['crate', 'barrel'], ['urn', 'crystal'], ['crystal', 'urn'], ['bones', 'urn']][ti];
  const LIQ = ['lava', 'ink', 'water', 'oil', 'ichor', 'water', 'lava'][ti];
  const exitTx = Math.floor(level.exit.x / TILE), chestT = new Set(level.chests.map((c) => Math.floor(c.x / TILE) + ',' + Math.floor(c.y / TILE)));
  for (let y = 1; y < H - 1; y++) {
    let poolRun = 0;
    for (let x = 0; x < W; x++) {
      const v = T(x, y), px = x * TILE, py = y * TILE, h = hash(x * 3 + 11, y * 7 + 5);
      const floor = v === 1 && T(x, y - 1) === 0;
      // pools sit in runs of open floor (not under the gate or a chest)
      if (floor && T(x, y - 2) === 0 && Math.abs(x - exitTx) > 3) poolRun++; else poolRun = 0;
      if (poolRun === 4 && hash(x, y * 3) < 0.22) { decor.pools.push({ x: px - 3 * TILE + 3, y: py, w: 4 * TILE - 6, liq: LIQ, rip: [] }); poolRun = -6; }
      if (floor) {
        const busy = chestT.has(x + ',' + (y - 1)) || chestT.has(x + ',' + y);
        if (h < 0.45) for (let k = 0; k < 1 + (h * 6 | 0); k++) decor.grass.push({ x: px + 2 + (hash(x * 5 + k, y) * 12 | 0), y: py, h: 2 + (hash(x + k, y * 9) * 4 | 0), n: 2 + (k % 2), c: GRASS, bend: 0 });
        else if (h < 0.53 && !busy && Math.abs(x - exitTx) > 2) decor.props.push({ x: px + 3 + (hash(x, y + 1) * 6 | 0), y: py, kind: PROPS[hash(x + 9, y) < 0.6 ? 0 : 1], dead: false });
      }
      if (v === 1 && T(x, y + 1) === 0) { // ceiling
        if (h > 0.8) decor.vines.push({ x: px + (hash(x, y + 4) * 14 | 0) + 1, y: py + TILE, len: 4 + (hash(x + 4, y) * 14 | 0), c: GRASS });
        else if (h > 0.74 && T(x, y + 2) === 0 && T(x, y + 3) === 0) decor.chains.push({ x: px + 8, y: py + TILE, len: 14 + (hash(x, y + 9) * 24 | 0), a: 0, av: 0, end: hash(x + 1, y + 1) < 0.45 ? 'lantern' : hash(x + 2, y) < 0.5 ? 'hook' : 'skull' });
      }
      // torches on walls beside open air
      if (v === 1 && ti !== 6 && h > 0.5 && h < 0.64 && T(x, y - 1) === 1 && T(x, y + 1) === 1) {
        if (T(x + 1, y) === 0 && T(x + 1, y + 1) === 0) decor.torches.push({ x: px + TILE + 1, y: py + 6, side: 1, o: h * 100 });
        else if (T(x - 1, y) === 0 && T(x - 1, y + 1) === 0) decor.torches.push({ x: px - 2, y: py + 6, side: -1, o: h * 100 });
      }
    }
  }
}
const PROP_ART = {
  crate: { w: 8, h: 7, draw(g, x, y) { g.fillStyle = '#6a4224'; g.fillRect(x, y, 8, 7); g.fillStyle = '#8a5a30'; g.fillRect(x + 1, y + 1, 6, 5); g.fillStyle = '#4a2c14'; g.fillRect(x + 1, y + 3, 6, 1); g.fillRect(x + 3, y + 1, 1, 5); }, cols: ['#6a4224', '#8a5a30', '#4a2c14'] },
  barrel: { w: 7, h: 8, draw(g, x, y) { g.fillStyle = '#5a3a1a'; g.fillRect(x + 1, y, 5, 8); g.fillRect(x, y + 1, 7, 6); g.fillStyle = '#8a8a90'; g.fillRect(x, y + 2, 7, 1); g.fillRect(x, y + 5, 7, 1); }, cols: ['#5a3a1a', '#8a8a90', '#3a2410'] },
  bucket: { w: 6, h: 5, draw(g, x, y) { g.fillStyle = '#3a3a40'; g.fillRect(x, y, 6, 5); g.fillStyle = '#ff6a1f'; g.fillRect(x + 1, y, 4, 1); g.fillStyle = '#1a1a1e'; g.fillRect(x + 1, y + 1, 4, 1); }, cols: ['#3a3a40', '#1a1a1e', '#ff6a1f'], glow: '255,110,30' },
  books: { w: 8, h: 6, draw(g, x, y) { g.fillStyle = '#6a2a2a'; g.fillRect(x, y + 4, 8, 2); g.fillStyle = '#2a4a6a'; g.fillRect(x + 1, y + 2, 6, 2); g.fillStyle = '#5a5a2a'; g.fillRect(x + 2, y, 5, 2); g.fillStyle = '#e8dcc0'; g.fillRect(x + 7, y + 4, 1, 2); }, cols: ['#6a2a2a', '#2a4a6a', '#5a5a2a', '#e8dcc0'] },
  bones: { w: 8, h: 3, draw(g, x, y) { g.fillStyle = '#e8dcc0'; g.fillRect(x, y + 2, 8, 1); g.fillRect(x + 1, y + 1, 2, 1); g.fillRect(x + 4, y, 3, 2); g.fillStyle = '#1a1010'; g.fillRect(x + 5, y + 1, 1, 1); }, cols: ['#e8dcc0', '#c8b896'] },
  urn: { w: 6, h: 7, draw(g, x, y) { g.fillStyle = '#2a6a6a'; g.fillRect(x + 1, y + 1, 4, 6); g.fillRect(x, y + 2, 6, 4); g.fillStyle = '#46a0a0'; g.fillRect(x + 1, y, 4, 1); g.fillRect(x + 1, y + 2, 1, 3); }, cols: ['#2a6a6a', '#46a0a0', '#1a4040'] },
  crystal: { w: 6, h: 8, draw(g, x, y) { g.fillStyle = '#a040e0'; g.fillRect(x + 2, y, 2, 8); g.fillRect(x, y + 3, 2, 5); g.fillRect(x + 4, y + 2, 2, 6); g.fillStyle = '#f0c0ff'; g.fillRect(x + 2, y + 1, 1, 3); }, cols: ['#a040e0', '#f0c0ff', '#6020a0'], glow: '200,90,255' },
};
const LIQ_COL = { lava: ['#ff5a1f', '#ffd23f', '255,110,30'], ink: ['#1a1428', '#4a4070', null], water: ['#1a7a80', '#80f0e0', '60,220,200'], oil: ['#1a140a', '#806a40', null], ichor: ['#7a20a0', '#e080ff', '200,80,255'] };
// Malgrath's chamber: his throne on the dais, and iron braziers of hellfire (they gutter during the Eclipse)
function drawThroneRoom(g, on, t) {
  const ec = eclipseT > 0;
  for (const b of level.braziers || []) {
    const [x, y] = b; if (!on(x, y, 60)) continue;
    g.fillStyle = '#1a0c0c'; g.fillRect(x - 1, y - 14, 3, 14); g.fillRect(x - 5, y - 1, 11, 1); g.fillRect(x - 3, y - 2, 7, 1);
    g.fillStyle = '#2e1414'; g.fillRect(x - 6, y - 18, 13, 4); g.fillStyle = '#4a2020'; g.fillRect(x - 6, y - 18, 13, 1);
    const fl = Math.sin(t / 60 + x) * Math.sin(t / 37 + x * 2), hgt = ec ? 3 : 7 + fl * 2;
    g.fillStyle = '#a00010'; g.fillRect(x - 5, y - 18 - hgt, 11, hgt);
    g.fillStyle = '#ff2a20'; g.fillRect(x - 3, y - 19 - hgt * 0.8 | 0, 7, hgt * 0.8 | 0);
    g.fillStyle = '#ffb0a0'; g.fillRect(x - 1, y - 18 - hgt * 0.5 | 0, 3, 2);
    if (!ec && Math.random() < 0.08) particles.push({ x: x + rnd(-4, 4), y: y - 22, vx: rnd(-6, 6), vy: rnd(-40, -20), life: 0.8, max: 0.8, c: Math.random() < 0.5 ? '#ff2a20' : '#ff8070', s: 1, g: 0 });
    addLight(x, y - 22, (ec ? 40 : 86) + fl * 8, '255,40,30', ec ? 0.35 : 0.85);
  }
  const T = level.throne; if (!T || !on(T[0], T[1], 90)) return;
  const [x, y] = T; // x: centre, y: the dais top
  g.fillStyle = '#120406'; g.fillRect(x - 22, y - 70, 44, 70);                      // the high back
  for (let k = 0; k < 5; k++) { const sx = x - 22 + k * 11; g.fillRect(sx, y - 80 - (k % 2 ? 10 : 0), 4, 12); g.fillRect(sx + 1, y - 86 - (k % 2 ? 10 : 0), 2, 6); } // spikes
  g.fillStyle = '#220a0c'; g.fillRect(x - 18, y - 66, 36, 46);
  g.fillStyle = '#120406'; g.fillRect(x - 28, y - 30, 56, 10); g.fillRect(x - 28, y - 20, 8, 20); g.fillRect(x + 20, y - 20, 8, 20); // seat and arms
  g.fillStyle = '#e8dcc0'; for (const dx of [-24, 24]) { g.fillRect(x + dx - 3, y - 36, 6, 5); g.fillStyle = '#100'; g.fillRect(x + dx - 2, y - 35, 1, 1); g.fillRect(x + dx + 1, y - 35, 1, 1); g.fillStyle = '#e8dcc0'; } // skull finials
  const pulse = 0.5 + 0.5 * Math.sin(t / 400);
  g.fillStyle = `rgba(255,20,30,${0.4 + 0.5 * pulse})`; g.fillRect(x - 5, y - 58, 10, 2); g.fillRect(x - 1, y - 62, 2, 10); // his sigil
  addLight(x, y - 50, 60 + 20 * pulse, '255,20,30', 0.5);
}
function drawDecorBack(g, sx, sy, t, dt) {
  if (!decor) return;
  const on = (x, y, m = 30) => x > sx - m && x < sx + VW + m && y > sy - m && y < sy + VH + m;
  // pools
  for (const p of decor.pools) {
    if (!on(p.x + p.w / 2, p.y, p.w)) continue;
    const [c0, c1, lc] = LIQ_COL[p.liq];
    g.fillStyle = c0; g.fillRect(p.x, p.y, p.w, 3); g.fillRect(p.x + 1, p.y + 3, p.w - 2, 1);
    g.fillStyle = c1;
    for (let i = 0; i < 4; i++) { const hx0 = (t / (p.liq === 'lava' ? 90 : 60) + i * p.w / 4) % p.w; g.fillRect(p.x + hx0 | 0, p.y, 2, 1); }
    for (const r of p.rip) { r.t += dt; const d = r.t * 22; g.fillStyle = `rgba(255,255,255,${0.6 * (1 - r.t / 0.8)})`; if (r.x - d > p.x) g.fillRect(r.x - d | 0, p.y, 1, 1); if (r.x + d < p.x + p.w) g.fillRect(r.x + d | 0, p.y, 1, 1); }
    p.rip = p.rip.filter((r) => r.t < 0.8);
    if (p.liq === 'lava') {
      if (Math.random() < 0.08) particles.push({ x: p.x + Math.random() * p.w, y: p.y, vx: 0, vy: rnd(-30, -10), life: 0.5, max: 0.5, c: Math.random() < 0.5 ? '#ffd23f' : '#ff7b1f', s: 1, g: 60 });
      g.globalCompositeOperation = 'lighter'; // heat haze: shimmering columns
      for (let i = 0; i < p.w; i += 3) { const hh = 10 + 6 * Math.sin(t / 250 + i); g.fillStyle = `rgba(255,120,40,${0.04 + 0.03 * Math.sin(t / 120 + i * 2)})`; g.fillRect(p.x + i + Math.round(Math.sin(t / 180 + i) * 1), p.y - hh, 1, hh); }
      g.globalCompositeOperation = 'source-over';
    } else if (p.liq === 'ichor' && Math.random() < 0.04) particles.push({ x: p.x + Math.random() * p.w, y: p.y, vx: 0, vy: -15, life: 0.8, max: 0.8, c: '#e080ff', s: 1, g: 0, kind: 5 });
    if (lc) addLight(p.x + p.w / 2, p.y, p.w * (p.liq === 'lava' ? 1.4 : 0.9), lc, p.liq === 'lava' ? 0.8 + 0.1 * Math.sin(t / 200) : 0.45);
  }
  if (level.kind === 'throne') drawThroneRoom(g, on, t);
  // torches
  for (const tc of decor.torches) {
    if (!on(tc.x, tc.y)) continue;
    const fl = Math.sin(t / 70 + tc.o) * Math.sin(t / 43 + tc.o * 2), x = Math.round(tc.x) - (tc.side < 0 ? 1 : 0);
    g.fillStyle = '#3a2a20'; g.fillRect(x - (tc.side > 0 ? 1 : 0), tc.y + 2, 2, 1); g.fillRect(x, tc.y, 1, 4);
    g.fillStyle = '#ff5a1f'; g.fillRect(x - 1, tc.y - 2, 3, 2);
    g.fillStyle = '#ffb627'; g.fillRect(x - (fl > 0 ? 1 : 0), tc.y - 3, 2, 1);
    g.fillStyle = '#fff3b0'; g.fillRect(x, tc.y - 4 + (fl > 0.3 ? 1 : 0), 1, 1);
    if (Math.random() < 0.03) particles.push({ x: x, y: tc.y - 4, vx: rnd(-5, 5), vy: rnd(-35, -20), life: 0.6, max: 0.6, c: '#ffb627', s: 1, g: 0 });
    addLight(x, tc.y - 2, 64 + fl * 8, '255,150,60', 0.9);
  }
  // chains: swing when shot, blown about by explosions
  for (const c of decor.chains) {
    c.av += (-18 * Math.sin(c.a) - c.av * 1.2) * dt; c.a += c.av * dt;
    if (!on(c.x, c.y + c.len / 2, c.len)) continue;
    g.fillStyle = '#5a5458';
    const sn = Math.sin(c.a), cs = Math.cos(c.a);
    for (let i = 0; i < c.len; i += 3) { const px = Math.round(c.x + sn * i), py = Math.round(c.y + cs * i); if ((i / 3) % 2) g.fillRect(px, py, 1, 2); else g.fillRect(px - 1, py, 2, 1); }
    const ex = Math.round(c.x + sn * c.len), ey = Math.round(c.y + cs * c.len);
    if (c.end === 'lantern') { g.fillStyle = '#3a3034'; g.fillRect(ex - 2, ey, 5, 1); g.fillRect(ex - 2, ey + 5, 5, 1); g.fillStyle = '#ffcf60'; g.fillRect(ex - 1, ey + 1, 3, 4); g.fillStyle = '#fff3c0'; g.fillRect(ex, ey + 2, 1, 2); addLight(ex, ey + 3, 70, '255,200,100', 0.85); }
    else if (c.end === 'hook') { g.fillStyle = '#8a8490'; g.fillRect(ex, ey, 1, 4); g.fillRect(ex - 2, ey + 3, 3, 1); g.fillRect(ex - 2, ey + 1, 1, 2); }
    else { g.fillStyle = '#e8dcc0'; g.fillRect(ex - 2, ey, 5, 4); g.fillRect(ex - 1, ey + 4, 3, 1); g.fillStyle = '#1a1010'; g.fillRect(ex - 1, ey + 1, 1, 1); g.fillRect(ex + 1, ey + 1, 1, 1); }
  }
  // props
  for (const p of decor.props) {
    if (p.dead || !on(p.x, p.y)) continue;
    const a = PROP_ART[p.kind];
    a.draw(g, p.x, p.y - a.h);
    if (a.glow) addLight(p.x + a.w / 2, p.y - a.h / 2, 30, a.glow, 0.6);
  }
}
// grass and vines, drawn in front of feet so bodies wade through them
function drawDecorFront(g, sx, sy, t, movers) {
  if (!decor) return;
  for (const gr of decor.grass) {
    if (gr.x < sx - 4 || gr.x > sx + VW + 4 || gr.y < sy - 4 || gr.y > sy + VH + 8) continue;
    let push = 0;
    for (let i = 0; i < movers.length; i += 2) { const dx = gr.x - movers[i], dy = gr.y - movers[i + 1]; if (dx > -8 && dx < 8 && dy > -3 && dy < 6) push += (dx >= 0 ? 1 : -1) * (8 - Math.abs(dx)) / 8 * 3; }
    gr.bend += (push - gr.bend) * 0.3;
    const sway = Math.sin(t / 700 + gr.x * 0.37) * 0.8 + gr.bend;
    for (let k = 0; k < gr.n; k++) {
      const bx = gr.x + k * 2 - gr.n + 1, h = gr.h + (k % 2 ? -1 : 0), off = Math.round(sway * (k % 2 ? 0.8 : 1));
      g.fillStyle = gr.c[0]; g.fillRect(bx, gr.y - Math.ceil(h / 2), 1, Math.ceil(h / 2));
      g.fillStyle = gr.c[1]; g.fillRect(bx + off, gr.y - h, 1, Math.floor(h / 2) || 1);
    }
  }
  for (const v of decor.vines) {
    if (v.x < sx - 4 || v.x > sx + VW + 4 || v.y < sy - 20 || v.y > sy + VH + 4) continue;
    const sway = Math.sin(t / 900 + v.x * 0.21);
    for (let i = 0; i < v.len; i += 2) { g.fillStyle = i % 6 === 4 ? v.c[1] : v.c[0]; g.fillRect(Math.round(v.x + sway * i / v.len * 2), v.y + i, 1, 2); }
  }
}
// break props hit by bullets, blasts or players barrelling through; ripple the pools
function decorInteract(I, sx, sy) {
  if (!decor) return [];
  const movers = [];
  if (me && !isDead()) movers.push(me.x + me.w / 2, me.y + me.h);
  if (I) {
    for (const p of I.players) if (p[0] !== myId && p[7] < 0) { const c = S.CLASSES[S.CLASS_KEYS[p[4]]]; movers.push(p[1] + c.w / 2, p[2] + c.h); }
    for (const e of I.enemies) { if (e[2] < sx - 20 || e[2] > sx + VW + 20) continue; const d = S.ENEMIES[S.ENEMY_KEYS[e[1]]]; movers.push(e[2] + d.w / 2, e[3] + d.h); }
  }
  const bul = I ? I.A.b : [];
  for (const p of decor.props) {
    if (p.dead || p.x < sx - 20 || p.x > sx + VW + 20 || p.y < sy - 20 || p.y > sy + VH + 20) continue;
    const a = PROP_ART[p.kind];
    for (const b of bul) if (b[0] > p.x - 2 && b[0] < p.x + a.w + 2 && b[1] > p.y - a.h - 2 && b[1] < p.y + 1) { breakProp(p); break; }
    if (!p.dead && me && !isDead() && Math.abs(me.vx) > 60 && me.x < p.x + a.w && me.x + me.w > p.x && me.y + me.h > p.y - a.h && me.y < p.y) breakProp(p);
  }
  for (const c of decor.chains) {
    if (c.x < sx - 30 || c.x > sx + VW + 30) continue;
    const ex = c.x + Math.sin(c.a) * c.len / 2, ey = c.y + c.len / 2;
    for (const b of bul) if (Math.abs(b[0] - ex) < 4 && Math.abs(b[1] - ey) < c.len / 2) { c.av += Math.sign(b[2] || 1) * 2.5; break; }
    for (let i = 0; i < movers.length; i += 2) if (Math.abs(movers[i] - ex) < 5 && movers[i + 1] > c.y && movers[i + 1] - 14 < c.y + c.len) c.av += (movers[i] < ex ? 1 : -1) * 0.25;
  }
  for (const p of decor.pools) {
    if (p.x > sx + VW || p.x + p.w < sx) continue;
    for (let i = 0; i < movers.length; i += 2) {
      const mx = movers[i], my = movers[i + 1];
      if (mx > p.x && mx < p.x + p.w && Math.abs(my - p.y) < 3 && Math.random() < 0.15 && p.rip.length < 8) p.rip.push({ x: mx, t: 0 });
    }
  }
  return movers;
}
function breakProp(p) {
  if (p.dead) return;
  p.dead = true;
  const a = PROP_ART[p.kind];
  for (let i = 0; i < 12; i++) shards.push({ x: p.x + Math.random() * a.w, y: p.y - Math.random() * a.h, vx: rnd(-70, 70), vy: rnd(-140, -40), c: a.cols[i % a.cols.length], s: i % 3 ? 1 : 2, rest: false, life: rnd(2, 4) });
  if (a.glow) addFlash(p.x + a.w / 2, p.y - 3, 60, a.glow, 0.4);
  SFX.play('crate', p.x, p.y, 0.6);
}
function breakPropsNear(x, y, r) {
  if (!decor) return;
  for (const p of decor.props) if (!p.dead && Math.abs(p.x + 4 - x) < r + 4 && Math.abs(p.y - 3 - y) < r + 4) breakProp(p);
}
function kickChains(x, y, r, f) {
  if (!decor) return;
  for (const c of decor.chains) { const cy = c.y + c.len / 2; if (Math.abs(c.x - x) < r + 4 && Math.abs(cy - y) < r + c.len / 2) c.av += (c.x >= x ? 1 : -1) * f; }
}

// ---------------- chests: rarity glow, gilded sky beam ----------------
function chestFx(g, c, t, isOpen) {
  if (isOpen) return;
  const col = CHEST_RGB[c.kind], pulse = 0.5 + 0.5 * Math.sin(t / 400 + c.id);
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = `rgba(${col},${0.06 + 0.05 * pulse})`;
  g.fillRect(c.x - 10, c.y - 2, 20, 2); g.fillRect(c.x - 7, c.y - 4, 14, 2);
  if (c.kind === 4 && Math.random() < 0.12) particles.push({ x: c.x + rnd(-6, 6), y: c.y - rnd(0, 6), vx: rnd(-6, 6), vy: rnd(-30, -12), life: rnd(0.8, 1.4), max: 1.4, c: Math.random() < 0.3 ? '#ff3050' : '#c080ff', s: 1, g: 0, kind: 5 });
  if (c.kind === 3) { // a beam into the sky you can see from across the map
    const h = 360;
    g.fillStyle = `rgba(${col},${0.05 + 0.03 * pulse})`; g.fillRect(c.x - 6, c.y - h, 12, h);
    g.fillStyle = `rgba(${col},${0.1 + 0.05 * pulse})`; g.fillRect(c.x - 2, c.y - h, 4, h);
    g.fillStyle = `rgba(255,255,255,${0.12 + 0.08 * pulse})`; g.fillRect(c.x, c.y - h, 1, h);
    if (Math.random() < 0.25) particles.push({ x: c.x + rnd(-4, 4), y: c.y - rnd(4, 30), vx: 0, vy: rnd(-60, -25), life: rnd(0.8, 1.6), max: 1.6, c: Math.random() < 0.4 ? '#ffffff' : '#ff80c0', s: 1, g: 0, kind: 5 });
  } else if (Math.random() < 0.04) particles.push({ x: c.x + rnd(-5, 5), y: c.y - rnd(2, 8), vx: 0, vy: -12, life: 0.8, max: 0.8, c: `rgb(${col})`, s: 1, g: 0, kind: 5 });
  g.globalCompositeOperation = 'source-over';
  addLight(c.x, c.y - 5, c.kind === 3 ? 60 : 36, col, 0.55 + 0.25 * pulse);
}

// ---------------- the Hellgate: pull-in vortex, exit runes ----------------
const RUNES = [[1, 0, 1, 0, 1, 0, 1, 1, 1], [1, 1, 1, 0, 1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1, 0, 1, 0], [1, 0, 0, 1, 1, 0, 1, 0, 1], [1, 1, 0, 0, 1, 1, 0, 1, 0]];
function gateCandy(g, t, st, dt) {
  const spr = SPR.get('gate' + st);
  const x = Math.round(level.exit.x), y = Math.round(level.exit.y), top = y + 2 - spr.height;
  const cx = x, cy = top + 13 + 14;
  if (st === 0) { addLight(cx, cy, 40, '120,60,90', 0.4); return; }
  const col = st === 3 ? '70,255,160' : '255,70,30';
  addLight(cx, cy, st === 2 ? 170 : st === 3 ? 130 : 90, col, st === 2 ? 0.9 + 0.1 * Math.sin(t / 120) : 0.7);
  // particles spiral into the opening
  const rate = st === 2 ? 4 : st === 3 ? 3 : 1;
  for (let i = 0; i < rate; i++) if (vortex.length < 160) vortex.push({ a: Math.random() * Math.PI * 2, r: rnd(40, 95), w: rnd(1.5, 3) * (st === 3 ? -1 : 1), v: rnd(30, 60), c: st === 3 ? (Math.random() < 0.3 ? '#ffffff' : '#7cff6a') : Math.random() < 0.3 ? '#ffcf40' : Math.random() < 0.5 ? '#ff3020' : '#5a0a14' });
  for (const p of vortex) {
    p.r -= p.v * dt * (1 + 40 / (p.r + 5)); p.a += p.w * dt * (1 + 20 / (p.r + 5));
    g.fillStyle = p.c; g.globalAlpha = Math.min(1, p.r / 30);
    g.fillRect(Math.round(cx + Math.cos(p.a) * p.r), Math.round(cy + Math.sin(p.a) * p.r * 0.85), 1, 1);
  }
  g.globalAlpha = 1;
  vortex = vortex.filter((p) => p.r > 3);
  if (st === 3) { // runes orbit the open portal
    g.fillStyle = '#b0ffd0';
    for (let i = 0; i < 8; i++) {
      const a = t / 900 + i * Math.PI / 4, rx = cx + Math.cos(a) * 22, ry = cy + Math.sin(a) * 26;
      const rn = RUNES[i % RUNES.length];
      g.globalAlpha = 0.55 + 0.45 * Math.sin(t / 200 + i);
      for (let k = 0; k < 9; k++) if (rn[k]) g.fillRect(Math.round(rx) - 1 + (k % 3), Math.round(ry) - 1 + (k / 3 | 0), 1, 1);
    }
    g.globalAlpha = 1;
  }
}
function makeCracks() {
  const segs = [];
  const n = 7 + (Math.random() * 3 | 0);
  for (let i = 0; i < n; i++) {
    let a = i / n * Math.PI * 2 + rnd(-0.2, 0.2), x = 0.5, y = 0.42;
    const pts = [[x, y]], len = rnd(0.25, 0.6);
    for (let d = 0; d < len; d += 0.04) { a += rnd(-0.45, 0.45); x += Math.cos(a) * 0.04; y += Math.sin(a) * 0.04 * 1.6; pts.push([x, y]); if (Math.random() < 0.18) segs.push([[x, y], [x + Math.cos(a + 0.8) * 0.06, y + Math.sin(a + 0.8) * 0.09]]); }
    segs.push(pts);
  }
  cracks = { segs, t: 0, max: 3.2 };
}

// ---------------- boss title card ----------------
function candyBossIntro(name, sub) { bossCard = { name: name.toUpperCase(), sub, t: 0, max: 3.4, slammed: false }; }

// ---------------- dynamic lighting ----------------
let darkCv = null, darkG = null, lightSpr = null;
const glowSpr = {};
function makeLightSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.65)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return c;
}
function glowSprite(col) {
  if (glowSpr[col]) return glowSpr[col];
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${col},0.55)`); gr.addColorStop(0.5, `rgba(${col},0.18)`); gr.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return (glowSpr[col] = c);
}
const DARK = [0.42, 0.52, 0.5, 0.44, 0.55, 0.4, 0.84]; // the throne room is the darkest place in Hell
let eclipseT = 0; // Malgrath's Eclipse: the dark closes in further
function drawLighting(g, I, sx, sy, t) {
  if (!CANDY.light) return;
  // the people and monsters you need to see always carry some light
  if (me && !isDead()) addLight(me.x + me.w / 2, me.y + me.h / 2, eclipseT > 0 ? 70 : 110, rgbOf(S.CLASSES[me.cls].color), 0.95);
  if (I) {
    for (const p of I.players) if (p[0] !== myId && p[7] < 0) { const c = S.CLASSES[S.CLASS_KEYS[p[4]]]; addLight(p[1] + c.w / 2, p[2] + c.h / 2, 90, rgbOf(c.color), 0.85); }
    for (const e of I.enemies) {
      if (e[2] < sx - 40 || e[2] > sx + VW + 40 || e[3] < sy - 40 || e[3] > sy + VH + 40) continue;
      const def = S.ENEMIES[S.ENEMY_KEYS[e[1]]], tier = e[7] || 0;
      addLight(e[2] + def.w / 2, e[3] + def.h / 2, def.boss ? 120 : 26 + tier * 8, def.boss ? rgbOf(ENEMY_COLORS[e[1]]) : tier >= 2 ? rgbOf(S.TIERS[tier].color) : null, def.boss ? 0.9 : 0.5 + tier * 0.12);
    }
    const bd = I.bulletDt;
    for (const b of I.A.b) { if (b[4] === 2 || b[4] === 4 || b[4] === 6 || b[4] === 13 || b[4] === 15 || b[4] === 17 || b[4] === 7 || b[4] === 18) { const bx = b[0] + b[2] * bd, by = b[1] + b[3] * bd; if (bx > sx - 20 && bx < sx + VW + 20) addLight(bx, by, b[4] === 7 ? 24 : 34, b[4] === 4 ? '220,90,255' : b[4] === 13 ? '80,224,160' : b[4] === 6 ? '255,60,60' : b[4] === 17 ? '160,220,255' : b[4] === 18 ? '255,20,40' : '255,170,60', 0.7); } }
  }
  // telegraphs glow red so they read in dark places
  for (const w of warns) if (w.t > 0) addLight(w.sh === 0 ? w.x + Math.cos(w.a) * w.len / 2 : w.x, w.sh === 1 ? w.y - 6 : w.y, w.sh === 0 ? w.len * 0.7 : w.sh === 1 ? w.r * 1.6 + 20 : w.r * 1.5, '255,50,40', 0.7);
  if (lastSnap && lastSnap.pk) for (const k of lastSnap.pk) addLight(k[3], k[4] - 10, 34, k[1] === 'g' ? '140,210,255' : k[1] === 'e' ? '150,255,140' : '255,240,200', 0.6);
  const w = Math.ceil(VW / 2), h = Math.ceil(VH / 2);
  if (!darkCv) { darkCv = document.createElement('canvas'); darkG = darkCv.getContext('2d'); lightSpr = makeLightSprite(); }
  if (darkCv.width !== w || darkCv.height !== h) { darkCv.width = w; darkCv.height = h; }
  const d = darkG, ti = S.themeIx(level.theme);
  d.globalCompositeOperation = 'source-over'; d.globalAlpha = 1; d.clearRect(0, 0, w, h);
  d.fillStyle = eclipseT > 0 ? `rgba(2,0,2,${Math.min(0.97, (DARK[ti] || 0.45) + 0.12 * Math.min(1, eclipseT))})` : `rgba(4,0,8,${DARK[ti] || 0.45})`; d.fillRect(0, 0, w, h);
  d.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < lights.length; i += 5) {
    const x = (lights[i] - sx) / 2, y = (lights[i + 1] - sy) / 2, r = lights[i + 2] / 2;
    if (x + r < 0 || y + r < 0 || x - r > w || y - r > h) continue;
    d.globalAlpha = Math.min(1, lights[i + 4]); d.drawImage(lightSpr, x - r, y - r, r * 2, r * 2);
  }
  d.globalCompositeOperation = 'source-over'; d.globalAlpha = 1;
  g.imageSmoothingEnabled = true;
  g.drawImage(darkCv, 0, 0, w * 2, h * 2);
  // coloured glow on top
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < lights.length; i += 5) {
    const col = lights[i + 3]; if (!col) continue;
    const x = lights[i] - sx, y = lights[i + 1] - sy, r = lights[i + 2] * 0.8;
    if (x + r < 0 || y + r < 0 || x - r > VW || y - r > VH) continue;
    g.globalAlpha = Math.min(1, lights[i + 4]) * 0.5; g.drawImage(glowSprite(col), x - r, y - r, r * 2, r * 2);
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.imageSmoothingEnabled = false;
}
function drawScreenFlash(g, dt) {
  if (whiteFlash > 0) { whiteFlash -= dt; g.fillStyle = `rgba(${whiteFlashCol},${clamp(whiteFlash * 0.6, 0, 0.45)})`; g.fillRect(0, 0, VW, VH); }
}

// ---------------- HUD layer ----------------
let crtCv = null, vigCv = null;
function candyHud(h, W, H, toScr, I, dt, t) {
  // item icons rising over whoever picked them up
  for (const p of hudPops) {
    p.t += dt;
    const pc = playerCenter(p.pid); if (pc) { p.wx = pc[0]; p.wy = pc[1]; }
    const [x, y] = toScr(p.wx, p.wy);
    const k = p.t / p.max, rise = Math.min(1, p.t / 0.5), pop = p.t < 0.15 ? p.t / 0.15 * 1.4 : p.t < 0.3 ? 1.4 - (p.t - 0.15) / 0.15 * 0.4 : 1;
    h.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
    const yy = y - 30 - rise * 26 - p.t * 6;
    const gr = h.createRadialGradient ? h.createRadialGradient(x, yy - 8, 2, x, yy - 8, 26) : null;
    if (gr) { gr.addColorStop(0, p.col.replace('rgb', 'rgba').replace(')', ',0.6)')); gr.addColorStop(1, p.col.replace('rgb', 'rgba').replace(')', ',0)')); h.fillStyle = gr; h.fillRect(x - 26, yy - 34, 52, 52); }
    txt(p.icon, x, yy, '#fff', Math.round(24 * pop), 'center', false);
    txt(p.name, x, yy + 16, p.col, 12, 'center');
  }
  h.globalAlpha = 1;
  hudPops = hudPops.filter((p) => p.t < p.max);

  // red glow at the screen edge toward off-screen bosses
  if (I) for (const e of I.enemies) {
    if (!isBoss(e[1]) || !(e[6] & 8)) continue;
    const [px, py] = toScr(e[2], e[3]);
    if (px > 0 && px < W && py > 0 && py < H) continue;
    const ex = clamp(px, 0, W), ey = clamp(py, 0, H), r = 140 + 30 * Math.sin(t / 160);
    const gr = h.createRadialGradient(ex, ey, 0, ex, ey, r);
    gr.addColorStop(0, 'rgba(255,30,20,0.42)'); gr.addColorStop(1, 'rgba(255,30,20,0)');
    h.fillStyle = gr; h.fillRect(ex - r, ey - r, r * 2, r * 2);
  }

  // kill combo
  if (combo.n >= 3 || combo.endT > 0) {
    const live = combo.n >= 3, n = live ? combo.n : combo.endN;
    const col = n >= 50 ? '#d060ff' : n >= 25 ? '#ff3a30' : n >= 10 ? '#ffcf40' : '#ffffff';
    const s = 1 + combo.pop * 0.35, x = W - 30, y = H * 0.52;
    h.globalAlpha = live ? 1 : clamp(combo.endT / 0.6, 0, 1);
    h.save(); h.translate(x, y); h.scale(s, s);
    if (n >= 10 && live) { h.translate(rnd(-1, 1) * Math.min(3, n / 15), rnd(-1, 1) * Math.min(3, n / 15)); }
    txt(`x${n}${live ? '!' : ''}`, 0, 0, col, 34, 'right');
    h.restore();
    txt(live ? (n >= 50 ? 'UNHOLY' : n >= 25 ? 'MASSACRE' : n >= 10 ? 'RAMPAGE' : 'COMBO') : `${n} KILL COMBO`, x, y + 18, col, 12, 'right');
    if (live) { h.fillStyle = 'rgba(0,0,0,0.6)'; h.fillRect(x - 90, y + 24, 90, 4); h.fillStyle = col; h.fillRect(x - 90 * clamp(combo.t / 2.6, 0, 1), y + 24, 90 * clamp(combo.t / 2.6, 0, 1), 4); }
    h.globalAlpha = 1;
  }

  // screen cracks when the Hellgate tears open
  if (cracks) {
    cracks.t += dt;
    const k = cracks.t / cracks.max;
    h.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
    h.lineJoin = 'miter';
    for (const pass of [[5, 'rgba(0,0,0,0.85)'], [2, 'rgba(255,80,40,0.95)'], [1, 'rgba(255,230,180,0.9)']]) {
      h.lineWidth = pass[0]; h.strokeStyle = pass[1];
      for (const seg of cracks.segs) { h.beginPath(); seg.forEach(([px, py], i) => (i ? h.lineTo(px * W, py * H) : h.moveTo(px * W, py * H))); h.stroke(); }
    }
    h.globalAlpha = 1;
    if (cracks.t >= cracks.max) cracks = null;
  }

  // boss title card: the screen darkens, letterbox bars slide in, the name slams down
  if (bossCard) {
    const b = bossCard; b.t += dt;
    const fadeIn = Math.min(1, b.t / 0.3), fadeOut = b.t > b.max - 0.5 ? (b.max - b.t) / 0.5 : 1, a = Math.max(0, Math.min(fadeIn, fadeOut));
    h.fillStyle = `rgba(0,0,0,${0.18 * a})`; h.fillRect(0, 0, W, H);
    // letterbox bars: thin, see-through, and pulled back early so they never hide you for long
    const barA = Math.max(0, Math.min(a, b.t < 1.6 ? 1 : 1 - (b.t - 1.6) / 0.4)), bar = H * 0.06 * barA;
    if (bar > 0.5) { h.fillStyle = 'rgba(0,0,0,0.6)'; h.fillRect(0, 0, W, bar); h.fillRect(0, H - bar, W, bar); }
    const ts = b.t < 0.35 ? 0 : b.t < 0.5 ? 3 - (b.t - 0.35) / 0.15 * 2 : 1;
    if (b.t >= 0.5 && !b.slammed) { b.slammed = true; cam.shake = Math.max(cam.shake, 10); SFX.play('slam'); whiteFlash = Math.max(whiteFlash, 0.25); whiteFlashCol = '255,60,40'; }
    if (ts > 0) {
      h.globalAlpha = a;
      h.fillStyle = 'rgba(160,10,10,0.5)'; h.fillRect(0, H * 0.42 - 26, W * Math.min(1, (b.t - 0.35) * 4), 52);
      h.fillStyle = 'rgba(255,90,60,0.9)'; h.fillRect(0, H * 0.42 - 27, W * Math.min(1, (b.t - 0.35) * 4), 2); h.fillRect(W - W * Math.min(1, (b.t - 0.35) * 4), H * 0.42 + 25, W, 2);
      h.save(); h.translate(W / 2, H * 0.42 + 14); h.scale(ts, ts);
      txt(b.name, 0, 0, '#ffe0d0', 40, 'center');
      h.restore();
      if (b.t > 0.6) txt(b.sub, W / 2, H * 0.42 + 50, '#ff9080', 16, 'center');
      h.globalAlpha = 1;
    }
    if (b.t >= b.max) bossCard = null;
  }

  // iris wipe as a stage loads
  if (iris > 0) {
    iris -= dt;
    const k = clamp(1 - iris / 1.1, 0, 1), e = k * k * (3 - 2 * k);
    const cx = W / 2, cy = H / 2, R = Math.hypot(W, H) / 2 * e;
    h.fillStyle = '#000';
    h.beginPath(); h.rect(0, 0, W, innerHeight); h.arc(cx, cy, Math.max(0.1, R), 0, Math.PI * 2, true); h.fill();
    h.strokeStyle = level ? level.theme.glow : '#f80'; h.lineWidth = 3; h.globalAlpha = 1 - k;
    h.beginPath(); h.arc(cx, cy, Math.max(0.1, R), 0, Math.PI * 2); h.stroke();
    h.globalAlpha = 1;
  }

  // CRT: scanlines + vignette over the game view
  if (CANDY.crt) {
    if (!crtCv) { crtCv = document.createElement('canvas'); crtCv.width = 1; crtCv.height = 3; const g = crtCv.getContext('2d'); g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(0, 2, 1, 1); }
    const pat = h.createPattern ? h.createPattern(crtCv, 'repeat') : null;
    if (pat) { h.fillStyle = pat; h.fillRect(0, 0, W, H); }
    if (!vigCv || vigCv.width !== Math.round(W) || vigCv.height !== Math.round(H)) {
      vigCv = document.createElement('canvas'); vigCv.width = Math.max(1, Math.round(W)); vigCv.height = Math.max(1, Math.round(H));
      const g = vigCv.getContext('2d'), gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) / 2);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.55)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }
    h.drawImage(vigCv, 0, 0, W, H);
    h.fillStyle = `rgba(120,255,200,${0.012 + 0.012 * Math.sin(t / 50)})`; h.fillRect(0, 0, W, H);
  }
}
// damage numbers: pop in with an overshoot, crits shake
function floaterPop(f, dt) {
  f.age = (f.age || 0) + dt;
  if (f.vx === undefined) f.vx = rnd(-12, 12);
  f.x += f.vx * dt;
  const a = f.age;
  const pop = a < 0.07 ? 0.5 + a / 0.07 : a < 0.16 ? 1.5 - (a - 0.07) / 0.09 * 0.5 : 1;
  const sh = f.big && a < 0.3 ? 2.5 : 0;
  return [pop, sh ? rnd(-sh, sh) : 0, sh ? rnd(-sh, sh) : 0];
}

// ---------------- toggles: G lighting, F8 CRT ----------------
addEventListener('keydown', (e) => {
  if (screen !== 'game' || e.target.tagName === 'INPUT' || e.repeat) return;
  if (typeof keyActionOf === 'function' && keyActionOf(e.code)) return; // never steal a key the layout uses (V fires on Arrows)
  if (e.code === 'F8') { e.preventDefault(); CANDY.crt = !CANDY.crt; localStorage.setItem('pe_crt', CANDY.crt ? '1' : '0'); toast(CANDY.crt ? 'CRT filter on (F8)' : 'CRT filter off (F8)', 1200); }
  if (e.code === 'KeyG') { CANDY.light = !CANDY.light; localStorage.setItem('pe_light', CANDY.light ? '1' : '0'); toast(CANDY.light ? 'Dynamic lighting on (G)' : 'Dynamic lighting off (G)', 1200); }
});
