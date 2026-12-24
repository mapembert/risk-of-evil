'use strict';
// Authoritative co-op simulation: monsters, bullets, loot, damage, level flow.
// Player *movement* is simulated by each client (zero input lag) and reported here.
const S = require('./public/shared.js');
const HZ = require('./hazards.js');
const { TILE, CW, CH, DT } = S;
const CORPSE_LIFE = 30;
const BAR_WAIT = 10; // seconds before the bars slam once the first player is through // seconds a dead monster's body lies on the floor
const { EMPTY, SOLID, LADDER, PLAT, LTOP } = S.T;

const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const hyp = Math.hypot;

// monster stats live in shared.js (S.ENEMIES) so the How to play bestiary shows the real numbers
const EDEF = {};
for (const k in S.ENEMIES) EDEF[k] = { ...S.ENEMIES[k] };

const GUN_CD = { pump: 0.85, claw: 0.25, ember: 0.45, rifle: 0.15, smg: 0.07, scatter: 1.1, rail: 1.0, flamer: 0.06, rocket: 1.0, storm: 0.4, shuriken: 0.2, nailgun: 0.11, hex: 0.36, bow: 0.3, axe: 0.5 };
const LOOT_GUNS = S.GUN_KEYS.filter((k) => !S.GUNS[k].cls);

// The Hellgate horde: each theme summons its own crowd (repeats = more common).
const HORDE = S.HORDE;
const GATE_TIME = 90;
// Gate states: 0 sealed (monsters left), 1 ready (press use), 2 horde, 3 open (exit portal)

// Bullet kinds (client draws by kind)
const BK = { RIFLE: 0, PELLET: 1, EMBER: 2, GRENADE: 3, ORB: 4, ACID: 5, BOSS: 6, FLAME: 7, ROCKET: 8, DECOY: 9, SMG: 10, SHURIKEN: 11, NAIL: 12, HEX: 13, ARROW: 14, GOLD_ARROW: 15, AXE: 16, SOUL: 17, ABYSS: 18 };

// ---------------- level generation ----------------
function genLevel(RW, RH) {
  const W = RW * CW + 1, H = RH * CH + 1;
  const tiles = new Uint8Array(W * H);
  const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < W && y < H) tiles[y * W + x] = v; };
  const get = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? SOLID : tiles[y * W + x];

  for (let k = 0; k <= RH; k++) for (let x = 0; x < W; x++) set(x, k * CH, SOLID);
  for (let k = 0; k <= RW; k++) for (let y = 0; y < H; y++) set(k * CW, y, SOLID);

  // doorways / open walls between horizontal neighbours (always connected)
  for (let cy = 0; cy < RH; cy++) for (let cx = 1; cx < RW; cx++) {
    const x = cx * CW, f = (cy + 1) * CH;
    if (Math.random() < 0.5) for (let y = cy * CH + 1; y < f; y++) set(x, y, EMPTY);
    else for (let y = f - 4; y < f; y++) set(x, y, EMPTY);
  }

  // ropes (ladders) between vertical neighbours
  const ladders = [];
  for (let b = 0; b < RH - 1; b++) {
    const f = (b + 1) * CH, xs = [];
    const cols = shuffle([...Array(RW).keys()]);
    cols.forEach((cx, i) => {
      if (i < 2 || Math.random() < 0.4) {
        const lx = cx * CW + randi(3, CW - 4);
        set(lx, f, LTOP);
        set(lx - 1, f, PLAT); set(lx + 1, f, PLAT); // wide enough for big monsters to climb through
        for (let y = f + 1; y < f + CH; y++) set(lx, y, LADDER);
        xs.push(lx);
      }
    });
    ladders.push(xs);
  }
  // drop holes
  for (let b = 0; b < RH - 1; b++) {
    const f = (b + 1) * CH;
    for (let cx = 0; cx < RW; cx++) {
      if (Math.random() < 0.3) {
        const w = randi(2, 3), hx = cx * CW + randi(3, CW - 3 - w);
        let ok = true;
        for (let x = hx - 1; x <= hx + w; x++) if (get(x, f) !== SOLID || get(x, f + 1) === LADDER) ok = false;
        if (ok) for (let x = hx; x < hx + w; x++) set(x, f, EMPTY);
      }
    }
  }
  // one-way platforms (stairs up through the room) and solid blocks
  const freeRow = (x0, x1, y) => { for (let x = x0; x <= x1; x++) { const t = get(x, y); if (t !== EMPTY) return false; } return true; };
  for (let cy = 0; cy < RH; cy++) for (let cx = 0; cx < RW; cx++) {
    const f = (cy + 1) * CH, left = cx * CW + 2, right = cx * CW + CW - 2;
    for (const lvl of [3, 6, 9]) {
      const count = lvl === 3 ? randi(1, 2) : (Math.random() < 0.75 ? 1 : 0);
      for (let n = 0; n < count; n++) {
        const len = randi(3, 6), px = randi(left, right - len);
        const py = f - lvl;
        if (freeRow(px - 1, px + len, py) && freeRow(px - 1, px + len, py - 1) && freeRow(px - 1, px + len, py + 1))
          for (let x = px; x < px + len; x++) set(x, py, PLAT);
      }
    }
    if (Math.random() < 0.45) {
      const w = randi(2, 3), hgt = randi(1, 2), bx = randi(left + 1, right - w - 1);
      let ok = true;
      for (let x = bx - 1; x <= bx + w; x++) { if (get(x, f) !== SOLID) ok = false; for (let y = f - hgt - 1; y < f; y++) if (get(x, y) !== EMPTY) ok = false; }
      if (ok) for (let x = bx; x < bx + w; x++) for (let y = f - hgt; y < f; y++) set(x, y, SOLID);
    }
  }

  // floor spots
  const spots = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (get(x, y) !== EMPTY || get(x, y - 1) !== EMPTY) continue;
    const below = get(x, y + 1);
    if (below === SOLID || below === PLAT || below === LTOP)
      spots.push({ x: x * TILE + TILE / 2, y: (y + 1) * TILE, cx: Math.floor(x / CW), cy: Math.floor(y / CH), solid: below === SOLID, tx: x });
  }
  return { W, H, RW, RH, tiles, ladders, spots };
}

// ---------------- corridor stages: the Long Hall and the Shaft ----------------
// Both are cut into sections walled off by iron bars. A section's bars open once its monsters are dead,
// and slam shut behind the party: there is no way back. The last section is a boss arena.
function floorSpots(tiles, W, H) {
  const spots = [];
  const get = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? SOLID : tiles[y * W + x];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (get(x, y) !== EMPTY || get(x, y - 1) !== EMPTY) continue;
    const below = get(x, y + 1);
    if (below === SOLID || below === PLAT || below === LTOP)
      spots.push({ x: x * TILE + TILE / 2, y: (y + 1) * TILE, cx: 0, cy: 0, solid: below === SOLID, tx: x, ty: y });
  }
  return spots;
}
function corridorKit(W, H) {
  const tiles = new Uint8Array(W * H).fill(SOLID);
  const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < W && y < H) tiles[y * W + x] = v; };
  const get = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? SOLID : tiles[y * W + x];
  const carve = (x0, x1, y0, y1, v = EMPTY) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, v); };
  const free = (x0, x1, y0, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (get(x, y) !== EMPTY) return false; return true; };
  // a one-way ledge, only where there is head room above and below
  const ledge = (x0, len, y) => { if (free(x0 - 1, x0 + len, y - 2, y + 1)) { for (let x = x0; x < x0 + len; x++) set(x, y, PLAT); return true; } return false; };
  return { tiles, set, get, carve, free, ledge };
}

// One layer high and very long: walk right through barred sections to the arena at the far end.
function genHall(n) {
  const secs = n >= 3 ? 5 : 4, SW = 30, AW = 44, VEST = 7;
  const W = VEST + secs * SW + AW + 1, H = 22, CEIL = 8, FLOOR = 19;
  const K = corridorKit(W, H), { set, get, carve, ledge } = K;
  carve(1, W - 2, CEIL, FLOOR - 1);
  const ax = VEST + secs * SW + 1; // first column of the arena
  carve(ax, W - 2, 2, FLOOR - 1);  // the arena has a high vault
  const bars = [], boxes = [];
  for (let s = 0; s <= secs; s++) {
    const bx = VEST + s * SW; // bars at the left edge of section s
    const cells = []; for (let y = CEIL; y < FLOOR; y++) cells.push([bx, y]);
    bars.push({ to: s, axis: 'v', cells, at: (bx + 1) * TILE, land: { x: (bx + 3) * TILE, y: FLOOR * TILE }, open: s === 0 });
    const a = bx + 1, b = s < secs ? bx + SW - 1 : W - 2, top = s < secs ? CEIL : 2;
    boxes.push({ x0: a * TILE, x1: (b + 1) * TILE, y0: top * TILE, y1: FLOOR * TILE });
    if (s === secs) break;
    // trenches in the floor (two tiles deep, easy to jump out of)
    for (let k = 0; k < randi(1, 2); k++) {
      const w = randi(3, 5), x0 = randi(a + 5, b - 5 - w);
      let ok = true; for (let x = x0 - 2; x < x0 + w + 2; x++) if (get(x, FLOOR) !== SOLID || get(x, FLOOR - 1) !== EMPTY) ok = false;
      if (ok) carve(x0, x0 + w - 1, FLOOR, FLOOR + 1);
    }
    // a rock or a broken pillar on the floor
    if (Math.random() < 0.6) {
      const w = randi(2, 3), hgt = randi(1, 3), x0 = randi(a + 6, b - 6 - w);
      let ok = true; for (let x = x0 - 1; x <= x0 + w; x++) if (get(x, FLOOR) !== SOLID) ok = false;
      if (ok) carve(x0, x0 + w - 1, FLOOR - hgt, FLOOR - 1, SOLID);
    }
    // teeth hanging from the ceiling
    for (let k = 0; k < randi(1, 3); k++) { const x0 = randi(a + 2, b - 4), w = randi(2, 4); carve(x0, x0 + w - 1, CEIL, CEIL + randi(0, 1), SOLID); }
    // ledges at three heights
    for (const lvl of [3, 6, 9]) for (let k = 0; k < (lvl === 3 ? randi(1, 2) : randi(1, 2)); k++) { const len = randi(4, 7); ledge(randi(a + 2, b - 2 - len), len, FLOOR - lvl); }
  }
  // the arena: a vaulted hall with ledges climbing the walls
  for (const lvl of [3, 6, 9, 12, 15]) for (let k = 0; k < 3; k++) { const len = randi(4, 8); ledge(randi(ax + 2, W - 3 - len), len, FLOOR - lvl); }
  for (let x = ax; x < W - 1; x++) for (let y = 2; y < 5; y++) if (Math.random() < 0.25 && get(x, y - 1) === SOLID) set(x, y, SOLID); // jagged vault
  const exit = { x: (W - 6) * TILE + TILE / 2, y: FLOOR * TILE };
  carve(W - 9, W - 3, FLOOR - 4, FLOOR - 1); // keep the way down clear
  return { kind: 'hall', W, H, RW: 1, RH: 1, tiles: K.tiles, ladders: [], spots: floorSpots(K.tiles, W, H), bars, boxes,
    spawn: { x: (VEST + 3) * TILE + TILE / 2, y: FLOOR * TILE }, exit, axis: 'x' };
}

// One screen wide and very deep: each floor has a grate that opens when the section is clear.
function genShaft(n) {
  const secs = n >= 3 ? 5 : 4, W = 30, SH = 15, AH = 20;
  const H = 2 + secs * SH + AH + 2;
  const K = corridorKit(W, H), { set, get, carve, ledge } = K;
  const bars = [], boxes = [];
  let grateX = 0, grate0 = 0;
  for (let s = 0; s <= secs; s++) {
    const y0 = 2 + s * SH, last = s === secs, y1 = last ? y0 + AH - 1 : y0 + SH - 3; // interior rows y0..y1
    carve(1, W - 2, y0, y1);
    boxes.push({ x0: TILE, x1: (W - 1) * TILE, y0: y0 * TILE, y1: (y1 + 1) * TILE });
    // wall outcrops
    for (let k = 0; k < randi(1, 3); k++) {
      const left = Math.random() < 0.5, w = randi(1, 3), hgt = randi(1, 3), y = randi(y0 + 3, y1 - 4);
      carve(left ? 1 : W - 1 - w, left ? w : W - 2, y, y + hgt - 1, SOLID);
    }
    // zig-zag ledges down the walls, and the odd one floating in the middle
    const lv = last ? [3, 6, 9, 12, 15] : [3, 6, 9];
    let side = Math.random() < 0.5 ? 0 : 1;
    for (const l of lv) {
      const len = randi(7, 11), y = y1 + 1 - l;
      ledge(side ? W - 2 - len : 2, len, y);
      if (Math.random() < 0.45) { const ml = randi(4, 6); ledge(randi(9, W - 10 - ml), ml, y - 1); }
      side ^= 1;
    }
    if (!last) { // the grate in this section's floor leads down into the next one
      const gy = y1 + 1; grateX = randi(5, W - 9); if (s === 0) grate0 = grateX;
      const cells = []; for (let y = gy; y < gy + 2; y++) for (let x = grateX; x < grateX + 4; x++) cells.push([x, y]);
      // clear head room above the grate so nobody gets stuck on a ledge right over it
      for (let y = gy - 3; y < gy; y++) for (let x = grateX - 1; x < grateX + 5; x++) if (get(x, y) === PLAT) set(x, y, EMPTY);
      bars.push({ to: s + 1, axis: 'h', cells, at: (gy + 2) * TILE, land: { x: (grateX + 2) * TILE, y: (y0 + SH + (s + 1 === secs ? AH : SH - 2)) * TILE }, open: false });
    }
  }
  // the exit sits on the arena floor, on the side away from where you drop in
  const fy = (2 + secs * SH + AH) * TILE;
  const ex = grateX < W / 2 ? W - 5 : 4;
  carve(ex - 3, ex + 3, 2 + secs * SH + AH - 4, 2 + secs * SH + AH - 1);
  const spots = floorSpots(K.tiles, W, H);
  const top = spots.filter((p) => p.solid && p.y === (2 + SH - 2) * TILE && p.tx >= 4 && p.tx <= W - 5 && Math.abs(p.tx - grate0 - 2) > 4).sort((a, b) => Math.abs(b.x - grate0 * TILE) - Math.abs(a.x - grate0 * TILE));
  return { kind: 'shaft', W, H, RW: 1, RH: 1, tiles: K.tiles, ladders: [], spots, bars, boxes,
    spawn: top.length ? { x: top[0].x, y: top[0].y } : { x: 3 * TILE, y: (2 + SH - 2) * TILE }, exit: { x: ex * TILE + TILE / 2, y: fy }, axis: 'y' };
}
// The Throne of Malgrath: the last stage of every descent. A low vestibule (two last offerings), bars that
// slam shut behind the party, then one giant vaulted chamber: tiers of ledges up both walls, broken
// pillars, hellfire braziers, and his throne on a raised dais at the far end. Nothing else lives here.
function genThrone() {
  const VEST = 20, W = VEST + 86, H = 46, FLOOR = 42, VCEIL = 35, TOP = 3;
  const K = corridorKit(W, H), { set, get, carve, ledge } = K;
  carve(1, VEST, VCEIL, FLOOR - 1);            // the vestibule
  const ax = VEST + 2;                          // first column of the chamber
  carve(ax, W - 2, TOP, FLOOR - 1);             // the chamber
  // the bars: a full-height portcullis between them
  const bx = VEST + 1, cells = []; for (let y = VCEIL; y < FLOOR; y++) cells.push([bx, y]);
  const bars = [{ to: 1, axis: 'v', cells, at: (bx + 1) * TILE, land: { x: (bx + 4) * TILE, y: FLOOR * TILE }, open: true }];
  const boxes = [{ x0: TILE, x1: (VEST + 1) * TILE, y0: VCEIL * TILE, y1: FLOOR * TILE }, { x0: ax * TILE, x1: (W - 1) * TILE, y0: TOP * TILE, y1: FLOOR * TILE }];
  // the dais at the far end, with two steps up, and his throne in the middle of it
  const d0 = W - 22, d1 = W - 4;
  carve(d0, d1, FLOOR - 3, FLOOR - 1, SOLID); carve(d0 - 1, d0 - 1, FLOOR - 2, FLOOR - 1, SOLID); carve(d0 - 2, d0 - 2, FLOOR - 1, FLOOR - 1, SOLID);
  const thx = (d0 + d1 + 1) / 2;
  // broken pillars along the floor (low enough to hop, good cover from lances)
  for (const px of [ax + 10, ax + 24, ax + 38, ax + 52]) { const w = 2, hgt = randi(2, 4); carve(px, px + w - 1, FLOOR - hgt, FLOOR - 1, SOLID); }
  // tiers of ledges climbing both walls and hanging in the middle
  for (let lvl = 4; lvl <= 32; lvl += 4) {
    const y = FLOOR - lvl, n = lvl > 24 ? 2 : 3;
    for (let k = 0; k < n; k++) {
      const len = randi(5, 8), span = (W - 3 - len - (ax + 2)) / n;
      ledge(Math.round(ax + 2 + span * k + randi(0, Math.max(0, span - len | 0))), len, y);
    }
  }
  // a jagged vault and hanging teeth
  for (let x = ax; x < W - 1; x++) for (let y = TOP; y < TOP + 3; y++) if (Math.random() < 0.3 && get(x, y - 1) === SOLID) set(x, y, SOLID);
  for (let k = 0; k < 8; k++) { const x0 = randi(ax + 3, W - 6), w = randi(1, 3); carve(x0, x0 + w - 1, TOP, TOP + randi(1, 3), SOLID); }
  // keep the floor around the throne clear of ledges
  for (let y = FLOOR - 10; y < FLOOR - 3; y++) for (let x = d0 - 3; x <= d1; x++) if (get(x, y) === PLAT) set(x, y, EMPTY);
  const br = [];
  for (const x of [ax + 4, ax + 17, ax + 31, ax + 45, ax + 59]) br.push([x * TILE + 8, FLOOR * TILE]);
  br.push([(d0 + 1) * TILE + 8, (FLOOR - 3) * TILE], [(d1 - 1) * TILE + 8, (FLOOR - 3) * TILE]);
  return { kind: 'throne', W, H, RW: 1, RH: 1, tiles: K.tiles, ladders: [], spots: floorSpots(K.tiles, W, H), bars, boxes,
    spawn: { x: 4 * TILE + TILE / 2, y: FLOOR * TILE }, exit: { x: thx * TILE, y: (FLOOR - 3) * TILE }, axis: 'x',
    floorY: FLOOR * TILE, braziers: br, throne: [thx * TILE, (FLOOR - 3) * TILE] };
}
// which kind of stage: the run always opens in the Long Hall; every third stage after that is a Shaft or a Hall,
// and the last stage of each descent is Malgrath's throne room
function stageKind(stage) {
  if (stage === 1) return 'hall';
  if (stage % S.DESCENT === 0) return 'throne';
  if ((stage - 1) % 3 === 0) return ((stage - 1) / 3) % 2 ? 'shaft' : 'hall';
  return 'grid';
}

