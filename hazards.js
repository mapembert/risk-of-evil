'use strict';
// Level hazards and biome mechanics (server side).
// Every biome has its own hazard; the Long Hall always swings pendulum blades and the Shaft's ledges crumble.
//   k 0 geyser   (Furnace)        timed by the clock: bubbles, then a column of fire
//   k 1 spike    (Bone Library / Frozen Throat icicles) drops when someone walks under it, regrows
//   k 2 blade    (Clockwork, every Long Hall) a pendulum swinging from the ceiling, timed by the clock
//   k 3 crumble  (Velvet Abyss, every Shaft) one-way ledges that shake and fall away when stood on
//   k 4 belt     (Clockwork) conveyor floors (players only, applied in S.stepPlayer)
//   k 5 secret   a sealed brick alcove in a room corner; its cracked face breaks after a few shots or one
//                explosion, and inside waits a free gilded chest
// Water (Flooded Crypt) and ice (Frozen Throat) are level props read by S.stepPlayer.
// Hazards hurt monsters too: lure them in (the nearest hero gets the kill).
const S = require('./public/shared.js');
const { TILE, CW, CH, DT } = S;
const { EMPTY, SOLID, LADDER, PLAT } = S.T;

const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const hyp = Math.hypot;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const rectHit = (x0, y0, x1, y1, b) => b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0;
const circHit = (cx, cy, r, b) => { const nx = Math.max(b.x, Math.min(cx, b.x + b.w)), ny = Math.max(b.y, Math.min(cy, b.y + b.h)); return (nx - cx) ** 2 + (ny - cy) ** 2 < r * r; };

const GEY_H = 80, GEY_ERUPT = 1.0, GEY_WARN = 1.1;
const BLADE_R = 11;
const SECRET_HITS = 4;
const NEUTRAL = { crit: 0, critMul: 1, nonCrit: 1, syn: () => false };
const HZ_CREDIT_R = 260; // px: how near a hero must be to get the gold for a trap kill

