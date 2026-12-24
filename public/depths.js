// Risk of Evil - round 2 client powers: the haunted depth thermometer, ultimates, the mastery alternate,
// pings, drones, shrines, revives and the Second Descent.
'use strict';

let pwShrines = [], pwCurses = [], pwStage = 1, pings = [], pwMerc = 0, pwBubbles = [], pwWisps = [];
const pwDrones = new Map();
let pwUltWas = 0, pwUltFlash = 0, pwDescentFlash = 0, pwShrineNear = null;
const PING_KIND = {
  e: { icon: '☠', col: '#ff4a4a', say: 'Monster here!' },
  k: { icon: '✦', col: '#ffd860', say: 'Loot here' },
  c: { icon: '▣', col: '#ffcf40', say: 'Chest here' },
  s: { icon: '⛩', col: '#ff80c0', say: 'Shrine here' },
  l: { icon: '◆', col: '#40fff0', say: 'Over here' },
  t: { icon: '📜', col: '#e8d8a0', say: 'A tablet' },
};

function pwLevel(m) {
  pwShrines = (m.shr || []).map(([id, x, y, kind]) => ({ id, x, y, kind, glow: 0 }));
  pwCurses = m.cu || [];
  pwStage = m.stage || 1;
  pings = []; pwDrones.clear(); pwShrineNear = null;
  if (pwStage === 1) pwMerc = 0;
}

// ---------------- messages ----------------
function pwMsg(m) {
  if (m.t === 'ping') return pingIn(m);
  if (typeof profMsg === 'function') profMsg(m);
}

// ---------------- ultimate ----------------
function doUlt() {
  if (!myInfo || isDead() || screen !== 'game') return;
  if ((myInfo[21] | 0) < 100) {
    SFX.play('ui');
    floaters.push({ x: me.x + me.w / 2, y: me.y - 6, text: `ultimate ${myInfo[21] | 0}%`, color: '#ff7a8a', small: true, t: 0.8, vy: -20 });
    return;
  }
  send({ t: 'ult' });
}

// Mastery alternate: the brute's Bull Rush and the ninja's smoke need the client to move/hide.
function alt2Local(cx, cy) {
  if (!myInfo || !myInfo[23]) return false;
  const f = me.face || 1;
  switch (me.cls) {
    case 'brute': me.dash = 0.35; me.dvx = f * 330; me.dvy = 0; me.ladder = false; SFX.play('dash'); cam.shake = Math.max(cam.shake, 4); break;
    case 'stalker': SFX.play('slash'); break;
    case 'ninja': SFX.play('blink'); break;
    case 'archer': SFX.play('bow'); break;
    default: SFX.play('equip');
  }
  return true;
}

// ---------------- pings ----------------
function doPing() {
  if (!me || !level || screen !== 'game' || isDead()) return;
  const cx = me.x + me.w / 2, cy = me.y + me.h / 2, I = lastInterp, L = lastSnap;
  let best = null, bd = Infinity;
  const consider = (k, id, x, y, d) => { if (d < bd) { bd = d; best = { k, id, x, y }; } };
  // a monster you can see, the closest one in front of you counts double
  if (I) for (const e of I.enemies) {
    const def = S.ENEMIES[S.ENEMY_KEYS[e[1]]], ex = e[2] + def.w / 2, ey = e[3] + def.h / 2, d = Math.hypot(ex - cx, ey - cy);
    if (d > S.AIM_RANGE || !S.los(level, cx, cy, ex, ey)) continue;
    consider('e', e[0], ex, ey, (ex - cx) * (me.face || 1) > 0 ? d * 0.5 : d);
  }
  if (!best) {
    if (L && L.pk) for (const k of L.pk) consider('k', k[0], k[3], k[4] - 6, Math.hypot(k[3] - cx, k[4] - cy));
    for (const c of level.chests) if (!opened.has(c.id)) consider('c', c.id, c.x, c.y - 6, Math.hypot(c.x - cx, c.y - cy));
    for (const s of pwShrines) consider('s', s.id, s.x, s.y - 14, Math.hypot(s.x - cx, s.y - cy));
    if (typeof tablet !== 'undefined' && tablet) consider('t', tablet.i, tablet.x, tablet.y - 10, Math.hypot(tablet.x - cx, tablet.y - cy));
    if (bd > 200) best = null;
  }
  if (!best) best = { k: 'l', id: 0, x: cx + (me.face || 1) * 60, y: cy };
  send({ t: 'ping', k: best.k, id: best.id, x: best.x, y: best.y });
}
function pingIn(m) {
  const P = PING_KIND[m.k] || PING_KIND.l;
  pings = pings.filter((p) => p.from !== m.from);
  pings.push({ ...m, t: 5, max: 5, col: P.col, icon: P.icon });
  const who = m.from === myId ? 'You' : names[m.from] || '?';
  let say = P.say;
  if (m.k === 'e' && lastInterp) { const e = lastInterp.enemies.find((e) => e[0] === m.id); if (e) say = `${S.ENEMIES[S.ENEMY_KEYS[e[1]]].name} here!`; }
  if (m.k === 'k' && lastSnap && lastSnap.pk) { const k = lastSnap.pk.find((k) => k[0] === m.id); const d = k && pkDef(k[1], k[2]); if (d) say = `${d.icon} ${d.name} here`; }
  if (m.k === 's') { const s = pwShrines.find((s) => s.id === m.id); if (s) say = S.SHRINES[s.kind].name + ' here'; }
  addFeed(`${who}: ${say}`, P.col);
  SFX.play('ping', m.x, m.y);
}
function pingPos(p) {
  if (p.k === 'e' && lastInterp) {
    const e = lastInterp.enemies.find((e) => e[0] === p.id);
    if (e) { const def = S.ENEMIES[S.ENEMY_KEYS[e[1]]]; p.x = e[2] + def.w / 2; p.y = e[3] - 4; }
    else if (p.t > 0.8) p.t = 0.8; // it died
  }
  if (p.k === 'c' && opened.has(p.id) && p.t > 0.6) p.t = 0.6;
  return [p.x, p.y];
}