// ---------------- game ----------------
class Game {
  constructor(room, roster, mode = 1, save = null, test = null) {
    this.room = room;
    this.modeIdx = S.MODES[mode] ? mode : 1; this.M = S.MODES[this.modeIdx];
    this.offF = 1; this.defF = 1; this.powerT = 0; this.calm = 0; this.calmCd = 0;
    this.players = new Map();
    this.time = 0; this.stage = 0; this.nid = 1;
    this.enemies = []; this.bullets = []; this.allies = []; this.fx = []; this.corpses = []; this.corpseDirty = true; this.wards = [];
    this.over = false; this.snapN = 0;
    this.bossOrder = shuffle([...S.BOSS_KEYS]);
    for (const r of roster) this.addPlayer(r.id, r.name, r.cls, false);
    if (save) this.loadRun(save);
    if (test) { this.test = { k: test.k }; this.stage = test.stage - 1; } // a /test sandbox run
    this.startStage();
  }
  // ---------- resume after a server restart ----------
  // At the start of every stage the run is saved as it stood when the stage began; resuming rebuilds
  // that stage from scratch (a fresh map) with everyone's loot, guns, marks, gold and the run clock.
  saveRun(pre) {
    if (!this.room.saveRun) return;
    const SKIP = new Set(['id', 'x', 'y', 'vx', 'vy', 'aim', 'fire', 'fl', 'pounceHit', 'prof', 'invDirty', 'dead', 'respawn',
      'iframe', 'invis', 'pounce', 'fireCd', 'altCd', 'dr', 'ultT', 'rev', 'lust', 'joinT']);
    const plain = (v) => v === null || typeof v !== 'object' || Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype;
    const players = [...this.players.values()].map((p) => {
      const o = {};
      for (const [k, v] of Object.entries(p)) if (!SKIP.has(k) && typeof v !== 'function' && plain(v)) o[k] = v;
      o.profId = p.prof ? p.prof.id : null;
      return JSON.parse(JSON.stringify(o));
    });
    this.room.saveRun({ v: 1, mode: this.modeIdx, game: pre, players });
    this.fx.push(['saved', this.stage]); // the HUD shows a save marker in the stage box
  }
  loadRun(save) {
    const G = save.game || {};
    this.stage = G.stage | 0; this.time = +G.time || 0;
    if (Array.isArray(G.curses)) this.curses = G.curses.slice();
    if (Array.isArray(G.bossOrder) && G.bossOrder.length) this.bossOrder = G.bossOrder.filter((k) => S.BOSS_KEYS.includes(k));
    this.knSeen = G.knSeen | 0; if (typeof G.lastBossName === 'string') { this.lastBossName = G.lastBossName; this.lastBossStage = G.lastBossStage | 0; }
    // match each saved hero to someone in the room: same profile, then same name, then whoever is left
    const left = (save.players || []).slice(), ps = [...this.players.values()], take = (i) => left.splice(i, 1)[0];
    const pairs = [], has = (p) => pairs.some((x) => x[0] === p);
    for (const p of ps) { const i = left.findIndex((q) => p.prof && q.profId && q.profId === p.prof.id); if (i >= 0) pairs.push([p, take(i)]); }
    for (const p of ps) { if (has(p)) continue; const i = left.findIndex((q) => String(q.name).toLowerCase() === String(p.name).toLowerCase()); if (i >= 0) pairs.push([p, take(i)]); }
    for (const p of ps) { if (has(p) || !left.length) continue; pairs.push([p, take(0)]); }
    for (const [p, q] of pairs) {
      const keep = { id: p.id, name: p.name, prof: p.prof, skin: p.skin };
      const cls = S.CLASSES[q.cls] ? q.cls : p.cls;
      for (const [k, v] of Object.entries(q)) if (k !== 'profId') p[k] = v;
      Object.assign(p, keep);
      if (p.gun && !S.GUNS[p.gun]) p.gun = null;
      if (p.eq && !S.EQUIP[p.eq]) p.eq = null;
      p.items = p.items && typeof p.items === 'object' ? p.items : {};
      for (const k of Object.keys(p.items)) if (!S.ITEMS[k]) delete p.items[k];
      p.heroMk = Math.max(1, Math.min(S.MAX_MK, p.heroMk | 0)); p.gunMk = Math.max(1, Math.min(S.MAX_MK, p.gunMk | 0));
      this.setClass(p, cls); p.dead = false; p.invDirty = true;
      p.hp = Math.max(1, Math.min(+p.hp || 1, this.stats(p).maxhp));
    }
    this.resumed = true;
  }
  id() { return this.nid++; }
  // time + depth escalation (scaled by the difficulty mode)
  get diff() { return 1 + ((this.stage - 1) * 0.45 + this.time / 600) * this.M.ramp; }
  // what the HUD shows and what picks monster tiers: escalation plus how strong the party has become
  get threat() { return this.diff + (this.offF - 1) * 0.5 + (this.defF - 1) * 0.3; }
  // Rough power of a player relative to a fresh hero: offence (damage output) and defence (survivability).
  powerOf(p) {
    return S.power(p.cls, S.stats(p.cls, p.items), this.mkOf(p)); // (without passing Bloodlust: it comes and goes)
  }
  // Monsters match only part of the party's growth (M.follow), so getting stronger always pays off.
  updatePower() {
    const ps = [...this.players.values()];
    if (!ps.length) return;
    let o = 0, d = 0;
    for (const p of ps) { const [a, b] = this.powerOf(p); o += a; d += b; }
    o /= ps.length; d /= ps.length;
    this.offF = Math.min(6, 1 + this.M.follow * Math.max(0, o - 1));
    this.defF = Math.min(3, 1 + this.M.follow * 0.6 * Math.max(0, d - 1));
  }
  // Two weapon slots: your hero's own gun (always kept) and one looted gun; you switch between them.
  curGun(p) { return p.gun && p.useGun ? p.gun : S.CLASSES[p.cls].gun; }
  mkOf(p) { return p.gun && p.useGun ? p.gunMk || 1 : p.heroMk || 1; }
  onSwap(id) {
    const p = this.players.get(id);
    if (!p || p.dead || !p.gun) return;
    p.useGun = !p.useGun;
    p.fireCd = Math.max(p.fireCd, 0.12);
    this.fx.push(['swg', p.id, this.curGun(p), this.mkOf(p)]);
  }
  // Mercy: after a Last Stand or a death the pit eases off for a while (no new horde spawns, monsters hit softer).
  triggerCalm() {
    if (this.calmCd > 0) return;
    this.calm = 15; this.calmCd = 45;
    this.msg('The pit catches its breath...');
  }
  alive() { return [...this.players.values()].filter((p) => !p.dead); }
  msg(text) { this.fx.push(['msg', text]); }

  addPlayer(id, name, pref, place = true) {
    const cls = pref === 'random' || !S.CLASSES[pref] ? pick(S.CLASS_KEYS) : pref;
    const c = S.CLASSES[cls];
    const p = {
      id, name, pref, cls, x: 0, y: 0, w: c.w, h: c.h, vx: 0, vy: 0, aim: 0, fire: false, fl: 0,
      hp: c.hp, dead: false, respawn: 0, gold: 0, items: {}, gun: null, eq: null, eqCd: 0, fireCd: 0, altCd: 0,
      invis: 0, iframe: 0, pounce: 0, pounceHit: null, kills: 0, dmg: 0, goldTotal: 0, stages: 0, invDirty: true,
      heroMk: 1, gunMk: 1, useGun: false, stand: this.M.stand,
      skin: (this.room.clients && this.room.clients.get(id) && this.room.clients.get(id).skin) | 0,
      prof: (this.room.clients && this.room.clients.get(id) && this.room.clients.get(id).prof) || null,
      ultC: 0, ultT: 0, rev: 0, taken: 0, revs: 0, deaths: 0, bigHit: 0, st0: Math.max(1, this.stage), joinT: this.time, dmgAt: 0, curve: [],
    };
    this.players.set(id, p);
    if (place && this.map) {
      const mate = this.alive().find((q) => q !== p);
      this.placePlayer(p, mate ? mate.x : this.spawn.x, mate ? mate.y + mate.h : this.spawn.y);
      this.room.sendTo(id, this.levelMsg());
      this.msg(`${name} crawled out of the pit`);
    }
    return p;
  }
  removePlayer(id) {
    const p = this.players.get(id);
    if (p && !this.over) this.recordRun(p, true); // leaving mid-run still counts
    this.players.delete(id);
    if (p) this.msg(`${p.name} left`);
  }
  setClass(p, cls) {
    const c = S.CLASSES[cls];
    const bottom = p.y + p.h;
    p.cls = cls; p.w = c.w; p.h = c.h; p.y = bottom - c.h;
    p.invDirty = true;
  }
  stats(p) {
    const st = S.stats(p.cls, p.items);
    if (p.lust > 0) st.dmgMul *= 1 + 0.04 * p.lust * (st.syn('berserk') ? 2 : 1); // Bloodlust Totem
    if (p.ultT > 0) { // ultimates that are a buff
      if (p.ultK === 'stalker') { st.atkSpd *= 1.8; st.leech += 4; }
      else if (p.ultK === 'gunner') st.atkSpd *= 3;
    }
    return st;
  }
  synOf(p) { return S.synergies(p.cls, p.items, p.gun); }
  // after loot changes: announce any synergy that just came together
  checkSyn(p, before) {
    for (const k of this.synOf(p)) if (!before.includes(k)) { p.synN = (p.synN | 0) + 1; this.fx.push(['syn', p.id, k]); this.msg(`${p.name}: SYNERGY! ${S.SYNERGIES[k].name}`); }
  }
  placePlayer(p, x, feetY) {
    p.x = x - p.w / 2; p.y = feetY - p.h; p.vx = p.vy = 0;
    this.room.sendTo(p.id, { t: 'tp', x: p.x, y: p.y });
  }