function gen(g) {
  const m = g.map, { W, H, tiles } = m, kind = g.kind, th = g.theme;
  const get = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? SOLID : tiles[y * W + x];
  const hz = [];
  const water = [];
  const keep = [{ x: g.spawn.x, y: g.spawn.y, d: 110 }, { x: g.exit.x, y: g.exit.y, d: 70 }];
  for (const c of g.chests) keep.push({ x: c.x, y: c.y, d: 28 });
  const clearOf = (x, y, extra = 0) => keep.every((k) => hyp(k.x - x, k.y - y) > k.d + extra);
  const spaced = (x, y, d) => hz.every((h) => hyp((h.x ?? h.cx) - x, (h.y ?? h.cy) - y) > d);
  const per = kind === 'grid' ? m.RW * m.RH : (m.boxes ? m.boxes.length : 4);
  const inArena = (x, y) => m.boxes && (() => { const B = m.boxes[m.boxes.length - 1]; return x >= B.x0 && x <= B.x1 && y >= B.y0 && y <= B.y1 + TILE; })();

  // --- secret room: build a 6x4 brick alcove into a room's floor corner, against an existing wall
  const secret = () => {
    const cands = [];
    if (g.gate && g.gate.x != null) keep.push({ x: g.gate.x, y: g.gate.y, d: 60 });
    for (let fy = 6; fy < H; fy++) for (let x0 = 0; x0 + 5 < W; x0++) for (const d of [-1, 1]) {
      const wx = d < 0 ? x0 + 5 : x0, sx = d < 0 ? x0 : x0 + 5, ox = sx + d;
      let ok = true;
      for (let x = x0; x <= x0 + 5 && ok; x++) if (get(x, fy) !== SOLID) ok = false;
      for (let y = fy - 4; y < fy && ok; y++) for (let x = x0; x <= x0 + 5 && ok; x++) if (get(x, y) !== (x === wx ? SOLID : EMPTY)) ok = false;
      for (const xx of [ox, ox + d]) for (let y = fy - 3; y < fy && ok; y++) if (get(xx, y) !== EMPTY) ok = false;
      if (!ok || get(ox, fy) !== SOLID || get(ox + d, fy) !== SOLID) continue;
      const cx = (x0 + 3) * TILE, cy = fy * TILE;
      if (!clearOf(cx, cy - 32, 50)) continue;
      cands.push({ x0, fy, d, sx, cx, cy });
    }
    if (!cands.length) return;
    const c = cands[Math.floor(Math.random() * cands.length)], { x0, fy, sx } = c;
    const cells = [[sx, fy - 2], [sx, fy - 1]], inner = [];
    for (let y = fy - 3; y < fy; y++) for (let x = x0 + 1; x <= x0 + 4; x++) inner.push([x, y]);
    for (let x = x0; x <= x0 + 5; x++) tiles[(fy - 4) * W + x] = SOLID;
    for (let y = fy - 4; y < fy; y++) tiles[y * W + sx] = SOLID;
    for (const [x, y] of inner) tiles[y * W + x] = SOLID;
    const bx0 = x0 * TILE, bx1 = (x0 + 6) * TILE, by0 = (fy - 4) * TILE, by1 = fy * TILE;
    const inBox = (x, y) => x >= bx0 - 4 && x <= bx1 + 4 && y >= by0 - 4 && y <= by1 + 2;
    m.spots = m.spots.filter((s) => !inBox(s.x, s.y));
    g.enemies = g.enemies.filter((e) => !rectHit(bx0, by0, bx1, by1, e));
    const idx = hz.length;
    hz.push({ k: 5, cells, inner, d: c.d, cx: sx * TILE + TILE / 2, cy: (fy - 1) * TILE, st: 0, hits: 0 });
    g.chests.push({ id: g.id(), x: c.cx, y: c.cy, kind: 3, open: false, free: true, sec: idx });
    keep.push({ x: c.cx, y: c.cy - 32, d: 70 });
  };

  // --- lava geysers: on solid floor with room above
  const geysers = (n) => {
    const cands = shuffle(m.spots.filter((s) => s.solid));
    let k = 0;
    for (const s of cands) {
      if (k >= n) break;
      const tx = Math.floor(s.x / TILE), ty = s.y / TILE - 1;
      if (get(tx - 1, ty + 1) !== SOLID || get(tx + 1, ty + 1) !== SOLID) continue;
      let ok = true; for (let y = ty; y > ty - 4; y--) if (get(tx, y) === SOLID) ok = false;
      if (!ok || !clearOf(s.x, s.y, 10) || !spaced(s.x, s.y, 150)) continue;
      hz.push({ k: 0, x: tx * TILE + TILE / 2, y: s.y, per: rand(5, 6.5), ph: rand(0, 6), hit: {} });
      k++;
    }
  };
  // --- falling spikes / icicles: under a ceiling, a clear drop below
  const spikes = (n) => {
    const c = [];
    for (let y = 1; y < H - 6; y++) for (let x = 1; x < W - 1; x++) {
      if (get(x, y) !== EMPTY || get(x, y - 1) !== SOLID) continue;
      let fy = y; while (fy < H && get(x, fy) === EMPTY) fy++;
      if (fy - y < 5 || (get(x, fy) !== SOLID && get(x, fy) !== PLAT)) continue;
      c.push({ x: x * TILE + TILE / 2, y: y * TILE, fy: fy * TILE });
    }
    let k = 0;
    for (const s of shuffle(c)) {
      if (k >= n) break;
      if (!clearOf(s.x, s.fy, 10) || !spaced(s.x, s.y, 70) || inArena(s.x, s.y)) continue;
      hz.push({ k: 1, x: s.x, y: s.y, fy: s.fy, ice: th === 5, st: 0, t: 0, cy: 0, vy: 0, fall: false, hit: {} });
      k++;
    }
  };
  // --- pendulum blades: hang from a ceiling, swing low over the floor, arc must be clear of walls
  const blade = (px, py, len) => {
    const amp = 0.9;
    for (let a = -amp; a <= amp + 0.01; a += amp / 5) for (const f of [0.5, 0.8, 1]) {
      const bx = px + Math.sin(a) * len * f, by = py + Math.cos(a) * len * f;
      if (get(Math.floor(bx / TILE), Math.floor(by / TILE)) === SOLID) return false;
      if (get(Math.floor((bx + 8) / TILE), Math.floor(by / TILE)) === SOLID || get(Math.floor((bx - 8) / TILE), Math.floor(by / TILE)) === SOLID) return false;
    }
    hz.push({ k: 2, x: px, y: py, len, amp, w: 2 * Math.PI / rand(2.8, 3.6), ph: rand(0, 6.3), hit: {} });
    return true;
  };
  const gridBlades = (n) => {
    const rooms = shuffle([...Array(m.RW * m.RH).keys()]);
    let k = 0;
    for (const r of rooms) {
      if (k >= n) break;
      const cx = r % m.RW, cy = Math.floor(r / m.RW);
      for (let tries = 0; tries < 6; tries++) {
        const tx = cx * CW + randi(7, CW - 7), ty = cy * CH + 1;
        if (get(tx, ty - 1) !== SOLID || get(tx, ty) !== EMPTY) continue;
        const px = tx * TILE + TILE / 2, py = ty * TILE, len = (CH - 1) * TILE - 12;
        if (!clearOf(px, py + len, 30) || !spaced(px, py, 200)) continue;
        if (blade(px, py, len)) { k++; break; }
      }
    }
  };
  const boxBlades = () => { // one per section of a corridor (not the first, not the arena)
    for (let i = 1; i < m.boxes.length - 1; i++) {
      const B = m.boxes[i];
      for (let tries = 0; tries < 10; tries++) {
        const tx = Math.floor(rand(B.x0 + 8 * TILE, B.x1 - 8 * TILE) / TILE), ty = Math.round(B.y0 / TILE);
        if (get(tx, ty - 1) !== SOLID || get(tx, ty) !== EMPTY) continue;
        const px = tx * TILE + TILE / 2, py = ty * TILE, len = B.y1 - B.y0 - 12;
        if (!clearOf(px, py + len, 30)) continue;
        if (blade(px, py, len)) break;
      }
    }
  };
  // --- crumbling ledges: whole runs of one-way platform
  const crumble = (chance) => {
    for (let y = 1; y < H - 1; y++) {
      let x = 1;
      while (x < W - 1) {
        if (get(x, y) !== PLAT) { x++; continue; }
        let x1 = x; while (get(x1 + 1, y) === PLAT) x1++;
        const len = x1 - x + 1, cx = (x + x1 + 1) / 2 * TILE, cy = y * TILE;
        if (len >= 3 && len <= 11 && Math.random() < chance && clearOf(cx, cy, 20) && !inArena(cx, cy)) {
          const cells = []; for (let i = x; i <= x1; i++) cells.push([i, y]);
          hz.push({ k: 3, cells, cx, cy, v: PLAT, st: 0, t: 0 });
        }
        x = x1 + 1;
      }
    }
  };
  // --- conveyor belts: runs of solid floor
  const belts = (n) => {
    const runs = [];
    for (let y = 2; y < H - 1; y++) {
      let x = 1;
      while (x < W - 1) {
        const top = get(x, y) === SOLID && get(x, y - 1) === EMPTY && get(x, y - 2) === EMPTY;
        if (!top) { x++; continue; }
        let x1 = x; while (get(x1 + 1, y) === SOLID && get(x1 + 1, y - 1) === EMPTY && get(x1 + 1, y - 2) === EMPTY) x1++;
        if (x1 - x + 1 >= 7) runs.push({ x0: x + 1, x1: x1 - 1, y });
        x = x1 + 1;
      }
    }
    let k = 0;
    for (const r of shuffle(runs)) {
      if (k >= n) break;
      const len = Math.min(r.x1 - r.x0 + 1, randi(6, 10)), x0 = randi(r.x0, r.x1 - len + 1);
      const cx = (x0 + len / 2) * TILE, cy = r.y * TILE;
      if (!clearOf(cx, cy, len * 8) || !spaced(cx, cy, 120)) continue;
      hz.push({ k: 4, x0: x0 * TILE, x1: (x0 + len) * TILE, y: cy, dir: Math.random() < 0.5 ? -1 : 1, cx, cy });
      k++;
    }
  };
  // --- water: wall-to-wall runs at floor level, so it never stops short in the middle of a room or
  // under a gate (gate bars count as open). Shallow (14px), and it dips into trenches.
  const barSet = new Set();
  for (const b of g.bars || []) for (const [x, y] of b.cells) barSet.add(y * W + x);
  const wallAt = (x, y) => get(x, y) === SOLID && !barSet.has(y * W + x);
  const WD = 14;
  const floodRow = (f, want) => { // f: the floor row; the water sits in the row above it
    let x = 1;
    while (x < W - 1) {
      if (wallAt(x, f - 1)) { x++; continue; }
      let x1 = x; while (x1 + 1 < W - 1 && !wallAt(x1 + 1, f - 1)) x1++;
      const a = x, b = x1; x = x1 + 1;
      // each column's bed: rock up to two tiles down (a trench). Anything else (a ladder hole, a drop,
      // thin ledges over a gap) is a hole: the water splits there and ends cleanly at the floor's edge
      const depth = [];
      for (let c = a; c <= b; c++) {
        let d = 0; while (d < 3 && get(c, f + d) === EMPTY && !barSet.has((f + d) * W + c)) d++;
        depth.push(d <= 2 && (get(c, f + d) === SOLID || barSet.has((f + d) * W + c)) ? d : -1);
      }
      for (let c = a; c <= b;) {
        if (depth[c - a] < 0) { c++; continue; }
        let e = c; while (e + 1 <= b && depth[e + 1 - a] >= 0) e++;
        const s0 = c; c = e + 1;
        if (e - s0 < 2 || !want(s0, e)) continue;
        for (let q = s0; q <= e;) { // one rect per stretch of equal depth; the surfaces line up
          let r = q; while (r + 1 <= e && depth[r + 1 - a] === depth[q - a]) r++;
          water.push([q * TILE, f * TILE - WD, (r + 1) * TILE, (f + depth[q - a]) * TILE]);
          q = r + 1;
        }
      }
    }
  };
  const gridWater = () => {
    const wet = new Set();
    for (let cy = 0; cy < m.RH; cy++) for (let cx = 0; cx < m.RW; cx++) if (Math.random() < 0.55) wet.add(cy * 100 + cx);
    for (let cy = 0; cy < m.RH; cy++) floodRow((cy + 1) * CH, (a, b) => wet.has(cy * 100 + Math.floor((a + b) / 2 / CW)));
  };
  const boxWater = () => {
    if (kind === 'hall') floodRow(m.boxes[0].y1 / TILE, () => true);
    else floodRow(m.boxes[m.boxes.length - 1].y1 / TILE, () => true);
  };
  const solidSpots = () => (m.spots || []).filter((q) => q.solid);
  // --- gear crushers (Clockwork): two-wide pistons hanging over a floor
  const crushers = (n) => {
    const c = [];
    // a 2-wide floor (rock or ledge) with at least 4 tiles of air over it: mount on the ceiling if it's
    // within 11 tiles, else hang the housing from a beam 6 tiles up
    const flr = (v) => v === SOLID || v === PLAT;
    for (let f = 5; f < H - 1; f++) for (let x = 2; x < W - 3; x++) {
      if (!flr(get(x, f)) || !flr(get(x + 1, f))) continue;
      let d = 0; while (d < 12 && get(x, f - 1 - d) === EMPTY && get(x + 1, f - 1 - d) === EMPTY) d++;
      if (d < 4) continue;
      if (d > 11 || get(x, f - 1 - d) !== SOLID || get(x + 1, f - 1 - d) !== SOLID) d = Math.min(d, 6);
      c.push({ x, y: f - d, d });
    }
    let k = 0;
    for (const q of shuffle(c)) {
      if (k >= n) break;
      const cx = (q.x + 1) * TILE, fy = (q.y + q.d) * TILE;
      if (!clearOf(cx, fy, 30) || !spaced(cx, fy, 130) || inArena(cx, fy - 8)) continue;
      hz.push({ k: 6, x: q.x * TILE, w: 2 * TILE, y0: q.y * TILE, fy, per: rand(3.4, 4.6), ph: rand(0, 5), cx, cy: fy });
      k++;
    }
  };
  // --- moving platforms on tracks (Clockwork); some carry a spinning saw
  const platforms = (n, sawP) => {
    const runs = [];
    const air = (x, y) => { for (let dy = -2; dy <= 2; dy++) if (get(x, y + dy) !== EMPTY) return false; return true; };
    for (let y = 4; y < H - 3; y++) {
      let x = 1;
      while (x < W - 1) {
        if (!air(x, y)) { x++; continue; }
        let x1 = x; while (x1 + 1 < W - 1 && air(x1 + 1, y)) x1++;
        if (x1 - x + 1 >= 9) runs.push({ x0: x, x1, y });
        x = x1 + 1;
      }
    }
    // Shafts are narrow: lifts that ride up and down a clear column instead
    if (kind === 'shaft') for (let x = 2; x < W - 4; x++) {
      let y = 3;
      while (y < H - 2) {
        const col = (yy) => get(x, yy) === EMPTY && get(x + 1, yy) === EMPTY && get(x + 2, yy) === EMPTY;
        if (!col(y)) { y++; continue; }
        let y1 = y; while (y1 + 1 < H - 2 && col(y1 + 1)) y1++;
        if (y1 - y + 1 >= 7) runs.push({ x0: x, x1: x + 2, y, vy1: y1 - 1, v: 1 });
        y = y1 + 1;
      }
    }
    let k = 0;
    for (const r of shuffle(runs)) {
      if (k >= n) break;
      if (r.v) { // vertical lift, never a saw
        const len = Math.min(r.vy1 - r.y - 1, randi(5, 9)), t0 = randi(r.y + 1, r.vy1 - len), cx = (r.x0 + 1.5) * TILE, cy = (t0 + len / 2) * TILE;
        if (!clearOf(cx, cy, 40) || !spaced(cx, cy, 150) || inArena(cx, cy)) continue;
        const dist = len * TILE;
        hz.push({ k: 7, x0: r.x0 * TILE, y0: t0 * TILE, x1: r.x0 * TILE, y1: t0 * TILE + dist, w: 3 * TILE, per: Math.max(4, 2 * dist / 36), ph: rand(0, 8), saw: 0, cx, cy });
        k++; continue;
      }
      const saw = Math.random() < sawP, pw = saw ? 4 : 3, len = Math.min(r.x1 - r.x0 + 1, randi(8, 14)), s0 = randi(r.x0, r.x1 - len + 1);
      const cx = (s0 + len / 2) * TILE, cy = r.y * TILE;
      if (!clearOf(cx, cy, 40) || !spaced(cx, cy, 150) || inArena(cx, cy)) continue;
      const dist = (len - pw) * TILE;
      hz.push({ k: 7, x0: s0 * TILE, y0: cy, x1: s0 * TILE + dist, y1: cy, w: pw * TILE, per: Math.max(4, 2 * dist / 42), ph: rand(0, 8), saw: saw ? 1 : 0, cx, cy });
      k++;
    }
  };
  // --- grasping hands (Flooded Crypt): marked spots on the floor, in the water if there is any
  const hands = (n) => {
    const inW = (q) => water.some((w) => q.x > w[0] && q.x < w[2] && q.y >= w[1] && q.y <= w[3] + 1);
    const c = shuffle(solidSpots().filter((q) => clearOf(q.x, q.y, 30) && !inArena(q.x, q.y - 8))).sort((a, b) => inW(b) - inW(a));
    let k = 0;
    for (const q of c) {
      if (k >= n) break;
      if (!spaced(q.x, q.y, 90)) continue;
      hz.push({ k: 8, x: q.x, y: q.y, per: rand(4.6, 6.6), ph: rand(0, 7) });
      k++;
    }
  };
  // --- haunted pages (Bone Library): a swarm of loose pages looping through a room
  const pages = (rooms) => {
    for (const r of rooms) hz.push({ k: 9, cx: r.cx, cy: r.cy, ax: r.ax, ay: r.ay, w1: rand(0.22, 0.38), w2: rand(0.35, 0.6), ph: rand(0, 6.3) });
  };
  // --- arrow walls (every Long Hall): the bars ahead of you have slits that fire low volleys back along the floor
  const arrowWalls = () => {
    const last = m.boxes.length - 1;
    for (let i = 1; i < last; i++) {
      const b = (g.bars || []).find((q) => q.to === i + 1); if (!b) continue;
      const bx = b.cells[0][0], f = m.boxes[i].y1 / TILE, ty = f - 1;
      let x = bx - 1; while (x > 0 && get(x, ty) !== SOLID) x--;
      const len = (bx - x - 1) * TILE;
      if (len < 6 * TILE) continue;
      hz.push({ k: 10, x: bx * TILE, y: f * TILE - 6, dir: -1, len, per: rand(4.8, 6.2), ph: rand(0, 6), tx: bx, ty });
    }
  };
  // --- falling debris (every Shaft): rocks drop from the ceiling onto marked spots
  const debris = () => {
    for (let i = 0; i < m.boxes.length - 1; i++) {
      const B = m.boxes[i], top = B.y0 / TILE;
      for (let n = 0, tries = 0; n < 2 && tries < 30; tries++) {
        const x = randi(B.x0 / TILE + 1, B.x1 / TILE - 2);
        if (get(x, top) !== EMPTY) continue;
        let y = top; while (y < H - 1 && get(x, y) === EMPTY) y++;
        const px = x * TILE + TILE / 2, fy = y * TILE;
        if (fy - B.y0 < 3 * TILE || !spaced(px, fy, 60) || !clearOf(px, fy, 20)) continue;
        hz.push({ k: 11, x: px, y0: B.y0, fy, per: rand(4.5, 7), ph: rand(0, 7), cy: fy });
        n++;
      }
    }
  };
  // --- explosive barrels / soul urns (any level): shoot one and everything near it goes up - you too
  const barrels = (n) => {
    let k = 0;
    for (const q of shuffle(solidSpots())) {
      if (k >= n) break;
      const tx = Math.floor(q.x / TILE), ty = Math.floor(q.y / TILE) - 1;
      if (get(tx, ty) !== EMPTY || get(tx, ty - 1) === SOLID) continue;
      if (!clearOf(q.x, q.y, 45) || !spaced(q.x, q.y, 90)) continue;
      hz.push({ k: 12, x: q.x, y: q.y, st: 0 });
      k++;
    }
  };
  // --- thin ice (Frozen Throat): a patch of floor over a freezing pool; stand on it too long and it gives
  const thinIce = (n) => {
    const c = [];
    for (let f = 3; f < H - 2; f++) for (let x = 2; x < W - 8; x++) {
      const w = 4;
      // the floor row (and one tile past each end) is solid rock with two tiles of air above it; under it,
      // either more rock or the ceiling of the room below with clear air beneath (we build a stone lip there)
      let ok = true;
      for (let i = -1; i <= w && ok; i++) if (get(x + i, f) !== SOLID || get(x + i, f - 1) !== EMPTY || get(x + i, f - 2) !== EMPTY) ok = false;
      for (let i = 0; i < w && ok; i++) { const b1 = get(x + i, f + 1); if (!(b1 === SOLID || (b1 === EMPTY && get(x + i, f + 2) === EMPTY))) ok = false; }
      if (ok) c.push({ x, f, w });
    }
    let k = 0;
    for (const q of shuffle(c)) {
      if (k >= n) break;
      const cx = (q.x + q.w / 2) * TILE, cy = q.f * TILE;
      if (!clearOf(cx, cy, 40) || !spaced(cx, cy, 120) || inArena(cx, cy)) continue;
      const cells = [];
      // the floor row itself turns to ice; when it breaks you drop into a one-deep pool of freezing water
      for (let i = 0; i < q.w; i++) { cells.push([q.x + i, q.f]); tiles[(q.f + 1) * W + q.x + i] = SOLID; }
      water.push([q.x * TILE, q.f * TILE + 4, (q.x + q.w) * TILE, (q.f + 1) * TILE, 1]);
      hz.push({ k: 3, cells, cx, cy, v: SOLID, st: 0, t: 0, ice: 1 });
      if (m.spots) m.spots = m.spots.filter((s) => !cells.some(([x, y]) => s.tx === x && (s.ty === y || s.ty + 1 === y || s.ty - 1 === y)));
      k++;
    }
  };
  const roomsOf = (frac) => {
    const out = [];
    if (kind === 'grid') {
      for (let ry = 0; ry < m.RH; ry++) for (let rx = 0; rx < m.RW; rx++) if (Math.random() < frac) out.push({ cx: (rx * CW + CW / 2) * TILE, cy: (ry * CH + CH / 2) * TILE, ax: CW * TILE * 0.36, ay: CH * TILE * 0.28 });
    } else for (let i = 1; i < m.boxes.length - 1; i++) { const B = m.boxes[i]; out.push({ cx: (B.x0 + B.x1) / 2, cy: (B.y0 + B.y1) / 2, ax: (B.x1 - B.x0) * 0.38, ay: (B.y1 - B.y0) * 0.28 }); }
    return out;
  };

  secret();
  if (kind === 'hall') boxBlades();
  if (kind === 'shaft') crumble(0.4);
  switch (th) {
    case 0: geysers(kind === 'grid' ? 3 + per / 3 | 0 : per); break;
    case 1: case 5: spikes(kind === 'grid' ? 6 + per / 2 | 0 : 2 * per); break;
    case 2: if (kind === 'grid') gridWater(); else boxWater(); break;
    case 3: if (kind === 'grid') gridBlades(Math.min(5, 2 + per / 6 | 0)); else if (kind === 'shaft') boxBlades(); belts(kind === 'grid' ? 5 : 2); break;
    case 4: if (kind !== 'shaft') crumble(kind === 'grid' ? 0.3 : 0.35); break;
  }
  // round three: a second hazard for every biome, one for each corridor, and two that turn up anywhere
  const gl = {};
  if (kind === 'hall') arrowWalls();
  if (kind === 'shaft') { debris(); gl.tide = 1; }
  switch (th) {
    case 1: pages(roomsOf(0.4).slice(0, kind === 'grid' ? 5 : 9)); break;
    case 2: hands(kind === 'grid' ? 6 + per / 3 | 0 : 2 * per); break;
    case 3: crushers(kind === 'grid' ? 3 + per / 4 | 0 : per); platforms(kind === 'grid' ? 3 + per / 4 | 0 : Math.max(2, per - 1), 0.35); break;
    case 4: gl.flt = { per: Math.round(rand(26, 34) * 100) / 100, ph: Math.round(rand(0, 30) * 100) / 100 }; break;
    case 5: thinIce(kind === 'grid' ? 2 + per / 6 | 0 : per); gl.gust = { per: Math.round(rand(15, 20) * 100) / 100, ph: Math.round(rand(0, 20) * 100) / 100 }; break;
  }
  barrels(kind === 'grid' ? 4 + per / 3 | 0 : per + 1);
  if (g.stage >= 2 && Math.random() < 0.5) gl.quake = 1;
  return { hz, water, ice: th === 5, gl };
}