// ---------------- fx from the server ----------------
function pwFx(f) {
  switch (f[0]) {
    case 'ult': {
      const [, pid, cls, x, y] = f, U = S.ULTS[cls] || {};
      SFX.play('ult', x, y, pid === myId ? 1 : 0.6);
      const col = S.CLASSES[cls] ? S.CLASSES[cls].color : '#fff';
      rings.push({ x, y, r: 150, t: 0.8, max: 0.8, c: col }, { x, y, r: 80, t: 0.5, max: 0.5, c: '#ffffff' });
      burst(x, y, col, 50, 180, 0.9, 0);
      if (nearMe(x, y, 300)) cam.shake = Math.max(cam.shake, cls === 'brute' ? 14 : 8);
      if (cls === 'wisp') whiteFlash = Math.max(whiteFlash || 0, 0.6), whiteFlashCol = '255,200,90';
      if (cls === 'hexer') whiteFlash = Math.max(whiteFlash || 0, 0.5), whiteFlashCol = '120,40,160';
      if (pid === myId) banner = { text: `${U.icon || '★'}  ${U.name || 'ULTIMATE'}`, sub: U.desc || '', t: 2, color: '#ff5a7a' };
      else addFeed(`${names[pid] || '?'} unleashed ${U.name}!`, '#ff7a8a');
      break;
    }
    case 'alt2': {
      const [, pid, cls, x, y, dir] = f;
      const col = cls === 'ninja' ? '#6a6a7a' : cls === 'hexer' ? '#d080ff' : cls === 'wisp' ? '#ffb627' : '#ffd860';
      burst(x, y, col, cls === 'ninja' ? 40 : 18, cls === 'ninja' ? 60 : 120, 0.7, cls === 'ninja' ? -20 : 0);
      if (cls === 'brute') for (let i = 0; i < 10; i++) particles.push({ x: x - dir * i * 3, y: y + rnd(-6, 8), vx: -dir * rnd(20, 60), vy: rnd(-30, 0), life: 0.5, max: 0.5, c: '#c9a070', s: 2 });
      if (pid !== myId) SFX.play(cls === 'gunner' || cls === 'tinker' ? 'equip' : cls === 'archer' ? 'bow' : 'dash', x, y, 0.6);
      break;
    }
    case 'peck': SFX.play('peck', f[2], f[3], 0.5); burst(f[2], f[3], '#e0e0ff', 5, 50, 0.3, 200); break;
    case 'revive': {
      const [, pid, x, y, helper] = f;
      SFX.play('revive', x, y);
      rings.push({ x, y: y - 10, r: 50, t: 0.7, max: 0.7, c: '#7cff6a' });
      for (let i = 0; i < 26; i++) particles.push({ x: x + rnd(-8, 8), y: y - rnd(0, 6), vx: rnd(-20, 20), vy: rnd(-120, -40), life: 0.9, max: 0.9, c: i % 2 ? '#7cff6a' : '#ffffff', s: 2, g: -30 });
      if (pid === myId) banner = { text: 'BACK FROM THE BRINK', sub: `${names[helper] || 'A friend'} pulled you back`, t: 3, color: '#7cff6a' };
      else if (helper === myId) banner = { text: 'REVIVED!', sub: `You pulled ${names[pid] || 'a friend'} back`, t: 2.5, color: '#7cff6a' };
      break;
    }
    case 'shrine': {
      const [, sid, kind, ok, pid, text] = f, s = pwShrines.find((s) => s.id === sid);
      if (s) { s.glow = 1; burst(s.x, s.y - 18, S.SHRINES[kind].col, ok ? 26 : 8, ok ? 110 : 40, 0.7, 0); }
      if (pid === myId) {
        SFX.play(ok ? 'shrine' : 'shrinebad');
        floaters.push({ x: s ? s.x : me.x, y: (s ? s.y : me.y) - 34, text, color: ok ? S.SHRINES[kind].col : '#a89890', big: !!ok, t: 2, vy: -12 });
      } else if (ok) SFX.play('shrine', s && s.x, s && s.y, 0.5);
      if (kind === 1 && ok) { banner = { text: 'THE PIT IS ANGRY', sub: 'The big bad will come enraged, and drop double loot', t: 3.5, color: '#ff3a30' }; cam.shake = Math.max(cam.shake, 8); }
      break;
    }
    case 'nogold': if (f[1] === myId) { SFX.play('shrinebad'); floaters.push({ x: me.x + me.w / 2, y: me.y - 8, text: 'not enough gold', color: '#ffcf40', t: 1, vy: -20 }); } break;
    case 'noblood': if (f[1] === myId) { SFX.play('shrinebad'); floaters.push({ x: me.x + me.w / 2, y: me.y - 8, text: 'too weak to bleed', color: '#ff4040', t: 1, vy: -20 }); } break;
    case 'descent': {
      const [, n, cid] = f, C = S.CURSES.find((c) => c.id === cid);
      SFX.play('descent');
      pwDescentFlash = 3;
      banner = { text: `THE ${['', 'FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH'][n] || n + 'TH'} DESCENT`, sub: C ? `New curse: ${C.icon} ${C.name}, ${C.desc}` : 'Deeper still', t: 5, color: C ? C.col : '#ff3050' };
      whiteFlash = Math.max(whiteFlash || 0, 0.8); whiteFlashCol = '120,0,20';
      cam.shake = Math.max(cam.shake, 10);
      break;
    }
  }
}