  // ---------- stages ----------
  startStage() {
    const pre = { stage: this.stage, time: this.time, curses: (this.curses || []).slice(), bossOrder: this.bossOrder.slice(), knSeen: this.knSeen || 0, lastBossName: this.lastBossName, lastBossStage: this.lastBossStage };
    this.stage++;
    this.descentStage();
    this.wrath = false;
    const n = Math.max(1, this.players.size);
    this.kind = stageKind(this.stage);
    this.bars = null; this.boxes = null; this.pend = null; this.sec = 0;
    let sc;
    if (this.kind === 'throne') sc = this.startThrone(n);
    else if (this.kind !== 'grid') sc = this.startCorridor(n);
    else {
    const RW = n <= 2 ? 5 : 6, RH = n <= 4 ? 4 : 5;
    this.map = genLevel(RW, RH);
    this.theme = (this.stage - 1) % S.THEMES.length;
    this.enemies = []; this.bullets = []; this.allies = []; this.corpses = []; this.corpseDirty = true; this.wards = [];
    this.exitOpen = false;
    const m = this.map;

    const solidSpots = m.spots.filter((s) => s.solid);
    sc = pick(solidSpots);
    this.spawn = { x: sc.x, y: sc.y };
    // exit in the cell farthest from spawn
    let far = 0;
    for (const s of solidSpots) far = Math.max(far, Math.abs(s.cx - sc.cx) + Math.abs(s.cy - sc.cy));
    const ex = pick(solidSpots.filter((s) => Math.abs(s.cx - sc.cx) + Math.abs(s.cy - sc.cy) === far));
    this.exit = { x: ex.x, y: ex.y };

    // chests (and loot lying on the ground)
    this.chests = [];
    this.pickups = [];
    // 0 item, 1 gun, 2 equipment, 3 gilded (costs gold), 4 relic altar (costs blood)
    const chestCount = Math.round(4 + 1.5 * n) + Math.min(2, Math.floor((this.stage - 1) / 2));
    const kinds = [];
    for (let i = 0; i < chestCount; i++) { const r = Math.random(); kinds.push(r < 0.55 ? 0 : r < 0.8 ? 1 : 2); }
    kinds.push(3); if (n >= 4) kinds.push(3);
    kinds.push(4);
    const cands = shuffle(solidSpots.filter((s) => hyp(s.x - sc.x, s.y - sc.y) > 60 && hyp(s.x - ex.x, s.y - ex.y) > 60));
    for (const s of cands) {
      if (this.chests.length >= kinds.length) break;
      if (this.chests.some((c) => hyp(c.x - s.x, c.y - s.y) < 120)) continue;
      this.chests.push({ id: this.id(), x: s.x, y: s.y, kind: kinds[this.chests.length], open: false });
    }

    // monsters: fixed population, in packs, away from spawn
    const pool = ['imp', 'imp', 'crawler', 'bat', 'bat', 'gazer', 'spitter', 'bomber', 'leaper', 'wraith'];
    if (this.stage >= 2) pool.push('hulk', 'spitter', 'bomber', 'bulwark', 'shaman', 'leaper');
    pool.push(...HORDE[this.theme]); // each biome leans towards its own monsters
    const count = Math.round((16 + 6 * (n - 1) + 4 * (this.stage - 1)) * this.M.count * this.curseMul('swarm', 1.35));
    const far2 = shuffle(m.spots.filter((s) => hyp(s.x - sc.x, s.y - sc.y) > 260));
    let placed = 0;
    for (const s of far2) {
      if (placed >= count) break;
      if (this.enemies.some((e) => hyp(e.x - s.x, e.y - s.y) < 40)) continue;
      const pack = randi(1, 3);
      for (let k = 0; k < pack && placed < count; k++) { if (this.spawnEnemy(pick(pool), s.x + rand(-20, 20), s.y)) placed++; }
    }
    const hulks = 1 + Math.floor(this.stage / 2);
    for (let i = 0; i < hulks; i++) { const s = pick(far2); this.spawnEnemy('hulk', s.x, s.y); }
    // No boss yet: the big bad waits behind the Hellgate (at the exit spot) until someone wakes it.
    this.gate = { x: ex.x, y: ex.y, state: 0, t: 0, spawnT: 0, surgeT: 0, broke: false };
    }
    if (this.kind === 'throne') { // no traps in his hall: the danger is him
      this.hz = []; this.water = []; this.ice = null; this.hzGl = {}; this.wind = 0; this.tideY = 0; this.tideSec = -1; this.tideT0 = this.time; this.quake = null;
    } else HZ.setup(this);
    this.tablet = HZ.tablet(this);
    this.placeShrines();
    this.stageBook();

    for (const p of this.players.values()) {
      if (p.dead) {
        p.dead = false;
        if (p.pref === 'random') this.setClass(p, pick(S.CLASS_KEYS));
        p.hp = this.stats(p).maxhp * 0.5;
      }
      p.invis = 0; p.pounce = 0;
      if (!this.M.standRun) p.stand = this.M.stand;
      this.placePlayer(p, sc.x + rand(-12, 12), sc.y);
    }
    this.calm = 0;
    this.knightPlan();
    this.startCount = this.enemies.length;
    this.updatePower();
    this.room.broadcast(this.levelMsg());
    try { this.saveRun(pre); } catch (e) { console.warn('[resume] save failed:', e.message); }
    if (this.resumed) { this.resumed = false; this.msg(`Resumed: stage ${this.stage} starts over, loot and all`); }
    if (this.kind === 'hall' && this.stage === 1) this.msg('You are pushed through the gates of Hell...');
    else if (this.kind === 'throne') this.msg(`Stage ${this.stage}: The Throne of Malgrath. There is no other way down`);
    else this.msg(`Stage ${this.stage}: ${S.THEMES[this.theme].name}${this.kind === 'hall' ? ' - The Long Hall' : this.kind === 'shaft' ? ' - The Shaft' : ''}`);
  }
  // ---------- corridor stages (the Long Hall, the Shaft) ----------
  startCorridor(n) {
    const m = this.map = this.kind === 'hall' ? genHall(n) : genShaft(n);
    this.theme = (this.stage - 1) % S.THEMES.length;
    this.enemies = []; this.bullets = []; this.allies = []; this.corpses = []; this.corpseDirty = true; this.wards = [];
    this.exitOpen = false;
    this.bars = m.bars; this.boxes = m.boxes; this.sec = 0; this.pend = null;
    for (const b of this.bars) for (const [x, y] of b.cells) m.tiles[y * m.W + x] = b.open ? EMPTY : SOLID;
    // nothing may stand on a gate or in its doorway: grates drop open under you, bars slide through you.
    // Drop every floor spot on, in or one tile beside any gate cell (chests, tablets, altars all pick from these).
    const gate = new Set();
    for (const b of this.bars) for (const [x, y] of b.cells) for (let dx = -1; dx <= 1; dx++) gate.add((y * m.W + x + dx));
    m.spots = m.spots.filter((p) => !gate.has(p.ty * m.W + p.tx) && !gate.has((p.ty + 1) * m.W + p.tx));
    this.spawn = { x: m.spawn.x, y: m.spawn.y }; this.exit = { x: m.exit.x, y: m.exit.y };
    const last = m.boxes.length - 1;
    const inBox = (p, i, pad = 0) => { const B = m.boxes[i]; return p.x > B.x0 + pad && p.x < B.x1 - pad && p.y > B.y0 && p.y <= B.y1 + 2 * TILE; };
    const far = (p, d) => hyp(p.x - m.spawn.x, p.y - m.spawn.y) > d;
    // loot: one chest per section, a gilded chest, and sometimes a relic altar before the arena
    this.chests = []; this.pickups = [];
    const solid = m.spots.filter((p) => p.solid);
    const putChest = (i, kind) => {
      const c = shuffle(solid.filter((p) => inBox(p, i, 40) && far(p, 60) && !this.chests.some((q) => hyp(q.x - p.x, q.y - p.y) < 90)));
      if (c.length) this.chests.push({ id: this.id(), x: c[0].x, y: c[0].y, kind, open: false });
    };
    for (let i = 0; i < last; i++) { const r = Math.random(); putChest(i, r < 0.55 ? 0 : r < 0.8 ? 1 : 2); }
    if (n >= 3) putChest(randi(0, last - 1), 0);
    putChest(randi(1, last - 1), 3);
    if (Math.random() < 0.5) putChest(last - 1, 4);
    // monsters: a pack in every section, a smaller guard in the arena
    const pool = ['imp', 'imp', 'crawler', 'bat', 'bat', 'gazer', 'spitter', 'bomber', 'leaper', 'wraith'];
    if (this.stage >= 2) pool.push('hulk', 'spitter', 'bomber', 'bulwark', 'shaman', 'leaper');
    pool.push(...HORDE[this.theme]); // each biome leans towards its own monsters
    const total = Math.round((16 + 6 * (n - 1) + 4 * (this.stage - 1)) * this.M.count);
    const per = Math.max(3, Math.round(total / (last + 0.6)));
    for (let i = 0; i <= last; i++) {
      const want = i === last ? Math.round(per * 0.6) : per;
      let placed = 0;
      for (const p of shuffle(m.spots.filter((q) => inBox(q, i, 28) && far(q, 190)))) {
        if (placed >= want) break;
        if (this.enemies.some((e) => hyp(e.x - p.x, e.y - p.y) < 36)) continue;
        const pack = randi(1, 3);
        for (let k = 0; k < pack && placed < want; k++) if (this.spawnEnemy(pick(pool), p.x + rand(-12, 12), p.y)) placed++;
      }
    }
    for (let i = 0; i < Math.floor(this.stage / 2); i++) {
      const j = randi(1, last - 1), sp = solid.filter((p) => inBox(p, j, 40) && far(p, 190));
      if (sp.length) { const p = pick(sp); this.spawnEnemy('hulk', p.x, p.y); }
    }
    // the arena's big bad: no horde this time, and a little less health
    const B = m.boxes[last], type = this.gateBossType();
    const boss = this.spawnBossNear(type, { x: (B.x0 + B.x1) / 2, y: B.y1 });
    if (boss) { boss.hp = boss.maxhp = boss.maxhp * 0.75; boss.arenaBoss = true; boss.sec = last; }
    this.gate = { x: m.exit.x, y: m.exit.y, state: 0, t: 0, spawnT: 0, surgeT: 0, broke: false };
    if (this.kind === 'hall') this.pend = { bar: 0, t: 2.4, entry: true }; // the way in slams shut behind you
    return this.spawn;
  }
  // ---------- the Throne of Malgrath ----------
  startThrone(n) {
    const m = this.map = genThrone(n);
    this.theme = S.THRONE_TI;
    this.enemies = []; this.bullets = []; this.allies = []; this.corpses = []; this.corpseDirty = true; this.wards = [];
    this.exitOpen = false;
    this.bars = m.bars; this.boxes = m.boxes; this.sec = 0;
    for (const b of this.bars) for (const [x, y] of b.cells) m.tiles[y * m.W + x] = b.open ? EMPTY : SOLID;
    const gate = new Set();
    for (const b of this.bars) for (const [x, y] of b.cells) for (let dx = -1; dx <= 1; dx++) gate.add((y * m.W + x + dx));
    m.spots = m.spots.filter((p) => !gate.has(p.ty * m.W + p.tx) && !gate.has((p.ty + 1) * m.W + p.tx));
    this.spawn = { x: m.spawn.x, y: m.spawn.y }; this.exit = { x: m.exit.x, y: m.exit.y };
    // two last offerings in the vestibule: an item and an equipment chest
    this.chests = []; this.pickups = [];
    const B0 = m.boxes[0], vest = m.spots.filter((p) => p.solid && p.x > B0.x0 + 100 && p.x < B0.x1 - 24 && p.y <= B0.y1);
    for (const [i, kind] of [[0, 0], [1, 2]]) { const p = vest[Math.round(i * (vest.length - 1))]; if (p && !this.chests.some((q) => hyp(q.x - p.x, q.y - p.y) < 60)) this.chests.push({ id: this.id(), x: p.x, y: p.y, kind, open: false }); }
    // Malgrath sits on his throne, dormant, until the bars slam shut behind the party
    const k = this.spawnEnemy('knight', m.throne[0], m.throne[1]);
    if (k) { k.arenaBoss = true; k.sec = 1; k.dormant = true; k.face = -1; k.gateBoss = true; k.hp = k.maxhp = k.maxhp * 1.35; k.dmg *= 1.25; k.speed = EDEF.knight.speed * 2.6; } // on his own ground he is far stronger
    this.gate = { x: m.exit.x, y: m.exit.y, state: 0, t: 0, spawnT: 0, surgeT: 0, broke: false };
    this.pend = { bar: 0, t: null }; // the bars fall once someone steps into the chamber
    return this.spawn;
  }
  secAt(x, y) {
    const B = this.boxes; let best = 0, bd = 1e9;
    for (let i = 0; i < B.length; i++) {
      const b = B[i], dx = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0, dy = y < b.y0 ? b.y0 - y : y > b.y1 ? y - b.y1 : 0;
      const d = dx + dy; if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  pastBar(p, b) { return b.axis === 'v' ? p.x >= b.at - 1 : p.y >= b.at - 1; }
  setBar(b, open) { b.open = open; const m = this.map; for (const [x, y] of b.cells) m.tiles[y * m.W + x] = open ? EMPTY : SOLID; }
  updateBars() {
    const G = this.gate, last = this.boxes.length - 1;
    const cleared = (s) => !this.enemies.some((e) => !e.dead && (e.sec == null ? last : e.sec) <= s);
    if (G.state === 0 && this.sec === last && !this.pend && cleared(last)) {
      G.state = 3; this.exitOpen = true;
      this.fx.push(['gate', 3, G.x | 0, G.y | 0]);
      this.msg('The arena falls silent. The way down is open');
      this.restParty();
      return;
    }
    if (this.pend) {
      const P = this.pend, b = this.bars[P.bar], alive = this.alive();
      if (P.entry) { P.t -= DT; if (P.t <= 0) this.slam(P.bar); return; }
      const past = alive.filter((p) => this.pastBar(p, b)).length;
      if (P.t == null) { if (past) { P.t = BAR_WAIT; this.msg(`The bars fall in ${BAR_WAIT} seconds - everyone through!`); } }
      else P.t -= DT;
      if (alive.length && past === alive.length) { P.all = (P.all || 0) + DT; if (P.all > 0.6) this.slam(P.bar); }
      else if (P.t != null && P.t <= 0) this.slam(P.bar);
      return;
    }
    const next = this.bars.findIndex((b) => b.to === this.sec + 1);
    if (next >= 0 && cleared(this.sec)) {
      this.setBar(this.bars[next], true);
      this.pend = { bar: next, t: null };
      this.msg(this.bars[next].axis === 'v' ? 'Section clear! The bars grind open' : 'Section clear! The grate drops open - go down');
    }
  }
  slam(i) {
    const b = this.bars[i], P = this.pend;
    // nobody is left behind: stragglers are dragged through as the bars fall
    for (const p of this.alive()) if (!this.pastBar(p, b)) { this.placePlayer(p, b.land.x + rand(-10, 10), b.land.y); p.iframe = Math.max(p.iframe, 1); }
    for (const a of this.allies) if (!this.pastBar(a, b)) { a.x = b.land.x - a.w / 2; a.y = b.land.y - a.h; }
    this.setBar(b, false);
    this.sec = b.to; this.pend = null;
    this.msg(P && P.entry ? 'The gates of Hell slam shut behind you. There is no way back' : b.axis === 'v' ? 'The bars slam shut behind you' : 'The grate clangs shut above you');
  }
  restParty() { // a breather: everyone back on their feet and patched up
    for (const p of this.players.values()) {
      const st = this.stats(p), q = this.alive()[0];
      if (p.dead && q) { p.dead = false; p.iframe = 2; this.placePlayer(p, q.x + q.w / 2, q.y + q.h); }
      if (!p.dead) { p.hp = Math.max(p.hp, st.maxhp * 0.75); this.fx.push(['heal', p.id]); }
    }
  }
  levelMsg() {
    const m = this.map;
    return {
      t: 'level', stage: this.stage, theme: this.theme, W: m.W, H: m.H, tiles: Array.from(m.tiles).join(''),
      chests: this.chests.map((c) => c.sec != null ? [c.id, c.x, c.y, c.kind, c.sec] : [c.id, c.x, c.y, c.kind]), exit: [this.exit.x, this.exit.y], kind: this.kind,
      bars: this.bars ? this.bars.map((b) => [b.axis === 'v' ? 0 : 1, b.cells.flat(), b.to]) : null,
      ...HZ.levelFields(this), br: m.braziers || undefined, thr: m.throne || undefined,
      tab: this.tablet ? [this.tablet.x, this.tablet.y, this.tablet.i, this.tablet.sec ?? -1] : null,
      shr: (this.shrines || []).map((q) => [q.id, q.x, q.y, q.kind]), cu: this.curses || [],
    };
  }

  spawnBossNear(type, at) {
    const d = EDEF[type];
    if (d.move === 'ghost') return this.spawnEnemy(type, at.x, at.y - 50);
    const spots = this.map.spots.filter((s) => s.solid).sort((a, b) => hyp(a.x - at.x, a.y - at.y) - hyp(b.x - at.x, b.y - at.y));
    for (const s of spots) {
      if (hyp(s.x - at.x, s.y - at.y) < 40) continue;
      const e = this.spawnEnemy(type, s.x, s.y);
      if (e) return e;
    }
    return null;
  }
  rollTier() {
    const d = this.threat, r = Math.random();
    const p3 = Math.min(0.2, Math.max(0, (d - 2.0) * 0.08));
    const p2 = Math.min(0.3, Math.max(0, (d - 1.3) * 0.16));
    const p1 = Math.min(0.4, 0.18 + (d - 1) * 0.2);
    return r < p3 ? 3 : r < p3 + p2 ? 2 : r < p3 + p2 + p1 ? 1 : 0;
  }
  spawnEnemy(type, x, feetY, tier, noAff) {
    const d = EDEF[type];
    if (tier === undefined) tier = d.boss ? 0 : this.rollTier();
    const T = S.TIERS[tier];
    let ex = x - d.w / 2, ey = feetY - d.h;
    if (d.move !== 'ghost' && S.rectHits(this.map, ex, ey, d.w, d.h)) {
      // try nudging upward / sideways a bit
      let ok = false;
      for (const [dx, dy] of [[0, -8], [8, 0], [-8, 0], [0, -16], [12, -8], [-12, -8]]) {
        if (!S.rectHits(this.map, ex + dx, ey + dy, d.w, d.h)) { ex += dx; ey += dy; ok = true; break; }
      }
      if (!ok) return null;
    }
    const n = Math.max(1, this.players.size);
    const hpM = (1 + 0.5 * (this.diff - 1)) * (d.boss ? 1 + 0.6 * (n - 1) : 1) * this.M.hp * this.offF;
    // elite modifiers: purple monsters always get one, red often, depending on difficulty and threat
    let aff = 0;
    if (!d.boss && !noAff && (this.stage >= this.M.affStage || this.curseN('elite'))) {
      const ch = (tier >= 3 ? 1 : tier === 2 ? this.M.elite + 0.05 * (this.threat - 1) : tier === 1 && this.modeIdx >= 3 ? 0.15 : 0) + 0.25 * this.curseN('elite') * (tier >= 1 ? 1 : 0.4);
      if (Math.random() < ch) {
        const pickAff = () => { let b; do b = 1 << randi(0, S.AFFIXES.length - 1); while (aff & b); aff |= b; };
        pickAff();
        if (tier >= 3 && Math.random() < 0.15 + 0.2 * this.modeIdx) pickAff();
      }
    }
    const nAff = popcount(aff), cHp = this.curseMul('iron', 1.5);
    const e = {
      id: this.id(), type, ti: S.ENEMY_KEYS.indexOf(type), tier, x: ex, y: ey, w: d.w, h: d.h, vx: 0, vy: 0,
      hp: d.hp * hpM * T.hp * (1 + 0.25 * nAff) * cHp, maxhp: d.hp * hpM * T.hp * (1 + 0.25 * nAff) * cHp,
      dmg: d.dmg * (1 + 0.25 * (this.diff - 1)) * T.dmg * this.M.dmg * this.defF * this.curseMul('blood', 1.35), speed: d.speed * rand(0.9, 1.1) * T.speed * this.curseMul('haste', 1.2),
      aff, sh: 0, shMax: 0, shT: 0, blinkT: rand(3, 5),
      cdMul: T.cd, leap: false, spiral: 0, curse: 0, wind: 0, dash: 0,
      atkCd: 1, shootCd: rand(1, 3), flash: 0, burn: 0, burnDps: 0, frog: 0, drop: 0, aggro: false,
      wander: pick([-1, 1]), wanderT: rand(1, 3), fuse: 0, face: 1, phase: rand(0, 6), summonT: 8, pat: 0,
    };
    if (aff & 1) e.sh = e.shMax = e.maxhp * 0.5;
    if (this.boxes) e.sec = this.secAt(ex + d.w / 2, ey + d.h / 2);
    this.enemies.push(e);
    return e;
  }

  // ---------- messages from clients ----------
  onState(id, m) {
    const p = this.players.get(id);
    if (!p || p.dead) return;
    const mm = this.map;
    p.x = Math.max(0, Math.min(mm.W * TILE - p.w, +m.x || 0));
    p.y = Math.max(0, Math.min(mm.H * TILE - p.h, +m.y || 0));
    p.vx = +m.vx || 0; p.vy = +m.vy || 0;
    p.aim = +m.a || 0; p.fire = !!m.f; p.fl = m.fl | 0;
  }
  // Iron Boots: the client reports a landing and how fast it fell.
  onStomp(id, m) {
    const p = this.players.get(id);
    if (!p || p.dead || this.time < (p.stompT || 0)) return;
    const st = this.stats(p);
    if (!st.stomp) return;
    const v = Math.max(0, Math.min(S.MAXFALL, +m.v || 0)), pow = 0.6 + 0.4 * Math.min(1, (v - 180) / 240);
    if (v < 180) return;
    p.stompT = this.time + 0.35;
    const n = st.stomp, x = p.x + p.w / 2, y = p.y + p.h, r = 34 + 12 * Math.min(6, n) + 14 * pow;
    const dmg = (14 + 10 * n) * st.dmgMul * pow;
    this.fx.push(['stomp', x | 0, y | 0, r | 0]);
    for (const e of this.enemies) {
      if (e.dead) continue;
      const ex = e.x + e.w / 2, ey = e.y + e.h / 2;
      if (Math.abs(ex - x) > r + e.w / 2 || ey < y - r * 0.6 || ey > y + 14) continue;
      this.hurt(e, dmg, p, st, { noProc: true, noKb: true });
      if (!e.dead && !EDEF[e.type].boss) {
        const dir = Math.sign(ex - x) || 1, heavy = e.type === 'hulk' || e.type === 'bulwark' ? 0.5 : 1;
        e.vx = dir * (90 + 25 * n) * heavy; e.vy = -(160 + 20 * Math.min(4, n)) * heavy; e.kbT = 0.3; e.dash = 0; e.wind = 0; e.leap = false;
      }
    }
  }
  onAlt(id, m) {
    const p = this.players.get(id);
    if (!p || p.dead || p.altCd > 0.3) return;
    if ((p.silT || 0) > this.time) return; // haunted pages: silenced
    const c = S.CLASSES[p.cls];
    const st = this.stats(p), dm = st.dmgMul * st.altPow; // Power Sigil: stronger, faster abilities
    p.altCd = c.altCd * st.altCdMul;
    if (p.invis > 0) p.invis = 0;
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    if (this.alt2On(p)) { this.alt2(p, st, dm, cx, cy); return; } // mastery: the alternate ability
    switch (p.cls) {
      case 'brute':
        this.fx.push(['ring', cx | 0, (p.y + p.h) | 0, 56, 0]);
        for (const e of this.enemies) {
          if (hyp(e.x + e.w / 2 - cx, e.y + e.h / 2 - cy) < 56) {
            this.hurt(e, 45 * dm, p, st);
            if (!EDEF[e.type].boss && EDEF[e.type].move !== 'ghost') { e.vy = -220; e.vx = Math.sign(e.x - cx) * 120; }
          }
        }
        break;
      case 'stalker':
        p.pounce = 0.4; p.pounceHit = new Set(); p.pounceDmg = 32 * st.altPow;
        break;
      case 'wisp': {
        const ox = +m.ox || cx, oy = +m.oy || cy;
        for (const [bx, by] of [[ox, oy], [cx, cy]]) this.explode(bx, by, 34, 28 * dm, p, st, 2);
        break;
      }
      case 'gunner':
        this.shoot(p, cx, cy, Math.cos(p.aim) >= 0 ? -0.5 : Math.PI + 0.5, 250, 0, { life: 1.3, kind: BK.GRENADE, grav: 0.8, bounce: true, boom: [42, 60 * dm] });
        break;
      case 'ninja': // Shadow Step: the client dashes; anything you pass through gets cut
        p.pounce = 0.3; p.pounceHit = new Set(); p.pounceDmg = 40 * st.altPow;
        break;
      case 'tinker': {
        const mine = this.allies.filter((a) => a.owner === p.id && a.turret && !a.siege);
        if (mine.length >= st.turrets) mine[0].life = 0;
        this.allies.push({ id: this.id(), owner: p.id, turret: true, x: cx - 4.5, y: p.y + p.h - 8, w: 9, h: 8, vx: 0, vy: 0, life: 25, hp: 140, cd: 0.3, face: Math.cos(p.aim) >= 0 ? 1 : -1 });
        this.fx.push(['ring', cx | 0, (p.y + p.h) | 0, 18, 0]);
        break;
      }
      case 'lumberjack': { // Timber! a huge overhead chop: everything just in front takes a big hit and goes flying
        const dir = Math.cos(p.aim) >= 0 ? 1 : -1, x0 = dir > 0 ? cx : cx - 56;
        for (const e of this.enemies) {
          if (e.dead || e.x + e.w < x0 || e.x > x0 + 56 || e.y + e.h < cy - 28 || e.y > cy + 22) continue;
          this.hurt(e, 60 * dm, p, st, { kb: 320, dir, kbMul: 1.6 });
        }
        this.fx.push(['timber', (cx + dir * 22) | 0, (p.y + p.h) | 0, dir]);
        break;
      }
      case 'archer': { // Arrow Rain: a volley drops onto the nearest monster (or just ahead of you)
        const ang = this.autoAim(p);
        let tx = cx + (Math.cos(p.aim) >= 0 ? 70 : -70), ty = cy;
        if (ang !== null) { let bd = 1e9; for (const e of this.enemies) { if (e.dead) continue; const d = hyp(e.x + e.w / 2 - cx, e.y + e.h / 2 - cy); if (d < bd) { bd = d; tx = e.x + e.w / 2; ty = e.y + e.h / 2; } } }
        for (let k = 0; k < 14; k++) {
          const x0 = tx + rand(-30, 30);
          let y0 = ty; for (let h = 0; h < 110 && !S.pointSolid(this.map, x0, y0 - 4); h += 4) y0 -= 4;
          this.shoot(p, x0, y0 - rand(0, 6), Math.PI / 2 + rand(-0.12, 0.12), rand(240, 340), 18 * dm, { life: 0.9, kind: BK.ARROW, pierce: true });
        }
        this.fx.push(['rain', tx | 0, ty | 0]);
        break;
      }
      case 'hexer':
        this.fx.push(['ring', cx | 0, cy | 0, 95, 4]);
        for (const e of this.enemies) if (!e.dead && hyp(e.x + e.w / 2 - cx, e.y + e.h / 2 - cy) < 95) { e.curse = 6; this.hurt(e, 20 * dm, p, st); }
        break;
    }
  }
  onEquip(id) {
    const p = this.players.get(id);
    if (!p || p.dead || !p.eq || p.eqCd > 0) return;
    const E = S.EQUIP[p.eq], st = this.stats(p);
    p.eqCd = E.cd * st.eqCdMul; p.invDirty = true;
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    switch (p.eq) {
      case 'frog':
        this.fx.push(['ring', cx | 0, cy | 0, 130, 1]);
        for (const e of this.enemies) if (!EDEF[e.type].boss && hyp(e.x - cx, e.y - cy) < 130) { e.frog = 8; e.fuse = 0; }
        break;
      case 'bell':
        this.fx.push(['ring', cx | 0, cy | 0, 170, 1]);
        if (!this.raiseDead(p, cx, cy, st)) { p.eqCd = 1; this.fx.push(['pmsg', p.id, 'No bodies nearby to raise']); }
        break;
      case 'decoy':
        this.allies.push({ id: this.id(), owner: p.id, cls: p.cls, x: p.x, y: p.y, w: p.w, h: p.h, vx: 0, vy: 0, life: 12, hp: 150, cd: 0, face: 1 });
        break;
      case 'dome': { // Sanctuary Dome: a fixed shield bubble; walls and floors don't block it
        const D = S.EQUIP.dome;
        this.wards.push({ id: this.id(), owner: p.id, x: cx, y: cy, r: D.r, t: D.life });
        this.fx.push(['dome', cx | 0, cy | 0]);
        break;
      }
      case 'shroud': p.invis = 7; break;
      case 'dmend': case 'dgun': case 'dmag': this.droneUse(p, st, cx, cy); break;
      case 'medkit': p.hp = Math.min(st.maxhp, p.hp + st.maxhp * 0.5 * st.healMul); this.fx.push(['heal', p.id]); break;
      case 'swap':
        this.setClass(p, pick(S.CLASS_KEYS.filter((k) => k !== p.cls)));
        p.hp = Math.min(this.stats(p).maxhp, p.hp + this.stats(p).maxhp * 0.3 * st.healMul);
        this.fx.push(['ring', cx | 0, cy | 0, 30, 2]);
        break;
    }
  }
  onInteract(id) {
    const p = this.players.get(id);
    if (!p || p.dead) return;
    const cx = p.x + p.w / 2, fy = p.y + p.h;
    if (this.exitOpen && hyp(cx - this.exit.x, fy - this.exit.y) < 30) {
      for (const q of this.players.values()) if (!q.dead) q.stages++;
      this.startStage();
      return;
    }
    if (this.gate.state === 1 && hyp(cx - this.gate.x, fy - this.gate.y) < 34) { this.wakeGate(p); return; }
    // a pickup lying on the ground takes priority (same rule the client uses for its prompt)
    const pk = this.nearestPickup(cx, fy);
    if (pk) { this.takePickup(p, pk); return; }
    const sh = this.shrineNear(cx, fy);
    if (sh && !this.chests.some((c) => !c.open && hyp(c.x - cx, c.y - fy) < hyp(sh.x - cx, sh.y - fy))) { this.useShrine(p, sh); return; }
    let best = null, bd = 26;
    for (const c of this.chests) if (!c.open) { const d = hyp(c.x - cx, c.y - fy); if (d < bd) { bd = d; best = c; } }
    if (!best) return;
    if (best.kind === 3 && !best.free) {
      const cost = this.gildedCost();
      if (p.gold < cost) { this.fx.push(['nogold', p.id]); return; }
      p.gold -= cost;
    }
    if (best.kind === 4) { // relic altar: pay in blood (it can't kill you)
      const cost = Math.round(this.stats(p).maxhp * 0.3);
      if (p.hp <= cost + 1) { this.fx.push(['noblood', p.id]); return; }
      p.hp -= cost;
      this.fx.push(['pd', (p.x + p.w / 2) | 0, p.y | 0, cost, p.id]);
    }
    best.open = true;
    this.openChest(p, best);
  }
  gildedCost() { return Math.round(45 * (1 + 0.5 * (this.stage - 1))); }
  nearestPickup(cx, fy) {
    let best = null, bd = S.PICKUP_RANGE;
    for (const k of this.pickups) { const d = hyp(k.x - cx, k.y - fy); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  // Opening a chest doesn't hand you the loot: it pops out as a pickup anyone can take (or leave).
  openChest(p, c) {
    const drop = (type, key, dx = 0, grp = 0) => this.pickups.push({ id: this.id(), type, key, x: c.x + dx, y: c.y - 2, mk: 1, grp });
    if (c.kind === 0) drop('i', pick(S.ITEM_KEYS));
    else if (c.kind === 3) { // gilded: three different items on offer, but you only get to keep ONE of them
      const keys = S.ITEM_KEYS.slice().sort(() => Math.random() - 0.5).slice(0, 3);
      keys.forEach((k, i) => drop('i', k, (i - 1) * 18, c.id));
    }
    else if (c.kind === 1) { // a third of gun chests hold another copy of one of your guns: the one with
      // the lower mark (ties go to the gun in your hands), so both slots climb at a similar pace
      const cur = this.curGun(p), hero = S.CLASSES[p.cls].gun;
      let up = cur, upMk = this.mkOf(p);
      if (p.gun) {
        const other = p.useGun ? hero : p.gun, otherMk = p.useGun ? p.heroMk : p.gunMk;
        if (otherMk < upMk) { up = other; upMk = otherMk; }
      }
      drop('g', upMk < S.MAX_MK && Math.random() < 0.35 ? up : pick(LOOT_GUNS.filter((g) => g !== cur && g !== p.gun)));
    } else if (c.kind === 4) { const own = S.RELIC_KEYS.filter((k) => !p.items[k]); drop('i', pick(own.length ? own : S.RELIC_KEYS)); }
    else drop('e', pick(S.EQUIP_KEYS.filter((g) => g !== p.eq)));
    this.fx.push(['chest', c.id]);
  }
  takePickup(p, k) {
    const synBefore = this.synOf(p);
    this.pickups.splice(this.pickups.indexOf(k), 1);
    if (k.grp) { // one choice from a gilded chest: the other offers vanish
      for (const o of this.pickups) if (o.grp === k.grp) this.fx.push(['poof', (o.x) | 0, (o.y - 8) | 0]);
      this.pickups = this.pickups.filter((o) => o.grp !== k.grp);
    }
    p.invDirty = true;
    if (k.type === 'i') {
      p.items[k.key] = (p.items[k.key] || 0) + 1;
      if (k.key === 'heart') p.hp += 25;
    } else if (k.type === 'g') {
      const hero = S.CLASSES[p.cls].gun, add = k.mk || 1;
      if (k.key === hero) {                       // your hero's own gun: it upgrades (your hero never loses it)
        p.heroMk = Math.min(S.MAX_MK, p.heroMk + add); p.useGun = false;
      } else if (k.key === p.gun) {               // the same looted gun again: it stacks into a higher mark
        p.gunMk = Math.min(S.MAX_MK, p.gunMk + add); p.useGun = true;
      } else {                                    // fills your second slot; an old looted gun is left for someone else
        if (p.gun) this.pickups.push({ id: this.id(), type: 'g', key: p.gun, x: k.x, y: k.y, mk: p.gunMk });
        p.gun = k.key; p.gunMk = add; p.useGun = true;
      }
      this.fx.push(['pick', p.id, k.type, k.key, this.mkOf(p)]);
      this.checkSyn(p, synBefore);
      return;
    } else {
      if (p.eq) this.pickups.push({ id: this.id(), type: 'e', key: p.eq, x: k.x, y: k.y });
      p.eq = k.key; p.eqCd = 0;
    }
    this.fx.push(['pick', p.id, k.type, k.key]);
    this.checkSyn(p, synBefore);
  }
  // ---------- combat ----------
  shoot(owner, x, y, a, spd, dmg, o) {
    this.bullets.push({
      x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, dmg, life: o.life, kind: o.kind, team: o.team || 'p',
      owner: owner ? owner.id : 0, burn: !!o.burn, grav: o.grav || 0, bounce: !!o.bounce, boom: o.boom || null,
      pierce: !!o.pierce, hit: o.pierce ? new Set() : null, home: !!o.home, tg: null, arrow: !!o.arrow, kb: o.kb || 0, mk: o.mk || 0,
    });
  }
  fireGun(p, st, gun, proc = true) {
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2 - 1, a = p.aim, mk = this.mkOf(p), mm = S.mkMul(mk), dm = st.dmgMul * mm.dmg * (gun === S.CLASSES[p.cls].gun ? st.heroDmg : 1);
    // every projectile goes through here so the gun's mark adds range, speed and (Mk III+) piercing
    const shoot = (o1, x, y, ang, spd, dmg, o) => {
      o.life *= mm.range;
      if (mm.pierce && !o.boom) o.pierce = true;
      if (o.boom) o.boom = [o.boom[0] + 3 * (mk - 1), o.boom[1]];
      o.mk = mk;
      this.shoot(o1, x, y, ang, spd * mm.speed, dmg, o);
    };
    switch (gun) {
      case 'pump': for (let k = 0; k < 5; k++) shoot(p, cx, cy, a + rand(-0.2, 0.2), rand(330, 400), 13 * dm, { life: 0.28, kind: BK.PELLET }); break;
      case 'scatter': for (let k = 0; k < 9; k++) shoot(p, cx, cy, a + rand(-0.4, 0.4), rand(300, 420), 11 * dm, { life: 0.3, kind: BK.PELLET }); break;
      case 'rifle': shoot(p, cx, cy, a + rand(-0.03, 0.03), 480, 12 * dm, { life: 0.8, kind: BK.RIFLE }); break;
      case 'smg': shoot(p, cx, cy, a + rand(-0.09, 0.09), 450, 6 * dm, { life: 0.6, kind: BK.SMG }); break;
      case 'ember': shoot(p, cx, cy, a, 220, 22 * dm, { life: 1.5, kind: BK.EMBER, burn: true }); break;
      case 'flamer': shoot(p, cx, cy, a + rand(-0.22, 0.22), rand(150, 190), 4 * dm, { life: 0.35, kind: BK.FLAME, burn: true, pierce: true }); break;
      case 'rocket': shoot(p, cx, cy, a, 260, 0, { life: 2, kind: BK.ROCKET, boom: [38, 60 * dm] }); break;
      case 'shuriken': shoot(p, cx, cy, a, 390, 15 * dm, { life: 0.8, kind: BK.SHURIKEN }); break;
      case 'nailgun': shoot(p, cx, cy, a + rand(-0.05, 0.05), 520, 8 * dm, { life: 0.45, kind: BK.NAIL, pierce: true }); break;
      case 'hex': shoot(p, cx, cy, a + rand(-0.15, 0.15), 170, 17 * dm, { life: 2.2, kind: BK.HEX, home: true }); break;
      case 'axe': // a spinning axe thrown straight at the target
        shoot(p, cx, cy, a, 380, 34 * dm, { life: 0.7, kind: BK.AXE, kb: 150 * (gun === S.CLASSES[p.cls].gun ? st.heroDmg : 1) });
        break;
      case 'bow': { // one arrow, plus one more per Heirloom Rune fanned around it; full Focus makes them gold and piercing
        const n = 1 + (gun === S.CLASSES[p.cls].gun ? Math.round((st.heroDmg - 1) / 0.2) : 0), gold = (p.focus || 0) >= S.FOCUS_MAX;
        for (let k = 0; k < n; k++) {
          const off = k === 0 ? 0 : Math.ceil(k / 2) * 0.09 * (k % 2 ? 1 : -1);
          shoot(p, cx, cy, a + off, 440, 24 * dm, { life: 0.85, kind: gold ? BK.GOLD_ARROW : BK.ARROW, arrow: true, pierce: gold });
        }
        break;
      }
      case 'claw': {
        const rx = cx + Math.cos(a) * 17, ry = cy + Math.sin(a) * 17; // reaches ~35px (was ~24)
        for (const e of this.enemies) if (circleRect(rx, ry, 18 + 2 * (mk - 1), e)) this.hurt(e, 24 * dm, p, st);
        HZ.strike(this, rx, ry, 18, p);
        this.fx.push(['slash', rx | 0, ry | 0, Math.round(a * 100), mk]);
        break;
      }
      case 'rail': {
        const hit = new Set();
        let x = cx, y = cy, i = 0;
        const dx = Math.cos(a) * 3, dy = Math.sin(a) * 3;
        for (; i < 150 * mm.range; i++) {
          x += dx; y += dy;
          if (S.pointSolid(this.map, x, y)) break;
          for (const e of this.enemies) if (!hit.has(e) && x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h) { hit.add(e); this.hurt(e, 60 * dm, p, st); }
        }
        this.fx.push(['line', cx | 0, cy | 0, x | 0, y | 0, 0, mk]);
        break;
      }
      case 'storm': {
        let from = { x: cx, y: cy }, hit = new Set(), target = null, best = 170;
        for (const e of this.enemies) {
          const ex = e.x + e.w / 2, ey = e.y + e.h / 2, d = hyp(ex - cx, ey - cy);
          const ang = Math.abs(angDiff(Math.atan2(ey - cy, ex - cx), a));
          if (d < best && ang < 0.9) { best = d; target = e; }
        }
        if (!target) { this.fx.push(['line', cx | 0, cy | 0, (cx + Math.cos(a) * 40) | 0, (cy + Math.sin(a) * 40) | 0, 1]); break; }
        for (let j = 0; j < 3 + mk && target; j++) {
          hit.add(target);
          const tx = target.x + target.w / 2, ty = target.y + target.h / 2;
          this.fx.push(['line', from.x | 0, from.y | 0, tx | 0, ty | 0, 1, mk]);
          this.hurt(target, 18 * dm, p, st);
          from = { x: tx, y: ty };
          let nb = null, nd = 90;
          for (const e of this.enemies) if (!hit.has(e) && !e.dead) { const d = hyp(e.x + e.w / 2 - tx, e.y + e.h / 2 - ty); if (d < nd) { nd = d; nb = e; } }
          target = nb;
        }
        break;
      }
    }
    if (proc && st.quiver && Math.random() < st.quiver) { this.fx.push(['echo', p.id]); this.fireGun(p, st, gun, false); }
  }
  explode(x, y, r, dmg, p, st, style = 0) {
    this.fx.push(['boom', x | 0, y | 0, r, style]);
    HZ.blast(this, x, y, r);
    for (const e of this.enemies) if (!e.dead && circleRect(x, y, r, e)) this.hurt(e, dmg, p, st, { noProc: true });
  }
  hurt(e, dmg, p, st, o = {}) {
    if (e.dead || dmg <= 0 || e.dormant || e.ward > 0) return;
    if (e.curse > 0) dmg *= 1.5;
    // Bulwark: its tower shield blocks most damage from the front (explosions and chains get around it)
    if (e.type === 'bulwark' && p && !o.noProc && Math.sign(p.x + p.w / 2 - (e.x + e.w / 2)) === e.face) {
      dmg *= 0.2;
      this.fx.push(['shield', (e.x + e.w / 2 + e.face * 7) | 0, (e.y + e.h / 2) | 0]);
    }
    const crit = !o.noCrit && Math.random() < st.crit;
    dmg *= crit ? st.critMul : st.nonCrit;
    if (st.fury && p) dmg *= 1 + st.fury * Math.max(0, 1 - p.hp / st.maxhp);
    e.flash = 0.08; e.shT = 3;
    if (e.sh > 0) { // Warded: the shield soaks damage first
      const ab = Math.min(e.sh, dmg); e.sh -= ab; dmg -= ab;
      if (e.sh <= 0 || Math.random() < 0.3) this.fx.push(['ward', (e.x + e.w / 2) | 0, (e.y + e.h / 2) | 0, e.sh > 0 ? 0 : 1]);
      if (dmg <= 0) { if (!e.aggro) this.alert(e); return; }
    }
    e.hp -= dmg;
    if (!e.aggro) this.alert(e);
    // Boxing Glove: shove the monster away from the attacker (bosses don't budge)
    const knock = (st.knock || 0) + (o.kb || 0);
    if (knock && p && !o.noKb && !EDEF[e.type].boss) {
      const dir = o.dir || Math.sign(e.x + e.w / 2 - (p.x + p.w / 2)) || 1, heavy = e.type === 'hulk' || e.type === 'bulwark' ? 0.5 : 1;
      if ((e.kbT || 0) < 0.1) {
        e.vx = dir * knock * heavy * (o.kbMul || 1); e.vy = Math.min(e.vy, -70 * heavy * (o.kbMul || 1)); e.kbT = 0.22;
        e.dash = 0; e.wind = 0; e.leap = false; e.slamBy = st.syn('wallslam') ? p.id : 0;
        this.fx.push(['punch', (e.x + e.w / 2 - dir * e.w / 2) | 0, (e.y + e.h / 2) | 0, dir]);
      }
    }
    if (p) {
      p.dmg += dmg; if (dmg > p.bigHit) p.bigHit = dmg;
      if (st.leech && !o.noProc) p.hp = Math.min(st.maxhp, p.hp + st.leech * st.healMul);
    }
    if (o.burn || (st.burnCh && !o.noProc && Math.random() < st.burnCh)) {
      e.burn = 3; e.burnDps = Math.max(e.burnDps, 9 * st.dmgMul * (st.syn('wildfire') ? 1.5 : 1)); e.burnBy = p ? p.id : 0;
    }
    // d: x, y, dmg, crit, owner id, source (1 = barbed wire), boss
    this.fx.push(['d', (e.x + e.w / 2) | 0, e.y | 0, Math.round(dmg), crit ? 1 : 0, p ? p.id : 0, o.src || 0, EDEF[e.type].boss ? 1 : 0]);
    if (st.coil && !o.noProc && Math.random() < st.coil) {
      let n = 0;
      for (const o2 of this.enemies) {
        if (o2 === e || o2.dead || n >= 2) continue;
        if (hyp(o2.x - e.x, o2.y - e.y) < 80) {
          n++;
          this.fx.push(['line', (e.x + e.w / 2) | 0, (e.y + e.h / 2) | 0, (o2.x + o2.w / 2) | 0, (o2.y + o2.h / 2) | 0, 1]);
          this.hurt(o2, dmg * 0.6, p, st, { noProc: true, noCrit: true });
        }
      }
    }
    if (e.hp <= 0) this.kill(e, p);
  }
  alert(e) {
    e.aggro = true;
    for (const o of this.enemies) if (!o.aggro && hyp(o.x - e.x, o.y - e.y) < 110) o.aggro = true;
  }
  kill(e, p) {
    if (e.dead) return;
    e.dead = true;
    const d = EDEF[e.type];
    this.fx.push(['kill', (e.x + e.w / 2) | 0, (e.y + e.h / 2) | 0, e.ti, e.tier]);
    this.addCorpse(e);
    if (d.boss) this.msg(`${d.name} has fallen!`);
    if (e.wrath) this.wrathLoot(e);
    if (e.aff & 2) { // Splitting: two weaker copies burst out
      for (const s of [-1, 1]) {
        const c = this.spawnEnemy(e.type, e.x + e.w / 2 + s * 6, e.y + e.h, Math.max(0, e.tier - 2), true);
        if (c) { c.hp = c.maxhp = c.maxhp * 0.5; c.aggro = true; c.vx = s * 90; c.vy = -150; c.horde = e.horde; c.split = true; }
      }
      this.fx.push(['ring', (e.x + e.w / 2) | 0, (e.y + e.h / 2) | 0, 22, 1]);
    }
    if (!p) return;
    const st = this.stats(p);
    const g = Math.round(d.gold * S.TIERS[e.tier].gold * (1 + 0.3 * (this.stage - 1)) * (e.horde ? 0.5 : 1) * (e.split ? 0.3 : 1) * (1 + 0.5 * popcount(e.aff)) * st.goldMul * this.goldMulOf(p)) + st.goldBonus;
    p.gold += g; p.goldTotal += g; p.kills++;
    this.ultCharge(p, e); this.addXp(p, 1);
    this.fx.push(['gold', (e.x + e.w / 2) | 0, e.y | 0, g, p.id]);
    const kx = e.x + e.w / 2, ky = e.y + e.h / 2;
    if (st.shrap) {
      const big = st.syn('thunder');
      this.explode(kx, ky, big ? 45 : 30, 14 * st.shrap * st.dmgMul, p, st, 1);
      if (big) { let c = 0; for (const o of this.enemies) { if (o.dead || c >= 2 || hyp(o.x + o.w / 2 - kx, o.y + o.h / 2 - ky) > 110) continue; c++; this.fx.push(['line', kx | 0, ky | 0, (o.x + o.w / 2) | 0, (o.y + o.h / 2) | 0, 1]); this.hurt(o, 12 * st.shrap * st.dmgMul, p, st, { noProc: true, noCrit: true }); } }
    }
    // Wailing Skull: a homing skull flies off toward the next monster
    if (st.wail) {
      let best = null, bd = 220;
      for (const o of this.enemies) { if (o.dead || o === e) continue; const dd = hyp(o.x + o.w / 2 - kx, o.y + o.h / 2 - ky); if (dd < bd && S.los(this.map, kx, ky, o.x + o.w / 2, o.y + o.h / 2)) { bd = dd; best = o; } }
      const sa = best ? Math.atan2(best.y + best.h / 2 - ky, best.x + best.w / 2 - kx) + rand(-0.12, 0.12) : -Math.PI / 2 + rand(-0.8, 0.8);
      this.shoot(p, kx, ky - 2, sa, 150, 20 * st.wail * st.dmgMul, { life: 2.6, kind: BK.SOUL, home: true, boom: st.syn('banshee') ? [22, 12 * st.wail * st.dmgMul] : null });
    }
    // Plague Flask (and Wildfire): fire leaps to the monsters around the body
    if (st.flask || (e.burn > 0 && st.syn('wildfire'))) {
      const r = 34 + 12 * Math.min(6, st.flask);
      this.fx.push(['ring', kx | 0, ky | 0, r, 3]);
      for (const o of this.enemies) if (!o.dead && circleRect(kx, ky, r, o)) { o.burn = 3; o.burnDps = Math.max(o.burnDps, 9 * st.dmgMul * (st.syn('wildfire') ? 1.5 : 1)); o.burnBy = p.id; }
    }
    // Harvest Seed: a healing orb
    if (st.seed && Math.random() < st.seed) {
      const heal = (q) => { const s2 = this.stats(q); q.hp = Math.min(s2.maxhp, q.hp + s2.maxhp * 0.08 * s2.healMul); this.fx.push(['orb', kx | 0, ky | 0, q.id]); };
      heal(p);
      if (st.syn('harvest')) for (const q of this.players.values()) if (q !== p && !q.dead && hyp(q.x - p.x, q.y - p.y) < 160) heal(q);
    }
    // Bloodlust Totem: stacking damage for a few seconds
    if (st.totem) { p.lust = Math.min(st.totem, (p.lust || 0) + 1); p.lustT = 4; this.fx.push(['lust', p.id, p.lust]); }
  }
  // ---- corpses: every kill leaves a body on the floor for a while (and the Gravecaller's Bell can raise it) ----
  addCorpse(e) {
    const m = this.map, cx = e.x + e.w / 2, tx = Math.floor(cx / TILE);
    let gy = e.y + e.h;
    for (let ty = Math.floor((e.y + e.h - 1) / TILE); ty < m.H; ty++) { const t = S.tileAt(m, tx, ty); if (t === 1 || t === 3 || t === 4) { gy = ty * TILE; break; } }
    this.corpses.push({ id: this.id(), type: e.type, ti: e.ti, tier: e.tier, x: cx, y: gy, face: e.face || 1, t: CORPSE_LIFE });
    if (this.corpses.length > 70) this.corpses.shift();
    this.corpseDirty = true;
  }
  raiseDead(p, cx, cy, st) {
    const near = this.corpses.filter((c) => hyp(c.x - cx, c.y - cy) < 170).sort((a, b) => hyp(a.x - cx, a.y - cy) - hyp(b.x - cx, b.y - cy));
    const mine = this.allies.filter((a) => a.undead && a.owner === p.id);
    const n = Math.min(near.length, S.BELL_MAX);
    // too many servants: the oldest crumble to make room
    mine.sort((a, b) => a.life - b.life).slice(0, Math.max(0, mine.length + n - S.BELL_MAX)).forEach((a) => (a.life = 0));
    for (const c of near.slice(0, n)) {
      const d = EDEF[c.type], boss = !!d.boss, T = S.TIERS[c.tier];
      const hp = Math.min(boss ? 600 : 260, d.hp * T.hp * 0.7) * (1 + 0.15 * (this.stage - 1));
      this.allies.push({ id: this.id(), owner: p.id, undead: true, type: c.type, ti: c.ti, tier: c.tier, x: c.x - d.w / 2, y: c.y - d.h, w: d.w, h: d.h, vx: 0, vy: -120,
        life: 20, hp, maxhp: hp, cd: 0.5, face: c.face, fly: d.move === 'ghost', speed: Math.max(60, d.speed * 1.2), dmg: Math.max(10, d.dmg * 1.5) * (boss ? 2 : 1), jt: 0 });
      this.fx.push(['raise', c.x | 0, c.y | 0, c.ti]);
      c.t = 0;
    }
    if (n) { this.corpses = this.corpses.filter((c) => c.t > 0); this.corpseDirty = true; }
    return n;
  }
  updateUndead(a, p) {
    let best = null, bd = 320;
    for (const e of this.enemies) { if (e.dead) continue; const dd = hyp(e.x - a.x, e.y - a.y); if (dd < bd) { bd = dd; best = e; } }
    // no prey: stay near the master
    const gx = best ? best.x + best.w / 2 : p.x + p.w / 2 - a.face * 18, gy = best ? best.y + best.h / 2 : p.y;
    const dx = gx - (a.x + a.w / 2), dy = gy - (a.y + a.h / 2);
    if (a.fly) {
      const l = hyp(dx, dy) || 1, sp = l > 8 ? a.speed : 0;
      a.vx = S.approach(a.vx, dx / l * sp, 400 * DT); a.vy = S.approach(a.vy, dy / l * sp, 400 * DT);
      a.x = Math.max(TILE, Math.min(this.map.W * TILE - TILE - a.w, a.x + a.vx * DT));
      a.y = Math.max(TILE, Math.min(this.map.H * TILE - TILE - a.h, a.y + a.vy * DT));
    } else {
      a.vx = S.approach(a.vx, Math.abs(dx) > 6 ? Math.sign(dx) * a.speed : 0, 700 * DT);
      a.vy = Math.min(S.MAXFALL, a.vy + S.GRAV * DT);
      a.jt -= DT;
      if (a.onGround && a.jt <= 0 && ((a.hitWallL && dx < 0) || (a.hitWallR && dx > 0) || (dy < -30 && Math.abs(dx) < 60))) { a.vy = -S.JUMPV; a.jt = 0.5; }
      S.moveBody(this.map, a, DT, true, dy > 30 && a.onGround);
    }
    if (Math.abs(dx) > 2) a.face = Math.sign(dx);
    if (best && a.cd <= 0 && overlap(a, { x: best.x - 3, y: best.y - 3, w: best.w + 6, h: best.h + 6 })) {
      const st = this.stats(p);
      a.cd = 0.7;
      this.hurt(best, a.dmg * st.dmgMul, p, st, { noProc: true, noKb: true });
      this.fx.push(['bite', (best.x + best.w / 2) | 0, (best.y + best.h / 2) | 0]);
    }
  }
  // Archer Focus: hits on the same monster stack up; a new target starts over; it fades if you stop hitting
  focusHit(p, e, dmg) {
    if (p.focusId === e.id) p.focus = Math.min(S.FOCUS_MAX, (p.focus || 0) + 1);
    else { p.focusId = e.id; p.focus = e.curse > 0 && p.cls === 'archer' && p.gun === 'hex' ? 5 : 1; } // Hexed Quarry
    p.focusT = S.FOCUS_TIME;
    this.fx.push(['focus', p.id, p.focus]);
    return dmg * (1 + S.FOCUS_STEP * (p.focus - 1));
  }
  inWard(p) { for (const w of this.wards) if (circleRect(w.x, w.y, w.r, p)) return true; return false; }
  hurtPlayer(q, dmg, src) {
    if (q.dead || q.iframe > 0 || q.pounce > 0) return;
    const st = this.stats(q);
    dmg *= (1 - st.armor) * st.dmgTaken * (this.calm > 0 ? 0.7 : 1) * (this.inWard(q) ? 1 - S.EQUIP.dome.guard : 1);
    q.hp -= dmg; q.iframe = 0.35; q.taken = (q.taken || 0) + dmg;
    this.fx.push(['pd', (q.x + q.w / 2) | 0, q.y | 0, Math.round(dmg), q.id]);
    if (src && (src.aff & 4) && !src.dead) { src.hp = Math.min(src.maxhp, src.hp + src.maxhp * 0.15); this.fx.push(['mend', (src.x + src.w / 2) | 0, (src.y + src.h / 2) | 0]); }
    if (q.hp <= 0 && q.stand > 0) {
      // Last Stand: refuse to die once, blast everything back and get a moment to recover
      q.stand--; q.hp = st.maxhp * 0.25; q.iframe = 2.5; q.invDirty = true;
      const cx = q.x + q.w / 2, cy = q.y + q.h / 2;
      this.fx.push(['stand', q.id, cx | 0, cy | 0]);
      for (const e of this.enemies) {
        const dx = e.x + e.w / 2 - cx, dy = e.y + e.h / 2 - cy, d = hyp(dx, dy);
        if (d < 110 && !EDEF[e.type].boss) { e.vx = dx / (d || 1) * 260; e.vy = -200; e.atkCd = 1.5; e.wind = 0; e.dash = 0; }
      }
      for (const b of this.bullets) if (b.team === 'e' && hyp(b.x - cx, b.y - cy) < 110) b.dead = true;
      this.msg(`${q.name} refuses to die! (Last Stand)`);
      this.triggerCalm();
      return;
    }
    if (q.hp <= 0) {
      q.hp = 0; q.dead = true; q.respawn = this.M.respawn; q.fire = false; q.deaths = (q.deaths | 0) + 1; q.rev = 0; q.ultT = 0;
      this.triggerCalm();
      this.fx.push(['pdie', (q.x + q.w / 2) | 0, (q.y + q.h / 2) | 0, S.CLASS_KEYS.indexOf(q.cls)]);
      this.msg(`${q.name} was dragged deeper into Hell`);
    }
  }

  // ---------- tick ----------
  tick() {
    if (this.over) return;
    if (this.test) this.testTick();
    if (this.splash && this.splashHold()) return; // Malgrath is speaking: the world waits for everyone to press Continue
    this.time += DT;
    if (this.calm > 0) this.calm -= DT;
    if (this.calmCd > 0) this.calmCd -= DT;
    this.powerT -= DT;
    if (this.powerT <= 0) { this.powerT = 1; this.updatePower(); }
    for (const p of this.players.values()) this.updatePlayer(p);
    if ((this.profT = (this.profT || 0) - DT) <= 0) { this.profT = 2; for (const p of this.players.values()) this.profSync(p); }
    for (const a of this.allies) this.updateAlly(a);
    if (this.wards.length) { for (const w of this.wards) w.t -= DT; this.wards = this.wards.filter((w) => w.t > 0); }
    for (const c of this.corpses) c.t -= DT;
    if (this.corpses.some((c) => c.t <= 0)) { this.corpses = this.corpses.filter((c) => c.t > 0); this.corpseDirty = true; }
    for (const e of this.enemies) if (!e.dead) {
      this.updateEnemy(e);
      if (this.boxes && e.sec != null) { // monsters stay in their own section, even the ones that fly through walls
        const B = this.boxes[e.sec];
        e.x = Math.max(B.x0, Math.min(B.x1 - e.w, e.x));
        if (EDEF[e.type].move === 'ghost') e.y = Math.max(B.y0, Math.min(B.y1 - e.h, e.y));
      }
    }
    HZ.step(this);
    this.updateBullets();
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.allies = this.allies.filter((a) => {
      if (a.life > 0 && a.hp > 0) return true;
      if (a.undead) this.fx.push(['unraise', (a.x + a.w / 2) | 0, (a.y + a.h / 2) | 0, a.ti]); // crumbles to dust
      return false;
    });
    this.bullets = this.bullets.filter((b) => !b.dead);

    this.updateGate();
    this.updateKnight();
    if (this.players.size > 0 && this.alive().length === 0) this.gameOver();
  }

  // ---------- the Hellgate (teleporter event) ----------
  updateGate() {
    if (this.kind !== 'grid') { this.updateBars(); return; }
    const G = this.gate;
    if (G.state === 0 && this.enemies.length === 0) {
      G.state = 1;
      this.fx.push(['gate', 1, G.x | 0, G.y | 0]);
      this.msg('Every monster is dead. The Hellgate stirs - wake it to summon the big bad');
    } else if (G.state === 2) {
      G.t -= DT;
      if (G.t > 0) {
        if (this.calm <= 0) { G.spawnT -= DT; G.surgeT -= DT; }
        const n = Math.max(1, this.players.size);
        const prog = 1 - G.t / GATE_TIME;
        if (G.spawnT <= 0) { G.spawnT = 2.0 - 1.2 * prog; this.spawnHorde(randi(2, 4) + Math.floor(n / 2), false); }
        if (G.surgeT <= 0) { G.surgeT = 15; this.spawnHorde(6 + n, true); this.fx.push(['gate', 5, G.x | 0, G.y | 0]); this.msg('The horde surges!'); }
      } else if (!G.broke) {
        G.broke = true;
        if (this.enemies.some((e) => e.gateBoss)) { this.fx.push(['gate', 4, G.x | 0, G.y | 0]); this.msg('The horde breaks! Finish the big bad!'); }
      }
      if (G.t <= 0 && !this.enemies.some((e) => e.gateBoss)) {
        G.state = 3; G.t = 0; this.exitOpen = true;
        for (const e of this.enemies) this.kill(e, null); // what's left of the horde crumbles to ash
        this.enemies = [];
        this.fx.push(['gate', 3, G.x | 0, G.y | 0]);
        this.msg('The Hellgate is quelled! The way down is open');
        this.restParty();
      }
    }
  }
  // how far through the stage the party is (0..1), for the depth thermometer
  stageProg() {
    if (this.kind !== 'grid') {
      if (this.exitOpen) return 100;
      const n = this.boxes ? this.boxes.length : 1;
      return Math.round(Math.min(1, ((this.sec || 0) + (this.enemies.length ? 0 : 0.6)) / n) * 100);
    }
    const G = this.gate;
    if (G.state >= 3) return 100;
    if (G.state === 2) return Math.round(55 + 40 * (1 - Math.max(0, G.t) / GATE_TIME));
    if (G.state === 1) return 55;
    const n0 = this.startCount || 1;
    return Math.round(Math.max(0, Math.min(1, 1 - this.enemies.length / n0)) * 50);
  }
  wakeGate(p) {
    const G = this.gate;
    G.state = 2; G.t = GATE_TIME; G.spawnT = 3; G.surgeT = 15; G.broke = false;
    this.fx.push(['gate', 2, G.x | 0, G.y | 0]);
    this.msg(`${p.name} woke the Hellgate! Survive ${GATE_TIME} seconds and slay the big bad`);
    // the big bad comes through immediately; from stage 4 it brings a friend
    const types = [this.gateBossType()]; // the last stage of each descent: the Hell Knight, alone
    if (this.stage >= 4 && types[0] !== 'knight') types.push(pick(S.BOSS_KEYS.filter((k) => k !== types[0])));
    for (const type of types) {
      const e = this.spawnBossNear(type, G);
      if (e) { e.gateBoss = true; e.aggro = true; if (this.wrath) this.wrathBoss(e); this.fx.push(['summon', (e.x + e.w / 2) | 0, (e.y + e.h) | 0, 1]); }
    }
    // an opening wave around the gate
    this.spawnHorde(4 + this.players.size, true);
  }
  // Summon a pack of themed monsters near a random living player (or around the gate for a surge).
  spawnHorde(count, nearGate) {
    const n = Math.max(1, this.players.size);
    const cap = Math.round((26 + 6 * n) * this.M.count * this.curseMul('swarm', 1.2));
    count = Math.round(count * this.M.count * this.curseMul('swarm', 1.35));
    const live = this.enemies.filter((e) => !e.dead && !e.gateBoss).length;
    count = Math.min(count, cap - live);
    if (count <= 0) return;
    const alive = this.alive();
    const anchor = nearGate || !alive.length ? { x: this.gate.x, y: this.gate.y } : (() => { const q = pick(alive); return { x: q.x + q.w / 2, y: q.y + q.h }; })();
    const lo = nearGate ? 60 : 140, hi = nearGate ? 260 : 400;
    const spots = this.map.spots.filter((s) => { const d = hyp(s.x - anchor.x, s.y - anchor.y); return d > lo && d < hi; });
    if (!spots.length) return;
    const pool = HORDE[this.theme].slice();
    if (this.stage >= 2) pool.push('hulk');
    if (this.stage >= 3) pool.push('bulwark', 'shaman');
    let tries = 0;
    while (count > 0 && tries++ < count * 4) {
      const s = pick(spots);
      // keep spawns off players' heads
      if (alive.some((q) => hyp(q.x - s.x, q.y - s.y) < 90)) continue;
      const type = pick(pool);
      const e = this.spawnEnemy(type, s.x + rand(-10, 10), s.y);
      if (!e) continue;
      e.aggro = true; e.horde = true; count--;
      this.fx.push(['summon', (e.x + e.w / 2) | 0, (e.y + e.h) | 0, 0]);
    }
  }

  updatePlayer(p) {
    if (p.dead) {
      if (this.reviveStep(p)) return;
      p.respawn -= DT;
      const mates = this.alive();
      if (p.respawn <= 0 && mates.length) {
        const m = pick(mates);
        p.dead = false;
        if (p.pref === 'random') this.setClass(p, pick(S.CLASS_KEYS));
        p.hp = this.stats(p).maxhp * 0.6; p.iframe = 2;
        this.placePlayer(p, m.x + m.w / 2, m.y + m.h);
        this.msg(`${p.name} clawed back from the depths`);
      }
      return;
    }
    const st = this.stats(p);
    p.fireCd -= DT; p.altCd -= DT; p.eqCd = Math.max(0, p.eqCd - DT);
    p.iframe -= DT; if (p.invis > 0) p.invis -= DT;
    if (p.ultT > 0 && (p.ultT -= DT) <= 0) { p.ultT = 0; p.invDirty = true; }
    this.droneStep(p, st); this.alt2Step(p, st);
    if (p.lust > 0 && (p.lustT -= DT) <= 0) { p.lust = 0; this.fx.push(['lust', p.id, 0]); }
    if (p.focus && (p.focusT -= DT) <= 0) { p.focus = 0; p.focusId = null; this.fx.push(['focus', p.id, 0]); }
    p.hp = Math.min(st.maxhp, p.hp + (0.6 + st.regen + (this.inWard(p) ? st.maxhp * S.EQUIP.dome.heal : 0)) * st.healMul * DT);
    // Barbed Wire: a spinning coil around you shreds anything that gets close. Stacks widen it and hit harder.
    if (st.wire) {
      p.wireT = (p.wireT || 0) - DT;
      if (p.wireT <= 0) {
        p.wireT = 0.25;
        const r = S.wireRadius(st.wire), cx = p.x + p.w / 2, cy = p.y + p.h / 2;
        for (const e of this.enemies) if (!e.dead && circleRect(cx, cy, r, e)) this.hurt(e, 3 * st.wire * st.dmgMul, p, st, { noProc: true, noCrit: true, src: 1, burn: st.syn('burnwire') && Math.random() < 0.25 });
      }
    }
    if (p.fire && p.fireCd <= 0) {
      { const na = this.autoAim(p); if (na !== null) p.aim = na; } // every hero locks onto the closest monster in sight
      const gun = this.curGun(p);
      p.fireCd = GUN_CD[gun] / st.atkSpd / (gun === S.CLASSES[p.cls].gun ? st.heroRate : 1); // Heirloom Rune
      if (p.invis > 0) p.invis = 0;
      this.fx.push(['sh', p.id, gun, (p.x + p.w / 2) | 0, (p.y + p.h / 2) | 0]);
      this.fireGun(p, st, gun);
    }
    if (p.pounce > 0) {
      p.pounce -= DT;
      for (const e of this.enemies) if (!e.dead && !p.pounceHit.has(e) && overlap(p, e)) { p.pounceHit.add(e); this.hurt(e, (p.pounceDmg || 32) * st.dmgMul, p, st); }
    }
  }

  updateAlly(a) {
    a.life -= DT;
    if (a.undead) {
      a.cd -= DT;
      const p = this.players.get(a.owner);
      if (!p) { a.life = 0; return; }
      if (a.life <= 0 || a.hp <= 0) return;
      return this.updateUndead(a, p);
    }
    a.vy = Math.min(S.MAXFALL, a.vy + S.GRAV * DT);
    S.moveBody(this.map, a, DT, true, false);
    a.cd -= DT;
    const p = this.players.get(a.owner);
    if (!p) { a.life = 0; return; }
    let best = null, bd = a.turret ? 210 : 220;
    for (const e of this.enemies) {
      const d = hyp(e.x - a.x, e.y - a.y);
      if (d < bd && (!a.turret || S.los(this.map, a.x + a.w / 2, a.y + 2, e.x + e.w / 2, e.y + e.h / 2))) { bd = d; best = e; }
    }
    if (best && a.cd <= 0 && a.turret) {
      a.cd = 0.22 / this.stats(p).atkSpd;
      const ang = Math.atan2(best.y + best.h / 2 - (a.y + 2), best.x + best.w / 2 - (a.x + a.w / 2)) + rand(-0.04, 0.04);
      a.face = Math.cos(ang) >= 0 ? 1 : -1;
      const ts = this.stats(p);
      this.shoot(p, a.x + a.w / 2, a.y + 2, ang, 480, 7 * ts.dmgMul * ts.altPow, { life: 0.5, kind: BK.NAIL });
      this.fx.push(['sh', p.id, 'nailgun', (a.x + a.w / 2) | 0, (a.y + 2) | 0]);
    } else if (best && a.cd <= 0) {
      a.cd = 0.3;
      const ang = Math.atan2(best.y + best.h / 2 - (a.y + a.h / 2), best.x + best.w / 2 - (a.x + a.w / 2));
      a.face = Math.cos(ang) >= 0 ? 1 : -1;
      this.bullets.push({ x: a.x + a.w / 2, y: a.y + a.h / 2, vx: Math.cos(ang) * 420, vy: Math.sin(ang) * 420, dmg: 12 * this.stats(p).dmgMul,
        life: 0.7, kind: BK.DECOY, team: 'p', owner: p.id, grav: 0 });
    }
  }

  findTarget(e) {
    let best = null, bd = e.aggro ? 900 : EDEF[e.type].aggro;
    const ex = e.x + e.w / 2, ey = e.y + e.h / 2;
    for (const a of this.allies) { const d = hyp(a.x - ex, a.y - ey) * 0.6; if (d < bd) { bd = d; best = a; } }
    for (const p of this.players.values()) {
      if (p.dead || p.invis > 0) continue;
      const d = hyp(p.x + p.w / 2 - ex, p.y + p.h / 2 - ey);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  nearestLadder(b, x) {
    const L = this.map.ladders[b];
    if (!L || !L.length) return null;
    let best = null, bd = 1e9;
    for (const lx of L) { const px = lx * TILE + TILE / 2, d = Math.abs(px - x); if (d < bd) { bd = d; best = px; } }
    return best;
  }

  updateEnemy(e) {
    const d = EDEF[e.type];
    const m = this.map;
    e.flash -= DT; e.atkCd -= DT; e.shootCd -= DT;
    if (e.burn > 0) {
      e.burn -= DT; e.hp -= e.burnDps * DT;
      if (Math.random() < 0.15) this.fx.push(['burn', (e.x + rand(0, e.w)) | 0, (e.y + rand(0, e.h)) | 0]);
      if (e.hp <= 0) { this.kill(e, this.players.get(e.burnBy)); return; }
    }
    if (e.frog > 0) e.frog -= DT;
    if (e.curse > 0) e.curse -= DT;
    if (e.aff) this.affixAct(e);
    const frog = e.frog > 0;
    if (e.hover) { e.vx = e.vy = 0; e.x = e.hover[0] - e.w / 2 + Math.sin(this.time * 2) * 6; e.y = e.hover[1] + Math.sin(this.time * 3) * 3; return; } // Malgrath above the chamber, raining fire
    if (e.dormant) { e.vx = 0; e.vy = Math.min(S.MAXFALL, e.vy + S.GRAV * DT); S.moveBody(m, e, DT, false, false); return; } // Malgrath on his throne
    if (e.kbT > 0) { // being knocked back: no steering, just fly
      e.kbT -= DT; e.vx *= 1 - 3 * DT;
      if (d.move === 'ghost') {
        e.x = Math.max(TILE, Math.min(m.W * TILE - TILE - e.w, e.x + e.vx * DT)); e.vy *= 1 - 3 * DT;
        e.y = Math.max(TILE, Math.min(m.H * TILE - TILE - e.h, e.y + e.vy * DT));
      } else {
        e.vy = Math.min(S.MAXFALL, e.vy + S.GRAV * DT); S.moveBody(m, e, DT, d.move === 'crawl', false);
        if (e.slamBy && (e.hitWallL || e.hitWallR)) { // Wall Slam synergy: crunch
          const p = this.players.get(e.slamBy); e.slamBy = 0;
          if (p) { const st = this.stats(p); this.fx.push(['boom', (e.hitWallL ? e.x : e.x + e.w) | 0, (e.y + e.h / 2) | 0, 14, 1]); this.hurt(e, 30 * st.dmgMul * (1 + 0.3 * (p.items.glove || 1)), p, st, { noProc: true, noKb: true }); }
        }
      }
      if (e.kbT <= 0) e.slamBy = 0;
      return;
    }
    const tgt = this.findTarget(e);
    if (tgt && !e.aggro) this.alert(e);
    const ecx = e.x + e.w / 2, ecy = e.y + e.h / 2;
    const tcx = tgt ? tgt.x + tgt.w / 2 : 0, tcy = tgt ? tgt.y + tgt.h / 2 : 0;
    const dist = tgt ? hyp(tcx - ecx, tcy - ecy) : 1e9;
    const speed = e.speed * (frog ? 0.4 : 1);

    if (d.move === 'ghost' && !frog) {
      let gx = 0, gy = 0;
      if (tgt && e.aggro) {
        let ox = tcx, oy = tcy;
        if (e.type === 'gazer') { oy -= 30; if (dist < 70) { ox = ecx - (tcx - ecx); oy = ecy - (tcy - ecy); } }
        if (e.type === 'warden') oy -= 70;
        if (e.type === 'lich') { oy -= 55; ox += Math.sin(this.time * 0.8 + e.phase) * 60; }
        if (e.type === 'bat') { e.phase += DT * 5; oy += Math.sin(e.phase) * 14; }
        if (e.type === 'wraith' && dist < 90) { ox = ecx - (tcx - ecx) * 0.3; oy = tcy - 40; }
        const dx = ox - ecx, dy = oy - ecy, l = hyp(dx, dy) || 1;
        if (l > 6) { gx = dx / l * speed; gy = dy / l * speed; }
      } else { e.phase += DT; gx = Math.cos(e.phase) * 10; gy = Math.sin(e.phase * 1.3) * 6; }
      if (e.type === 'wraith' && this.wraithAct(e, tgt, ecx, ecy, tcx, tcy, dist)) { /* winding up or charging */ }
      else { e.vx = S.approach(e.vx, gx, 300 * DT); e.vy = S.approach(e.vy, gy, 300 * DT); }
      e.x = Math.max(TILE, Math.min(m.W * TILE - TILE - e.w, e.x + e.vx * DT));
      e.y = Math.max(TILE, Math.min(m.H * TILE - TILE - e.h, e.y + e.vy * DT));
      if (Math.abs(e.vx) > 2) e.face = Math.sign(e.vx);
      if (tgt && e.aggro) {
        if (e.type === 'gazer' && e.shootCd <= 0 && dist < 220) {
          e.shootCd = rand(2.2, 3.4) * e.cdMul;
          this.shoot(null, ecx, ecy, Math.atan2(tcy - ecy, tcx - ecx), 110, e.dmg, { life: 3, kind: BK.ORB, team: 'e' });
        }
        if (e.type === 'warden') this.wardenAttack(e, tgt, ecx, ecy, tcx, tcy);
        if (e.type === 'lich') this.lichAttack(e, tgt, ecx, ecy, tcx, tcy);
      }
    } else {
      // walkers & crawlers (and grounded frogs)
      if (d.move === 'ghost') { e.vy = Math.min(S.MAXFALL, e.vy + S.GRAV * DT); e.vx = 0; S.moveBody(m, e, DT, true, false); return; }
      let goalX = null, wantClimb = false, wantDrop = false;
      if (tgt && e.aggro) {
        goalX = tcx;
        const rm = Math.floor(ecy / (CH * TILE)), rt = Math.floor(tcy / (CH * TILE));
        if (d.boss) { if (rt !== rm && Math.abs(tcy - ecy) > 60) goalX = null; }
        else if (rt > rm) { const lx = this.nearestLadder(rm, ecx); if (lx != null) { goalX = lx; if (Math.abs(ecx - lx) < 5) wantDrop = true; } }
        else if (rt < rm) { const lx = this.nearestLadder(rm - 1, ecx); if (lx != null) { goalX = lx; if (Math.abs(ecx - lx) < 6) wantClimb = true; } }
        if ((e.type === 'spitter' || e.type === 'shaman') && rt === rm) { goalX = dist < 70 ? ecx - Math.sign(tcx - ecx) * 40 : dist > 140 ? tcx : null; }
      } else {
        e.wanderT -= DT;
        if (e.wanderT <= 0) { e.wanderT = rand(1.5, 4); e.wander = Math.random() < 0.3 ? 0 : pick([-1, 1]); }
        if (e.wander) {
          goalX = ecx + e.wander * 20;
          const ahead = Math.floor((ecx + e.wander * (e.w / 2 + 2)) / TILE), below = Math.floor((e.y + e.h + 2) / TILE);
          if (e.onGround && S.tileAt(m, ahead, below) === EMPTY) { e.wander *= -1; goalX = null; }
        }
      }
      if (e.fuse > 0 || e.wind > 0) goalX = null;
      const dir = goalX == null || Math.abs(goalX - ecx) < 3 ? 0 : Math.sign(goalX - ecx);
      const sp = (e.aggro ? speed : speed * 0.4);
      if (e.climbing) {
        if (S.overLadder(m, e) < 0) e.climbing = false;
        else { e.vy = -sp * 0.9; e.vx = 0; S.moveBody(m, e, DT, false, false); }
      } else if (wantClimb && S.overLadder(m, e) >= 0) {
        e.climbing = true; e.x = Math.floor(ecx / TILE) * TILE + TILE / 2 - e.w / 2;
      }
      if (!e.climbing) {
        if (!e.leap) e.vx = S.approach(e.vx, dir * sp, 600 * DT);
        if (d.move === 'crawl' && ((e.hitWallL && dir < 0) || (e.hitWallR && dir > 0))) e.vy = -sp;
        else e.vy = Math.min(S.MAXFALL, e.vy + S.GRAV * DT);
        if (e.onGround && !frog && ((e.hitWallL && dir < 0) || (e.hitWallR && dir > 0))) e.vy = -S.JUMPV * 0.85;
        if (frog && e.onGround && Math.random() < 0.02) e.vy = -150;
        if (e.onGround && tgt && e.aggro && tcy < ecy - 30 && Math.abs(tcx - ecx) < 70 && Math.random() < 0.03) e.vy = -S.JUMPV;
        if (wantDrop && e.onGround) e.drop = 0.3;
        e.drop -= DT;
        S.moveBody(m, e, DT, true, e.drop > 0);
      }
      if (dir) e.face = dir;
      if (tgt && e.aggro && !frog) {
        if (e.type === 'spitter' && e.shootCd <= 0 && dist < 230) {
          e.shootCd = rand(2.2, 3) * e.cdMul;
          const t = 0.9, g = S.GRAV * 0.6;
          const vx = (tcx - ecx) / t, vy = (tcy - ecy) / t - 0.5 * g * t;
          this.warn(1, tcx, tcy + 7, 8, 0, 0.9);
          this.bullets.push({ x: ecx, y: e.y + 2, vx, vy, dmg: e.dmg, life: 3, kind: BK.ACID, team: 'e', grav: 0.6, owner: 0 });
        }
        if (e.type === 'bomber') {
          if (e.fuse > 0) {
            e.fuse -= DT;
            if (e.fuse <= 0) {
              e.dead = true;
              this.fx.push(['boom', ecx | 0, ecy | 0, 34, 3]);
              for (const p of this.players.values()) if (circleRect(ecx, ecy, 34, p)) this.hurtPlayer(p, e.dmg, e);
              for (const a of this.allies) if (circleRect(ecx, ecy, 34, a)) a.hp -= e.dmg;
              return;
            }
          } else if (dist < 22) { e.fuse = 0.7; e.vx = 0; this.warn(2, ecx, ecy, 34, 0, 0.7); }
        }
        if (e.type === 'leaper') this.leaperAct(e, ecx, ecy, tcx, tcy, dist);
        if (e.type === 'shaman') this.shamanAct(e, ecx, ecy);
        if (e.type === 'brood') this.broodAttack(e, tgt, ecx, ecy, tcx, tcy);
        if (e.type === 'colossus') this.colossusAttack(e, tgt, ecx, ecy, tcx, tcy, dist);
        if (e.type === 'knight') this.knightAttack(e, tgt, ecx, ecy, tcx, tcy, dist);
      }
      if (e.leap && e.onGround && e.vy >= 0 && e.type !== 'colossus') e.leap = false;
      if (e.leap && e.onGround && e.vy >= 0) {
        e.leap = false;
        const fx = ecx, fy = e.y + e.h;
        this.fx.push(['ring', fx | 0, fy | 0, 80, 3]);
        for (const p of this.players.values()) if (!p.dead && p.y + p.h > fy - 24 && p.y + p.h <= fy + 4 && Math.abs(p.x + p.w / 2 - fx) < 80) this.hurtPlayer(p, e.dmg * 1.2);
        for (const s of [-1, 1]) this.shoot(null, fx, fy - 4, s > 0 ? 0 : Math.PI, 160, e.dmg * 0.6, { life: 0.9, kind: BK.BOSS, team: 'e' });
      }
    }
    // contact damage
    if (!frog && e.atkCd <= 0 && e.type !== 'bomber') {
      for (const p of this.players.values()) {
        if (!p.dead && overlap(e, p)) { this.hurtPlayer(p, e.dmg, e); e.atkCd = 0.9; break; }
      }
      if (e.atkCd <= 0) for (const a of this.allies) if (overlap(e, a)) { a.hp -= e.dmg; e.atkCd = 0.9; break; }
    }
  }
  // Elite modifiers that need ticking: Warded shield recharge, Vampiric regen, Phasing blinks.
  affixAct(e) {
    if (e.aff & 1) {
      e.shT -= DT;
      if (e.shT <= 0 && e.sh < e.shMax) { if (e.sh <= 0) this.fx.push(['ward', (e.x + e.w / 2) | 0, (e.y + e.h / 2) | 0, 3]); e.sh = Math.min(e.shMax, e.sh + e.shMax * 0.25 * DT); }
    }
    if ((e.aff & 4) && e.burn <= 0) e.hp = Math.min(e.maxhp, e.hp + e.maxhp * 0.03 * DT);
    if ((e.aff & 8) && e.aggro && e.frog <= 0) {
      e.blinkT -= DT;
      if (e.blinkT > 0) return;
      e.blinkT = rand(3.5, 5.5);
      const tgt = this.findTarget(e);
      if (!tgt || hyp(tgt.x - e.x, tgt.y - e.y) < 50) return;
      const tx = tgt.x + tgt.w / 2, ty = tgt.y + tgt.h;
      let nx, ny;
      if (EDEF[e.type].move === 'ghost') { const a = rand(0, Math.PI * 2); nx = tx + Math.cos(a) * 60 - e.w / 2; ny = ty - 40 + Math.sin(a) * 30 - e.h / 2; }
      else {
        const sp = this.map.spots.filter((s) => { const d = hyp(s.x - tx, s.y - ty); return d > 40 && d < 110; });
        if (!sp.length) return;
        const s = pick(sp); nx = s.x - e.w / 2; ny = s.y - e.h;
      }
      if (S.rectHits(this.map, nx, ny, e.w, e.h)) return;
      this.fx.push(['ring', (e.x + e.w / 2) | 0, (e.y + e.h / 2) | 0, 20, 2]);
      e.x = nx; e.y = ny; e.vx = e.vy = 0; e.atkCd = Math.max(e.atkCd, 0.4);
      this.fx.push(['ring', (e.x + e.w / 2) | 0, (e.y + e.h / 2) | 0, 20, 2]);
    }
  }
  // Telegraphs: a red warning the client draws before an attack lands. shape 0 line (x,y,angle,len), 1 floor strip (x,y,half-width), 2 ring (x,y,r)
  warn(shape, x, y, p1, p2, dur) { this.fx.push(['tg', shape, x | 0, y | 0, shape === 0 ? Math.round(p1 * 100) : p1 | 0, p2 | 0, Math.round(dur * 100)]); }
  // Bosses wind up: show the warning, wait, then fire. Returns true while winding up.
  windUp(e) {
    if (!(e.tw > 0)) return false;
    e.tw -= DT;
    if (e.tw <= 0 && !e.dead) { const go = e.twGo; e.twGo = null; if (go) go(); }
    return true;
  }
  // Auto-aim (all heroes): angle to the closest monster in clear line of sight (any direction), or null.
  autoAim(p) {
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    let best = null, bd = S.AIM_RANGE;
    p.aimTgt = null;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const ex = e.x + e.w / 2, ey = e.y + e.h / 2, d = hyp(ex - cx, ey - cy);
      if (d < bd && S.los(this.map, cx, cy, ex, ey)) { bd = d; best = Math.atan2(ey - cy, ex - cx); p.aimTgt = e; }
    }
    return best;
  }
  // Wraith: hovers just out of reach, flickers (wind-up), then lunges straight through you.
  wraithAct(e, tgt, ecx, ecy, tcx, tcy, dist) {
    if (e.dash > 0) { e.dash -= DT; return true; }
    if (e.wind > 0) {
      e.wind -= DT; e.vx *= 0.9; e.vy *= 0.9;
      if (e.wind <= 0) {
        const a = e.lockA;
        e.vx = Math.cos(a) * 260; e.vy = Math.sin(a) * 260; e.dash = 0.5; e.atkCd = 0;
      }
      return true;
    }
    if (tgt && e.aggro && e.shootCd <= 0 && dist < 170) { e.shootCd = rand(2.6, 3.6) * e.cdMul; e.wind = 0.45; e.lockA = Math.atan2(tcy - ecy, tcx - ecx); this.warn(0, ecx, ecy, e.lockA, 130, 0.45); return true; }
    return false;
  }
  // Leaper: crouches (wind-up), then springs at you in an arc.
  leaperAct(e, ecx, ecy, tcx, tcy, dist) {
    if (e.wind > 0) {
      e.wind -= DT; e.vx = 0;
      if (e.wind <= 0 && e.onGround) {
        e.leap = true; e.vy = -290 - Math.min(120, Math.max(0, ecy - tcy) * 2);
        e.vx = Math.sign(e.lockX - ecx) * Math.min(230, Math.abs(e.lockX - ecx) * 1.7 + 40);
      }
    } else if (e.onGround && !e.leap && e.shootCd <= 0 && dist < 180) { e.shootCd = rand(1.8, 2.6) * e.cdMul; e.wind = 0.35; e.lockX = tcx; this.warn(1, tcx, tcy + 7, 12, 0, 0.9); }
  }
  // Shaman: stays back and mends nearby monsters (kill it first!).
  shamanAct(e, ecx, ecy) {
    if (e.shootCd > 0) return;
    e.shootCd = 3 * e.cdMul;
    let n = 0;
    for (const o of this.enemies) {
      if (o === e || o.dead || o.hp >= o.maxhp || hyp(o.x + o.w / 2 - ecx, o.y + o.h / 2 - ecy) > 120) continue;
      o.hp = Math.min(o.maxhp, o.hp + o.maxhp * (EDEF[o.type].boss ? 0.02 : 0.2)); n++;
      this.fx.push(['mend', (o.x + o.w / 2) | 0, (o.y + o.h / 2) | 0]);
    }
    if (n) this.fx.push(['ring', ecx | 0, ecy | 0, 120, 1]);
  }
  wardenAttack(e, tgt, ecx, ecy, tcx, tcy) {
    e.summonT -= DT;
    if (this.windUp(e)) return;
    if (e.shootCd <= 0) {
      e.shootCd = 2.2;
      e.pat = (e.pat + 1) % 3;
      const W = 0.55, at = () => [e.x + e.w / 2, e.y + e.h / 2];
      if (e.pat === 0) { this.warn(2, ecx, ecy, 46, 0, W); e.twGo = () => { const [x, y] = at(); for (let k = 0; k < 14; k++) this.shoot(null, x, y, k / 14 * Math.PI * 2 + e.phase, 85, e.dmg, { life: 4, kind: BK.BOSS, team: 'e' }); }; }
      else if (e.pat === 1) { const a = Math.atan2(tcy - ecy, tcx - ecx); for (let k = -2; k <= 2; k++) this.warn(0, ecx, ecy, a + k * 0.16, 140, W); e.twGo = () => { const [x, y] = at(); for (let k = -2; k <= 2; k++) this.shoot(null, x, y, a + k * 0.16, 130, e.dmg, { life: 3, kind: BK.BOSS, team: 'e' }); }; }
      else { this.warn(2, ecx, ecy, 30, 0, W); e.twGo = () => { const [x, y] = at(); for (let k = 0; k < 8; k++) this.shoot(null, x, y, rand(0, Math.PI * 2), rand(60, 110), e.dmg, { life: 4, kind: BK.ORB, team: 'e' }); }; }
      e.tw = W; e.vx *= 0.3; e.vy *= 0.3;
      e.phase += 0.3;
    }
    if (e.summonT <= 0 && this.enemies.length < 80) {
      e.summonT = 12;
      for (let k = 0; k < 2; k++) {
        const s = this.spawnEnemy('bat', ecx + rand(-20, 20), ecy);
        if (s) s.aggro = true;
      }
      this.fx.push(['ring', ecx | 0, ecy | 0, 40, 3]);
    }
  }

  // Brood Mother: lobbed acid fans, and lays eggs that hatch into crawlers.
  broodAttack(e, tgt, ecx, ecy, tcx, tcy) {
    e.summonT -= DT;
    if (e.shootCd <= 0) {
      e.shootCd = 2.6;
      for (let k = -2; k <= 2; k++) {
        const t = 0.9 + k * 0.08, g = S.GRAV * 0.6;
        const vx = (tcx + k * 22 - ecx) / t, vy = (tcy - ecy) / t - 0.5 * g * t;
        this.warn(1, tcx + k * 22, tcy + 7, 8, 0, t);
        this.bullets.push({ x: ecx, y: e.y + 4, vx, vy, dmg: e.dmg * 0.8, life: 3, kind: BK.ACID, team: 'e', grav: 0.6, owner: 0 });
      }
    }
    if (e.summonT <= 0 && this.enemies.length < 80) {
      e.summonT = 9;
      for (let k = 0; k < 3; k++) { const s = this.spawnEnemy('crawler', ecx + rand(-16, 16), e.y + e.h, 0); if (s) s.aggro = true; }
      this.fx.push(['ring', ecx | 0, (e.y + e.h) | 0, 36, 1]);
    }
  }
  // Pyre Colossus: leaps at you (shockwave on landing) and lobs a mortar fan of fireballs.
  colossusAttack(e, tgt, ecx, ecy, tcx, tcy, dist) {
    e.summonT -= DT;
    if (this.windUp(e)) { e.vx = 0; return; }
    if (e.summonT <= 0 && e.onGround && dist < 260) {
      e.summonT = rand(4, 5.5);
      const lx = tcx;
      this.warn(1, lx, tcy + 7, 80, 0, 1.4);
      e.tw = 0.6; e.twGo = () => { const cx = e.x + e.w / 2; e.leap = true; e.vy = -360; e.vx = Math.sign(lx - cx) * Math.min(220, Math.abs(lx - cx) * 1.2); };
      return;
    }
    if (e.shootCd <= 0) {
      e.shootCd = 3.2;
      this.warn(2, ecx, e.y + 6, 26, 0, 0.5);
      e.tw = 0.5; e.twGo = () => {
        for (let k = 0; k < 7; k++) {
          const a = -Math.PI / 2 + (k - 3) * 0.22 + rand(-0.05, 0.05);
          this.shoot(null, e.x + e.w / 2, e.y + 6, a, rand(220, 280), e.dmg * 0.7, { life: 3.5, kind: BK.EMBER, team: 'e', grav: 0.5 });
        }
      };
    }
  }
  // Hollow King: drifts overhead, teleports, fires rotating orb spirals and raises imps.
  lichAttack(e, tgt, ecx, ecy, tcx, tcy) {
    e.summonT -= DT;
    if (this.windUp(e)) return;
    if (e.spiral > 0) {
      e.spiral -= DT; e.phase += DT * 4;
      if (Math.floor(e.spiral * 12) !== Math.floor((e.spiral + DT) * 12)) {
        for (let k = 0; k < 3; k++) this.shoot(null, ecx, ecy, e.phase + k * Math.PI * 2 / 3, 95, e.dmg, { life: 4, kind: BK.ORB, team: 'e' });
      }
    } else if (e.shootCd <= 0) {
      e.pat = (e.pat + 1) % 3;
      if (e.pat === 0) { e.shootCd = 3.5; this.warn(2, ecx, ecy, 40, 0, 0.5); e.tw = 0.5; e.twGo = () => { e.spiral = 2; }; }
      else if (e.pat === 1) {
        e.shootCd = 2.4;
        const a = Math.atan2(tcy - ecy, tcx - ecx);
        for (let k = 0; k < 3; k++) this.warn(0, ecx, ecy, a + (k - 1) * 0.1, 160, 0.5);
        e.tw = 0.5; e.twGo = () => { for (let k = 0; k < 3; k++) this.shoot(null, e.x + e.w / 2, e.y + e.h / 2, a + (k - 1) * 0.1, 150 + k * 15, e.dmg * 1.2, { life: 3, kind: BK.BOSS, team: 'e' }); };
      } else {
        // teleport above the target (the arrival point flashes first)
        e.shootCd = 2;
        const nx = Math.max(TILE, Math.min(this.map.W * TILE - TILE - e.w, tcx - e.w / 2 + rand(-60, 60)));
        const ny = Math.max(TILE, tcy - 90);
        this.warn(2, nx + e.w / 2, ny + e.h / 2, 22, 0, 0.5);
        e.tw = 0.5; e.twGo = () => {
          this.fx.push(['ring', (e.x + e.w / 2) | 0, (e.y + e.h / 2) | 0, 30, 2]);
          e.x = nx; e.y = ny; e.vx = e.vy = 0;
          this.fx.push(['ring', (nx + e.w / 2) | 0, (ny + e.h / 2) | 0, 30, 2]);
        };
      }
    }
    if (e.summonT <= 0 && this.enemies.length < 80) {
      e.summonT = 14;
      for (let k = 0; k < 2; k++) {
        const s = this.spawnEnemy('imp', tcx + rand(-50, 50), tcy + 8, 0);
        if (s && !S.rectHits(this.map, s.x, s.y, s.w, s.h)) { s.aggro = true; this.fx.push(['ring', (s.x + s.w / 2) | 0, (s.y + s.h / 2) | 0, 16, 2]); }
        else if (s) s.dead = true;
      }
    }
  }

  updateBullets() {
    const m = this.map;
    for (const b of this.bullets) {
      b.life -= DT;
      if (b.grav) b.vy += S.GRAV * b.grav * DT;
      if (this.wind) b.vx += this.wind * 1.4 * DT; // blizzard gusts carry every shot
      if (b.hunt) { // Malgrath's Abyssal Orb: slowly hunts the nearest hero, gathering speed
        let tg = null, bd = 1e9;
        for (const p of this.players.values()) { if (p.dead) continue; const d = hyp(p.x + p.w / 2 - b.x, p.y + p.h / 2 - b.y); if (d < bd) { bd = d; tg = p; } }
        if (tg) {
          const sp = Math.min(115, hyp(b.vx, b.vy) + 9 * DT), cur = Math.atan2(b.vy, b.vx);
          const na = cur + Math.max(-2.2 * DT, Math.min(2.2 * DT, angDiff(Math.atan2(tg.y + tg.h / 2 - b.y, tg.x + tg.w / 2 - b.x), cur)));
          b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp;
        }
      }
      if (b.home) {
        // hex bolts curve toward the nearest monster
        if (!b.tg || b.tg.dead) { b.tg = null; let bd = b.kind === BK.SOUL ? 220 : 150; for (const e of this.enemies) { if (e.dead) continue; const d = hyp(e.x + e.w / 2 - b.x, e.y + e.h / 2 - b.y); if (d < bd) { bd = d; b.tg = e; } } }
        if (b.tg) {
          const sp = hyp(b.vx, b.vy), cur = Math.atan2(b.vy, b.vx);
          const want = Math.atan2(b.tg.y + b.tg.h / 2 - b.y, b.tg.x + b.tg.w / 2 - b.x);
          const tr = b.kind === BK.SOUL ? 14 : 6, na = cur + Math.max(-tr * DT, Math.min(tr * DT, angDiff(want, cur)));
          b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp;
        }
      }
      const nx = b.x + b.vx * DT, ny = b.y + b.vy * DT;
      if (S.pointSolid(m, nx, ny)) {
        if (b.bounce) {
          if (S.pointSolid(m, nx, b.y)) b.vx *= -0.5; else b.vy *= -0.45;
          b.vx *= 0.85;
        } else {
          b.dead = true;
          if (b.team === 'p') HZ.wallHit(this, nx, ny);
          if (b.boom) this.boomBullet(b);
          else if (b.kind === BK.ARROW || b.kind === BK.GOLD_ARROW || b.kind === BK.AXE) this.fx.push(['stick', nx | 0, ny | 0, Math.round(Math.atan2(b.vy, b.vx) * 100), b.kind]);
          else this.fx.push(['spark', b.x | 0, b.y | 0, b.kind]);
          continue;
        }
      } else { b.x = nx; b.y = ny; }
      if (HZ.bulletHit(this, b)) { b.dead = true; continue; }
      if (b.team === 'p') {
        for (const e of this.enemies) {
          if (e.dead || b.x < e.x || b.x > e.x + e.w || b.y < e.y || b.y > e.y + e.h) continue;
          if (b.pierce) { if (b.hit.has(e)) continue; b.hit.add(e); }
          const p = this.players.get(b.owner);
          const st = p ? this.stats(p) : S.stats('gunner', {});
          if (b.boom) { b.dead = true; this.boomBullet(b); break; }
          if ((e.aff & 16) && !b.pierce && Math.random() < 0.3) { // Mirrored: the shot comes back at you
            b.team = 'e'; b.vx = -b.vx; b.vy = -b.vy; b.dmg = e.dmg * 0.5; b.owner = 0; b.home = false; b.life = Math.max(b.life, 0.6);
            this.fx.push(['ward', b.x | 0, b.y | 0, 2]);
            break;
          }
          this.hurt(e, b.arrow && p ? this.focusHit(p, e, b.dmg) : b.dmg, p, st, { burn: b.burn, kb: b.kb, dir: Math.sign(b.vx) || 1 });
          if (b.mk >= 4) this.fx.push(['mkh', b.x | 0, b.y | 0, b.mk]); // high-mark impact burst
          if (!b.pierce) { b.dead = true; break; }
        }
      } else {
        for (const p of this.players.values()) {
          if (!p.dead && b.x >= p.x && b.x <= p.x + p.w && b.y >= p.y && b.y <= p.y + p.h) { this.hurtPlayer(p, b.dmg); b.dead = true; break; }
        }
        if (!b.dead) for (const a of this.allies) if (b.x >= a.x && b.x <= a.x + a.w && b.y >= a.y && b.y <= a.y + a.h) { a.hp -= b.dmg; b.dead = true; break; }
      }
      if (!b.dead && b.life <= 0) { b.dead = true; if (b.boom) this.boomBullet(b); }
    }
  }
  boomBullet(b) {
    const p = this.players.get(b.owner);
    this.explode(b.x, b.y, b.boom[0], b.boom[1], p, p ? this.stats(p) : S.stats('gunner', {}), 0);
  }

  gameOver() {
    this.over = true;
    this.giveAwards();
    for (const p of this.players.values()) this.recordRun(p, false);
    const results = [...this.players.values()].map((p) => {
      const score = this.scoreOf(p);
      let title = S.RANKS[0][1];
      for (const [min, t] of S.RANKS) if (score >= min) title = t;
      return { id: p.id, name: p.name, cls: p.cls, kills: p.kills, dmg: Math.round(p.dmg), gold: p.goldTotal, items: Object.values(p.items).reduce((a, b) => a + b, 0), score, title,
        taken: Math.round(p.taken || 0), revs: p.revs | 0, aw: p.aw || [], curve: (p.curve || []).concat([Math.round(p.dmg - (p.dmgAt || 0))]), st0: p.st0 || 1 };
    }).sort((a, b) => b.score - a.score);
    this.room.endGame({ stage: this.stage, time: Math.round(this.time), mode: this.modeIdx, results });
  }

  // ---------- snapshot ----------
  snapshot() {
    this.snapN++;
    const fullInv = this.snapN % 30 === 0;
    const r1 = (v) => Math.round(v * 10) / 10;
    const s = {
      t: 's', tm: Math.round(this.time * 1000), st: this.stage, df: Math.round(this.threat * 100) / 100, md: this.modeIdx, calm: this.calm > 0 ? 1 : 0,
      pw: [Math.round(this.offF * 100) / 100, Math.round(this.defF * 100) / 100],
      p: [], e: [], b: [], a: [], co: [], ex: this.exitOpen ? 1 : 0, pk: this.pickups.map((k) => [k.id, k.type, k.key, k.x, k.y, k.mk || 1, k.grp ? 1 : 0]),
      rm: [this.enemies.length, this.chests.filter((c) => !c.open && c.kind !== 3).length], gc: this.gildedCost(), fx: this.fx,
      gt: [this.gate.state, Math.max(0, Math.round(this.gate.t * 10)), GATE_TIME],
      hs: HZ.states(this), td: HZ.tide(this),
      br: this.bars ? this.bars.map((b) => (b.open ? 1 : 0)).join('') : undefined,
      bt: this.pend && !this.pend.entry && this.pend.t != null ? Math.max(0, Math.ceil(this.pend.t)) : 0,
      sr: this.shrines && this.shrines.length ? this.shrines.map((q) => [q.used ? 1 : 0, q.kind === 0 ? this.gambleCost(q) : 0]) : undefined, wr: this.wrath ? 1 : 0,
      gp: this.stageProg(),
      sp: this.splash ? [...this.splash.wait] : undefined, // who still has to press Continue
      kn: this.kn && this.kn.state ? [this.kn.x | 0, this.kn.y | 0, this.kn.face, this.kn.state, Math.round(Math.max(0, this.kn.t) * 100)] : undefined,
    };
    for (const p of this.players.values()) {
      const st = this.stats(p);
      const flags = (p.fl & (31 | 256 | 512)) | (p.invis > 0 ? 32 : 0) | (p.iframe > 0 ? 64 : 0) | (p.pounce > 0 ? 128 : 0) | (p.drT > 0 || (p.plunder && this.time < p.plunder) ? 1024 : 0);
      s.p.push([p.id, r1(p.x), r1(p.y), Math.round(p.aim * 100), S.CLASS_KEYS.indexOf(p.cls), Math.ceil(p.hp), Math.round(st.maxhp),
        p.dead ? Math.ceil(p.respawn) : -1, p.gold, flags, p.eq ? S.EQUIP_KEYS.indexOf(p.eq) : -1, Math.round(p.eqCd * 10),
        S.GUN_KEYS.indexOf(this.curGun(p)), this.mkOf(p), p.stand,
        p.gun ? S.GUN_KEYS.indexOf(p.useGun ? S.CLASSES[p.cls].gun : p.gun) : -1, p.gun ? (p.useGun ? p.heroMk : p.gunMk) : 0, p.skin | 0, p.kills | 0, p.goldTotal | 0,
        p.dead ? Math.round((p.rev || 0) / 3 * 100) : 0, Math.round((p.ultC || 0) / S.ULT_N * 100), Math.ceil((p.ultT || 0) * 10), this.alt2On(p) ? 1 : 0]);
      if (p.invDirty || fullInv) { (s.inv = s.inv || []).push([p.id, p.items]); p.invDirty = false; }
    }
    for (const e of this.enemies) {
      const fl = (e.frog > 0 ? 1 : 0) | (e.burn > 0 ? 2 : 0) | (e.flash > 0 ? 4 : 0) | (e.aggro ? 8 : 0) | (e.fuse > 0 ? 16 : 0) | (e.climbing ? 32 : 0) | (e.curse > 0 ? 64 : 0) | (e.wind > 0 ? 16 : 0);
      s.e.push([e.id, e.ti, r1(e.x), r1(e.y), Math.max(0, Math.round(e.hp / e.maxhp * 100)), e.face, fl, e.tier, e.aff, e.shMax ? Math.round(e.sh / e.shMax * 100) : 0]);
    }
    for (const b of this.bullets) s.b.push([r1(b.x), r1(b.y), Math.round(b.vx), Math.round(b.vy), b.kind, b.grav || 0, b.mk || 0]);
    for (const a of this.allies) s.a.push(a.undead ? [a.id, r1(a.x), r1(a.y), -2, a.face, a.ti, a.tier, Math.max(0, Math.round(a.hp / a.maxhp * 100)), Math.ceil(a.life)]
      : [a.id, r1(a.x), r1(a.y), a.turret ? -1 : S.CLASS_KEYS.indexOf(a.cls), a.face]);
    // corpses: only when the set changes (and every 2s for anyone who just joined)
    if (this.wards.length) s.wd = this.wards.map((w) => [w.id, w.x | 0, w.y | 0, w.r, Math.round(w.t * 10) / 10]);
    if (this.corpseDirty || this.snapN % 60 === 0) { s.cp = this.corpses.map((c) => [c.id, c.ti, c.tier, c.x | 0, c.y | 0, c.face, Math.round(c.t * 10) / 10]); this.corpseDirty = false; }
    for (const c of this.chests) if (c.open) s.co.push(c.id);
    this.fx = [];
    return s;
  }
}

function popcount(v) { let n = 0; while (v) { n += v & 1; v >>= 1; } return n; }
function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
function circleRect(cx, cy, r, b) {
  const nx = Math.max(b.x, Math.min(cx, b.x + b.w)), ny = Math.max(b.y, Math.min(cy, b.y + b.h));
  return (nx - cx) ** 2 + (ny - cy) ** 2 <= r * r;
}
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }

require('./powers.js').install(Game, { BK, EDEF });
require('./knight.js').install(Game, { BK, EDEF });
require('./testpaths.js').install(Game);
module.exports = { Game };