// compact forms for the level message
const c = (v) => Math.round(v * 100);
function wire(h) {
  switch (h.k) {
    case 0: return [0, h.x, h.y, Math.round(h.per * 100), Math.round(h.ph * 100)];
    case 1: return [1, h.x, h.y, h.fy, h.ice ? 1 : 0];
    case 2: return [2, h.x, h.y, h.len, Math.round(h.amp * 100), Math.round(h.w * 1000), Math.round(h.ph * 100)];
    case 3: return [3, h.v, h.cells.flat(), h.ice ? 1 : 0];
    case 4: return [4, h.x0, h.x1, h.y, h.dir];
    case 5: return [5, h.d, h.cells.flat(), h.inner.flat()];
    case 6: return [6, h.x, h.w, h.y0, h.fy, c(h.per), c(h.ph)];
    case 7: return [7, h.x0, h.y0, h.x1, h.y1, h.w, c(h.per), c(h.ph), h.saw];
    case 8: return [8, h.x, h.y, c(h.per), c(h.ph)];
    case 9: return [9, h.cx | 0, h.cy | 0, h.ax | 0, h.ay | 0, Math.round(h.w1 * 1000), Math.round(h.w2 * 1000), c(h.ph)];
    case 10: return [10, h.x, h.y, h.dir, h.len, c(h.per), c(h.ph), h.tx, h.ty];
    case 11: return [11, h.x, h.y0, h.fy, c(h.per), c(h.ph)];
    case 12: return [12, h.x, h.y];
  }
  return [9];
}
// the clocked hazards read the same numbers on both sides (the client rounds the same way)
function norm(h) {
  if (h.k === 0) { h.per = Math.round(h.per * 100) / 100; h.ph = Math.round(h.ph * 100) / 100; }
  if (h.k === 2) { h.amp = Math.round(h.amp * 100) / 100; h.w = Math.round(h.w * 1000) / 1000; h.ph = Math.round(h.ph * 100) / 100; }
  if (h.per != null) h.per = Math.round(h.per * 100) / 100;
  if (h.k >= 6 && h.ph != null) h.ph = Math.round(h.ph * 100) / 100;
  if (h.k === 9) { h.w1 = Math.round(h.w1 * 1000) / 1000; h.w2 = Math.round(h.w2 * 1000) / 1000; h.cx |= 0; h.cy |= 0; h.ax |= 0; h.ay |= 0; }
}
function geyserOn(h, t) { return ((t + h.ph) % h.per) >= h.per - GEY_ERUPT; }
function bladeTip(h, t) { const a = h.amp * Math.sin(h.w * t + h.ph); return [h.x + Math.sin(a) * h.len, h.y + Math.cos(a) * h.len]; }