// ---------------- world layer ----------------
function pwWorld(g, t, dt, I, onScreen) {
  // shrines
  const L = lastSnap;
  pwShrineNear = null;
  pwShrines.forEach((s, i) => {
    const used = L && L.sr && L.sr[i] ? L.sr[i][0] : 0;
    s.glow = Math.max(0, s.glow - dt);
    if (!isDead() && me && Math.hypot(s.x - (me.x + me.w / 2), s.y - (me.y + me.h)) < 26) pwShrineNear = { s, i, used };
    if (!onScreen(s.x, s.y - 16, 60)) return;
    drawShrine(g, s, used, t, L && L.sr && L.sr[i] ? L.sr[i][1] : 0);
  });
  // drones follow anyone carrying one
  if (I) for (const p of I.players) {
    const key = p[10] >= 0 ? S.EQUIP_KEYS[p[10]] : null, E = key && S.EQUIP[key];
    if (!E || !E.drone || p[7] >= 0) { pwDrones.delete(p[0]); continue; }
    const c = S.CLASSES[S.CLASS_KEYS[p[4]]];
    const px = p[0] === myId ? me.x : p[1], py = p[0] === myId ? me.y : p[2];
    const face = p[0] === myId ? me.face || 1 : Math.cos(p[3] / 100) >= 0 ? 1 : -1;
    let tx = px + c.w / 2 - face * 12, ty = py - 8, sp = 6;
    if (E.drone === 3) { // magpie: mirror the server, fly at the nearest monster in range
      let best = S.MAGPIE_R, ocx = px + c.w / 2, ocy = py + c.h / 2;
      for (const e of I.enemies) {
        const ed = S.ENEMIES[S.ENEMY_KEYS[e[1]]], ex = e[2] + (ed ? ed.w / 2 : 10), ey = e[3] + (ed ? ed.h / 2 : 10);
        const dd = Math.hypot(ex - ocx, ey - ocy);
        if (dd < best) { best = dd; tx = ex; ty = ey - 6; sp = 7; }
      }
    }
    let d = pwDrones.get(p[0]);
    if (!d) pwDrones.set(p[0], (d = { x: tx, y: ty }));
    d.x += (tx - d.x) * Math.min(1, dt * sp); d.y += (ty - d.y) * Math.min(1, dt * sp);
    if (onScreen(d.x, d.y)) drawDrone(g, d, E.drone, t, !!(p[9] & 1024), face);
  }
  // fallen friends: a pulsing circle to stand in, with the revive bar
  if (I) for (const p of I.players) {
    if (p[7] < 0) continue;
    const c = S.CLASSES[S.CLASS_KEYS[p[4]]], x = p[1] + c.w / 2, y = p[2] + c.h;
    if (!onScreen(x, y)) continue;
    const pr = (p[20] | 0) / 100, pulse = 0.5 + 0.5 * Math.sin(t / 200);
    g.strokeStyle = `rgba(124,255,106,${0.25 + pulse * 0.35})`; g.lineWidth = 1;
    g.beginPath(); g.ellipse(x, y - 1, 22, 6, 0, 0, Math.PI * 2); g.stroke();
    if (pr > 0) {
      g.strokeStyle = '#7cff6a'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y - 14, 9, -Math.PI / 2, -Math.PI / 2 + pr * Math.PI * 2); g.stroke();
      if (Math.random() < 0.5) particles.push({ x: x + rnd(-10, 10), y, vx: 0, vy: rnd(-60, -20), life: 0.5, max: 0.5, c: '#7cff6a', s: 1, g: -20 });
      if (p[0] !== myId && Math.floor(t / 300) !== Math.floor((t - dt * 1000) / 300)) SFX.play('reviving', x, y, 0.35);
    } else {
      g.fillStyle = `rgba(124,255,106,${0.5 + pulse * 0.5})`;
      g.font = 'bold 8px "Courier New", monospace'; g.textAlign = 'center';
      g.fillText('✚', x, y - 14 - pulse * 2);
    }
  }
  // ping beacons
  for (const p of pings) {
    p.t -= dt;
    const [x, y] = pingPos(p);
    if (!onScreen(x, y)) continue;
    const a = clamp(p.t / 0.6, 0, 1), k = (p.max - p.t) % 1;
    g.globalAlpha = a;
    g.strokeStyle = p.col; g.lineWidth = 1;
    g.beginPath(); g.arc(x, y, 6 + k * 14, 0, Math.PI * 2); g.globalAlpha = a * (1 - k); g.stroke();
    g.globalAlpha = a;
    g.fillStyle = p.col; g.fillRect(Math.round(x) - 1, Math.round(y) - 22, 2, 14);
    g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x - 4, y - 11); g.lineTo(x + 4, y - 11); g.fill();
    g.globalAlpha = 1;
  }
  pings = pings.filter((p) => p.t > 0);
}

