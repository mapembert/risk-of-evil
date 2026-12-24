// ===== Level hazards and biome mechanics (client): drawing, sounds and syncing (server: hazards.js) =====
// geysers and blades run on the server clock, so both sides agree without any messages;
// spikes and crumbling ledges change state through the snapshot string `hs`.
let hzFalls = [], hzInit = false, hzWasWet = false, hzTide = null, hzGl = { g: 0, f: 0 }, hzSnow = [];
const GEY_H = 80, GEY_ERUPT = 1.0, GEY_WARN = 1.1;

function hzTime() { return offset === null ? 0 : (performance.now() - offset) / 1000; }

// called from loadLevel before the map is pre-rendered; returns the tiles to put back afterwards
function hzLoad(m) {
  level.hz = (m.hz || []).map((a) => {
    switch (a[0]) {
      case 0: return { k: 0, x: a[1], y: a[2], per: a[3] / 100, ph: a[4] / 100, on: false, warnT: 0 };
      case 1: return { k: 1, x: a[1], y: a[2], fy: a[3], ice: !!a[4], st: 0, grow: 1 };
      case 2: return { k: 2, x: a[1], y: a[2], len: a[3], amp: a[4] / 100, w: a[5] / 1000, ph: a[6] / 100, s: 0, trail: [] };
      case 3: {
        const cells = []; for (let i = 0; i < a[2].length; i += 2) cells.push([a[2][i], a[2][i + 1]]);
        return { k: 3, v: a[1], cells, st: 0, ice: !!a[3], x0: cells[0][0] * TILE, x1: (cells[cells.length - 1][0] + 1) * TILE, y: cells[0][1] * TILE };
      }
      case 4: return { k: 4, x0: a[1], x1: a[2], y: a[3], dir: a[4] };
      case 5: {
        const pairs = (f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
        const cells = pairs(a[2]), inner = pairs(a[3]);
        return { k: 5, d: a[1], cells, inner, st: level.tiles[cells[0][1] * level.W + cells[0][0]] === 0 ? 1 : 0, hits: 0, x: cells[0][0] * TILE + TILE / 2, y: (cells[0][1] + 1) * TILE };
      }
      case 6: return { k: 6, x: a[1], w: a[2], y0: a[3], fy: a[4], per: a[5] / 100, ph: a[6] / 100, ls: 0 };
      case 7: return { k: 7, x0: a[1], y0: a[2], x1: a[3], y1: a[4], w: a[5], per: a[6] / 100, ph: a[7] / 100, saw: a[8] };
      case 8: return { k: 8, x: a[1], y: a[2], per: a[3] / 100, ph: a[4] / 100, ls: 0 };
      case 9: return { k: 9, cx: a[1], cy: a[2], ax: a[3], ay: a[4], w1: a[5] / 1000, w2: a[6] / 1000, ph: a[7] / 100,
        bits: Array.from({ length: 14 }, (_, i) => ({ r: 3 + Math.random() * 11, a: Math.random() * 6.3, s: 0.8 + Math.random() * 2, f: Math.random() * 6.3 })) };
      case 10: return { k: 10, x: a[1], y: a[2], dir: a[3], len: a[4], per: a[5] / 100, ph: a[6] / 100, tx: a[7], ty: a[8], ls: -1 };
      case 11: return { k: 11, x: a[1], y0: a[2], fy: a[3], per: a[4] / 100, ph: a[5] / 100, ls: 0 };
      case 12: return { k: 12, x: a[1], y: a[2], st: 0 };
    }
    return { k: 9 };
  });
  level.water = m.water || [];
  level.ice = !!m.ice;
  level.gust = m.gust ? { per: m.gust[0] / 100, ph: m.gust[1] / 100 } : null;
  level.flt = m.flt ? { per: m.flt[0] / 100, ph: m.flt[1] / 100 } : null;
  level.platList = level.hz.filter((h) => h.k === 7);
  level.plats = level.platList.length ? [] : null;
  level.wind = 0; level.float = 0; hzTide = null; hzGl = { g: 0, f: 0 };
  if (me) { me.ride = null; me.root = 0; me.silT = 0; }
  const belts = level.hz.filter((h) => h.k === 4).map((h) => [h.x0, h.x1, h.y, h.dir]);
  level.belts = belts.length ? belts : null;
  hzFalls = []; hzInit = false; hzWasWet = false;
  const restore = [];
  for (const h of level.hz) if (h.k === 3) {
    h.st = level.tiles[h.cells[0][1] * level.W + h.cells[0][0]] === 0 ? 2 : 0;
    for (const [x, y] of h.cells) { const i = y * level.W + x; restore.push([i, level.tiles[i]]); level.tiles[i] = 0; }
  }
  return restore;
}
function hzFromSnap(hs) {
  if (!level || !level.hz) return;
  for (let i = 0; i < level.hz.length && i < hs.length; i++) {
    const h = level.hz[i], st = +hs[i];
    if (h.k !== 1 && h.k !== 3 && h.k !== 5 && h.k !== 12) continue;
    if (st === h.st) continue;
    const quiet = !hzInit;
    if (h.k === 12) { h.st = st; continue; }
    if (h.k === 5) { h.st = st; hzOpenSecret(h); continue; }
    if (h.k === 1) {
      if (st === 1 && !quiet) { SFX.play('creak', h.x, h.y); burst(h.x, h.y + 2, h.ice ? '#dff6ff' : '#b8a888', 6, 30, 0.6, 200); }
      if (st === 2 && !quiet) hzFalls.push({ x: h.x, y: h.y, vy: 0, fy: h.fy, ice: h.ice });
      if (st === 0) h.grow = quiet ? 1 : 0;
      if (st === 2) h.grow = 0;
    } else {
      for (const [x, y] of h.cells) level.tiles[y * level.W + x] = st === 2 ? 0 : h.v;
      if (st === 2 && !quiet) {
        SFX.play(h.ice ? 'shatter' : 'crumble', (h.x0 + h.x1) / 2, h.y);
        for (const [x] of h.cells) burst(x * TILE + 8, h.y + 2, h.ice ? '#dff6ff' : level.theme.plat, h.ice ? 9 : 5, 50, 0.9, 400);
        if (h.ice) burst((h.x0 + h.x1) / 2, h.y + 18, '#9fdcff', 14, 70, 0.6, 300);
      }
      if (st === 0 && !quiet) burst((h.x0 + h.x1) / 2, h.y + 2, level.theme.glow, 10, 30, 0.6, -20);
    }
    h.st = st;
  }
  hzInit = true;
}

// ---------------- drawing (world space, behind the players) ----------------
function drawHazards(g, t, dt, sx, sy) {
  if (!level.hz || !level.hz.length) return;
  const T = hzTime(), th = level.theme;
  const vis = (x, y, m = 120) => x > sx - m && x < sx + VW + m && y > sy - m && y < sy + VH + m;
  for (const h of level.hz) {
    switch (h.k) {
      case 0: drawGeyser(g, h, T, t, dt, vis(h.x, h.y)); break;
      case 1: if (vis(h.x, h.y, 60) || vis(h.x, h.fy, 60)) drawSpike(g, h, t, dt); break;
      case 2: drawBlade(g, h, T, t, vis(h.x, h.y + h.len / 2, h.len + 40)); break;
      case 3: if (vis(h.x0, h.y, 160)) drawCrumble(g, h, t, th); break;
      case 4: if (vis(h.x0, h.y, 200)) drawBelt(g, h, t, th); break;
      case 5: if (!h.st && vis(h.x, h.y, 40)) drawCracks(g, h, t, th); break;
      case 6: drawCrusher(g, h, T, t, vis(h.x, (h.y0 + h.fy) / 2, (h.fy - h.y0) / 2 + 40)); break;
      case 7: { const [x, y] = S.HZC.plat(h, T); if (vis(x, y, 80) || vis(h.x0, h.y0, 80) || vis(h.x1, h.y1, 80)) drawPlat(g, h, x, y, t, th); break; }
      case 8: drawHands(g, h, T, t, vis(h.x, h.y, 60)); break;
      case 9: { const [x, y] = S.HZC.page(h, T); if (vis(x, y, 40)) drawPages(g, h, x, y, t, dt); break; }
      case 10: drawArrows(g, h, T, t, vis(h.x, h.y, 40) || vis(h.x - h.len, h.y, 40)); break;
      case 11: drawDebris(g, h, T, t, vis(h.x, h.fy, 80) || vis(h.x, h.y0, 80)); break;
      case 12: if (!h.st && vis(h.x, h.y, 30)) drawBarrel(g, h, t, th); break;
    }
  }
  // falling spikes
  for (const f of hzFalls) {
    f.vy = Math.min(600, f.vy + 900 * dt); f.y += f.vy * dt;
    if (f.y + 14 >= f.fy) {
      f.done = true;
      SFX.play('shatter', f.x, f.fy);
      burst(f.x, f.fy - 2, f.ice ? '#dff6ff' : '#e8dcc0', 16, 90, 0.7, 500);
      burst(f.x, f.fy - 2, f.ice ? '#80e0ff' : '#8a7a68', 8, 50, 0.5, 300);
      if (me && Math.abs(me.x - f.x) < 140 && Math.abs(me.y - f.fy) < 100) cam.shake = Math.max(cam.shake, 3);
      continue;
    }
    spikeShape(g, f.x, f.y, 1, f.ice, 1);
    g.fillStyle = f.ice ? 'rgba(220,245,255,0.25)' : 'rgba(232,220,192,0.2)'; g.fillRect(f.x - 1, f.y - 16, 2, 14);
  }
  hzFalls = hzFalls.filter((f) => !f.done);
}

function drawGeyser(g, h, T, t, dt, vis) {
  const ph = ((T + h.ph) % h.per + h.per) % h.per, eruptAt = h.per - GEY_ERUPT, warnAt = eruptAt - GEY_WARN;
  const on = ph >= eruptAt, warn = ph >= warnAt && !on, x = h.x, y = h.y;
  if (on && !h.on && vis) {
    SFX.play('geyser', x, y);
    if (me && Math.abs(me.x - x) < 160 && Math.abs(me.y - y) < 120) cam.shake = Math.max(cam.shake, 4);
    burst(x, y - 4, '#ffb040', 14, 140, 0.7, 400);
  }
  h.on = on;
  if (!vis) return;
  // the vent: a glowing crack in the floor
  const pulse = 0.5 + 0.5 * Math.sin(t / 300 + h.ph);
  g.fillStyle = '#1a0604'; g.fillRect(x - 6, y - 1, 12, 3);
  g.fillStyle = `rgba(255,${90 + 60 * pulse | 0},30,${0.6 + 0.4 * pulse})`; g.fillRect(x - 4, y - 1, 8, 1);
  g.fillStyle = '#3a1208'; g.fillRect(x - 8, y - 2, 3, 2); g.fillRect(x + 5, y - 2, 3, 2);
  addLight(x, y - 2, 18, '255,110,40', 0.35);
  if (warn) {
    const k = (ph - warnAt) / GEY_WARN; // 0..1
    // bubbling: blobs pop up faster and higher as it builds, the floor glows red
    if (Math.random() < 0.3 + k * 0.6) particles.push({ x: x + rnd(-5, 5), y: y - 2, vx: rnd(-10, 10), vy: -rnd(30, 60 + 140 * k), life: 0.4, max: 0.4, c: Math.random() < 0.5 ? '#ff7a20' : '#ffd060', s: Math.random() < 0.4 ? 2 : 1, g: 400 });
    g.fillStyle = `rgba(255,60,30,${0.12 + 0.3 * k})`; g.fillRect(x - 10, y - GEY_H, 20, GEY_H);
    g.strokeStyle = `rgba(255,80,40,${0.5 + 0.5 * Math.sin(t / 60)})`; g.lineWidth = 1;
    g.strokeRect(x - 10 + 0.5, y - GEY_H + 0.5, 19, GEY_H - 1);
    addLight(x, y - 6, 30 + 30 * k, '255,80,30', 0.5 + 0.4 * k);
    if (!h.warnT && me && Math.abs(me.x - x) < 300 && Math.abs(me.y - y) < 200) SFX.play('bubble', x, y);
    h.warnT = 1;
  } else h.warnT = 0;
  if (on) {
    const k = (ph - eruptAt) / GEY_ERUPT, rise = Math.min(1, k * 6), fade = k > 0.8 ? (1 - k) / 0.2 : 1;
    const top = y - GEY_H * rise;
    g.save(); g.globalAlpha = fade;
    for (let yy = y; yy > top; yy -= 4) {
      const u = (y - yy) / GEY_H, wob = Math.sin(yy / 6 + t / 40) * 2, w = 6 + 4 * Math.sin(u * 3 + t / 70) * (1 - u) + (1 - u) * 3;
      g.fillStyle = u < 0.35 ? '#fff0b0' : u < 0.7 ? '#ffb030' : '#ff5a1f';
      g.fillRect(x - w + wob | 0, yy - 4 | 0, w * 2 | 0, 4);
      g.fillStyle = '#fff8e0'; g.fillRect(x - w * 0.35 + wob | 0, yy - 4 | 0, Math.max(1, w * 0.7) | 0, 4);
    }
    g.restore();
    if (Math.random() < 0.8) particles.push({ x: x + rnd(-6, 6), y: top + rnd(0, 10), vx: rnd(-50, 50), vy: -rnd(40, 120), life: 0.6, max: 0.6, c: Math.random() < 0.5 ? '#ffb040' : '#ff5a1f', s: 2, g: 300 });
    addLight(x, y - GEY_H / 2, 90, '255,140,40', 1.1 * fade);
  }
}

function spikeShape(g, x, y, grow, ice, a) {
  const L = 14 * grow, w = 4 * grow;
  if (L < 1) return;
  g.globalAlpha = a;
  g.fillStyle = ice ? '#9ad8f0' : '#c8b898';
  g.beginPath(); g.moveTo(x - w, y); g.lineTo(x + w, y); g.lineTo(x, y + L); g.closePath(); g.fill();
  g.fillStyle = ice ? '#f0fcff' : '#f0e6d0';
  g.beginPath(); g.moveTo(x - w, y); g.lineTo(x - w * 0.2, y); g.lineTo(x, y + L); g.closePath(); g.fill();
  if (!ice) { g.fillStyle = '#7a6a58'; g.fillRect(x - w | 0, y | 0, w * 2 | 0, 2); }
  g.globalAlpha = 1;
}
function drawSpike(g, h, t, dt) {
  if (h.st === 2 && h.grow >= 1) h.grow = 0;
  if (h.st === 0 && h.grow < 1) h.grow = Math.min(1, h.grow + dt * 1.2);
  if (h.st === 2) { // regrowing stub
    spikeShape(g, h.x, h.y, 0.25, h.ice, 0.5);
    return;
  }
  let x = h.x;
  if (h.st === 1) {
    x += Math.sin(t / 18) * 1.5;
    if (Math.random() < 0.3) particles.push({ x: h.x + rnd(-5, 5), y: h.y + 2, vx: 0, vy: 20, life: 0.6, max: 0.6, c: h.ice ? '#dff6ff' : '#a89878', s: 1, g: 300 });
    // where it will land
    g.fillStyle = `rgba(255,70,50,${0.35 + 0.3 * Math.sin(t / 50)})`;
    for (let yy = h.y + 16; yy < h.fy; yy += 6) g.fillRect(h.x - 0.5, yy, 1, 3);
    g.fillRect(h.x - 6, h.fy - 1, 12, 1);
  }
  spikeShape(g, x, h.y, h.grow, h.ice, 1);
  if (h.ice) addLight(h.x, h.y + 6, 14, '140,220,255', 0.25);
}

function drawBlade(g, h, T, t, vis) {
  const a = h.amp * Math.sin(h.w * T + h.ph), tx = h.x + Math.sin(a) * h.len, ty = h.y + Math.cos(a) * h.len;
  // swoosh as it sweeps through the bottom of its swing near you
  const s = Math.sign(a);
  if (s !== h.s && h.s !== 0 && vis && me && Math.hypot(me.x - h.x, me.y - (h.y + h.len)) < 260) SFX.play('swish', tx, ty);
  h.s = s;
  h.trail.unshift(a); if (h.trail.length > 6) h.trail.pop();
  if (!vis) return;
  // mount
  g.fillStyle = '#2a2420'; g.fillRect(h.x - 6, h.y, 12, 4);
  g.fillStyle = '#8a7a60'; g.fillRect(h.x - 2, h.y + 1, 4, 4);
  // arm (chain links)
  const n = Math.floor(h.len / 6);
  for (let i = 1; i < n; i++) {
    const f = i / n, cx = h.x + Math.sin(a) * h.len * f, cy = h.y + Math.cos(a) * h.len * f;
    g.fillStyle = i % 2 ? '#6a6460' : '#4a4440'; g.fillRect(cx - 1 | 0, cy - 1 | 0, 2, 3);
  }
  // motion ghosts
  for (let i = 1; i < h.trail.length; i += 1) {
    const b = h.trail[i];
    if (Math.abs(b - a) < 0.02) continue;
    bladeShape(g, h.x + Math.sin(b) * h.len, h.y + Math.cos(b) * h.len, b, 0.18 * (1 - i / h.trail.length));
  }
  bladeShape(g, tx, ty, a, 1);
  addLight(tx, ty, 26, '255,230,200', 0.3);
}
function bladeShape(g, x, y, a, alpha) {
  g.save(); g.translate(x, y); g.rotate(-a); g.globalAlpha = alpha;
  // a crescent axe-head hanging under the arm
  g.fillStyle = '#9aa0a8';
  g.beginPath(); g.arc(0, -2, 13, 0.15 * Math.PI, 0.85 * Math.PI); g.arc(0, -8, 11, 0.8 * Math.PI, 0.2 * Math.PI, true); g.closePath(); g.fill();
  g.strokeStyle = '#f4f8ff'; g.lineWidth = 1.5;
  g.beginPath(); g.arc(0, -2, 13, 0.18 * Math.PI, 0.82 * Math.PI); g.stroke();
  g.fillStyle = '#3a3430'; g.fillRect(-3, -4, 6, 5);
  g.fillStyle = '#c04030'; g.fillRect(-1, -3, 2, 2);
  g.restore();
}

function drawCrumble(g, h, t, th) {
  if (h.ice) return drawThinIce(g, h, t);
  if (h.st === 2) { // a faint outline: it will come back
    g.strokeStyle = hexA(th.plat, 0.25 + 0.1 * Math.sin(t / 200)); g.setLineDash([3, 3]); g.lineWidth = 1;
    g.strokeRect(h.x0 + 0.5, h.y + 0.5, h.x1 - h.x0 - 1, 3); g.setLineDash([]);
    return;
  }
  const shake = h.st === 1;
  for (const [x] of h.cells) {
    const px = x * TILE + (shake ? Math.round(Math.sin(t / 25 + x) * 1.2) : 0), py = h.y + (shake ? Math.round(Math.sin(t / 31 + x * 3)) : 0);
    g.fillStyle = th.plat; g.fillRect(px, py, TILE, 4);
    g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(px, py, TILE, 1);
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(px, py + 4, TILE, 1);
    // cracks
    g.fillStyle = 'rgba(0,0,0,0.6)';
    const k = hash(x, h.y) * 10 | 0;
    g.fillRect(px + 3 + k % 5, py, 1, 2); g.fillRect(px + 4 + k % 5, py + 2, 1, 2); g.fillRect(px + 10 - k % 3, py + 1, 1, 3);
    // crumbs hanging below
    g.fillStyle = th.plat; g.fillRect(px + 5 + k % 6, py + 5, 2, 1 + (k & 1));
    if (shake && Math.random() < 0.15) particles.push({ x: px + rnd(0, 16), y: py + 5, vx: rnd(-8, 8), vy: 10, life: 0.6, max: 0.6, c: th.plat, s: 1, g: 400 });
  }
}

function drawBelt(g, h, t, th) {
  const y = h.y, w = h.x1 - h.x0, off = ((t / 1000 * 40 * h.dir) % 8 + 8) % 8;
  g.fillStyle = '#1e1a14'; g.fillRect(h.x0, y, w, 4);
  g.fillStyle = '#3a3226'; g.fillRect(h.x0, y + 1, w, 2);
  g.save(); g.beginPath(); g.rect(h.x0, y - 1, w, 6); g.clip();
  g.fillStyle = hexA(th.glow, 0.7);
  for (let x = h.x0 - 8 + off; x < h.x1 + 8; x += 8) {
    if (h.dir > 0) { g.fillRect(x | 0, y + 1, 1, 1); g.fillRect((x | 0) + 1, y + 2, 1, 1); g.fillRect(x | 0, y + 3, 1, 1); }
    else { g.fillRect((x | 0) + 1, y + 1, 1, 1); g.fillRect(x | 0, y + 2, 1, 1); g.fillRect((x | 0) + 1, y + 3, 1, 1); }
  }
  g.restore();
  // rollers at the ends
  for (const ex of [h.x0, h.x1]) {
    g.fillStyle = '#5a4a2a'; g.beginPath(); g.arc(ex, y + 2, 3, 0, Math.PI * 2); g.fill();
    const a = t / 150 * h.dir; g.fillStyle = th.glow; g.fillRect(ex + Math.cos(a) * 2 - 0.5 | 0, y + 2 + Math.sin(a) * 2 - 0.5 | 0, 1, 1);
  }
}

// ---------------- water (drawn in front of everything in it) ----------------
function drawWater(g, t, dt, sx, sy) {
  if (!level.water || !level.water.length) return;
  for (const w of level.water) {
    const [x0, y0, x1, y1] = w;
    if (x1 < sx || x0 > sx + VW || y1 < sy || y0 > sy + VH) continue;
    const a0 = Math.max(x0, sx - 4) & ~1, a1 = Math.min(x1, sx + VW + 4), cold = !!w[4];
    g.fillStyle = cold ? 'rgba(90,170,230,0.5)' : 'rgba(20,120,140,0.38)';
    for (let x = a0; x < a1; x += 2) {
      const sur = y0 + Math.sin(x / 11 + t / 500) * 1.5 + Math.sin(x / 5 - t / 300) * 0.7;
      g.fillRect(x, sur, 2, y1 - sur);
    }
    g.fillStyle = cold ? 'rgba(230,250,255,0.75)' : 'rgba(160,255,240,0.55)';
    for (let x = a0; x < a1; x += 2) { const sur = y0 + Math.sin(x / 11 + t / 500) * 1.5 + Math.sin(x / 5 - t / 300) * 0.7; g.fillRect(x, sur | 0, 2, 1); }
    // caustic glints and bubbles
    g.fillStyle = 'rgba(200,255,250,0.18)';
    for (let i = 0; i < (a1 - a0) / 24; i++) { const gx = a0 + ((i * 53 + t / 40) % (a1 - a0)), gy = y0 + 5 + (i * 7 % Math.max(1, y1 - y0 - 6)); g.fillRect(gx | 0, gy | 0, 3, 1); }
    if (Math.random() < (a1 - a0) / 2000) particles.push({ x: rnd(a0, a1), y: y1 - 2, vx: 0, vy: -25, life: Math.min(1.5, (y1 - y0) / 25), max: 1.5, c: '#bff8f0', s: 1, g: -10 });
  }
  // splash when you go in or out
  if (me) {
    const wet = !!me.wet;
    if (wet !== hzWasWet) { burst(me.x + me.w / 2, me.y + me.h * 0.5, '#bff8f0', 12, 80, 0.5, 400); SFX.play('splash', me.x, me.y); }
    if (wet && Math.random() < 0.05) particles.push({ x: me.x + me.w / 2, y: me.y + 3, vx: rnd(-5, 5), vy: -30, life: 0.8, max: 0.8, c: '#dffcff', s: 1, g: -20 });
    hzWasWet = wet;
  }
}

// ice: frost puffs as you skid
function hzIceFx() {
  if (!level.ice || !me || !me.onGround || Math.abs(me.vx) < 40) return;
  if (Math.random() < 0.3) particles.push({ x: me.x + me.w / 2 - Math.sign(me.vx) * 4, y: me.y + me.h - 1, vx: -me.vx * 0.2 + rnd(-10, 10), vy: -rnd(5, 20), life: 0.4, max: 0.4, c: '#e8faff', s: 1, g: 60 });
}

// ---- secret rooms: a cracked face in a brick alcove; shoot it a few times or blow it up
function hzSealed(c) { return c.sec != null && level.hz && level.hz[c.sec] && !level.hz[c.sec].st; }
function hzRebuildMap() { // the walls are prerendered: redraw them (crumbling ledges stay out of the bake)
  const saved = [];
  for (const h of level.hz) if (h.k === 3) for (const [x, y] of h.cells) { const i = y * level.W + x; saved.push([i, level.tiles[i]]); level.tiles[i] = 0; }
  buildMap(); buildMini();
  for (const [i, v] of saved) level.tiles[i] = v;
}
function hzOpenSecret(h) {
  for (const [x, y] of h.cells.concat(h.inner)) level.tiles[y * level.W + x] = 0;
  hzRebuildMap();
}
function drawCracks(g, h, t, th) {
  const fresh = h.hits || 0;
  for (const [x, y] of h.cells) {
    const px = x * TILE, py = y * TILE, k = hash(x * 3, y * 7) * 100 | 0;
    g.fillStyle = 'rgba(0,0,0,0.55)';
    // a jagged crack running down the face, worse with each hit
    let cx = px + 5 + k % 6;
    for (let yy = 0; yy < TILE; yy += 2) { cx += ((hash(x + yy, y * 5) * 3) | 0) - 1; cx = Math.max(px + 2, Math.min(px + 13, cx)); g.fillRect(cx, py + yy, 1, 2); }
    g.fillRect(px + 2 + k % 4, py + 4 + k % 5, 3, 1); g.fillRect(px + 9, py + 10 - k % 4, 4, 1);
    if (fresh >= 1) { g.fillRect(px + 11 - k % 3, py + 1, 1, 6); g.fillRect(px + 3, py + 12, 5, 1); }
    if (fresh >= 2) { g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(px + 6, py + 6, 3, 3); g.fillRect(px + 1, py + 8, 3, 1); }
    if (fresh >= 3) { g.fillStyle = 'rgba(255,220,150,0.35)'; g.fillRect(px + 7, py + 7, 1, 1); }
  }
  // dust trickles from the crack now and then: a hint that something is behind it
  if (Math.random() < 0.02) { const [x, y] = h.cells[Math.random() < 0.5 ? 0 : 1]; particles.push({ x: x * TILE + rnd(3, 13), y: y * TILE + rnd(2, 14), vx: h.d * rnd(5, 15), vy: rnd(0, 10), life: 0.9, max: 0.9, c: th.wall, s: 1, g: 200 }); }
}
function hzFx(f) {
  if (f[0] === 'hzc') {
    const h = level && level.hz && level.hz[f[1]]; if (!h) return;
    h.hits = f[2];
    SFX.play('crumble', h.x, h.y, 0.5);
    burst(h.x + h.d * 8, h.y - 16, level.theme.wall, 8, 70, 0.5, 400);
    burst(h.x + h.d * 8, h.y - 16, '#000', 3, 40, 0.4, 300);
  } else if (f[0] === 'secret') {
    const [, x, y] = f;
    SFX.play('boom', x, y); setTimeout(() => SFX.play('synergy'), 300);
    cam.shake = Math.max(cam.shake, 6);
    burst(x, y - 8, level.theme.wall, 40, 160, 1.1, 500);
    burst(x, y - 8, level.theme.wall2, 24, 110, 0.9, 400);
    burst(x, y - 8, '#ffe8a0', 16, 60, 1, -30);
    rings.push({ x, y: y - 8, r: 46, t: 0.6, max: 0.6, c: '#ffd860' });
    const h = level.hz.find((q) => q.k === 5 && q.x === x);
    if (h && !h.st) { h.st = 1; hzOpenSecret(h); }
    const near = me && Math.hypot(me.x - x, me.y - y) < 400;
    if (near) banner = { text: '✦ SECRET ROOM! ✦', sub: 'A hidden cache: pick one of three, free', t: 4, color: '#ffd860' };
    else addFeed('Someone found a secret room!', '#ffd860');
  }
}

// ================= round three hazards =================
// physics props for S.stepPlayer, read off the shared clock every step; the grasping hands root you here
function hzPhys() {
  if (!level || !level.hz) return;
  const T = hzTime();
  level.wind = level.gust ? S.HZC.gust(level.gust, T)[0] : 0;
  level.float = level.flt && S.HZC.float(level.flt, T)[0] === 2 ? 1 : 0;
  if (level.platList.length) level.plats = level.platList.map((h) => {
    const [x, y] = S.HZC.plat(h, T), o = h.pos || [x, y]; h.pos = [x, y];
    return { x, y, w: h.w, dx: x - o[0], dy: y - o[1] };
  });
  if (!me || isDead()) return;
  for (const h of level.hz) if (h.k === 8) {
    const [st, k] = S.HZC.hands(h, T);
    if (st !== 2 || k > 0.8) continue;
    const cyc = Math.floor((T + h.ph) / h.per);
    if (h.got === cyc || me.x + me.w < h.x - 10 || me.x > h.x + 10 || me.y + me.h < h.y - 16 || me.y > h.y) continue;
    h.got = cyc; me.root = 1; me.vx = 0; me.ride = null;
    SFX.play('grab', h.x, h.y);
    floaters.push({ x: me.x + me.w / 2, y: me.y - 6, text: 'grabbed!', color: '#7affd8', small: true, t: 1, vy: -16 });
  }
}
function hzSilenced() { return me && (me.silT || 0) > hzTime(); }

function drawCrusher(g, h, T, t, vis) {
  const [ext, ph] = S.HZC.crush(h, T);
  if (ph !== h.ls && vis && me && Math.abs(me.x - h.x) < 320 && Math.abs(me.y - h.fy) < 220) {
    if (ph === 2) { SFX.play('crush', h.x, h.fy); burst(h.x + h.w / 2, h.fy - 2, '#c8b890', 12, 90, 0.5, 400); if (Math.abs(me.x - h.x) < 120) cam.shake = Math.max(cam.shake, 4); }
  }
  if (ph === 1 && vis && Math.floor(T * 6) !== h.tk) { h.tk = Math.floor(T * 6); if (me && Math.abs(me.x - h.x) < 260 && Math.abs(me.y - h.fy) < 200) SFX.play('tick', h.x, h.y0); }
  h.ls = ph;
  if (!vis) return;
  const x = h.x, w = h.w, y0 = h.y0, span = h.fy - y0 - 6, bot = y0 + 6 + span * ext;
  const sh = ph === 1 ? Math.round(Math.sin(t / 18) * 1) : 0;
  // housing bolted to the ceiling, with a turning gear
  g.fillStyle = '#2c241a'; g.fillRect(x - 2, y0, w + 4, 7);
  g.fillStyle = '#6a5636'; g.fillRect(x - 1, y0 + 1, w + 2, 5);
  const a = (ph === 3 ? -1 : 1) * T * (ph ? 6 : 0.5);
  g.fillStyle = '#b89a50';
  for (let i = 0; i < 6; i++) { const q = a + i * Math.PI / 3; g.fillRect(x + w / 2 + Math.cos(q) * 4 - 1 | 0, y0 + 3 + Math.sin(q) * 4 - 1 | 0, 2, 2); }
  // the ram: a toothed iron block on a striped shaft
  const ry = bot - 7;
  if (ry > y0 + 6) { g.fillStyle = '#4a4036'; g.fillRect(x + w / 2 - 3, y0 + 6, 6, ry - y0 - 6); g.fillStyle = '#d0a030';
    for (let yy = y0 + 8; yy < ry; yy += 6) g.fillRect(x + w / 2 - 3, yy, 6, 2); }
  g.fillStyle = '#3a3a40'; g.fillRect(x + sh, ry, w, 7);
  g.fillStyle = '#7a7a86'; g.fillRect(x + sh, ry, w, 2);
  g.fillStyle = '#26262c'; for (let i = 0; i < w; i += 4) g.fillRect(x + sh + i, ry + 7, 2, 2);
  // the floor strip it hits: red and blinking while it ticks
  if (ph === 1) { g.fillStyle = `rgba(255,60,40,${0.25 + 0.25 * Math.sin(t / 40)})`; g.fillRect(x, h.fy - 2, w, 2); g.fillRect(x, y0 + 7, w, h.fy - y0 - 7 > 0 ? 1 : 0); }
  else { g.fillStyle = 'rgba(255,200,80,0.18)'; g.fillRect(x, h.fy - 1, w, 1); }
}

function drawPlat(g, h, x, y, t, th) {
  // the track: a faint rail with studs at the ends
  g.fillStyle = 'rgba(200,170,90,0.22)';
  if (h.x1 !== h.x0) g.fillRect(h.x0 + h.w / 2, h.y0 + 6, h.x1 - h.x0, 1); else g.fillRect(h.x0 + h.w / 2, h.y0 + 6, 1, h.y1 - h.y0);
  g.fillStyle = '#5a4a2a'; g.fillRect(h.x0 + h.w / 2 - 1, h.y0 + 5, 3, 3); g.fillRect(h.x1 + h.w / 2 - 1, h.y1 + 5, 3, 3);
  x = Math.round(x); y = Math.round(y);
  g.fillStyle = '#2c241a'; g.fillRect(x, y, h.w, 5);
  g.fillStyle = '#8a7444'; g.fillRect(x, y, h.w, 2);
  g.fillStyle = th.glow; g.fillRect(x + 2, y + 3, 1, 1); g.fillRect(x + h.w - 3, y + 3, 1, 1);
  g.fillStyle = '#3a3226'; g.fillRect(x + h.w / 2 - 1, y + 5, 2, 2);
  if (!h.saw) return;
  const sx = x + h.w / 2, sy = y - 6, a = t / 60;
  g.fillStyle = '#9aa0a8'; g.beginPath(); g.arc(sx, sy, 6, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#e8ecf4';
  for (let i = 0; i < 8; i++) { const q = a + i * Math.PI / 4; g.fillRect(sx + Math.cos(q) * 7 - 1 | 0, sy + Math.sin(q) * 7 - 1 | 0, 2, 2); }
  g.fillStyle = '#3a3430'; g.fillRect(sx - 1, sy - 1, 2, 2);
  g.fillStyle = '#5a4a2a'; g.fillRect(sx - 1, sy, 2, 6);
  if (Math.random() < 0.1) particles.push({ x: sx + rnd(-4, 4), y: sy + 4, vx: rnd(-40, 40), vy: -rnd(10, 40), life: 0.25, max: 0.25, c: '#ffd080', s: 1, g: 300 });
}

function drawHands(g, h, T, t, vis) {
  const [st, k] = S.HZC.hands(h, T);
  if (st === 2 && h.ls !== 2 && vis) { burst(h.x, h.y - 2, '#bff8f0', 10, 70, 0.5, 300); }
  h.ls = st;
  if (!vis) return;
  const x = h.x, y = h.y;
  // the mark: a pale sigil on the floor, always faintly there
  g.strokeStyle = `rgba(120,255,220,${st === 1 ? 0.5 + 0.4 * Math.sin(t / 50) : 0.14})`; g.lineWidth = 1;
  g.beginPath(); g.ellipse(x, y - 1, 11, 2.5, 0, 0, Math.PI * 2); g.stroke();
  if (st === 1) { // ripples and bubbles: something is coming up
    const r = (k * 14) % 12;
    g.strokeStyle = `rgba(190,255,240,${0.6 - r / 20})`; g.beginPath(); g.ellipse(x, y - 1, r, r / 4, 0, 0, Math.PI * 2); g.stroke();
    if (Math.random() < 0.3) particles.push({ x: x + rnd(-8, 8), y: y - 2, vx: 0, vy: -rnd(15, 35), life: 0.5, max: 0.5, c: '#bff8f0', s: 1, g: -10 });
  }
  if (st === 2) { // grey-green hands clawing up out of the floor
    const up = Math.min(1, k * 6) * (k > 0.8 ? Math.max(0, 1 - (k - 0.8) / 0.2) : 1);
    for (const [ox, lean, len] of [[-7, -0.3, 13], [-2, 0.1, 16], [4, -0.05, 15], [8, 0.35, 12]]) {
      const hgt = len * up, bx = x + ox, tx = bx + lean * hgt;
      g.fillStyle = '#5e7a6a'; g.fillRect(Math.min(bx, tx) | 0, y - hgt | 0, 3, hgt | 0);
      g.fillStyle = '#86a890'; g.fillRect(tx - 1 | 0, y - hgt - 2 | 0, 5, 3);
      g.fillStyle = '#c8e0d0'; g.fillRect(tx - 1 | 0, y - hgt - 4 | 0, 1, 2); g.fillRect(tx + 1 | 0, y - hgt - 5 | 0, 1, 3); g.fillRect(tx + 3 | 0, y - hgt - 4 | 0, 1, 2);
    }
    addLight(x, y - 6, 26, '100,255,200', 0.35 * up);
  }
}

function drawPages(g, h, x, y, t, dt) {
  const T = t / 1000;
  for (const b of h.bits) {
    const px = x + Math.cos(b.a + T * b.s) * b.r, py = y + Math.sin(b.a * 1.3 + T * b.s * 1.4) * b.r * 0.7;
    const flip = Math.sin(T * 6 + b.f);
    g.fillStyle = flip > 0 ? '#efe4c8' : '#bfae88'; g.fillRect(px - 2 | 0, py - 1 | 0, Math.max(1, Math.abs(flip) * 4) | 0, 3);
    g.fillStyle = 'rgba(60,40,30,0.6)'; if (flip > 0.4) g.fillRect(px - 1 | 0, py | 0, 2, 1);
  }
  addLight(x, y, 34, '200,170,255', 0.3);
  if (Math.random() < 0.06) particles.push({ x: x + rnd(-10, 10), y: y + rnd(-8, 8), vx: rnd(-10, 10), vy: rnd(-10, 5), life: 0.8, max: 0.8, c: '#b8a0ff', s: 1, g: 0 });
}

function drawArrows(g, h, T, t, vis) {
  const armed = level.tiles[h.ty * level.W + h.tx] === 1 || (level.bars && level.bars.some((b) => !b.open && b.cells.some(([cx, cy]) => cx === h.tx && cy === h.ty)));
  if (!armed || !vis) { h.ls = -1; return; }
  const [gl, arrows] = S.HZC.arrows(h, T);
  // the slit in the bars
  g.fillStyle = '#0a0806'; g.fillRect(h.x - 3, h.y - 2, 4, 4);
  if (gl >= 0) {
    const k = gl, a = 0.4 + 0.6 * Math.abs(Math.sin(t / 60));
    g.fillStyle = `rgba(255,240,180,${a})`; g.fillRect(h.x - 3, h.y - 1, 3, 2);
    if (k > 0.3) { g.fillStyle = `rgba(255,240,180,${a * 0.6})`; g.fillRect(h.x - 5, h.y, 7, 1); g.fillRect(h.x - 2, h.y - 3, 1, 7); }
    // a thin red line along the floor shows where the volley will fly
    g.fillStyle = `rgba(255,70,50,${0.15 + 0.15 * k})`; g.fillRect(h.x - h.len, h.y, h.len, 1);
    addLight(h.x - 2, h.y, 14, '255,230,160', 0.5);
    if (h.ls < 0 && me && Math.abs(me.x - h.x) < 500 && Math.abs(me.y - h.y) < 120) SFX.play('glint', h.x, h.y);
    h.ls = 0;
  } else {
    if (h.ls === 0 && me && Math.abs(me.x - h.x) < 500 && Math.abs(me.y - h.y) < 120) SFX.play('volley', h.x, h.y);
    h.ls = -1;
  }
  for (const d of arrows) {
    const ax = h.x + h.dir * d | 0, y = h.y | 0;
    g.fillStyle = '#6a4a2a'; g.fillRect(ax, y, 10, 1);
    g.fillStyle = '#d8d8e0'; g.fillRect(ax - 2, y - 1, 3, 3);
    g.fillStyle = '#e04030'; g.fillRect(ax + 8, y - 1, 3, 1); g.fillRect(ax + 8, y + 1, 3, 1);
  }
}

function drawDebris(g, h, T, t, vis) {
  const [st, v] = S.HZC.debris(h, T);
  if (st !== 2 && h.ls === 2 && vis) { // it landed
    SFX.play('rock', h.x, h.fy); burst(h.x, h.fy - 2, '#8a7a68', 12, 80, 0.6, 400); burst(h.x, h.fy - 2, '#c8b8a0', 6, 40, 0.8, 100);
    if (me && Math.abs(me.x - h.x) < 100 && Math.abs(me.y - h.fy) < 80) cam.shake = Math.max(cam.shake, 3);
  }
  h.ls = st;
  if (!vis) return;
  if (st === 1 || st === 2) { // the shadow where it will land, growing darker
    const k = st === 1 ? v : 1;
    g.fillStyle = `rgba(0,0,0,${0.2 + 0.4 * k})`; g.beginPath(); g.ellipse(h.x, h.fy - 1, 3 + 6 * k, 1.5 + k, 0, 0, Math.PI * 2); g.fill();
    if (st === 1 && Math.random() < 0.15) particles.push({ x: h.x + rnd(-6, 6), y: h.y0 + 2, vx: 0, vy: 20, life: 0.8, max: 0.8, c: '#9a8a78', s: 1, g: 300 });
  }
  if (st === 2) {
    const y = v | 0;
    g.fillStyle = '#5a4e44'; g.fillRect(h.x - 6, y - 6, 12, 11);
    g.fillStyle = '#7a6e60'; g.fillRect(h.x - 5, y - 6, 8, 3); g.fillRect(h.x - 6, y - 3, 3, 5);
    g.fillStyle = '#3a322a'; g.fillRect(h.x + 2, y + 2, 4, 3);
    g.fillStyle = 'rgba(200,190,170,0.25)'; g.fillRect(h.x - 1, y - 18, 2, 11);
  }
}

function drawBarrel(g, h, t, th) {
  const x = h.x, y = h.y, urn = level.theme && (level.theme.name === 'Bone Library' || level.theme.name === 'Velvet Abyss' || level.theme.name === 'Flooded Crypt');
  const pulse = 0.5 + 0.5 * Math.sin(t / 250 + x);
  if (urn) { // a soul urn: something is trapped inside
    g.fillStyle = '#4a3a5a'; g.fillRect(x - 5, y - 11, 10, 11); g.fillRect(x - 3, y - 13, 6, 2);
    g.fillStyle = '#6a5a7e'; g.fillRect(x - 5, y - 11, 2, 11);
    g.fillStyle = '#2a2034'; g.fillRect(x - 4, y - 14, 8, 1);
    g.fillStyle = `rgba(170,120,255,${0.5 + 0.4 * pulse})`; g.fillRect(x - 2, y - 8, 4, 4); g.fillRect(x - 1, y - 9, 2, 6);
    addLight(x, y - 7, 20, '170,120,255', 0.4 + 0.3 * pulse);
    if (Math.random() < 0.03) particles.push({ x: x + rnd(-2, 2), y: y - 14, vx: rnd(-4, 4), vy: -15, life: 1, max: 1, c: '#c0a0ff', s: 1, g: -5 });
  } else { // a powder keg, hooped and marked
    g.fillStyle = '#6a3a1e'; g.fillRect(x - 6, y - 14, 12, 14);
    g.fillStyle = '#8a5028'; g.fillRect(x - 6, y - 14, 3, 14);
    g.fillStyle = '#2c2420'; g.fillRect(x - 6, y - 12, 12, 1); g.fillRect(x - 6, y - 3, 12, 1);
    g.fillStyle = '#e0c040'; g.fillRect(x - 2, y - 9, 4, 4);
    g.fillStyle = '#c02818'; g.fillRect(x - 1, y - 8, 2, 2);
    g.fillStyle = `rgba(255,150,60,${0.3 * pulse})`; g.fillRect(x - 1, y - 16, 1, 2);
  }
}

function drawThinIce(g, h, t) {
  if (h.st === 2) { // broken: jagged rims on either side
    g.fillStyle = 'rgba(220,245,255,0.7)'; g.fillRect(h.x0, h.y, 3, 2); g.fillRect(h.x1 - 3, h.y, 3, 2);
    return;
  }
  const shake = h.st === 1;
  for (const [x] of h.cells) {
    const px = x * TILE + (shake ? Math.round(Math.sin(t / 25 + x) * 0.8) : 0), py = h.y;
    g.fillStyle = 'rgba(170,225,255,0.55)'; g.fillRect(px, py, TILE, TILE);
    g.fillStyle = 'rgba(240,252,255,0.85)'; g.fillRect(px, py, TILE, 2);
    g.fillStyle = 'rgba(60,140,200,0.35)'; g.fillRect(px, py + 10, TILE, 6);
    const k = hash(x, h.y) * 10 | 0;
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillRect(px + 2 + k % 6, py + 3, 1, 3); g.fillRect(px + 3 + k % 6, py + 6, 3, 1);
    if (shake) { g.fillStyle = 'rgba(255,255,255,0.95)'; g.fillRect(px + 8 - k % 4, py + 2, 1, 6); g.fillRect(px + 4, py + 4 + k % 3, 7, 1);
      if (Math.random() < 0.1) particles.push({ x: px + rnd(0, 16), y: py, vx: rnd(-10, 10), vy: -rnd(10, 30), life: 0.4, max: 0.4, c: '#e8faff', s: 1, g: 300 }); }
  }
}

// ---- level-wide effects: the dark tide, blizzard gusts, the abyss letting go, tremors (drawn over the world)
function hzOverlay(g, t, dt, sx, sy) {
  if (!level) return;
  const T = hzTime();
  if (lastSnap) hzTide = lastSnap.td || null;
  if (hzTide) {
    const [y0, y1] = hzTide, top = Math.max(y0 - 40, sy), x0 = sx, w = VW;
    if (y1 > sy) {
      const gr = g.createLinearGradient(0, y1 - 30, 0, y1 + 6);
      gr.addColorStop(0, 'rgba(4,0,10,0.92)'); gr.addColorStop(1, 'rgba(4,0,10,0)');
      g.fillStyle = 'rgba(4,0,10,0.92)'; g.fillRect(x0, top, w, Math.max(0, y1 - 30 - top));
      g.fillStyle = gr; g.fillRect(x0, y1 - 30, w, 36);
      g.fillStyle = 'rgba(140,40,200,0.5)';
      for (let x = (x0 & ~3); x < x0 + w; x += 4) { const wy = y1 - 4 + Math.sin(x / 9 + t / 300) * 3 + Math.sin(x / 4 - t / 170) * 1.5; g.fillRect(x, wy | 0, 4, 1); }
      if (Math.random() < 0.4) particles.push({ x: x0 + Math.random() * w, y: y1, vx: rnd(-10, 10), vy: rnd(5, 25), life: 0.9, max: 0.9, c: '#1a0628', s: 2, g: 0 });
      if (me && me.y + me.h * 0.5 < y1 && Math.random() < 0.2) particles.push({ x: me.x + rnd(0, me.w), y: me.y + rnd(0, me.h), vx: 0, vy: -20, life: 0.5, max: 0.5, c: '#b060ff', s: 1, g: 0 });
    }
  }
  if (level.gust) {
    const [wind, warn] = S.HZC.gust(level.gust, T);
    const st = wind ? 2 : warn ? 1 : 0;
    if (st !== hzGl.g) {
      if (st === 1 && me) { SFX.play('gust'); floaters.push({ x: me.x + me.w / 2, y: me.y - 10, text: warn > 0 ? 'wind rising  >>>' : '<<<  wind rising', color: '#dff6ff', small: true, t: 1.4, vy: -10 }); }
      hzGl.g = st;
    }
    // snow streaks: thicker and faster in a gust, a few drifting flakes otherwise
    const n = wind ? 10 : warn ? 3 : 0.4;
    for (let i = 0; i < n * dt * 60 / 10; i++) hzSnow.push({ x: sx + Math.random() * VW, y: sy + Math.random() * VH, l: 0.6 + Math.random() * 0.5 });
    g.fillStyle = 'rgba(235,248,255,0.7)';
    const vx = wind * 4 + (warn ? warn * 60 : 0);
    for (const f of hzSnow) { f.x += vx * dt; f.y += 30 * dt; f.l -= dt; g.fillRect(f.x | 0, f.y | 0, Math.max(1, Math.abs(vx) / 60) | 0, 1); }
    hzSnow = hzSnow.filter((f) => f.l > 0).slice(-400);
  }
  if (level.flt) {
    const [st, left] = S.HZC.float(level.flt, T);
    if (st !== hzGl.f) {
      if (st === 1 && me) { SFX.play('lift'); floaters.push({ x: me.x + me.w / 2, y: me.y - 10, text: 'the abyss lets go...', color: '#e0a0ff', small: true, t: 1.4, vy: -10 }); }
      if (st === 0 && hzGl.f === 2 && me) floaters.push({ x: me.x + me.w / 2, y: me.y - 10, text: 'weight returns', color: '#c0a0d0', small: true, t: 1, vy: -10 });
      hzGl.f = st;
    }
    if (st && Math.random() < (st === 2 ? 0.9 : 0.3)) particles.push({ x: sx + Math.random() * VW, y: sy + VH, vx: rnd(-6, 6), vy: -rnd(30, 70), life: 3, max: 3, c: Math.random() < 0.5 ? '#e0a0ff' : '#ffffff', s: 1, g: 0 });
    if (st === 2 && me && Math.random() < 0.3) particles.push({ x: me.x + me.w / 2 + rnd(-4, 4), y: me.y + me.h, vx: rnd(-5, 5), vy: 15, life: 0.6, max: 0.6, c: '#d090ff', s: 1, g: 0 });
    if (st === 2 && left < 1.2 && me) { g.fillStyle = `rgba(224,160,255,${0.4 * Math.abs(Math.sin(t / 90))})`; g.fillRect(me.x - 2, me.y + me.h + 1, me.w + 4, 1); }
  }
  if (hzSilenced() && me) {
    g.fillStyle = 'rgba(184,160,255,0.85)'; g.font = '6px monospace'; g.textAlign = 'center';
    g.fillText('silenced', me.x + me.w / 2, me.y - 4);
    if (Math.random() < 0.2) particles.push({ x: me.x + rnd(0, me.w), y: me.y, vx: rnd(-6, 6), vy: -12, life: 0.6, max: 0.6, c: '#efe4c8', s: 1, g: 0 });
  }
  if (hzQuake > 0) { hzQuake -= dt; cam.shake = Math.max(cam.shake, 1.2); if (Math.random() < 0.3) particles.push({ x: sx + Math.random() * VW, y: sy, vx: 0, vy: 40, life: 2, max: 2, c: level.theme.wall, s: 1, g: 200 }); }
}
let hzQuake = 0;
function hzFx2(f) {
  switch (f[0]) {
    case 'hzsil':
      if (f[1] === myId && me) { me.silT = hzTime() + 2; SFX.play('hush'); burst(me.x + me.w / 2, me.y + 4, '#efe4c8', 10, 50, 0.6, 0); }
      break;
    case 'hzb': {
      const [, i, x, y] = f, h = level && level.hz && level.hz[i];
      if (h) h.st = 1;
      const urn = level.theme && (level.theme.name === 'Bone Library' || level.theme.name === 'Velvet Abyss' || level.theme.name === 'Flooded Crypt');
      burst(x, y, urn ? '#c0a0ff' : '#ffb040', 30, 170, 0.8, 200);
      burst(x, y, urn ? '#4a3a5a' : '#6a3a1e', 14, 120, 0.9, 500);
      if (urn) for (let k = 0; k < 6; k++) particles.push({ x, y, vx: rnd(-60, 60), vy: -rnd(40, 100), life: 1.4, max: 1.4, c: '#e0d0ff', s: 2, g: -20 });
      rings.push({ x, y, r: 56, t: 0.4, max: 0.4, c: urn ? '#c0a0ff' : '#ffb040' });
      if (me && Math.hypot(me.x - x, me.y - y) < 200) cam.shake = Math.max(cam.shake, 6);
      break;
    }
    case 'quake':
      if (f[1] === 0) { hzQuake = 3; SFX.play('rumble'); if (me) floaters.push({ x: me.x + me.w / 2, y: me.y - 10, text: 'the ground trembles...', color: '#e0c090', small: true, t: 1.6, vy: -8 }); }
      else {
        hzQuake = 0; SFX.play('quake'); cam.shake = Math.max(cam.shake, 9);
        const c = f[2] || [];
        for (let i = 0; i < c.length; i += 3) {
          const [x0, x1, y] = [c[i], c[i + 1], c[i + 2]];
          for (let x = x0; x <= x1; x++) { level.tiles[y * level.W + x] = 0; level.tiles[(y + 1) * level.W + x] = 3; burst(x * TILE + 8, (y + 1) * TILE, level.theme.plat, 3, 40, 0.7, 400); }
        }
        if (c.length) hzRebuildMap();
        if (level.bars) for (const b of level.bars) for (const [x, y] of b.cells) if (level.tiles[y * level.W + x] !== 0 && b.open) level.tiles[y * level.W + x] = 0;
      }
      break;
  }
}