function setup(g) {
  const r = gen(g);
  for (const h of r.hz) { norm(h); h.hit = {}; }
  g.hz = r.hz; g.water = r.water; g.ice = r.ice; g.hzGl = r.gl;
  g.wind = 0; g.tideY = 0; g.tideSec = -1; g.tideT0 = g.time;
  g.quake = r.gl.quake ? { t: rand(30, 50), warn: false } : null;
}
// one lore tablet per stage (the client keeps track of which you've read); every third stage it hides
// in the secret room, beside the cache
const LORE_N = 12;
function tablet(g) {
  const i = (g.stage - 1) % LORE_N;
  const sec = (g.hz || []).findIndex((h) => h.k === 5);
  if (sec >= 0 && g.stage % 3 === 0) { // cache by the door, tablet at the back wall
    const h = g.hz[sec], c = g.chests.find((q) => q.sec === sec);
    if (c) c.x = h.cx - h.d * 26;
    return { x: h.cx - h.d * 60, y: h.cy + TILE, i, sec };
  }
  const keep = [{ x: g.spawn.x, y: g.spawn.y, d: 140 }, { x: g.exit.x, y: g.exit.y, d: 80 }, { x: g.gate.x, y: g.gate.y, d: 60 }]
    .concat(g.chests.map((c) => ({ x: c.x, y: c.y, d: 40 })))
    .concat((g.hz || []).filter((h) => h.k === 0).map((h) => ({ x: h.x, y: h.y, d: 40 })));
  const m = g.map, B = m.boxes && m.boxes[m.boxes.length - 1];
  const spots = shuffle(m.spots.filter((s) => s.solid && !(B && s.x >= B.x0 && s.x <= B.x1 && s.y >= B.y0 && s.y <= B.y1 + TILE)));
  const open = (s) => { const tx = Math.floor(s.x / TILE), ty = Math.floor(s.y / TILE) - 1; return m.tiles[ty * m.W + tx] !== SOLID && m.tiles[(ty - 1) * m.W + tx] !== SOLID; };
  for (const s of spots) if (open(s) && keep.every((k) => hyp(k.x - s.x, k.y - s.y) > k.d)) return { x: s.x, y: s.y, i };
  return null;
}
function levelFields(g) {
  const gl = g.hzGl || {};
  return { hz: (g.hz || []).map(wire), water: g.water || [], ice: g.ice ? 1 : 0, gust: gl.gust ? [c(gl.gust.per), c(gl.gust.ph)] : 0, flt: gl.flt ? [c(gl.flt.per), c(gl.flt.ph)] : 0 };
}
const STATEFUL = (h) => h.k === 1 || h.k === 3 || h.k === 5 || h.k === 12;
function states(g) {
  if (!g.hz || !g.hz.some(STATEFUL)) return undefined;
  return g.hz.map((h) => (STATEFUL(h) ? h.st : 0)).join('');
}
// the dark tide in a Shaft: [top of the section, how far down it has crept]
function tide(g) { return g.tideY ? [g.tideTop | 0, g.tideY | 0] : undefined; }