function drawShrine(g, s, used, t, cost) {
  const D = S.SHRINES[s.kind], x = Math.round(s.x), y = Math.round(s.y);
  const pulse = 0.5 + 0.5 * Math.sin(t / 380 + s.id);
  // glow
  if (!used) {
    const gr = g.createRadialGradient(x, y - 16, 2, x, y - 16, 34);
    gr.addColorStop(0, D.col + '55'); gr.addColorStop(1, D.col + '00');
    g.fillStyle = gr; g.fillRect(x - 34, y - 50, 68, 68);
  }
  // plinth
  g.fillStyle = '#2a2026'; g.fillRect(x - 10, y - 5, 20, 5);
  g.fillStyle = '#3c3038'; g.fillRect(x - 8, y - 8, 16, 3);
  // pillar
  g.fillStyle = used ? '#3a3236' : '#5a4a52'; g.fillRect(x - 5, y - 26, 10, 18);
  g.fillStyle = used ? '#2a2428' : '#463840'; g.fillRect(x + 2, y - 26, 3, 18);
  // carved crown
  g.fillStyle = used ? '#4a4044' : '#6e5a64'; g.fillRect(x - 7, y - 29, 14, 3);
  // the flame / eye / drop on top
  const c = used ? '#4a4044' : D.col, fy = y - 35 - (used ? 0 : Math.round(pulse * 2));
  g.fillStyle = c;
  if (s.kind === 0) { g.fillRect(x - 3, fy, 6, 6); g.fillStyle = used ? '#3a3236' : '#fff6c0'; g.fillRect(x - 1, fy + 1, 2, 4); }
  else if (s.kind === 1) { g.fillRect(x - 2, fy - 2, 4, 8); g.fillRect(x - 4, fy + 2, 8, 4); if (!used && Math.random() < 0.3) particles.push({ x: x + rnd(-3, 3), y: fy, vx: rnd(-6, 6), vy: rnd(-40, -20), life: 0.5, max: 0.5, c: Math.random() < 0.5 ? '#ff3a30' : '#ffcf40', s: 1, g: -10 }); }
  else { g.fillRect(x - 2, fy, 4, 6); g.fillRect(x - 1, fy - 2, 2, 2); if (!used && Math.random() < 0.08) particles.push({ x, y: fy + 6, vx: 0, vy: 20, life: 0.6, max: 0.6, c: '#c01848', s: 1, g: 200 }); }
  // glyph on the pillar
  g.fillStyle = used ? '#2a2428' : D.col; g.globalAlpha = used ? 1 : 0.5 + pulse * 0.5;
  g.fillRect(x - 1, y - 22, 2, 8); g.fillRect(x - 3, y - 19, 6, 2);
  g.globalAlpha = 1;
  if (s.glow > 0) { g.globalAlpha = s.glow; g.fillStyle = D.col; g.fillRect(x - 6, y - 40, 12, 34); g.globalAlpha = 1; }
}

function drawDrone(g, d, kind, t, over, face) {
  const x = Math.round(d.x), y = Math.round(d.y + Math.sin(t / 220) * 2);
  if (kind === 1) { // Mender Wisp: a green spark with a soft halo
    const gr = g.createRadialGradient(x, y, 0, x, y, 9);
    gr.addColorStop(0, '#c8ffc0cc'); gr.addColorStop(1, '#7cff6a00');
    g.fillStyle = gr; g.fillRect(x - 9, y - 9, 18, 18);
    g.fillStyle = '#eaffe0'; g.fillRect(x - 1, y - 1, 3, 3);
    if (Math.random() < 0.15) particles.push({ x, y, vx: rnd(-8, 8), vy: rnd(5, 20), life: 0.5, max: 0.5, c: '#7cff6a', s: 1, g: 0 });
  } else if (kind === 2) { // Gun Drone: a little saucer with a blinking eye
    g.fillStyle = '#3a4048'; g.fillRect(x - 5, y - 1, 10, 3);
    g.fillStyle = '#6a7480'; g.fillRect(x - 3, y - 3, 6, 2);
    g.fillStyle = over ? '#ff4040' : Math.floor(t / 400) % 2 ? '#40fff0' : '#208080'; g.fillRect(x + face * 2 - 1, y, 2, 1);
    g.fillStyle = '#c0c8d0'; g.fillRect(x + face * 5, y, face * 3, 1);
    if (over && Math.random() < 0.5) particles.push({ x: x + rnd(-4, 4), y: y + 2, vx: 0, vy: 30, life: 0.3, max: 0.3, c: '#ffcf40', s: 1, g: 0 });
  } else { // Magpie: black and white bird, flapping
    const flap = Math.floor(t / 110) % 2;
    g.fillStyle = '#14141c'; g.fillRect(x - 3, y - 1, 6, 3); g.fillRect(x + face * 3 - (face < 0 ? 2 : 0), y - 2, 2, 2);
    g.fillStyle = '#f0f0f0'; g.fillRect(x - 1, y, 3, 1);
    g.fillStyle = '#2a3a6a'; g.fillRect(x - face * 4 - (face > 0 ? 2 : 0), y, 3, 1);
    g.fillStyle = '#14141c'; g.fillRect(x - 2, flap ? y - 3 : y + 2, 4, 1);
    g.fillStyle = '#ffcf40'; g.fillRect(x + face * 5 - (face < 0 ? 0 : 0), y - 1, 1, 1);
    if (over && Math.random() < 0.2) particles.push({ x, y, vx: rnd(-10, 10), vy: rnd(10, 30), life: 0.5, max: 0.5, c: '#ffcf40', s: 1, g: 100 });
  }
}

// ---------------- HUD layer ----------------
function drawUltSlot(x, y, sw, s, t) {
  const pct = clamp(s.pct / 100, 0, 1), ready = pct >= 1, on = s.on > 0;
  box(x, y, sw, sw);
  // charge fills from the bottom like rising blood
  const fh = Math.round((sw - 6) * pct);
  hx.fillStyle = on ? 'rgba(255,90,122,0.55)' : ready ? `rgba(255,58,90,${0.35 + 0.25 * Math.sin(t / 140)})` : 'rgba(160,20,40,0.45)';
  hx.fillRect(x + 3, y + sw - 3 - fh, sw - 6, fh);
  if (ready || on) { hx.strokeStyle = on ? '#ffffff' : '#ff3a5a'; hx.lineWidth = 2; hx.strokeRect(x + 2, y + 2, sw - 4, sw - 4); }
  hx.globalAlpha = ready || on ? 1 : 0.55;
  txt(s.icon, x + sw / 2, y + sw / 2 + 8, '#fff', 20, 'center', false);
  hx.globalAlpha = 1;
  txt(s.k, x + 4, y + 12, '#c9b0a0', 10);
  txt(on ? s.on.toFixed(0) + 's' : ready ? 'READY' : `${s.pct | 0}%`, x + sw / 2, y + sw - 5, on ? '#fff' : ready ? '#ff8aa0' : '#a07880', 9, 'center');
}