// secret walls: chipped by player shots, blown open by any explosion
function openSecret(g, h) {
  if (h.st) return;
  h.st = 1;
  for (const [x, y] of h.cells.concat(h.inner)) g.map.tiles[y * g.map.W + x] = EMPTY;
  g.fx.push(['secret', h.cx | 0, h.cy | 0]);
  for (const p of g.players.values()) if (Math.hypot(p.x + p.w / 2 - h.cx, p.y + p.h / 2 - h.cy) < 400) p.secN = (p.secN | 0) + 1; // Spelunker
}
function wallHit(g, x, y) {
  if (!g.hz) return;
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  for (const h of g.hz) if (h.k === 5 && !h.st && h.cells.some(([cx, cy]) => cx === tx && cy === ty)) {
    if (++h.hits >= SECRET_HITS) openSecret(g, h);
    else g.fx.push(['hzc', g.hz.indexOf(h), h.hits]);
    return;
  }
}
function blast(g, x, y, r) {
  if (!g.hz) return;
  for (const h of g.hz) if (h.k === 5 && !h.st && h.cells.some(([cx, cy]) => circHit(x, y, r + 4, { x: cx * TILE, y: cy * TILE, w: TILE, h: TILE }))) openSecret(g, h);
  for (const h of g.hz) if (h.k === 12 && !h.st && circHit(x, y, r + 6, barrelBox(h))) setTimeout0(g, h);
}
// barrels: a 12x14 box standing on the floor
const barrelBox = (h) => ({ x: h.x - 6, y: h.y - 14, w: 12, h: 14 });
// chained barrels go off a beat apart (and never inside the explosion that set them off)
function setTimeout0(g, h) { h.st = 1; (g.hzBoom = g.hzBoom || []).push({ h, t: 0.12, by: null }); }
function detonate(g, h, by) {
  h.st = 1;
  const x = h.x, y = h.y - 7, r = 56, i = g.hz.indexOf(h);
  g.fx.push(['hzb', i, x | 0, y | 0]);
  const p = by && g.players.get(by.id) ? by : null, near = p || g.alive()[0];
  g.explode(x, y, r, 70 + 22 * g.stage, near || null, near ? g.stats(near) : NEUTRAL, 2);
  for (const q of g.alive()) if (circHit(x, y, r * 0.85, q)) g.hurtPlayer(q, 12 + 3 * g.stage, null);
}
// any bullet (either side's) that touches a barrel sets it off
function bulletHit(g, b) {
  if (!g.barrels) return false;
  for (const h of g.barrels) if (!h.st && b.x > h.x - 6 && b.x < h.x + 6 && b.y > h.y - 14 && b.y < h.y) {
    detonate(g, h, b.team === 'p' && b.owner ? g.players.get(b.owner) : null); return true;
  }
  return false;
}
function strike(g, x, y, r, p) { // melee swings
  if (!g.barrels) return;
  for (const h of g.barrels) if (!h.st && circHit(x, y, r, barrelBox(h))) detonate(g, h, p);
}