function pwHud(h, W, H, toScr, I, dt, t, sx, sy) {
  const L = lastSnap;
  if (!L || !level) return;
  // ult ready sting
  const up = myInfo ? myInfo[21] | 0 : 0;
  if (up >= 100 && pwUltWas < 100 && !isDead()) { SFX.play('ultready'); pwUltFlash = 1.2; floaters.push({ x: me.x + me.w / 2, y: me.y - 10, text: 'ULTIMATE READY', color: '#ff5a7a', big: true, t: 1.4, vy: -16 }); }
  pwUltWas = up;
  pwUltFlash = Math.max(0, pwUltFlash - dt);

  drawThermo(W, H, L, dt, t);

  // off-screen ping arrows at the screen edge
  for (const p of pings) {
    const [x, y] = toScr(p.x, p.y);
    if (x > 0 && x < W && y > 0 && y < H) continue;
    const cx = W / 2, cy = H / 2, a = Math.atan2(y - cy, x - cx);
    const ex = clamp(x, 26, W - 26), ey = clamp(y, 26, H - 26);
    hx.save(); hx.translate(ex, ey); hx.rotate(a);
    hx.globalAlpha = clamp(p.t / 0.6, 0, 1) * (0.6 + 0.4 * Math.sin(t / 120));
    hx.fillStyle = p.col; hx.beginPath(); hx.moveTo(12, 0); hx.lineTo(-6, -8); hx.lineTo(-2, 0); hx.lineTo(-6, 8); hx.fill();
    hx.restore(); hx.globalAlpha = 1;
    txt(p.icon, ex - Math.cos(a) * 16, ey - Math.sin(a) * 16 + 5, p.col, 12, 'center', false);
  }
  // shrine prompt
  if (pwShrineNear && !isDead()) {
    const { s, i, used } = pwShrineNear, D = S.SHRINES[s.kind];
    const [x, y] = toScr(s.x, s.y - 44);
    const key = (padIndex !== null ? padLabel('use') : keyLabel('use'));
    let line = used ? 'spent' : s.kind === 0 ? `${key} pay $${L.sr && L.sr[i] ? L.sr[i][1] : '?'} to gamble` : s.kind === 1 ? `${key} anger the pit` : `${key} bleed 20% max HP to reroll an item`;
    if (s.kind === 1 && L.wr) line = 'the pit is already angry';
    hx.font = "bold 12px 'Courier New', monospace";
    const bw = Math.min(W - 20, Math.max(240, hx.measureText(D.desc).width + 24));
    box(x - bw / 2, y - 46, bw, 52);
    txt(D.name, x, y - 30, D.col, 13, 'center');
    txt(D.desc, x, y - 16, '#c9b0a0', 11, 'center', false);
    txt(line, x, y - 2, used ? '#6a5a60' : '#fff', 12, 'center');
  }
  // wrath warning under the objective
  if (L.wr && Math.floor(t / 600) % 2) txt('☠ THE PIT IS ANGRY ☠', 24, 80, '#ff3a30', 12);
}