function step(g) {
  if (!g.hz) return;
  const t = g.time, players = g.alive(), m = g.map;
  g.barrels = g.hz.filter((h) => h.k === 12);
  if (g.hzBoom && g.hzBoom.length) { for (const b of g.hzBoom) b.t -= DT; const go = g.hzBoom.filter((b) => b.t <= 0); g.hzBoom = g.hzBoom.filter((b) => b.t > 0); for (const b of go) detonate(g, b.h, b.by); }
  const gl = g.hzGl || {};
  g.wind = gl.gust ? S.HZC.gust(gl.gust, t)[0] : 0;
  const pDmg = 10 + 3 * g.stage, eDmg = 45 + 12 * g.stage;
  const nearest = (x, y) => { let b = null, bd = 1e9; for (const p of players) { const d = hyp(p.x - x, p.y - y); if (d < bd) { bd = d; b = p; } } return b; };
  const hitP = (h, p, dmg, cd = 0.8) => {
    const k = 'p' + p.id;
    if ((h.hit[k] || 0) > t) return;
    h.hit[k] = t + cd;
    g.hurtPlayer(p, dmg, null);
  };
  const hitE = (h, e, dmg, cd = 0.6) => {
    const k = 'e' + e.id;
    if ((h.hit[k] || 0) > t) return;
    h.hit[k] = t + cd;
    // a trap kill pays (gold, kill count) only to a hero close enough to have lured the monster in;
    // monsters wandering into traps across the map just die, with no coins flying to anyone
    let by = nearest(e.x, e.y);
    if (by && hyp(by.x - e.x, by.y - e.y) > HZ_CREDIT_R) by = null;
    g.hurt(e, dmg, by, by ? g.stats(by) : NEUTRAL, { noProc: true, noKb: true, noCrit: true });
  };
  for (const h of g.hz) {
    switch (h.k) {
      case 0: { // geyser
        if (!geyserOn(h, t)) break;
        const x0 = h.x - 8, x1 = h.x + 8, y0 = h.y - GEY_H, y1 = h.y;
        for (const p of players) if (rectHit(x0, y0, x1, y1, p)) hitP(h, p, pDmg * 1.2);
        for (const e of g.enemies) if (!e.dead && rectHit(x0, y0, x1, y1, e)) { hitE(h, e, eDmg); if (!e.dead) { e.burn = 2; e.burnDps = Math.max(e.burnDps || 0, 6 + 2 * g.stage); } }
        break;
      }
      case 1: { // spike
        if (h.st === 0) {
          for (const p of players) {
            const cx = p.x + p.w / 2;
            if (Math.abs(cx - h.x) < 20 && p.y > h.y && p.y < h.fy) { h.st = 1; h.t = 0.55; g.fx.push(['hzs', 1, h.x, h.y]); break; }
          }
        } else if (h.st === 1) {
          h.t -= DT;
          if (h.t <= 0) { h.st = 2; h.fall = true; h.cy = h.y; h.vy = 0; h.t = 9; }
        } else {
          if (h.fall) {
            h.vy = Math.min(600, h.vy + 900 * DT); h.cy += h.vy * DT;
            const x0 = h.x - 5, x1 = h.x + 5, y0 = h.cy, y1 = h.cy + 14;
            for (const p of players) if (rectHit(x0, y0, x1, y1, p)) hitP(h, p, pDmg * 1.4, 2);
            for (const e of g.enemies) if (!e.dead && rectHit(x0, y0, x1, y1, e)) hitE(h, e, eDmg * 1.5, 2);
            if (h.cy + 14 >= h.fy) { h.fall = false; g.fx.push(['hzs', 2, h.x, h.fy, h.ice ? 1 : 0]); }
          } else {
            h.t -= DT;
            if (h.t <= 0) { h.st = 0; h.hit = {}; }
          }
        }
        break;
      }
      case 2: { // blade
        const [bx, by] = bladeTip(h, t);
        for (const p of players) if (circHit(bx, by, BLADE_R, p)) hitP(h, p, pDmg * 1.3);
        for (const e of g.enemies) if (!e.dead && circHit(bx, by, BLADE_R, e)) hitE(h, e, eDmg);
        break;
      }
      case 3: { // crumbling ledge
        if (h.st === 0) {
          for (const p of players) {
            const feet = p.y + p.h;
            if (Math.abs(feet - h.cells[0][1] * TILE) > 3 || p.vy < -1) continue;
            if (h.cells.some(([x]) => p.x + p.w > x * TILE && p.x < (x + 1) * TILE)) { h.st = 1; h.t = h.ice ? 1.1 : 0.65; break; }
          }
        } else if (h.st === 1) {
          h.t -= DT;
          if (h.t <= 0) { h.st = 2; h.t = h.ice ? 9 : 7; for (const [x, y] of h.cells) m.tiles[y * m.W + x] = EMPTY; }
        } else {
          h.t -= DT;
          if (h.t <= 0) {
            const x0 = h.cells[0][0] * TILE, x1 = (h.cells[h.cells.length - 1][0] + 1) * TILE, y0 = h.cells[0][1] * TILE, y1 = y0 + TILE;
            const blocked = players.some((p) => rectHit(x0, y0, x1, y1, p)) || g.enemies.some((e) => !e.dead && rectHit(x0, y0, x1, y1, e));
            if (blocked) h.t = 0.5;
            else { h.st = 0; for (const [x, y] of h.cells) m.tiles[y * m.W + x] = h.v; }
          }
        }
        break;
      }
      case 6: { // gear crusher
        const [ext, ph] = S.HZC.crush(h, t);
        if (ph < 2 || ext < 0.35) break;
        const bot = h.y0 + 6 + (h.fy - h.y0 - 6) * ext;
        for (const p of players) if (rectHit(h.x + 2, h.y0, h.x + h.w - 2, bot, p)) hitP(h, p, pDmg * 1.6, 1);
        for (const e of g.enemies) if (!e.dead && rectHit(h.x + 2, h.y0, h.x + h.w - 2, bot, e)) hitE(h, e, eDmg * 1.5, 1);
        break;
      }
      case 7: { // a saw riding a platform
        if (!h.saw) break;
        const [x, y] = S.HZC.plat(h, t), sx = x + h.w / 2, sy = y - 6;
        for (const p of players) if (circHit(sx, sy, 8, p)) hitP(h, p, pDmg * 1.1);
        for (const e of g.enemies) if (!e.dead && circHit(sx, sy, 8, e)) hitE(h, e, eDmg);
        break;
      }
      case 8: { // grasping hands (the root itself happens on the player's own screen)
        const [st, k] = S.HZC.hands(h, t);
        if (st !== 2 || k > 0.8) break;
        for (const p of players) if (rectHit(h.x - 10, h.y - 16, h.x + 10, h.y, p)) hitP(h, p, pDmg * 0.5, 1.5);
        for (const e of g.enemies) if (!e.dead && rectHit(h.x - 10, h.y - 16, h.x + 10, h.y, e)) { hitE(h, e, eDmg * 0.6, 1.5); e.vx = 0; }
        break;
      }
      case 9: { // haunted pages: silence
        const [x, y] = S.HZC.page(h, t);
        for (const p of players) if (circHit(x, y, 14, p) && !((p.silT || 0) > t + 1.5)) { p.silT = t + 2; g.fx.push(['hzsil', p.id]); }
        break;
      }
      case 10: { // arrow wall: only while its bars are shut
        if (m.tiles[h.ty * m.W + h.tx] !== SOLID) break;
        const [, arrows] = S.HZC.arrows(h, t);
        for (const d of arrows) {
          const ax = h.x + h.dir * d;
          for (const p of players) if (rectHit(ax - 7, h.y - 2, ax + 7, h.y + 2, p)) hitP(h, p, pDmg * 0.9, 0.5);
          for (const e of g.enemies) if (!e.dead && rectHit(ax - 7, h.y - 2, ax + 7, h.y + 2, e)) hitE(h, e, eDmg * 0.5, 0.5);
        }
        break;
      }
      case 11: { // falling debris
        const [st, y] = S.HZC.debris(h, t);
        if (st !== 2) break;
        for (const p of players) if (rectHit(h.x - 7, y - 7, h.x + 7, y + 7, p)) hitP(h, p, pDmg * 1.4, 1.5);
        for (const e of g.enemies) if (!e.dead && rectHit(h.x - 7, y - 7, h.x + 7, y + 7, e)) hitE(h, e, eDmg, 1.5);
        break;
      }
    }
  }
  // the dark tide creeps down a Shaft section from its ceiling if you take too long there
  if (gl.tide && g.boxes) {
    const last = g.boxes.length - 1, sec = g.sec || 0;
    if (sec !== g.tideSec) { g.tideSec = sec; g.tideT0 = t; g.tideY = 0; }
    const B = g.boxes[sec], el = t - g.tideT0 - TIDE_GRACE;
    if (sec < last && el > 0) {
      g.tideTop = B.y0; g.tideY = B.y0 + Math.min((B.y1 - B.y0) * 0.6, el * 6);
      const th = { hit: g.tideHit = g.tideHit || {} };
      for (const p of players) if (p.y + p.h * 0.5 < g.tideY && p.y + p.h > B.y0 - 2 * TILE) hitP(th, p, pDmg * 0.5, 0.7);
    } else g.tideY = 0;
  }
  // tremors: a rumble, then the ground jolts and loose ledges drop a tile
  if (g.quake) {
    const Q = g.quake; Q.t -= DT;
    if (!Q.warn && Q.t < 3) { Q.warn = true; g.fx.push(['quake', 0]); }
    if (Q.t <= 0) { g.fx.push(['quake', 1, quakeDrop(g)]); Q.t = rand(35, 60); Q.warn = false; }
  }
}
const TIDE_GRACE = 30;
function quakeDrop(g) {
  const m = g.map, { W, H, tiles } = m, out = [];
  const crumbled = new Set(); for (const h of g.hz) if (h.k === 3) for (const [x, y] of h.cells) crumbled.add(y * W + x);
  const keep = [g.spawn, g.exit, g.tablet].concat(g.chests || [], g.shrines || [], g.pickups || []).filter(Boolean);
  const runs = [];
  for (let y = 2; y < H - 3; y++) {
    let x = 1;
    while (x < W - 1) {
      const ok = (xx) => tiles[y * W + xx] === PLAT && tiles[(y + 1) * W + xx] === EMPTY && tiles[(y + 2) * W + xx] !== SOLID && !crumbled.has(y * W + xx);
      if (!ok(x)) { x++; continue; }
      let x1 = x; while (x1 + 1 < W - 1 && ok(x1 + 1)) x1++;
      if (x1 - x >= 2 && tiles[y * W + x - 1] !== PLAT && tiles[y * W + x1 + 1] !== PLAT) runs.push([x, x1, y]);
      x = x1 + 1;
    }
  }
  let n = 0;
  for (const [x0, x1, y] of shuffle(runs)) {
    if (n >= 3) break;
    const px0 = x0 * TILE - 30, px1 = (x1 + 1) * TILE + 30, py = y * TILE;
    if (keep.some((k) => k.x > px0 && k.x < px1 && Math.abs(k.y - py) < 50)) continue;
    for (let x = x0; x <= x1; x++) { tiles[y * W + x] = EMPTY; tiles[(y + 1) * W + x] = PLAT; }
    out.push(x0, x1, y);
    n++;
  }
  return out;
}

module.exports = { tablet, LORE_N, setup, step, levelFields, states, tide, bulletHit, strike, wallHit, blast, SECRET_HITS, geyserOn, bladeTip, GEY_H, GEY_ERUPT, GEY_WARN };