// The haunted thermometer: how deep you are in this descent, how far through this stage, and the curses you carry.
function drawThermo(W, H, L, dt, t) {
  const st = L.st || pwStage, dn = S.descentOf(st), sid = (st - 1) % S.DESCENT + 1;
  const ms = Math.min(2.4, 345 / level.W, 225 / level.H), mapBot = 92 + level.H * ms + 8;
  const top = mapBot + 30, bulbR = 13;
  const bot = Math.min(H - 40, top + 330) - bulbR; // where the tube meets the bulb
  if (bot - top < 90) return;
  const x = W - 40, tw = 14, span = bot - top;
  const target = clamp((sid - 1 + clamp((L.gp | 0) / 100, 0, 1)) / S.DESCENT, 0, 1);
  if (Math.abs(target - pwMerc) > 0.5) pwMerc = target;
  pwMerc += (target - pwMerc) * Math.min(1, dt * 2.5);
  const yOf = (f) => bot - f * span; // the deeper you sink, the hotter it gets: the blood rises toward the top
  hx.save();
  // backing plate, like old brass with a ghostly sheen
  hx.fillStyle = 'rgba(10,3,6,0.72)';
  hx.beginPath(); hx.roundRect ? hx.roundRect(x - 30, top - 24, 62, span + 24 + bulbR * 2 + 26, 10) : hx.rect(x - 30, top - 24, 62, span + 24 + bulbR * 2 + 26); hx.fill();
  hx.strokeStyle = '#4a141a'; hx.lineWidth = 2; hx.stroke();
  // header: the descent numeral
  txt(dn > 1 ? `DESCENT ${S.roman(dn)}` : 'DEPTH', x + 1, top - 10, dn > 1 ? '#ff5a7a' : '#c9b0a0', 9, 'center');
  // glass tube with biome bands (each stage tinted by its biome)
  for (let i = 0; i < S.DESCENT; i++) {
    const th = S.THEMES[(i + (dn - 1) * S.DESCENT) % S.THEMES.length];
    const y0 = yOf((i + 1) / S.DESCENT), y1 = yOf(i / S.DESCENT);
    hx.fillStyle = th.bg2; hx.globalAlpha = 0.9; hx.fillRect(x - tw / 2, y0, tw, y1 - y0);
    hx.fillStyle = th.glow; hx.globalAlpha = 0.3; hx.fillRect(x - tw / 2, y0, tw, y1 - y0);
  }
  hx.globalAlpha = 1;
  // mercury: blood red, brighter at the meniscus, lit by the biome you are in
  const theme = S.THEMES[(st - 1) % S.THEMES.length], my = yOf(pwMerc);
  const gr = hx.createLinearGradient(0, my, 0, bot + bulbR);
  gr.addColorStop(0, '#ff6a6a'); gr.addColorStop(0.08, '#e01830'); gr.addColorStop(1, '#6a0010');
  hx.fillStyle = gr; hx.fillRect(x - tw / 2 + 3, my, tw - 6, bot - my + 4);
  // the meniscus glows in the biome colour
  hx.shadowColor = theme.glow; hx.shadowBlur = 10 + 4 * Math.sin(t / 300);
  hx.fillStyle = theme.glow; hx.fillRect(x - tw / 2 + 3, my - 1, tw - 6, 2);
  hx.shadowBlur = 0;
  // bubbles rising through the mercury
  if (Math.random() < dt * 4) pwBubbles.push({ y: bot + 6, x: rnd(-2, 2), s: Math.random() < 0.3 ? 2 : 1, v: rnd(10, 26) });
  for (const b of pwBubbles) { b.y -= b.v * dt; hx.fillStyle = 'rgba(255,190,190,0.6)'; hx.fillRect(x + b.x - b.s / 2, b.y, b.s, b.s); }
  pwBubbles = pwBubbles.filter((b) => b.y > my + 2);
  // glass: outline and a highlight
  hx.strokeStyle = '#c9b0a0'; hx.globalAlpha = 0.55; hx.lineWidth = 1;
  hx.strokeRect(x - tw / 2 + 0.5, top - 4.5, tw - 1, span + 6);
  hx.fillStyle = '#ffffff'; hx.globalAlpha = 0.18; hx.fillRect(x - tw / 2 + 2, top - 2, 1, span);
  hx.globalAlpha = 1;
  // ticks + stage numbers, the current one lit
  for (let i = 0; i <= S.DESCENT; i++) {
    const y = Math.round(yOf(i / S.DESCENT)) + 0.5, major = i % 3 === 0;
    hx.strokeStyle = '#c9b0a0'; hx.globalAlpha = major ? 0.8 : 0.4;
    hx.beginPath(); hx.moveTo(x + tw / 2, y); hx.lineTo(x + tw / 2 + (major ? 6 : 3), y); hx.stroke();
  }
  hx.globalAlpha = 1;
  for (let i = 0; i < S.DESCENT; i++) {
    const n = i + 1 + (dn - 1) * S.DESCENT, y = (yOf((i + 0.5) / S.DESCENT)) + 3, cur = i + 1 === sid;
    if (cur || i % 3 === 2 || i === 0) txt(String(n), x - tw / 2 - 4, y, cur ? '#ffffff' : i + 1 < sid ? '#8a6a70' : '#5a4048', cur ? 10 : 8, 'right', cur);
    if (cur) { hx.fillStyle = theme.glow; hx.fillRect(x - tw / 2 - 2, y - 4, 2, 2); }
  }
  // the bulb: a skull of glass full of blood
  const by = bot + bulbR - 2;
  const bg = hx.createRadialGradient(x - 3, by - 3, 1, x, by, bulbR);
  bg.addColorStop(0, '#ff8080'); bg.addColorStop(0.4, '#c01020'); bg.addColorStop(1, '#4a0008');
  hx.fillStyle = bg; hx.beginPath(); hx.arc(x, by, bulbR, 0, Math.PI * 2); hx.fill();
  hx.strokeStyle = '#c9b0a0'; hx.globalAlpha = 0.6; hx.stroke(); hx.globalAlpha = 1;
  // skull face
  hx.fillStyle = '#1a0004';
  hx.fillRect(x - 6, by - 4, 4, 4); hx.fillRect(x + 2, by - 4, 4, 4); hx.fillRect(x - 1, by + 1, 2, 3);
  for (let i = -4; i <= 3; i += 2) hx.fillRect(x + i, by + 6, 1, 3);
  const eye = 0.5 + 0.5 * Math.sin(t / 260);
  hx.fillStyle = theme.glow; hx.globalAlpha = 0.4 + eye * 0.6;
  hx.fillRect(x - 5, by - 3, 2, 2); hx.fillRect(x + 3, by - 3, 2, 2);
  hx.globalAlpha = 1;
  // ghost wisps drifting up from the bulb
  if (Math.random() < dt * 1.5) pwWisps.push({ x: x + rnd(-8, 8), y: by - 6, t: 0, max: rnd(2, 3.5), ph: rnd(0, 6) });
  for (const w of pwWisps) {
    w.t += dt; w.y -= 14 * dt;
    const a = Math.sin((w.t / w.max) * Math.PI) * 0.35, wx = w.x + Math.sin(w.t * 2 + w.ph) * 8;
    hx.globalAlpha = a; hx.fillStyle = '#d8e8ff';
    hx.beginPath(); hx.arc(wx, w.y, 3, Math.PI, 0); hx.lineTo(wx + 3, w.y + 4); hx.lineTo(wx + 1, w.y + 2); hx.lineTo(wx - 1, w.y + 4); hx.lineTo(wx - 3, w.y + 2); hx.fill();
    hx.fillStyle = '#000'; hx.fillRect(wx - 2, w.y - 1, 1, 1); hx.fillRect(wx + 1, w.y - 1, 1, 1);
  }
  hx.globalAlpha = 1;
  pwWisps = pwWisps.filter((w) => w.t < w.max);
  // depth in fathoms under the bulb
  txt(`${(st * 333).toLocaleString()} ft`, x + 1, by + bulbR + 14, '#c9b0a0', 9, 'center');
  // curses carried, stacked down the left of the tube
  if (pwCurses.length) {
    pwCurses.forEach((id, i) => {
      const C = S.CURSES.find((c) => c.id === id); if (!C) return;
      const cy = top + 6 + i * 18;
      hx.globalAlpha = pwDescentFlash > 0 && i === pwCurses.length - 1 ? 0.5 + 0.5 * Math.sin(t / 80) : 0.9;
      txt(C.icon, x + 22, cy + 4, C.col, 12, 'center', false);
    });
    hx.globalAlpha = 1;
  }
  pwDescentFlash = Math.max(0, pwDescentFlash - dt);
  // the stage being finished glows
  if ((L.gp | 0) >= 100 && Math.floor(t / 300) % 2) { hx.fillStyle = '#7cff6a'; hx.fillRect(x - tw / 2 - 2, yOf(sid / S.DESCENT) - 1, tw + 4, 2); }
  hx.restore();
}

// ---------------- results: awards ----------------
function pwOver(m) {
  const host = document.getElementById('awards');
  if (!host) return;
  host.innerHTML = '';
  const cards = [];
  for (const r of m.results || []) for (const a of r.aw || []) { const A = S.AWARDS[a]; if (A) cards.push({ A, r }); }
  for (const { A, r } of cards) {
    const d = document.createElement('div'); d.className = 'award' + (r.id === myId ? ' mine' : '');
    const c = S.CLASSES[r.cls];
    d.innerHTML = `<div class="aw-icon">${A.icon}</div><div class="aw-name">${A.name}</div><div class="aw-who" style="color:${c ? c.color : '#fff'}">${escapeHtml(r.name || '?')}</div><div class="aw-desc">${A.desc}</div>`;
    host.append(d);
  }
  host.style.display = cards.length ? '' : 'none';
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
