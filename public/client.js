'use strict';
const S = window.SHARED;
const TILE = S.TILE;
const $ = (id) => document.getElementById(id);
const cv = $('game'), ctx = cv.getContext('2d');
const hud = $('hud'), hx = hud.getContext('2d');
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------------- state ----------------
let ws, myId = null, lobby = null, level = null, mapCv = null, bgCv = null, miniCv = null;
let snaps = [], offset = null, screen = 'menu';
let me = null, myInfo = null, pendingTp = null;
const inv = {};
const names = {};
const keys = {};
const input = { jPress: false, altPress: false };
const cam = { x: 0, y: 0, shake: 0 };
let scale = 3, VW = 480, VH = 270, dpr = 1;
const BAR_H = 84; // height (CSS px) of the bottom HUD strip, reserved below the game view
let particles = [], floaters = [], feed = [], lines = [], rings = [], slashes = [];
let savedAt = 0, savedSt = 0; // the run was saved at the start of stage savedSt (resume after a restart)
let opened = new Set();
// item / equipment visuals: ground decals (footprints), homing coins & blood, light beams, little floating icons
let decals = [], seekers = [], beams = [], icons = [];
const pfx = {};                 // per-player effect state (previous position, timers, history)
const frogSeen = new Set(), allyHist = new Map();
let stuck = [], warns = [], orbs = [], bubbles = []; const focusOf = {}, lustOf = {}; // bubbles: the Hell Knight's taunts
let altCd = 0, aim = 0, sendTick = 0, lastFire = false, hurtFlash = 0, banner = null, fall = null;
let selCls = localStorage.getItem('pe_cls') || 'random';
let embers = [];
let lastSnap = null, lastInterp = null;

const ENEMY_COLORS = ['#c0302a', '#3c6e3c', '#7b4d8a', '#f0e8e0', '#7ccf4a', '#8a8a96', '#7a2a2a', '#e0202a', '#ff3050', '#ffb020', '#40fff0', '#c8d0e8', '#d06a20', '#8a8a96', '#7cff6a'];
const isBoss = (ti) => !!S.ENEMIES[S.ENEMY_KEYS[ti]].boss;

// ---------------- networking ----------------
const TEST_K = new URLSearchParams(location.search).get('test'); // ?test=NAME: a /test sandbox run
function testBadge(m) {
  const b = document.createElement('a'); b.id = 'testBadge'; b.href = '/test';
  b.innerHTML = `TEST &middot; ${m.name.replace(/[<>&]/g, '')} <span>&#8634; again</span> <span>&#9664; all tests</span>`;
  b.querySelectorAll('span')[0].onclick = (e) => { e.preventDefault(); location.reload(); };
  document.body.appendChild(b);
}
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onmessage = (ev) => onMsg(JSON.parse(ev.data));
  ws.onclose = () => {
    toast('Lost the server. Reconnecting as soon as it is back...', 999999);
    // the host may be restarting the server: wait for it, then reload and rejoin the same room code
    const tryBack = () => fetch('/info?ping=' + Date.now(), { cache: 'no-store' })
      .then((r) => { if (r.ok) { sessionStorage.setItem('pe_rejoin', '1'); location.reload(); } else setTimeout(tryBack, 2000); })
      .catch(() => setTimeout(tryBack, 2000));
    setTimeout(tryBack, 1500);
  };
}
function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }

function onMsg(m) {
  switch (m.t) {
    case 'hello':
      myId = m.id;
      if (TEST_K) { // opened from /test: straight into a private sandbox run
        sessionStorage.removeItem('pe_rejoin');
        const c = new URLSearchParams(location.search).get('cls');
        send({ t: 'test', k: TEST_K, name: myName(), cls: c || selCls, skin: loreSkin() });
      } else if (sessionStorage.getItem('pe_rejoin') && sessionStorage.getItem('pe_room')) {
        send({ t: 'rejoin', code: sessionStorage.getItem('pe_room'), name: myName(), cls: selCls });
        toast('Server restarted: back in room ' + sessionStorage.getItem('pe_room') + '. The host can resume the run.', 4000);
      }
      sessionStorage.removeItem('pe_rejoin');
      if (typeof profHello === 'function') profHello();
      break;
    case 'err': toast(m.msg); break;
    case 'testOn': testBadge(m); break;
    case 'lobby':
      lobby = m; if (!TEST_K) sessionStorage.setItem('pe_room', m.code);
      for (const p of m.players) names[p.id] = p.name;
      renderLobby(); renderModes();
      if (screen === 'menu') show('lobby');
      break;
    case 'level': loadLevel(m); break;
    case 'kroot': if (me && !isDead()) { me.root = m.d; me.vx = 0; me.ride = null; SFX.play('grab'); banner = { text: 'CHAINED!', sub: 'move - fire is rising under you', t: 1.1, color: '#ff3a1c' }; } break;
    case 'tp':
      if (me) { me.x = m.x; me.y = m.y; me.vx = me.vy = 0; me.ladder = false; me.cling = null; me.dash = 0; }
      else pendingTp = m;
      break;
    case 's': onSnap(m); break;
    case 'over': showOver(m); break;
    case 'left': lobby = null; sessionStorage.removeItem('pe_room'); show('menu'); break;
    default: if (typeof pwMsg === 'function') pwMsg(m);
  }
}

function loadLevel(m) {
  const first = !level || m.stage === 1;
  level = {
    W: m.W, H: m.H, tiles: Uint8Array.from(m.tiles, (c) => c.charCodeAt(0) - 48),
    theme: S.themeOf(m.theme), stage: m.stage,
    chests: m.chests.map((c) => ({ id: c[0], x: c[1], y: c[2], kind: c[3], sec: c[4] })),
    exit: { x: m.exit[0], y: m.exit[1] }, kind: m.kind || 'grid', braziers: m.br || null, throne: m.thr || null,
    bars: (m.bars || []).map(([ax, flat, to]) => {
      const cells = []; for (let i = 0; i < flat.length; i += 2) cells.push([flat[i], flat[i + 1]]);
      const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
      return { axis: ax ? 'h' : 'v', cells, to, x0: Math.min(...xs) * TILE, x1: (Math.max(...xs) + 1) * TILE, y0: Math.min(...ys) * TILE, y1: (Math.max(...ys) + 1) * TILE, open: false, anim: 0 };
    }),
  };
  // bars are drawn on their own, so the pre-rendered map shows the gap they sit in
  const barTiles = [];
  for (const b of level.bars) { b.open = level.tiles[b.cells[0][1] * level.W + b.cells[0][0]] === 0; b.anim = b.open ? 1 : 0;
    for (const [x, y] of b.cells) { barTiles.push([y * level.W + x, level.tiles[y * level.W + x]]); level.tiles[y * level.W + x] = 0; } }
  closeSplash(); stuck = []; warns = []; orbs = []; bubbles = []; for (const k in focusOf) delete focusOf[k]; for (const k in lustOf) delete lustOf[k];
  opened = new Set(); snaps = []; lastInterp = null; particles = []; floaters = []; lines = []; rings = []; slashes = [];
  decals = []; seekers = []; beams = []; icons = []; frogSeen.clear(); allyHist.clear(); clearDead();
  for (const k in pfx) { pfx[k].px = undefined; pfx[k].hist = []; }
  if (first) offset = null;
  const hzTiles = hzLoad(m);
  loreLoad(m);
  pwLevel(m);
  buildMap(); buildMini();
  for (const [i, v] of hzTiles) level.tiles[i] = v;
  if (!me) {
    me = makeBody('gunner');
    if (pendingTp) { me.x = pendingTp.x; me.y = pendingTp.y; pendingTp = null; }
  }
  embers = Array.from({ length: 50 }, () => ({ x: Math.random() * 800, y: Math.random() * 500, s: rnd(4, 14), o: Math.random() * 6 }));
  exitWasOpen = false; bossSeen.clear(); wasDead = false; SFX.play('stage'); SFX.setMusicStage(m.stage);
  if (SFX.muted) setTimeout(() => toast('Sound is OFF: press M (or Start) to turn it on', 3500), 600);
  else if (!SFX.musicOn) setTimeout(() => toast('Music is OFF: press N to turn it on', 3500), 600);
  const fathoms = `${m.stage * 333} fathoms down`;
  banner = level.kind === 'throne' ? { text: 'THE THRONE OF MALGRATH', sub: `Stage ${m.stage}  ·  ${fathoms}  ·  He is waiting`, t: 5, color: '#ff1a2a' }
    : level.kind === 'hall' && m.stage === 1 ? { text: 'THE GATES OF HELL', sub: 'There is no way back. Only down.', t: 4.5, color: level.theme.glow }
    : { text: `STAGE ${m.stage}`, sub: `${level.theme.name}${level.kind === 'hall' ? ' - The Long Hall' : level.kind === 'shaft' ? ' - The Shaft' : ''}  ·  ${fathoms}`, t: 3.5, color: level.theme.glow };
  fall = first ? null : { t: 0, max: 1.5 };
  { const hz = [level.kind === 'hall' && 'Pendulum blades swing across the hall', level.kind === 'shaft' && 'Some ledges crumble under your feet', level.theme.haz].filter(Boolean);
    setTimeout(() => { for (const h of hz) addFeed('⚠ ' + h, level.theme.glow); }, 1800); }
  candyLevel();
  for (const [i, v] of barTiles) level.tiles[i] = v;
  show('game');
}
function makeBody(cls) {
  const c = S.CLASSES[cls];
  return { cls, move: c.move, x: 0, y: 0, w: c.w, h: c.h, vx: 0, vy: 0, jumps: 0, cling: null, ladder: false, drop: 0, dash: 0, dvx: 0, dvy: 0, coyote: 0 };
}
function setMyClass(cls) {
  const c = S.CLASSES[cls], bottom = me.y + me.h;
  me.cls = cls; me.move = c.move; me.w = c.w; me.h = c.h; me.y = bottom - c.h; me.cling = null; me.ladder = false;
}

function onSnap(s) {
  const now = performance.now();
  const est = now - s.tm;
  if (offset === null || est < offset) offset = est; else offset += (est - offset) * 0.02;
  snaps.push(s); if (snaps.length > 40) snaps.shift();
  lastSnap = s;
  if (s.inv) for (const [id, items] of s.inv) inv[id] = items;
  for (const id of s.co) opened.add(id);
  if (s.cp) corpsesFromSnap(s.cp);
  if (s.br && level && level.bars.length) barsFromSnap(s.br);
  if (s.hs && level) hzFromSnap(s.hs);
  for (const p of s.p) if (p[0] === myId) myInfo = p;
  achSnap(s);
  if (me && myInfo) {
    const cls = S.CLASS_KEYS[myInfo[4]];
    if (cls !== me.cls) setMyClass(cls);
  }
  candySnap(s);
  for (const f of s.fx) spawnFx(f);
  // story-beat sounds derived from state changes
  if (s.ex && !exitWasOpen) SFX.play('exit');
  exitWasOpen = !!s.ex;
  // last 10 seconds of the horde: a tick each second
  if (s.gt && s.gt[0] === 2) { const sec = Math.ceil(s.gt[1] / 10); if (sec !== lastGateSec && sec <= 10 && sec > 0) SFX.play('tick'); lastGateSec = sec; }
  for (const e of s.e) if (isBoss(e[1]) && (e[6] & 8) && !bossSeen.has(e[0])) {
    bossSeen.add(e[0]); SFX.play('boss');
    const name = S.ENEMIES[S.ENEMY_KEYS[e[1]]].name;
    if (banner && banner.gate) {
      banner.bosses = (banner.bosses || []).concat(name);
      banner.sub = `${banner.bosses.join(' and ')} come${banner.bosses.length > 1 ? '' : 's'} through. Survive 90 seconds!`;
      candyBossIntro(name, 'comes through the Hellgate');
    }
    else candyBossIntro(name, 'has awoken');
  }
  const deadNow = isDead();
  if (myInfo && deadNow !== wasDead) SFX.play(deadNow ? 'mydeath' : 'revive');
  if (myInfo) wasDead = deadNow;
}
let exitWasOpen = false, wasDead = false, lastGateSec = -1;
const bossSeen = new Set();

// ---------------- input ----------------
let KEYMAP = buildKeyMap(); // from the chosen keyboard layout (controls.js)
addEventListener('keydown', (e) => {
  if (screen !== 'game' || e.target.tagName === 'INPUT') return;
  const k = KEYMAP[e.code];
  if (k) {
    if (k === 'j' && !keys.j) input.jPress = true;
    if (k === 'alt' && !keys.alt) input.altPress = true;
    keys[k] = true; e.preventDefault();
  }
  if (e.repeat) return;
  if (keyIs('use', e.code)) doUse();
  if (keyIs('equip', e.code)) doEquip();
  if (keyIs('swap', e.code)) doSwap();
  if (keyIs('ult', e.code)) doUlt();
  if (keyIs('ping', e.code)) doPing();
  if (e.code === 'KeyN') toast(SFX.toggleMusic() ? 'Music on (N)' : 'Music off (N)', 1200);
  if (e.code === 'KeyM') toast(SFX.toggleMute() ? 'Sound off (M)' : 'Sound on (M)', 1200);
  if (e.code === 'Minus' || e.code === 'NumpadSubtract') toast(`Volume ${Math.round(SFX.setVolume(SFX.volume - 0.1) * 100)}%`, 1000);
  if (e.code === 'Equal' || e.code === 'NumpadAdd') toast(`Volume ${Math.round(SFX.setVolume(SFX.volume + 0.1) * 100)}%`, 1000);
});
addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function doUse() { if (loreUse()) return; send({ t: 'use' }); }
function doEquip() { if (!isDead() && myInfo) send({ t: 'eq' }); }
let swapHintT = 0;
function doSwap() {
  if (isDead() || !myInfo) return;
  if (!(myInfo[15] >= 0)) { if (performance.now() - swapHintT > 3000) { swapHintT = performance.now(); toast('No second weapon yet: pick one up from a gun chest', 1600); } return; }
  send({ t: 'sw' });
}

// ---------------- controller (Xbox / any standard-mapping gamepad) ----------------
// A jump · X/RT fire · B/LT ability · Y/RB equipment · LB use · stick/D-pad move · Start = mute
const pad = {}, padPrev = [];
let padIndex = null;
const down = (k) => !!(keys[k] || pad[k]);
addEventListener('gamepadconnected', (e) => {
  // take the new device only if it looks more like a real controller than the one in use
  const cur = padIndex !== null ? listPads()[padIndex] : null;
  if (padScore(e.gamepad) < 0) return; // a keyboard/mouse posing as a gamepad: ignore it
  if (padScore(e.gamepad) > padScore(cur)) padIndex = e.gamepad.index;
  toast(`Controller connected: ${e.gamepad.id.replace(/\(.*\)/, '').trim() || 'gamepad'}`);
  SFX.play('pad');
});
addEventListener('gamepaddisconnected', (e) => {
  if (e.gamepad.index === padIndex) { padIndex = null; for (const k in pad) pad[k] = false; toast('Controller disconnected'); }
});
// Controller status line (menus only): tells you exactly why a controller isn't being seen.
let padStatusT = 0, padStatusTxt = '';
function updatePadStatus(gp, apiOk) {
  const now = performance.now();
  if (now - padStatusT < 400) return; padStatusT = now;
  const el = $('padStatus'); if (!el || !el.classList) return;
  let txt, cls;
  if (!apiOk) {
    txt = `🎮 This browser blocks controllers on ${location.origin}. Click here for the 1-minute Chrome / Edge fix.`;
    cls = 'bad';
  } else if (!gp) { txt = '🎮 No controller seen yet: click this page, then press A on your controller.'; cls = ''; }
  else { txt = `🎮 Controller ready: ${gp.id.replace(/\(.*\)/, '').trim() || 'gamepad'}${gp.mapping !== 'standard' ? ' (non-standard layout: buttons may be mixed up)' : ''}`; cls = 'ok'; }
  el.classList.toggle('hidden', screen === 'game');
  if (txt === padStatusTxt) return;
  padStatusTxt = txt; el.textContent = txt; el.className = cls + (screen === 'game' ? ' hidden' : '');
}
let padDebugLogged = false;
function pollPad() {
  const apiOk = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';
  let pads = [];
  try { pads = apiOk ? navigator.getGamepads() || [] : []; } catch (err) { if (!padDebugLogged) { padDebugLogged = true; console.warn('[pad] getGamepads blocked:', err); } }
  let gp = padIndex !== null ? pads[padIndex] : null;
  if (!gp || padScore(gp) < 0) { gp = bestPad(pads); padIndex = gp ? gp.index : null; }
  // pressing a button on another controller that ranks at least as well switches to it
  // (a keyboard posing as a gamepad can never steal control this way)
  for (const p of pads) {
    if (!p || p === gp || padScore(p) < 0 || padScore(p) < padScore(gp)) continue;
    if (p.buttons.some((x) => x && x.pressed)) { gp = p; padIndex = p.index; padPrev.length = 0; break; }
  }
  updatePadStatus(gp, apiOk && !padDebugLogged);
  if (!gp) return;
  const b = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4));
  const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
  const now = [];
  for (let i = 0; i < gp.buttons.length; i++) now[i] = b(i);
  const pressed = (i) => now[i] && !padPrev[i];
  if (screen === 'game') {
    pad.l = ax < -0.35 || now[14]; pad.r = ax > 0.35 || now[15];
    pad.u = ay < -0.5 || now[12]; pad.d = ay > 0.5 || now[13];
    const PM = PAD_MAPS[padMap], held = (a) => PM[a].some((i) => now[i]), hit = (a) => PM[a].some(pressed);
    const jump = held('jump');
    if (jump && !pad.j) input.jPress = true;
    pad.j = jump;
    pad.fire = held('fire');
    const alt = held('alt');
    if (alt && !pad.alt) input.altPress = true;
    pad.alt = alt;
    if (hit('equip')) doEquip();
    if (hit('use')) doUse();
    if (hit('swap')) doSwap();
    if (hit('ult')) doUlt();
    if (hit('ping')) doPing();
    if (pressed(9)) toast(SFX.toggleMute() ? 'Sound off' : 'Sound on', 1200);
    if (pressed(8)) toggleStats();
  } else {
    for (const k in pad) pad[k] = false;
    if (typeof menuPad === 'function') menuPad(pressed, ax, ay, now);
  }
  for (let i = 0; i < now.length; i++) padPrev[i] = now[i];
  padPrev.axL = ax < -0.6; padPrev.axR = ax > 0.6;
}
function cycleClass(dir) {
  const opts = ['random', ...S.CLASS_KEYS];
  const k = opts[(opts.indexOf(selCls) + dir + opts.length) % opts.length];
  const el = $(screen === 'lobby' ? 'classPick2' : 'classPick');
  const card = [...el.children].find((d) => d.dataset.k === k);
  if (card) card.click();
  SFX.play('ui');
}
addEventListener('contextmenu', (e) => { if (screen === 'game') e.preventDefault(); });

// ---------------- local simulation ----------------
function isDead() { return !myInfo || myInfo[7] >= 0; }
function stepLocal() {
  altCd -= S.DT;
  // Risk-of-Rain style facing: last horizontal input (clinging to a wall faces away from it)
  if (down('l') && !down('r')) me.face = -1; else if (down('r') && !down('l')) me.face = 1;
  if (me.cling === 'L') me.face = 1; else if (me.cling === 'R') me.face = -1;
  const auto = autoAim(); // every hero locks onto the closest monster in sight
  if (auto !== null) aim = auto;
  else if (mouseAimOn()) { // WASD + Mouse aim layout, nothing in sight: face and shoot toward the cursor
    const r = cv.getBoundingClientRect(), wx = cam.x + (mousePos.x - r.left) * VW / r.width, wy = cam.y + (mousePos.y - r.top) * VH / r.height;
    const dx = wx - (me.x + me.w / 2), dy = wy - (me.y + me.h / 2);
    if (!me.cling && Math.abs(dx) > 1) me.face = dx > 0 ? 1 : -1;
    aim = Math.atan2(dy, dx);
  } else aim = assistAim(me.face || 1);
  if (!isDead()) {
    const st = S.stats(me.cls, inv[myId]);
    const vy0 = me.vy, jp = input.jPress, g0 = me.onGround || me.ladder || me.cling;
    hzPhys();
    S.stepPlayer(level, me, { l: down('l'), r: down('r'), u: down('u'), d: down('d'), jPress: input.jPress, jHold: down('j') }, S.DT, st);
    // Iron Boots: tell the server we just landed, and how hard
    if (st.stomp && !g0 && me.onGround && vy0 >= 180) send({ t: 'stomp', v: Math.round(vy0) });
    if (jp && me.vy < -150 && vy0 > -150) SFX.play('jump');
    input.jPress = false;
    if ((input.altPress || down('alt')) && altCd <= 0) doAlt();
    input.altPress = false;
  }
  const fire = down('fire') && !isDead();
  sendTick++;
  if (sendTick % 2 === 0 || fire !== lastFire) sendState(fire);
  lastFire = fire;
}
// Shots go straight ahead, but bend (up to ~25°) onto the nearest monster roughly in front of you.
function assistAim(face) {
  const base = face > 0 ? 0 : Math.PI;
  const I = lastInterp;
  if (!I) return base;
  const cx = me.x + me.w / 2, cy = me.y + me.h / 2;
  let best = null, bd = 260;
  for (const e of I.enemies) {
    const def = S.ENEMIES[S.ENEMY_KEYS[e[1]]];
    const ex = e[2] + def.w / 2, ey = e[3] + def.h / 2, dx = (ex - cx) * face, dy = ey - cy;
    if (dx < 4 || dx > 260) continue;
    if (Math.abs(dy) > Math.max(def.h / 2 + 6, dx * 0.47)) continue;
    const d = Math.hypot(dx, dy);
    if (d < bd) { bd = d; best = Math.atan2(dy, dx); }
  }
  if (best === null) return base;
  const a = clamp(best, -0.45, 0.45);
  return face > 0 ? a : Math.PI - a;
}
// Auto-aim (all heroes): shots go to the closest monster you can see, in any direction.
function autoAim() {
  const I = lastInterp;
  if (!I) return null;
  const cx = me.x + me.w / 2, cy = me.y + me.h / 2;
  let best = null, bd = S.AIM_RANGE;
  for (const e of I.enemies) {
    const def = S.ENEMIES[S.ENEMY_KEYS[e[1]]], ex = e[2] + def.w / 2, ey = e[3] + def.h / 2, d = Math.hypot(ex - cx, ey - cy);
    if (d < bd && S.los(level, cx, cy, ex, ey)) { bd = d; best = Math.atan2(ey - cy, ex - cx); }
  }
  return best;
}
// Ability direction: facing, tilted by holding up/down.
function altAng() {
  const f = me.face || 1, tilt = down('u') ? -0.7 : down('d') && !me.onGround ? 0.7 : 0;
  return f > 0 ? tilt : Math.PI - tilt;
}
function myFlags() {
  const air = !me.onGround && !me.ladder && !me.cling;
  const glide = air && me.vy > 25 && me.vy <= 35.5 && inv[myId] && inv[myId].wings;
  return (me.cling === 'L' ? 1 : 0) | (me.cling === 'R' ? 2 : 0) | (me.cling === 'C' ? 4 : 0) | (me.ladder ? 8 : 0) | (Math.abs(me.vx) > 5 || (me.ladder && Math.abs(me.vy) > 5) ? 16 : 0)
    | (glide ? 256 : 0) | (air ? 512 : 0);
}
function sendState(fire) {
  send({ t: 'st', x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10, vx: Math.round(me.vx), vy: Math.round(me.vy), a: Math.round(aim * 1000) / 1000, f: fire ? 1 : 0, fl: myFlags() });
}
function doAlt() {
  if (hzSilenced()) { if (!doAlt.deny || performance.now() - doAlt.deny > 600) { doAlt.deny = performance.now(); SFX.play('hush'); floaters.push({ x: me.x + me.w / 2, y: me.y - 8, text: 'silenced!', color: '#b8a0ff', small: true, t: 0.7, vy: -16 }); } return; }
  const c = S.CLASSES[me.cls];
  altCd = c.altCd * S.stats(me.cls, inv[myId]).altCdMul;
  const cx = me.x + me.w / 2, cy = me.y + me.h / 2;
  let ox = cx, oy = cy;
  if (alt2Local(cx, cy)) { sendState(down('fire')); send({ t: 'alt', ox, oy }); return; }
  switch (me.cls) {
    case 'brute': if (me.onGround) { me.vy = -160; SFX.play('hop'); } else me.vy = 300; cam.shake = Math.max(cam.shake, 3); break;
    case 'stalker': me.dash = 0.25; me.dvx = Math.cos(altAng()) * 300; me.dvy = Math.sin(altAng()) * 300; me.cling = null; me.ladder = false; SFX.play('dash'); break;
    case 'ninja': {
      const a = altAng(); me.dash = 0.2; me.dvx = Math.cos(a) * 400; me.dvy = Math.sin(a) * 400 || -10; me.ladder = false; SFX.play('dash');
      for (let i = 0; i < 14; i++) particles.push({ x: cx + rnd(-4, 4), y: cy + rnd(-5, 5), vx: rnd(-20, 20), vy: rnd(-25, 0), life: 0.6, max: 0.6, c: i % 2 ? '#3a3a4a' : '#6a6a7a', s: 2, g: -20 });
      break;
    }
    case 'tinker': SFX.play('equip'); break;
    case 'hexer': SFX.play('hexnova'); break;
    case 'archer': SFX.play('bow'); break;
    case 'lumberjack': cam.shake = Math.max(cam.shake, 2); break;
    case 'wisp': {
      SFX.play('blink');
      let bx = me.x, by = me.y;
      for (let d = 4; d <= 96; d += 4) {
        const nx = me.x + Math.cos(altAng()) * d, ny = me.y + Math.sin(altAng()) * d;
        if (S.rectHits(level, nx, ny, me.w, me.h)) break;
        bx = nx; by = ny;
      }
      me.x = bx; me.y = by; me.vx = me.vy = 0;
      for (let i = 0; i < 12; i++) particles.push({ x: ox, y: oy, vx: rnd(-60, 60), vy: rnd(-60, 60), life: 0.4, max: 0.4, c: '#ffb627', s: 1 });
      break;
    }
  }
  sendState(down('fire'));
  send({ t: 'alt', ox, oy });
}

// ---------------- fx ----------------
function addFeed(text, color = '#f0e6d8') { feed.push({ text, color, t: 6 }); if (feed.length > 6) feed.shift(); }
function burst(x, y, color, n, spd = 80, life = 0.6, grav = 300) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = rnd(spd * 0.3, spd);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - spd * 0.3, life: rnd(life * 0.5, life), max: life, c: color, s: Math.random() < 0.3 ? 2 : 1, g: grav });
  }
}
// Sound for each server event (positional: louder near you, panned left/right).
function sfxFor(f) {
  switch (f[0]) {
    case 'sh': SFX.play(f[2], f[3], f[4], f[1] === myId ? 0.8 : 0.45); break;
    case 'd': SFX.play(f[4] ? 'crit' : 'hit', f[1], f[2], f[6] === 1 ? 0.22 : 0.7); break;
    case 'echo': { const c = playerCenter(f[1]); if (c) SFX.play('echo', c[0], c[1], 0.5); break; }
    case 'pd': if (f[4] === myId) SFX.play('hurt'); break;
    case 'kill': SFX.play(isBoss(f[3]) ? 'bossdie' : 'kill' + Math.min(3, f[4] || 0), f[1], f[2]); break;
    case 'pdie': SFX.play('down', f[1], f[2], 0.7); break;
    case 'boom': SFX.play(f[4] === 3 ? 'slam' : 'boom', f[1], f[2]); break;
    case 'ring': SFX.play(f[4] === 2 ? 'teleport' : f[4] === 3 || f[4] === 0 ? 'slam' : 'zap', f[1], f[2], 0.8); break;
    case 'line': SFX.play('zap', f[1], f[2], 0.6); break;
    case 'chest': { const c = level && level.chests.find((c) => c.id === f[1]); SFX.play('chest', c && c.x, c && c.y); break; }
    case 'pick': if (f[1] === myId) SFX.play('item'); break;
    case 'syn': if (f[1] === myId) setTimeout(() => SFX.play('synergy'), 250); break;
    case 'orb': SFX.play('orb', f[1], f[2], f[3] === myId ? 0.8 : 0.3); break;
    case 'tg': { const [, sh, x, y, p1, p2, d] = f; let len = p2; if (sh === 0 && level) { const ca = Math.cos(p1 / 100), sa = Math.sin(p1 / 100); for (let i = 6; i < p2; i += 3) if (S.pointSolid(level, x + ca * i, y + sa * i)) { len = i; break; } }
      warns.push({ sh, x, y, a: sh === 0 ? p1 / 100 : 0, r: p1, len, t: d / 100, max: d / 100 }); SFX.play('warn', x, y, sh === 1 && p1 < 20 ? 0.4 : 0.8); break; }
    case 'focus': { const was = focusOf[f[1]] || 0; focusOf[f[1]] = f[2];
      if (f[2] >= S.FOCUS_MAX && was < S.FOCUS_MAX) { const c = playerCenter(f[1]); if (c) { SFX.play('focus', c[0], c[1], f[1] === myId ? 1 : 0.4); rings.push({ x: c[0], y: c[1], r: 22, t: 0.4, max: 0.4, c: '#ffd860' }); burst(c[0], c[1], '#ffd860', 16, 70, 0.5, 0); } }
      break; }
    case 'stick': stuck.push({ x: f[1], y: f[2], a: f[3] / 100, gold: f[4] === 15, axe: f[4] === 16, t: 8 }); if (stuck.length > 80) stuck.shift(); SFX.play('thunk', f[1], f[2], 0.5); break;
    case 'timber': { const [, x, y, dir] = f; SFX.play('timber', x, y); cam.shake = Math.max(cam.shake, 6);
      rings.push({ x, y: y - 4, r: 30, t: 0.35, max: 0.35, c: '#e8c080' });
      for (let i = 0; i < 22; i++) particles.push({ x: x + rnd(-14, 14), y: y - rnd(0, 6), vx: dir * rnd(20, 160), vy: rnd(-200, -60), life: rnd(0.5, 1), max: 1, c: i % 3 ? '#c8a060' : '#7a4a20', s: i % 4 ? 1 : 2, g: 420 });
      break; }
    case 'rain': { const [, x, y] = f; SFX.play('rain', x, y); for (let i = 0; i < 10; i++) particles.push({ x: x + rnd(-30, 30), y: y - rnd(60, 110), vx: 0, vy: 260, life: 0.35, max: 0.35, c: '#d8e8c0', s: 1, g: 0 }); break; }
    case 'dome': { const [, x, y] = f; SFX.play('dome', x, y); rings.push({ x, y, r: S.EQUIP.dome.r, t: 0.6, max: 0.6, c: '#8fe8ff' }); burst(x, y, '#b8f4ff', 40, 140, 0.8, 0); cam.shake = Math.max(cam.shake, 4); break; }
    case 'swg': if (f[1] === myId) { SFX.play('ui'); const g = S.GUNS[f[2]]; banner = { text: `${g.icon}  ${g.name}${f[3] > 1 ? ' Mk ' + S.roman(f[3]) : ''}`, sub: 'weapon switched', t: 1.2, color: '#ff8fc8' }; } break;
    case 'gold': if (f[4] === myId) SFX.play('gold'); break;
    case 'nogold': if (f[1] === myId) SFX.play('nogold'); break;
    case 'heal': if (f[1] === myId) SFX.play('heal'); break;
    case 'shield': SFX.play('clink', f[1], f[2], 0.7); break;
    case 'mend': SFX.play('mend', f[1], f[2], 0.6); break;
    case 'summon': SFX.play(f[3] ? 'slam' : 'summon', f[1], f[2], f[3] ? 1 : 0.5); break;
    case 'gate': SFX.play(['', 'gateready', 'gatewake', 'gatedone', 'horn', 'horn'][f[1]]); break;
  }
}
let gateFlash = 0, gateFlashCol = '255,60,30';
// Malgrath, the Hell Knight: 1 steps out of hellfire, 3 vanishes into it, 4 laughs, 5 raises his staff, 6 falls, 7 the duel begins
// Malgrath's throne-room moves: brimstone, chains, the Hellwave and the staff sweep
let kfx = [], ultT = 0;
function drawKnightFx(g, t, dt) {
  if (eclipseT > 0) eclipseT = Math.max(0, eclipseT - dt);
  if (ultT > 0) { ultT -= dt; if (Math.random() < 0.15) cam.shake = Math.max(cam.shake, 2); }
  for (const f of kfx) {
    f.t -= dt; const a = Math.max(0, f.t / f.max);
    if (f.k === 'm') { // a burning rock dropping out of the dark onto its red ring
      const fall = 1 - a, x = f.x + (1 - fall) * 30, y = f.y - 6 - (1 - fall * fall) * 220;
      if (f.t > 0) {
        for (let i = 1; i < 6; i++) { g.fillStyle = `rgba(255,${120 - i * 18},30,${0.5 - i * 0.08})`; g.fillRect(Math.round(x + i * 3), Math.round(y - i * 6), 3, 3); }
        const z = f.big ? 2 : 1, X = Math.round(x), Y = Math.round(y);
        g.fillStyle = '#3a1008'; g.fillRect(X - 3 * z, Y - 3 * z, 7 * z, 7 * z);
        g.fillStyle = '#ff6a1a'; g.fillRect(X - 2 * z, Y - 2 * z, 5 * z, 5 * z);
        g.fillStyle = '#fff2a0'; g.fillRect(X - z, Y - z, 2 * z, 2 * z);
        addLight(x, y, f.big ? 50 : 30, '255,90,30', 0.8);
        if (Math.random() < 0.6) particles.push({ x, y, vx: rnd(-10, 10), vy: rnd(-30, -10), life: 0.4, max: 0.4, c: Math.random() < 0.5 ? '#ff6a1a' : '#ffcf40', s: 1, g: 0 });
      } else if (!f.done) { f.done = 1; for (let i = 0; i < 24; i++) particles.push({ x: f.x, y: f.y - 4, vx: rnd(-90, 90), vy: -rnd(40, 170), life: rnd(0.3, 0.7), max: 0.7, c: i % 3 ? '#ff6a1a' : '#5a2a1a', s: i % 4 ? 1 : 2, g: 1 }); }
    } else if (f.k === 'c') { // a black iron chain, glowing red hot when it has caught someone
      const dx = f.x1 - f.x0, dy = f.y1 - f.y0, len = Math.hypot(dx, dy) || 1, n = Math.floor(len / 4);
      const reach = f.held ? 1 : Math.min(1, (1 - a) * 3);
      for (let i = 0; i < n * reach; i++) {
        const x = Math.round(f.x0 + dx * i / n), y = Math.round(f.y0 + dy * i / n);
        g.fillStyle = i % 2 ? '#2a2026' : (f.held ? '#ff3a1c' : '#6a5a60'); g.fillRect(x - 1, y - 1, i % 2 ? 2 : 3, i % 2 ? 2 : 3);
      }
      if (f.held) { g.strokeStyle = `rgba(255,40,30,${a})`; g.lineWidth = 1; g.strokeRect(f.x1 - 7, f.y1 - 10, 14, 20); }
    } else if (f.k === 'w') { // the Hellwave: a wall of fire rolling along the floor
      f.x += f.d * f.sp * dt;
      if (f.t > 0 && level && !S.pointSolid(level, f.x + f.d * 6, f.y - 6) && S.pointSolid(level, f.x, f.y + 2)) {
        for (let i = 0; i < 5; i++) particles.push({ x: f.x + rnd(-5, 5), y: f.y - rnd(0, 4), vx: -f.d * rnd(10, 40), vy: -rnd(40, 110), life: rnd(0.2, 0.45), max: 0.45, c: i % 3 === 0 ? '#fff2a0' : i % 2 ? '#ff6a1a' : '#ff1a2a', s: i % 3 ? 1 : 2, g: 0 });
        g.fillStyle = 'rgba(255,40,20,0.5)'; g.fillRect(Math.round(f.x) - 6, f.y - 20, 12, 20);
        g.fillStyle = 'rgba(255,200,80,0.8)'; g.fillRect(Math.round(f.x) - 3, f.y - 12, 6, 12);
        addLight(f.x, f.y - 10, 40, '255,60,20', 0.8);
      } else f.t = 0;
    } else if (f.k === 'sl') { // Hellblade: a burning crescent in front of him
      const r = 34 + (1 - a) * 18, cx = f.x + f.d * 10;
      for (let i = 0; i < 3; i++) {
        g.strokeStyle = i === 0 ? `rgba(255,30,30,${a})` : i === 1 ? `rgba(255,140,40,${a})` : `rgba(255,240,180,${a})`; g.lineWidth = 4 - i;
        g.beginPath();
        if (f.d > 0) g.arc(cx, f.y, r - i * 3, -Math.PI * 0.45, Math.PI * 0.45); else g.arc(cx, f.y, r - i * 3, Math.PI * 0.55, Math.PI * 1.45);
        g.stroke();
      }
      g.lineWidth = 1; addLight(cx + f.d * 30, f.y, 60, '255,60,30', a);
    } else if (f.k === 'd') { // Rending Charge: the burning streak he leaves behind
      const lo = Math.min(f.x0, f.x1), w = Math.abs(f.x1 - f.x0);
      g.fillStyle = `rgba(255,30,20,${a * 0.5})`; g.fillRect(lo, f.y - 18, w, 36);
      g.fillStyle = `rgba(255,200,100,${a * 0.8})`; g.fillRect(lo, f.y - 2, w, 4);
      for (let i = 1; i <= 3; i++) { const x = f.x0 + (f.x1 - f.x0) * i / 4; g.fillStyle = `rgba(20,0,4,${a * 0.6})`; g.fillRect(Math.round(x) - 6, f.y - 20, 12, 40); g.fillStyle = `rgba(255,40,30,${a})`; g.fillRect(Math.round(x) - 6, f.y - 20, 12, 2); }
    } else if (f.k === 's') { // the staff's arc around him
      g.strokeStyle = `rgba(255,${80 + 120 * a | 0},40,${a})`; g.lineWidth = 3;
      g.beginPath(); g.arc(f.x, f.y, f.r * (1.1 - a * 0.3), Math.PI * 1.05, Math.PI * 1.95); g.stroke();
      g.beginPath(); g.arc(f.x, f.y, f.r * (1.1 - a * 0.3), Math.PI * 0.05, Math.PI * 0.95); g.stroke(); g.lineWidth = 1;
    }
  }
  kfx = kfx.filter((f) => f.t > 0);
}
function knightFx(f) {
  const [, k, x, y] = f;
  if (k === 1 || k === 3) {
    SFX.play('kport', x, y);
    rings.push({ x, y: y - 22, r: 26, t: 0.5, max: 0.5, c: '#ff3a1c' });
    for (let i = 0; i < 50; i++) particles.push({ x: x + rnd(-10, 10), y: y - rnd(0, 6), vx: rnd(-20, 20), vy: -rnd(60, 220), life: rnd(0.4, 0.9), max: 0.9, c: i % 3 === 0 ? '#ffcf40' : i % 3 === 1 ? '#ff3a1c' : '#1a0204', s: i % 4 ? 1 : 2, g: 0 });
  } else if (k === 4) { SFX.play('klaugh', x, y, 1.4); cam.shake = Math.max(cam.shake, 3); }
  else if (k === 5) { burst(x, y - 44, '#ff6a1a', 18, 70, 0.5, 0); burst(x, y - 44, '#fff2a0', 6, 40, 0.3, 0); }
  else if (k === 6) {
    SFX.play('bossdie', x, y); SFX.play('klaugh', x, y, 0.8); cam.shake = Math.max(cam.shake, 14); gateFlash = 0.7; gateFlashCol = '255,40,20';
    banner = { text: 'MALGRATH FALLS', sub: '...but the pit gives back what it takes', t: 4.5, color: '#ff3a1c' };
    burst(x, y - 22, '#ff3a1c', 80, 200, 1.2, 0); burst(x, y - 22, '#1a0204', 40, 120, 1.5, -30);
  } else if (k === 7) {
    banner = { text: 'MALGRATH, THE HELL KNIGHT', sub: 'The one who has been watching you all along', t: 4.5, color: '#ff3a1c', gate: true };
    SFX.play('klaugh', x, y, 1.6); cam.shake = Math.max(cam.shake, 10); gateFlash = 0.6; gateFlashCol = '120,0,10';
  }
}
// ---------- the splash: the world freezes for everyone and he speaks from the side of the screen ----------
let splash = null;
const SPLASH_HEAD = {
  stalk: ['MALGRATH', 'Knight of the Ninth Gate'], gate: ['MALGRATH', 'Waiting at the Hellgate'], throne: ['MALGRATH', 'Upon the Throne of the Pit'],
  duel: ['MALGRATH, THE HELL KNIGHT', 'The one who has been watching you all along'], dead: ['MALGRATH FALLS', '...but the pit gives back what it takes'],
};
function openSplash(f) {
  const [, text, dur, kx, , kind, left] = f;
  const side = me && kx < me.x + me.w / 2 ? 'l' : 'r'; // he speaks from his side of the screen
  splash = { text, el: 0, kind, side, embers: [], sent: false };
  const E = $('ksplash'); E.className = `${side}${kind === 'dead' ? ' dead' : ''}`;
  const [name, title] = SPLASH_HEAD[kind] || SPLASH_HEAD.stalk;
  $('ksName').textContent = name; $('ksTitle').textContent = title;
  $('ksLine').textContent = ''; $('ksLine').classList.remove('done');
  const b = $('ksGo'); b.disabled = true; b.textContent = 'Continue \u25B6'; $('ksWait').textContent = '';
  $('ksFoot').textContent = kind === 'stalk' ? (left > 0 ? `${left} stage${left > 1 ? 's' : ''} until the duel` : 'the duel is here') : kind === 'gate' ? 'wake the gate to face him' : kind === 'throne' ? 'step into the chamber to face him' : kind === 'duel' ? 'the duel begins' : 'he swears to return';
  SFX.play('kport'); if (kind !== 'stalk') SFX.play('klaugh', undefined, undefined, 1.2);
  if (padIndex !== null) try { const p = navigator.getGamepads()[padIndex]; p && p.vibrationActuator && p.vibrationActuator.playEffect('dual-rumble', { duration: 300, strongMagnitude: 0.6, weakMagnitude: 0.3 }); } catch (e) { /* no rumble */ }
}
// the server decides when the world moves again: once every player has pressed Continue
function splashOn() { return !!splash && (splash.el < 0.4 || !!(lastSnap && lastSnap.sp)); }
function splashGo() {
  const s = splash; if (!s || s.sent || s.el < 1) return;
  s.sent = true; send({ t: 'kc' }); SFX.play('ui');
  $('ksGo').disabled = true;
}
let splashPadA = true;
function tickSplash(dt, t) {
  const s = splash; s.el += dt;
  const n = Math.min(s.text.length, Math.floor(s.el * 38)), ln = $('ksLine');
  if (ln.textContent.length !== n) { ln.textContent = s.text.slice(0, n); if (n % 3 === 0) SFX.play('ui'); }
  if (n >= s.text.length) ln.classList.add('done');
  // Continue: the button, Enter/Space/jump key, or A on the controller (a fresh press, not one held from play)
  const gp = padIndex !== null && navigator.getGamepads ? navigator.getGamepads()[padIndex] : null, a = !!(gp && gp.buttons[0] && gp.buttons[0].pressed);
  if (a && !splashPadA) splashGo(); splashPadA = a;
  const b = $('ksGo');
  if (!s.sent) b.disabled = s.el < 1;
  const wait = (lastSnap && lastSnap.sp) || [];
  const names = wait.filter((id) => id !== myId).map((id) => { const p = lobby && lobby.players && lobby.players.find((q) => q.id === id); return p ? p.name : '?'; });
  b.textContent = s.sent ? 'Ready' : 'Continue \u25B6';
  $('ksWait').textContent = s.sent ? (names.length ? 'Waiting for ' + names.join(', ') + '...' : '') : wait.length > 1 ? `${wait.length} players still to press` : '';
  drawPortrait(s, t);
  if (!splashOn()) closeSplash();
}
$('ksGo').addEventListener('click', () => splashGo());
addEventListener('keydown', (e) => { if (splash && ['Enter', ' ', 'Space'].includes(e.key)) { e.preventDefault(); splashGo(); } }, true);
function closeSplash() {
  if (!splash) return;
  const E = $('ksplash'); E.classList.add('out'); splash = null;
  setTimeout(() => { if (!splash) E.classList.add('hidden'); }, 300);
}
// his portrait: the in-game sprite blown up (crisp pixels), facing the action, with hellfire rising round him
function drawPortrait(s, t) {
  const cv2 = $('ksPortrait'), g = cv2.getContext('2d'), W = cv2.width, H = cv2.height, k = 5;
  g.imageSmoothingEnabled = false; g.clearRect(0, 0, W, H);
  const fr = SPR.get('knight', Math.floor(t / 300) % 2), img = s.side === 'r' ? fr.l : fr.r;
  const dw = fr.width * k, dh = fr.height * k, dx = Math.round((W - dw) / 2), dy = H - dh;
  if (Math.random() < 0.5) s.embers.push({ x: rnd(10, W - 10), y: H, vy: -rnd(30, 90), l: rnd(1, 2.5), c: Math.random() < 0.3 ? '#ffcf40' : '#ff3a1c' });
  for (const e of s.embers) { e.y += e.vy / 60; e.l -= 1 / 60; g.globalAlpha = Math.max(0, Math.min(1, e.l)); g.fillStyle = e.c; g.fillRect(e.x | 0, e.y | 0, 3, 3); }
  s.embers = s.embers.filter((e) => e.l > 0); g.globalAlpha = 1;
  g.drawImage(img, dx, dy, dw, dh);
  // the staff orb throbs
  const ox = s.side === 'r' ? dx + (fr.width - 28) * k : dx + 28 * k, oy = dy + 3.5 * k, pr = 10 + Math.sin(t / 180) * 3;
  const gr = g.createRadialGradient(ox, oy, 0, ox, oy, pr * 2.4); gr.addColorStop(0, 'rgba(255,242,160,0.9)'); gr.addColorStop(0.4, 'rgba(255,106,26,0.5)'); gr.addColorStop(1, 'rgba(255,58,28,0)');
  g.fillStyle = gr; g.fillRect(ox - pr * 3, oy - pr * 3, pr * 6, pr * 6);
}

// while he stalks: drawn in the world, untouchable, wreathed in hellfire
function drawStalker(g, kn, t) {
  const [x, y, face, st, tt] = kn, tf = tt / 100;
  const a = st === 1 ? clamp(1 - tf / 0.9, 0, 1) : st === 3 ? clamp(tf / 0.7, 0, 1) : 1;
  const s = SPR.get('knight', Math.floor(t / 220) % 2);
  const dx = Math.round(x - s.width / 2), dy = Math.round(y - s.height);
  g.save();
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.25 * a;
  const gr = g.createRadialGradient(x, y - 22, 2, x, y - 22, 40);
  gr.addColorStop(0, '#ff3a1c'); gr.addColorStop(1, 'rgba(255,40,20,0)');
  g.fillStyle = gr; g.fillRect(x - 40, y - 62, 80, 80);
  g.restore();
  g.globalAlpha = a; g.drawImage(face < 0 ? s.l : s.r, dx, dy); g.globalAlpha = 1;
  if (Math.random() < 0.7 * a) particles.push({ x: x + rnd(-10, 10), y: y - rnd(0, 3), vx: rnd(-6, 6), vy: -rnd(20, 60), life: 0.5, max: 0.5, c: Math.random() < 0.5 ? '#ff3a1c' : '#ffb020', s: 1, g: 0 });
  if (Math.random() < 0.4 * a) particles.push({ x: x + face * 12 + rnd(-2, 2), y: y - 45, vx: rnd(-5, 5), vy: -rnd(15, 35), life: 0.4, max: 0.4, c: '#fff2a0', s: 1, g: 0 });
}
// Hellgate story beats: banners, screen flash, shake, particle storms.
function gateFx(f) {
  const [, st, x, y] = f;
  const cy = y - 20;
  if (st === 1) {
    banner = { text: 'THE HELLGATE STIRS', sub: 'Every monster is dead. Wake the gate to summon the big bad', t: 4, color: '#ff8a3a' };
    burst(x, cy, '#ff6a2a', 30, 90, 0.9, 0);
  } else if (st === 2) {
    banner = { text: 'THE HELLGATE OPENS', sub: 'Survive 90 seconds and slay the big bad', t: 4.5, color: '#ff3020', gate: true };
    gateFlash = 0.9; gateFlashCol = '255,60,30'; cam.shake = Math.max(cam.shake, 16);
    rings.push({ x, y: cy, r: 120, t: 0.7, max: 0.7, c: '#ff3020' }, { x, y: cy, r: 60, t: 0.45, max: 0.45, c: '#ffcf40' });
    burst(x, cy, '#ff2a1a', 90, 220, 1.2, 60); burst(x, cy, '#ffcf40', 40, 160, 0.9, 0); burst(x, cy, '#1a0204', 30, 120, 1.4, -40);
  } else if (st === 3) {
    banner = level && level.kind !== 'grid' ? { text: 'THE ARENA FALLS SILENT', sub: 'The way down is open', t: 4, color: '#7cff6a' } : { text: 'THE GATE IS QUELLED', sub: 'The way down is open', t: 4, color: '#7cff6a' };
    gateFlash = 0.6; gateFlashCol = '120,255,170'; cam.shake = Math.max(cam.shake, 8);
    rings.push({ x, y: cy, r: 140, t: 0.8, max: 0.8, c: '#7cff6a' });
    burst(x, cy, '#7cff6a', 60, 180, 1, 0); burst(x, cy, '#b0ffd8', 30, 120, 0.8, 0);
  } else if (st === 4) {
    banner = { text: 'THE HORDE BREAKS', sub: 'Finish the big bad!', t: 3.5, color: '#ffcf40' };
  } else if (st === 5) {
    cam.shake = Math.max(cam.shake, 6); gateFlash = Math.max(gateFlash, 0.25); gateFlashCol = '255,40,20';
    rings.push({ x, y: cy, r: 90, t: 0.5, max: 0.5, c: '#ff3020' });
  }
}
function summonFx(f) {
  const [, x, y, big] = f;
  // a sigil cracks open in the floor and the monster climbs out of a column of hellfire
  rings.push({ x, y: y - 2, r: big ? 40 : 12, t: big ? 0.6 : 0.4, max: big ? 0.6 : 0.4, c: big ? '#ff2a1a' : '#c02040' });
  for (let i = 0; i < (big ? 50 : 14); i++) {
    particles.push({ x: x + rnd(-6, 6) * (big ? 3 : 1), y: y - rnd(0, 3), vx: rnd(-8, 8), vy: rnd(-90, -30) * (big ? 1.5 : 1), life: rnd(0.4, 0.9), max: 0.9,
      c: Math.random() < 0.3 ? '#ffcf40' : Math.random() < 0.6 ? '#ff3020' : '#5a0a14', s: Math.random() < 0.3 ? 2 : 1, g: -20 });
  }
  if (big && nearMe(x, y, 300)) cam.shake = Math.max(cam.shake, 12);
}
const PK_COL = { i: '#ffffff', g: '#9fd8ff', e: '#9fe080' };
const pkDef = (type, key) => (type === 'i' ? S.ITEMS[key] : type === 'g' ? S.GUNS[key] : S.EQUIP[key]);
// is my current gun one I picked up (it would be dropped on a swap), not my class's starting gun?
// the looted gun in my second slot (null if I only have my hero's own gun) and its mark
function lootSlot() {
  if (!myInfo || !(myInfo[15] >= 0)) return null;
  const hero = S.CLASSES[S.CLASS_KEYS[myInfo[4]]].gun, cur = S.GUN_KEYS[myInfo[12]];
  return cur !== hero ? { key: cur, mk: myInfo[13] || 1 } : { key: S.GUN_KEYS[myInfo[15]], mk: myInfo[16] || 1 };
}
function nearMe(x, y, r) { return me && Math.hypot(me.x - x, me.y - y) < r; }
function spawnFx(f) {
  sfxFor(f);
  candyFx(f);
  balFx(f);
  pwFx(f);
  switch (f[0]) {
    case 'd': hitFx(f); break;
    case 'echo': { const s = pfx[f[1]]; if (s) s.echoT = 0.22; break; }
    case 'pd':
      floaters.push({ x: f[1], y: f[2], text: String(f[3]), color: '#ff4040', big: false, t: 0.8, vy: -30 });
      if (pfx[f[4]] && itemN(f[4], 'plating')) pfx[f[4]].plateT = 0.35;
      if (f[4] === myId) { hurtFlash = 0.35; cam.shake = Math.max(cam.shake, 3); }
      break;
    case 'kill':
      burst(f[1], f[2], isBoss(f[3]) ? ENEMY_COLORS[f[3]] : S.TIERS[f[4] || 0].color, isBoss(f[3]) ? 80 : 16 + 6 * (f[4] || 0), isBoss(f[3]) ? 160 : 90);
      burst(f[1], f[2], '#3a0a0a', 6, 60);
      if (nearMe(f[1], f[2], 200)) cam.shake = Math.max(cam.shake, isBoss(f[3]) ? 10 : 1.5);
      break;
    case 'pdie': burst(f[1], f[2], S.CLASSES[S.CLASS_KEYS[f[3]]].color, 40, 120, 1); break;
    case 'boom': {
      const cols = [['#ffb627', '#ff5a1f'], ['#efe2c6', '#a09080'], ['#ffe680', '#ffb627'], ['#ff3050', '#8a1a3a']][f[4]] || ['#fff', '#f80'];
      rings.push({ x: f[1], y: f[2], r: f[3], t: 0.3, max: 0.3, c: cols[0] });
      burst(f[1], f[2], cols[0], 14, f[3] * 3, 0.5, 100); burst(f[1], f[2], cols[1], 10, f[3] * 2, 0.7, 50);
      if (f[4] === 1) { // Skull Shrapnel: bone chips that bounce, and a skull of smoke
        for (let i = 0; i < 10; i++) { const a = Math.random() * Math.PI * 2, v = rnd(60, 150); particles.push({ x: f[1], y: f[2], vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: rnd(0.6, 1.1), max: 1.1, c: i % 3 ? '#efe2c6' : '#c8b896', s: 2, g: 420 }); }
        icons.push({ x: f[1], y: f[2] - 4, t: 0.9, max: 0.9, kind: 'skull', vy: -22 });
      }
      if (nearMe(f[1], f[2], 220)) cam.shake = Math.max(cam.shake, 4);
      break;
    }
    case 'raise': case 'unraise': case 'bite': case 'pmsg': deadFx(f); break;
    case 'punch': { // Boxing Glove: a white impact star and a puff blown along the shove
      const [, x, y, dir] = f;
      burst(x, y, '#ffffff', 5, 70, 0.2, 0);
      for (let i = 0; i < 5; i++) particles.push({ x, y: y + rnd(-3, 3), vx: dir * rnd(60, 130), vy: rnd(-20, 10), life: rnd(0.2, 0.35), max: 0.35, c: i % 2 ? '#ff4040' : '#f0e8e0', s: 1, g: 0 });
      SFX.play('punch', x, y);
      break;
    }
    case 'stomp': { // Iron Boots shockwave: twin ground rings, dust sprays and a slam
      const [, x, y, r] = f;
      rings.push({ x, y: y - 2, r, t: 0.35, max: 0.35, c: '#ffb627', flat: 0.3 }, { x, y: y - 2, r: r * 0.6, t: 0.25, max: 0.25, c: '#fff4d0', flat: 0.3 }, { x, y: y - 6, r: r * 0.5, t: 0.3, max: 0.3, c: '#ff7b1f' });
      for (let i = 0; i < 26; i++) { const sd = i % 2 ? 1 : -1; particles.push({ x: x + sd * rnd(0, 6), y: y - 1, vx: sd * rnd(r * 1.2, r * 3.2), vy: rnd(-70, -10), life: rnd(0.35, 0.7), max: 0.7, c: i % 4 === 0 ? '#ff7b1f' : i % 3 ? '#9a8a7c' : '#d8c8b0', s: Math.random() < 0.35 ? 2 : 1, g: 220 }); }
      burst(x, y - 3, '#ffe680', 10, 90, 0.3, 0);
      SFX.play('slam', x, y);
      if (nearMe(x, y, 220)) cam.shake = Math.max(cam.shake, 5);
      break;
    }
    case 'ring': rings.push({ x: f[1], y: f[2], r: f[3], t: 0.35, max: 0.35, c: ['#ffcf40', '#7cff6a', '#d080ff', '#ff3050'][f[4]] || '#fff' }); if (f[4] === 0 && nearMe(f[1], f[2], 200)) cam.shake = Math.max(cam.shake, 5); break;
    case 'slash': slashes.push({ x: f[1], y: f[2], a: f[3] / 100, t: 0.12, mk: f[4] || 1 }); break;
    case 'line': lines.push({ x0: f[1], y0: f[2], x1: f[3], y1: f[4], style: f[5], t: 0.14, mk: f[6] || 1 }); break;
    case 'mkh': mkImpact(f[1], f[2], f[3]); break;
    case 'kn': knightFx(f); break;
    case 'km': kfx.push({ k: 'm', x: f[1], y: f[2], t: f[3] / 100, max: f[3] / 100, big: !!f[4] }); break; // brimstone falling from the vault
    case 'ksl': kfx.push({ k: 'sl', x: f[1], y: f[2], d: f[3], t: 0.22, max: 0.22 }); SFX.play('swish', f[1], f[2]); SFX.play('clang', f[1], f[2], 0.5); cam.shake = Math.max(cam.shake, 3); break;
    case 'kds': kfx.push({ k: 'd', x0: f[1], y: f[2], x1: f[3], t: 0.45, max: 0.45 }); SFX.play('whoosh', f[3], f[2]); cam.shake = Math.max(cam.shake, 4);
      for (let i = 0; i < 40; i++) { const x = f[1] + (f[3] - f[1]) * Math.random(); particles.push({ x, y: f[2] + rnd(-14, 18), vx: rnd(-20, 20), vy: -rnd(20, 90), life: rnd(0.3, 0.6), max: 0.6, c: i % 3 ? '#ff3a1c' : '#ffcf40', s: 1, g: 0 }); }
      break;
    case 'kcb': rings.push({ x: f[1], y: f[2], r: 30, t: 0.35, max: 0.35, c: '#ff1a2a' }); SFX.play('clang', f[1], f[2], 0.7); break;
    case 'kult': ultT = f[1]; SFX.play('horn'); SFX.play('klaugh'); cam.shake = Math.max(cam.shake, 10); banner = { text: 'RAIN OF THE NINTH CIRCLE', sub: 'the whole pit burns - keep moving, stay off the red rings', t: 3, color: '#ff1a2a' }; break;
    case 'kch': kfx.push({ k: 'c', x0: f[1], y0: f[2], x1: f[3], y1: f[4], t: f[5] ? 1.1 : 0.35, max: f[5] ? 1.1 : 0.35, held: !!f[5] }); SFX.play(f[5] ? 'grab' : 'clang', f[3], f[4], 0.8); break;
    case 'kw': kfx.push({ k: 'w', x: f[1], y: f[2], d: f[3], sp: f[4], t: 4, max: 4 }); SFX.play('kpillar', f[1], f[2]); cam.shake = Math.max(cam.shake, 5); break;
    case 'ksw': kfx.push({ k: 's', x: f[1], y: f[2], r: f[3], t: 0.3, max: 0.3 }); SFX.play('whoosh', f[1], f[2]); cam.shake = Math.max(cam.shake, 3); break;
    case 'ke': eclipseT = f[1]; if (f[1]) { SFX.play('hush'); banner = { text: 'ECLIPSE', sub: 'the braziers gutter - he hunts in the dark', t: 2.2, color: '#a0102a' }; } break;
    case 'kph': SFX.play('gatewake'); cam.shake = Math.max(cam.shake, 8); banner = { text: ['', 'I', 'II', 'III'][f[1]] + '  ·  ' + f[2].toUpperCase(), sub: f[1] === 1 ? 'Malgrath, the Hell Knight' : f[1] === 2 ? 'brimstone falls · chains bind · his guard answers' : 'enraged · the floor burns · the light dies', t: 3, color: '#ff1a2a' }; break;
    case 'ks': openSplash(f); break;
    case 'kt': bubbles = bubbles.filter((b) => b.follow !== f[4] || !f[4]).slice(-1); bubbles.push({ text: f[3], x: f[1], y: f[2], follow: f[4], t: 3 + f[3].length * 0.05 }); break;
    case 'kp': { const [, x, y] = f; SFX.play('kpillar', x, y); cam.shake = Math.max(cam.shake, 4);
      rings.push({ x, y: y - 2, r: 16, t: 0.35, max: 0.35, c: '#ff6a1a' });
      for (let i = 0; i < 40; i++) particles.push({ x: x + rnd(-6, 6), y: y - rnd(0, 10), vx: rnd(-14, 14), vy: -rnd(140, 320), life: rnd(0.35, 0.7), max: 0.7, c: i % 4 === 0 ? '#fff2a0' : i % 2 ? '#ff6a1a' : '#ff2a10', s: i % 5 ? 1 : 2, g: 0 });
      break; }
    case 'saved': savedAt = performance.now(); savedSt = f[1]; break;
    case 'spark': burst(f[1], f[2], f[3] >= 4 && f[3] <= 6 ? '#d060ff' : '#ffe680', 3, 50, 0.25, 0); break;
    case 'burn': particles.push({ x: f[1], y: f[2], vx: rnd(-5, 5), vy: rnd(-30, -15), life: 0.4, max: 0.4, c: Math.random() < 0.5 ? '#ff7b1f' : '#ffd23f', s: 1, g: 0 }); break;
    case 'msg': addFeed(f[1], '#ffcf40'); break;
    case 'gate': gateFx(f); break;
    case 'summon': summonFx(f); break;
    case 'pick': {
      const [, pid, type, key] = f;
      const def = type === 'i' ? S.ITEMS[key] : type === 'g' ? S.GUNS[key] : S.EQUIP[key];
      const kind = type === 'i' ? 'item' : type === 'g' ? 'gun' : 'equipment';
      if (pid === myId) banner = { text: `${def.icon}  ${def.name}`, sub: def.desc || '', t: 3, color: type === 'i' ? '#ffffff' : type === 'g' ? '#9fd8ff' : '#9fe080' };
      const pc = playerCenter(pid);
      if (pc) { // a beam of light where it was picked up
        const col = type === 'i' ? '255,240,200' : type === 'g' ? '140,210,255' : '150,255,140';
        beams.push({ x: pc[0], y: pc[1] + 8, t: type === 'i' ? 0.7 : 1, max: type === 'i' ? 0.7 : 1, col, w: type === 'i' ? 10 : 16 });
        burst(pc[0], pc[1], `rgb(${col})`, 16, 70, 0.7, -30);
      }
      else addFeed(`${names[pid] || '?'} found ${def.name}`, '#c9b0a0');
      break;
    }
    case 'poof': burst(f[1], f[2], '#c9b0a0', 12, 60, 0.6, 40); break;
    case 'hzc': hzFx(f); break;
    case 'hzsil': case 'hzb': case 'quake': hzFx2(f); break;
    case 'secret': hzFx(f); achSecret(f); break;
    case 'syn': { // two pieces of loot click together
      const y = S.SYNERGIES[f[2]], pc = playerCenter(f[1]);
      if (f[1] === myId) achBump('syn', 1);
      if (f[1] === myId) banner = { text: `✦ SYNERGY! ✦  ${y.name}`, sub: y.desc, t: 4.5, color: '#ffd860' };
      else addFeed(`${names[f[1]] || '?'}: SYNERGY! ${y.name}`, '#ffd860');
      if (pc) { rings.push({ x: pc[0], y: pc[1], r: 40, t: 0.7, max: 0.7, c: '#ffd860' }, { x: pc[0], y: pc[1], r: 24, t: 0.5, max: 0.5, c: '#ffffff' }); burst(pc[0], pc[1], '#ffd860', 40, 140, 1, -20); beams.push({ x: pc[0], y: pc[1] + 8, t: 1.2, max: 1.2, col: '255,216,96', w: 20 }); }
      break; }
    case 'orb': orbs.push({ x: f[1], y: f[2], pid: f[3], t: 0, vx: rnd(-40, 40), vy: -80 }); break;
    case 'lust': lustOf[f[1]] = f[2]; break;
    case 'chest': {
      const c = level && level.chests.find((c) => c.id === f[1]);
      if (c) burst(c.x, c.y - 6, ['#ffe680', '#9fd8ff', '#9fe080', '#ff80c0', '#c080ff'][c.kind], 20, 90, 0.8, 150);
      break;
    }
    case 'gold':
      if (f[4] === myId) floaters.push({ x: f[1], y: f[2] - 6, text: `+${f[3]}g`, color: '#ffcf40', big: false, t: 0.9, vy: -22 });
      { // coins burst out of the kill and fly into whoever earned them; Gold Tooth adds more
        const n = Math.min(8, 2 + Math.floor(f[3] / 8)) + 3 * itemN(f[4], 'tooth');
        for (let i = 0; i < n; i++) seekers.push({ x: f[1], y: f[2], vx: rnd(-70, 70), vy: rnd(-150, -60), t: 0, pid: f[4], kind: 0, delay: rnd(0.2, 0.4) });
      }
      break;
    case 'nogold': if (f[1] === myId) toast('Not enough gold'); break;
    case 'heal': { // Infernal Medkit: a burst of green crosses and a ring of light rising up your body
      const pc = playerCenter(f[1]);
      if (pc) {
        for (let i = 0; i < 14; i++) particles.push({ x: pc[0] + rnd(-8, 8), y: pc[1] + rnd(-6, 8), vx: rnd(-20, 20), vy: rnd(-55, -25), life: rnd(0.6, 1), max: 1, c: i % 3 ? '#7cff6a' : '#e0ffe0', s: 1, g: 0, kind: 1 });
        beams.push({ x: pc[0], y: pc[1] + 8, t: 0.6, max: 0.6, col: '120,255,140', w: 8, ring: true });
      }
      break;
    }
    case 'shield': burst(f[1], f[2], '#ffe680', 4, 70, 0.25, 0); break;
    case 'mend': for (let i = 0; i < 6; i++) particles.push({ x: f[1] + rnd(-5, 5), y: f[2] + rnd(-4, 4), vx: 0, vy: -25, life: 0.6, max: 0.6, c: i % 2 ? '#7cff6a' : '#d0ffc0', s: 1, g: 0 }); break;
  }
}

function itemN(pid, key) { return (inv[pid] && inv[pid][key]) || 0; }
// world-space centre of a living player (me: predicted position; others: interpolated)
function playerCenter(pid) {
  if (pid === myId) return me && !isDead() ? [me.x + me.w / 2, me.y + me.h / 2] : null;
  if (lastInterp) for (const p of lastInterp.players) if (p[0] === pid && p[7] < 0) { const c = S.CLASSES[S.CLASS_KEYS[p[4]]]; return [p[1] + c.w / 2, p[2] + c.h / 2]; }
  return null;
}
// a monster got hit: damage number + item flavour (crit spark, Lucky Eye, Leech Fang blood, Devil's Horn, wire snags, boss impact)
function hitFx(f) {
  const [, x, y, dmg, crit, owner, src, boss] = f;
  const mine = owner === myId;
  if (src === 1) { // barbed wire: small grey numbers and torn specks
    floaters.push({ x: x + rnd(-4, 4), y, text: String(dmg), color: '#b8b8c4', big: false, small: true, t: 0.5, vy: -26 });
    for (let i = 0; i < 2; i++) particles.push({ x: x + rnd(-3, 3), y: y + rnd(2, 8), vx: rnd(-40, 40), vy: rnd(-50, -10), life: 0.3, max: 0.3, c: i ? '#8a1a1a' : '#d0d0d8', s: 1, g: 300 });
    return;
  }
  const horn = mine ? itemN(owner, 'horn') : 0;
  floaters.push({ x: x + rnd(-3, 3), y, text: crit ? dmg + '!' : String(dmg), color: crit ? '#ffd23f' : horn ? (horn >= 3 ? '#ff7a5a' : '#ffb0a0') : '#ffffff',
    big: !!crit, size: crit ? 20 : 13 + Math.min(4, horn), t: crit ? 1 : 0.8, vy: crit ? -40 : -30 });
  if (crit) {
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; particles.push({ x, y: y + 4, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, life: 0.18, max: 0.18, c: '#ffffff', s: 1, g: 0 }); }
    if (pfx[owner] && itemN(owner, 'eye')) pfx[owner].eyeT = 0.6;
    if (boss && mine) { cam.shake = Math.max(cam.shake, 3.5); rings.push({ x, y: y + 6, r: 22, t: 0.2, max: 0.2, c: '#ffffff' }); }
  }
  const fang = itemN(owner, 'fang');
  if (fang && Math.random() < 0.7) for (let i = 0; i < Math.min(4, 1 + fang); i++)
    seekers.push({ x: x + rnd(-3, 3), y: y + rnd(2, 8), vx: rnd(-50, 50), vy: rnd(-80, -20), t: 0, pid: owner, kind: 1, delay: rnd(0.08, 0.2) });
}

// ---------------- map pre-render ----------------
// deterministic 0..1 noise from two ints (32-bit integer maths, so the full range comes out evenly)
function hash(x, y) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function buildMap() {
  const { W, H, tiles, theme } = level;
  mapCv = document.createElement('canvas'); mapCv.width = W * TILE; mapCv.height = H * TILE;
  const g = mapCv.getContext('2d');
  const t = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 1 : tiles[y * W + x];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = t(x, y), px = x * TILE, py = y * TILE;
    if (v === 1) {
      const deep = t(x, y - 1) === 1 && t(x, y + 1) === 1 && t(x - 1, y) === 1 && t(x + 1, y) === 1;
      g.fillStyle = deep ? theme.wall2 : theme.wall; g.fillRect(px, py, TILE, TILE);
      // bricks
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(px, py + 7, TILE, 1); g.fillRect(px, py + 15, TILE, 1);
      g.fillRect(px + (y % 2 ? 4 : 11), py, 1, 7); g.fillRect(px + (y % 2 ? 12 : 3), py + 8, 1, 7);
      for (let i = 0; i < 4; i++) { const r = hash(x * 7 + i, y * 13 + i); g.fillStyle = r < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.2)'; g.fillRect(px + Math.floor(r * 15), py + Math.floor(hash(x + i, y) * 15), 1, 1); }
      if (t(x, y - 1) !== 1) {
        g.fillStyle = theme.top; g.fillRect(px, py, TILE, 2);
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(px, py + 2, TILE, 1);
        for (let i = 0; i < 3; i++) { const r = hash(x * 3 + i, y * 5); if (r < 0.6) { g.fillStyle = theme.top; g.fillRect(px + Math.floor(r * 26) % 16, py - 1 - (r < 0.2 ? 1 : 0), 1, r < 0.2 ? 2 : 1); } }
      }
      if (t(x, y + 1) !== 1) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(px, py + TILE - 2, TILE, 2); }
      if (t(x - 1, y) !== 1) { g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(px, py, 1, TILE); }
      if (t(x + 1, y) !== 1) { g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(px + TILE - 1, py, 1, TILE); }
    } else if (v === 3 || v === 4) {
      g.fillStyle = theme.plat; g.fillRect(px, py, TILE, 4);
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(px, py, TILE, 1);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(px, py + 4, TILE, 1); g.fillRect(px + (x % 2 ? 3 : 10), py + 1, 1, 3);
      if (v === 4) drawRope(g, px, py + 4, TILE - 4, theme);
    } else if (v === 2) {
      drawRope(g, px, py, TILE, theme);
    }
  }
}
function drawRope(g, px, py, h, theme) {
  g.fillStyle = theme.rope; g.fillRect(px + 7, py, 2, h);
  g.fillStyle = 'rgba(0,0,0,0.35)'; for (let i = 2; i < h; i += 5) g.fillRect(px + 7, py + i, 2, 1);
  g.fillStyle = 'rgba(255,255,255,0.25)'; for (let i = 0; i < h; i += 5) g.fillRect(px + 7, py + i, 1, 1);
}
function buildBg() {
  const th = level.theme;
  bgCv = document.createElement('canvas'); bgCv.width = 640; bgCv.height = 400;
  const g = bgCv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 400);
  grad.addColorStop(0, th.bg); grad.addColorStop(1, th.bg2);
  g.fillStyle = grad; g.fillRect(0, 0, 640, 400);
  // distant spires / pillars, pixel silhouettes
  for (let layer = 0; layer < 2; layer++) {
    g.fillStyle = layer === 0 ? th.far : th.bg2;
    g.globalAlpha = layer === 0 ? 0.9 : 0.7;
    for (let i = 0; i < 14; i++) {
      const x = Math.floor(hash(i, layer) * 640), w = 8 + Math.floor(hash(i, layer + 9) * 26), h = 80 + Math.floor(hash(i + 3, layer) * 220);
      g.fillRect(x, 400 - h, w, h);
      for (let k = 0; k < w; k += 4) g.fillRect(x + k, 400 - h - 3, 2, 3);
      g.fillRect(x - 2, 400 - h + 10, w + 4, 3);
      if (x + w > 640) g.fillRect(x - 640, 400 - h, w, h);
    }
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 60; i++) { g.fillStyle = th.glow; g.globalAlpha = 0.15 + hash(i, 99) * 0.3; g.fillRect(Math.floor(hash(i, 7) * 640), Math.floor(hash(i, 8) * 300), 1, 1); }
  g.globalAlpha = 1;
}
function buildMini() {
  const { W, H, tiles, theme } = level;
  miniCv = document.createElement('canvas'); miniCv.width = W; miniCv.height = H;
  const g = miniCv.getContext('2d'), img = g.createImageData(W, H);
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const cs = hex(theme.wall), ct = hex(theme.top), cp = hex(theme.plat), cr = hex(theme.rope);
  for (let i = 0; i < W * H; i++) {
    const v = tiles[i]; let c = null;
    if (v === 1) c = (i >= W && tiles[i - W] !== 1) ? ct : cs;
    else if (v === 3 || v === 4) c = cp; else if (v === 2) c = cr;
    if (c) { img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = 255; }
    else img.data[i * 4 + 3] = 140;
  }
  g.putImageData(img, 0, 0);
}

// ---------------- resize ----------------
function resize() {
  const w = innerWidth, h = innerHeight - (screen === 'game' ? BAR_H : 0);
  const s = Math.max(1, Math.round(Math.min(w / 480, h / 270)));
  const vw = Math.ceil(w / s), vh = Math.ceil(h / s);
  if (s !== scale || vw !== VW || vh !== VH || cv.width !== vw) {
    scale = s; VW = vw; VH = vh;
    cv.width = VW; cv.height = VH;
    cv.style.width = VW * scale + 'px'; cv.style.height = VH * scale + 'px';
    ctx.imageSmoothingEnabled = false;
  }
  const d = devicePixelRatio || 1;
  if (hud.width !== Math.round(innerWidth * d) || hud.height !== Math.round(innerHeight * d)) { dpr = d; hud.width = Math.round(innerWidth * d); hud.height = Math.round(innerHeight * d); }
}

// ---------------- render ----------------
let lastT = performance.now(), acc = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (t - lastT) / 1000); lastT = t;
  resize();
  pollPad();
  SFX.setMusicMode(screen !== 'game' ? 'menu' : lastSnap && lastSnap.gt && lastSnap.gt[0] === 2 ? 'horde' : lastSnap && lastSnap.e.some((e) => isBoss(e[1]) && (e[6] & 8)) ? 'boss' : 'stage');
  if (screen === 'game' && level && me) {
    if (typeof gamePaused === 'function' && gamePaused()) { acc = 0; render(0, t); return; } // solo pause: freeze
    if (splash) { if (splashOn()) { acc = 0; tickSplash(dt, t); render(0, t); return; } closeSplash(); } // Malgrath speaks: everyone freezes
    acc += dt;
    let n = 0;
    while (acc >= S.DT && n++ < 6) { acc -= S.DT; stepLocal(); }
    if (n >= 6) acc = 0;
    // hit-stop: the world freezes for a few frames on big hits (input/prediction keep running)
    if (hitStopCd > 0) hitStopCd -= dt;
    let rdt = dt;
    if (hitStop > 0) { hitStop -= dt; rdt = dt * 0.04; }
    render(rdt, t);
  } else {
    if (splash) closeSplash();
    ctx.fillStyle = '#07030a'; ctx.fillRect(0, 0, cv.width, cv.height);
    hx.setTransform(1, 0, 0, 1, 0, 0); hx.clearRect(0, 0, hud.width, hud.height);
    drawMenuBg(t);
  }
}

function drawMenuBg(t) {
  if (typeof menuScene === 'function') return menuScene(ctx, t); // the title-screen art (menu.js)
  const g = ctx;
  for (let i = 0; i < 80; i++) {
    const x = (hash(i, 1) * VW + Math.sin(t / 1500 + i) * 6) | 0, y = ((hash(i, 2) * VH - t / (40 + hash(i, 3) * 60)) % VH + VH) % VH | 0;
    g.fillStyle = i % 3 ? '#ff5a1f' : '#ffb627'; g.globalAlpha = 0.25 + hash(i, 4) * 0.5; g.fillRect(x, y, 1, 1);
  }
  g.globalAlpha = 1;
}

function interp() {
  const now = performance.now();
  const rt = now - (offset || 0) - 55;
  let A = null, B = null;
  for (let i = snaps.length - 1; i >= 0; i--) if (snaps[i].tm <= rt) { A = snaps[i]; B = snaps[i + 1] || A; break; }
  if (!A) { A = B = snaps[0]; }
  if (!A) return null;
  const k = A === B ? 0 : clamp((rt - A.tm) / (B.tm - A.tm), 0, 1);
  const lerpList = (la, lb, xi, yi) => {
    const map = new Map(); for (const e of la) map.set(e[0], e);
    return lb.map((e) => { const a = map.get(e[0]); if (!a) return e; const c = e.slice(); c[xi] = lerp(a[xi], e[xi], k); c[yi] = lerp(a[yi], e[yi], k); return c; });
  };
  return {
    A, B, rt,
    players: lerpList(A.p, B.p, 1, 2),
    enemies: lerpList(A.e, B.e, 2, 3),
    allies: lerpList(A.a, B.a, 1, 2),
    bulletDt: clamp((rt - A.tm) / 1000, 0, 0.1),
  };
}

function render(dt, t) {
  const g = ctx, th = level.theme;
  const I = hitStop > 0 && lastInterp ? lastInterp : interp();
  lastInterp = I;
  candyBegin(dt);
  const L = lastSnap;
  const dead = isDead();

  // camera
  let fx = me.x + me.w / 2, fy = me.y + me.h / 2;
  let spect = null;
  if (dead && I) {
    spect = I.players.find((p) => p[0] !== myId && p[7] < 0);
    if (spect) { const c = S.CLASSES[S.CLASS_KEYS[spect[4]]]; fx = spect[1] + c.w / 2; fy = spect[2] + c.h / 2; }
  }
  const mw = level.W * TILE, mh = level.H * TILE;
  let tx = fx - VW / 2, ty = fy - VH / 2;
  tx = mw <= VW ? (mw - VW) / 2 : clamp(tx, 0, mw - VW);
  ty = mh <= VH ? (mh - VH) / 2 : clamp(ty, 0, mh - VH);
  const k = Math.min(1, dt * 12);
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
  if (Math.abs(tx - cam.x) > 300 || Math.abs(ty - cam.y) > 300) { cam.x = tx; cam.y = ty; }
  cam.shake = Math.max(0, cam.shake - dt * 25);
  SFX.setListener(fx, fy);
  const sx = Math.round(cam.x + (Math.random() - 0.5) * cam.shake), sy = Math.round(cam.y + (Math.random() - 0.5) * cam.shake);

  // background: three themed parallax layers + weather (candy.js)
  drawParallax(g, sx, sy, t, dt);

  // tiles
  const sw = Math.min(VW, mapCv.width - Math.max(0, sx)), sh = Math.min(VH, mapCv.height - Math.max(0, sy));
  g.drawImage(mapCv, Math.max(0, sx), Math.max(0, sy), sw, sh, Math.max(0, -sx), Math.max(0, -sy), sw, sh);

  g.save(); g.translate(-sx, -sy);
  const onScreen = (x, y, m = 40) => x > sx - m && x < sx + VW + m && y > sy - m && y < sy + VH + m;
  const movers = decorInteract(I, sx, sy);
  drawDecorBack(g, sx, sy, t, dt);

  // the Hellgate (becomes the exit portal)
  const gst = (L && L.gt) || [L && L.ex ? 3 : 0, 0, 90];
  drawGate(g, t, gst, dt);
  gateCandy(g, t, gst[0], dt);
  if (level.bars.length) drawBars(g, t, dt, L);
  drawHazards(g, t, dt, sx, sy);
  drawTablet(g, t);
  pwWorld(g, t, dt, I, onScreen);
  hzIceFx();
  if (stuck.length) drawStuck(g, dt);
  if (warns.length) drawWarns(g, t, dt);
  if (kfx.length) drawKnightFx(g, t, dt);
  if (orbs.length) drawOrbs(g, t, dt);
  if (L && L.wd) drawDomes(g, t, L.wd);

  // chests
  for (const c of level.chests) {
    if (!onScreen(c.x, c.y, c.kind === 3 ? 400 : 40) || hzSealed(c)) continue;
    chestFx(g, c, t, opened.has(c.id));
    const s = SPR.get('chest' + c.kind, opened.has(c.id) ? 1 : 0);
    const bob = !opened.has(c.id) && c.kind === 3 ? Math.round(Math.sin(t / 300)) : 0;
    g.drawImage(s.r, Math.round(c.x - s.width / 2), Math.round(c.y - s.height) + bob);
    if (!opened.has(c.id) && Math.floor(t / 400 + c.id) % 5 === 0) { g.fillStyle = '#fff'; g.fillRect(Math.round(c.x - 5 + (t / 80 % 10)), Math.round(c.y - 8), 1, 1); }
  }

  drawDecals(g, dt);
  drawCorpses(g, t, onScreen);
  drawBeams(g, dt);

  if (I) {
    // allies (decoys: a flickering double trailing afterimages; shimmers away when it expires)
    const liveAllies = new Set();
    for (const a of I.allies) {
      if (a[3] === -2) { if (onScreen(a[1], a[2], 60)) drawUndead(g, a, t); continue; }
      if (a[3] < 0) {
        const s = SPR.get('turret', Math.floor(t / 250) % 2);
        g.drawImage(a[4] < 0 ? s.l : s.r, Math.round(a[1]), Math.round(a[2]));
        continue;
      }
      const cls = S.CLASS_KEYS[a[3]];
      liveAllies.add(a[0]);
      let h = allyHist.get(a[0]);
      if (!h) { h = { cls, pos: [] }; allyHist.set(a[0], h); }
      h.pos.unshift([a[1], a[2]]); if (h.pos.length > 9) h.pos.pop();
      for (const [i, al] of [[4, 0.15], [8, 0.07]]) if (h.pos[i]) { g.globalAlpha = al; drawBody(g, cls, h.pos[i][0], h.pos[i][1], a[4], 0, false, false, 0); }
      g.globalAlpha = 0.45 + 0.25 * Math.sin(t / 60) * Math.sin(t / 23);
      drawBody(g, cls, a[1] + (Math.random() < 0.1 ? rnd(-2, 2) : 0), a[2], a[4], Math.floor(t / 130) % 2, false, false, 0);
      g.globalAlpha = 1;
    }
    for (const [id, h] of allyHist) if (!liveAllies.has(id)) {
      const c = S.CLASSES[h.cls], p0 = h.pos[0];
      if (p0) { burst(p0[0] + c.w / 2, p0[1] + c.h / 2, '#7ff8ff', 20, 70, 0.6, -20); burst(p0[0] + c.w / 2, p0[1] + c.h / 2, '#ffffff', 8, 40, 0.4, 0); }
      allyHist.delete(id);
    }
    // enemies
    for (const e of I.enemies) {
      frogCheck(e);
      const type = S.ENEMY_KEYS[e[1]], def = S.ENEMIES[type];
      if (!onScreen(e[2], e[3], 60)) continue;
      drawEnemy(g, type, def, e, t);
    }
    if (lastSnap && lastSnap.kn) drawStalker(g, lastSnap.kn, t);
    // other players
    for (const p of I.players) {
      if (p[0] === myId || p[7] >= 0) continue;
      const cls = S.CLASS_KEYS[p[4]], a = p[3] / 100;
      const s = pfxUpdate(p[0], cls, p[1], p[2], p[9], false, dt);
      emberTrail(p[0], cls, p[1], p[2], p[9] & 16, dt);
      fxBehind(g, p[0], cls, p[1], p[2], p[9], a, p[5], p[6], t, s);
      candyPfx(s, p[0], cls, p[1], p[2], p[9], false, dt);
      bodySq = sqOf(p[0]);
      drawPlayer(g, cls, p[1], p[2], a, p[9], false, t, p[12], spinOf(p[0]), p[17]);
      if (focusOf[p[0]]) drawFocus(g, p[0], p[1], p[2], S.CLASSES[cls].w, t);
      if (lustOf[p[0]]) lustFx(p[0], p[1], p[2], S.CLASSES[cls].w, S.CLASSES[cls].h, dt);
      bodySq = 0;
      fxFront(g, p[0], cls, p[1], p[2], p[9], a, t, s, p[13] || 1);
    }
  }
  // me
  if (!dead) {
    const fl = myFlags() | (myInfo ? myInfo[9] & (32 | 64 | 128) : 0);
    const s = pfxUpdate(myId, me.cls, me.x, me.y, fl, true, dt);
    emberTrail(myId, me.cls, me.x, me.y, Math.abs(me.vx) > 5, dt);
    fxBehind(g, myId, me.cls, me.x, me.y, fl, aim, myInfo ? myInfo[5] : 1, myInfo ? myInfo[6] : 1, t, s);
    candyPfx(s, myId, me.cls, me.x, me.y, fl, true, dt);
    bodySq = sqOf(myId);
    drawPlayer(g, me.cls, me.x, me.y, aim, fl, true, t, myInfo ? myInfo[12] : -1, spinOf(myId), loreSkin());
    if (focusOf[myId]) drawFocus(g, myId, me.x, me.y, me.w, t);
    if (lustOf[myId]) lustFx(myId, me.x, me.y, me.w, me.h, dt);
    bodySq = 0;
    fxFront(g, myId, me.cls, me.x, me.y, fl, aim, t, s, myInfo ? myInfo[13] || 1 : 1);
  }

  drawDecorFront(g, sx, sy, t, movers);

  // bullets
  if (I) {
    const bd = I.bulletDt;
    g.globalCompositeOperation = 'lighter';
    for (const b of I.A.b) {
      const x = b[0] + b[2] * bd, y = b[1] + b[3] * bd + 0.5 * S.GRAV * b[5] * bd * bd;
      if (!onScreen(x, y)) continue;
      if (b[6] > 1) drawMkAura(g, x, y, b[2], b[3], b[6], t);
      drawBullet(g, x, y, b[2], b[3], b[4], t);
    }
    g.globalCompositeOperation = 'source-over';
  }

  // lines (rail / lightning)
  for (const l of lines) {
    l.t -= dt;
    g.strokeStyle = l.style === 1 ? '#9fd8ff' : '#f0fff8'; g.lineWidth = 1;
    g.globalAlpha = clamp(l.t / 0.14, 0, 1);
    g.beginPath(); g.moveTo(l.x0 + 0.5, l.y0 + 0.5);
    if (l.style === 1) {
      const n = 5;
      for (let i = 1; i < n; i++) g.lineTo(lerp(l.x0, l.x1, i / n) + rnd(-3, 3), lerp(l.y0, l.y1, i / n) + rnd(-3, 3));
    }
    g.lineTo(l.x1 + 0.5, l.y1 + 0.5); g.stroke();
    if (l.style === 0) { g.globalAlpha *= 0.4; g.lineWidth = 3; g.stroke(); }
    if (l.mk > 1) { // high marks: a fat coloured beam around the core, thicker each mark
      const a0 = g.globalAlpha; g.globalCompositeOperation = 'lighter';
      g.strokeStyle = mkCol(l.mk, t); g.globalAlpha = clamp(l.t / 0.14, 0, 1) * (0.25 + l.mk * 0.04); g.lineWidth = 1 + l.mk * 0.7; g.stroke();
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = a0;
    }
  }
  g.globalAlpha = 1; lines = lines.filter((l) => l.t > 0);
  // slashes
  for (const s of slashes) {
    s.t -= dt;
    g.strokeStyle = '#f0d0ff'; g.lineWidth = 1; g.globalAlpha = clamp(s.t / 0.12, 0, 1);
    g.beginPath(); g.arc(s.x, s.y, 13, s.a - 1.2, s.a + 1.2); g.stroke();
    g.beginPath(); g.arc(s.x, s.y, 9, s.a - 1, s.a + 1); g.stroke();
    g.beginPath(); g.arc(s.x, s.y, 5, s.a - 0.8, s.a + 0.8); g.stroke();
    if (s.mk > 1) { g.strokeStyle = mkCol(s.mk, t); g.lineWidth = 1 + s.mk * 0.3; g.beginPath(); g.arc(s.x, s.y, 13 + s.mk * 2, s.a - 1.3, s.a + 1.3); g.stroke(); g.lineWidth = 1; }
  }
  g.globalAlpha = 1; slashes = slashes.filter((s) => s.t > 0);
  // rings
  for (const r of rings) {
    r.t -= dt;
    const k2 = 1 - r.t / r.max;
    g.strokeStyle = r.c; g.globalAlpha = clamp(r.t / r.max, 0, 1); g.lineWidth = 2;
    const rr = Math.max(1, r.r * (0.3 + 0.7 * k2));
    g.beginPath(); if (r.flat) g.ellipse(r.x, r.y, rr, rr * r.flat, 0, 0, Math.PI * 2); else g.arc(r.x, r.y, rr, 0, Math.PI * 2); g.stroke();
  }
  g.globalAlpha = 1; rings = rings.filter((r) => r.t > 0);
  // particles
  for (const p of particles) {
    p.life -= dt; p.vy += (p.g ?? 300) * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.g && S.pointSolid(level, p.x, p.y)) { p.vy *= -0.3; p.vx *= 0.6; p.y -= 1; }
    g.globalAlpha = clamp(p.life / p.max * 1.5, 0, 1);
    g.fillStyle = p.c;
    const X = p.x | 0, Y = p.y | 0;
    if (!p.kind) g.fillRect(X, Y, p.s, p.s);
    else if (p.kind === 1) { g.fillRect(X - 1, Y, 3, 1); g.fillRect(X, Y - 1, 1, 3); }                 // plus (medkit)
    else if (p.kind === 2) { g.fillRect(X, Y, 2, 3); if (p.c === '#f0f0f0') { g.fillStyle = '#d02030'; g.fillRect(X, Y + 1, 1, 1); } } // card
    else if (p.kind === 3) { p.vx = Math.sin(p.life * 5 + p.sw) * 18; p.vy = Math.min(p.vy, 22); g.fillRect(X, Y, 2, 1); } // feather
    else if (p.kind === 5) { if (p.life % 0.3 < 0.15) { g.fillRect(X - 1, Y, 3, 1); g.fillRect(X, Y - 1, 1, 3); } else g.fillRect(X, Y, 1, 1); } // sparkle
  }
  g.globalAlpha = 1; particles = particles.filter((p) => p.life > 0);
  if (particles.length > 1500) particles.splice(0, particles.length - 1500);
  drawWater(g, t, dt, sx, sy);
  hzOverlay(g, t, dt, sx, sy);
  drawSeekers(g, dt, t);
  drawIcons(g, dt);
  drawCandyWorld(g, dt, t);
  drawFog(g, sx, sy, t);

  g.restore();
  drawLighting(g, I, sx, sy, t);
  drawScreenFlash(g, dt);

  // red hurt vignette
  if (hurtFlash > 0) {
    hurtFlash -= dt;
    g.fillStyle = `rgba(200,0,0,${clamp(hurtFlash, 0, 0.35)})`;
    g.fillRect(0, 0, VW, 3); g.fillRect(0, VH - 3, VW, 3); g.fillRect(0, 0, 3, VH); g.fillRect(VW - 3, 0, 3, VH);
  }
  // Hellgate: full-screen flash on big beats, and a throbbing red border while the horde is on
  if (gateFlash > 0) { gateFlash -= dt; g.fillStyle = `rgba(${gateFlashCol},${clamp(gateFlash * 0.55, 0, 0.5)})`; g.fillRect(0, 0, VW, VH); }
  if (L && L.gt && L.gt[0] === 2) {
    const a = 0.16 + 0.1 * Math.sin(t / 180) + (L.gt[1] <= 100 ? 0.12 : 0);
    g.fillStyle = `rgba(180,10,10,${a})`;
    g.fillRect(0, 0, VW, 4); g.fillRect(0, VH - 4, VW, 4); g.fillRect(0, 0, 4, VH); g.fillRect(VW - 4, 0, 4, VH);
  }

  drawHud(dt, t, I, sx, sy, spect);
}

// ================= item & equipment visuals =================
// Each player's look is driven by their inventory (inv[pid]) plus flags in the snapshot. All of this is
// client-only eye candy: it costs the server nothing and nothing extra goes over the network.
const SKULL = ['.###.', '#####', '#.#.#', '#####', '.#.#.'];
function pfxState(pid) { return (pfx[pid] ||= { hist: [], vy: 0, eyeT: 0, plateT: 0, echoT: 0, spinT: 0, footD: 0, mossT: 0 }); }
// Track motion, fire one-shot effects (air-jump feathers, landing dust, footprints, steam, shroud smoke, Soul Shuffle cards).
function pfxUpdate(pid, cls, x, y, fl, isMe, dt) {
  const s = pfxState(pid), c = S.CLASSES[cls];
  const cx = x + c.w / 2, feet = y + c.h;
  const air = isMe ? !me.onGround && !me.ladder && !me.cling : !!(fl & 512);
  const moving = !!(fl & 16);
  if (s.px === undefined || Math.hypot(x - s.px, y - s.py) > 80) { s.px = x; s.py = y; s.air = air; s.vy = 0; s.cls = cls; s.moving = moving; s.invis = fl & 32; s.hist = []; }
  const vy = isMe ? me.vy : dt > 0 ? (y - s.py) / dt : 0;
  const prevVy = s.vy;
  s.vy = isMe ? vy : s.vy * 0.5 + vy * 0.5;
  // jumped? (sharp upward kick)
  if (s.vy < -110 && prevVy > -50) {
    candyJump(s, cx, feet, s.air && c.move !== 'fly');
    if (itemN(pid, 'wings')) s.flapT = 0.25;
    if (s.air && itemN(pid, 'feather')) for (let i = 0; i < 4 + 2 * Math.min(3, itemN(pid, 'feather')); i++)
      particles.push({ x: cx + rnd(-5, 5), y: feet + rnd(-2, 2), vx: rnd(-25, 25), vy: rnd(-10, 15), life: rnd(0.8, 1.4), max: 1.4, c: i % 3 ? '#b8b0a8' : '#5a5450', s: 1, g: 25, kind: 3, sw: Math.random() * 6 });
  }
  if (s.air && !air && prevVy > 90 && c.move !== 'fly') candyLand(s, cx, feet, prevVy);
  // landed hard
  if (s.air && !air && prevVy > 110 && itemN(pid, 'boots')) {
    for (let i = 0; i < 10; i++) particles.push({ x: cx + rnd(-4, 4), y: feet - 1, vx: (i % 2 ? 1 : -1) * rnd(20, 60), vy: rnd(-25, -5), life: rnd(0.3, 0.6), max: 0.6, c: i % 3 ? '#8a7a70' : '#c06030', s: Math.random() < 0.3 ? 2 : 1, g: 60 });
  }
  // Ash Boots: glowing footprints
  if (!air && moving && itemN(pid, 'boots')) {
    s.footD += Math.abs(x - s.px);
    if (s.footD > 7) { s.footD = 0; s.foot = !s.foot; decals.push({ x: Math.round(cx + (s.foot ? -2 : 1)), y: Math.round(feet) - 1, t: 2.5, max: 2.5 }); }
  }
  // Hellbrew Coffee: puff of steam when you start running, and a motion-blur history
  if (itemN(pid, 'coffee')) {
    if (moving && !s.moving) for (let i = 0; i < 5; i++) particles.push({ x: cx + rnd(-4, 4), y: feet - rnd(2, 8), vx: rnd(-10, 10), vy: rnd(-30, -15), life: 0.6, max: 0.6, c: i % 2 ? '#e8e0d8' : '#a89a90', s: 1, g: 0 });
    if (moving) { s.hist.unshift([x, y]); if (s.hist.length > 7) s.hist.pop(); } else s.hist.length = 0;
  }
  // Shroud wore off: a puff of smoke
  if (s.invis && !(fl & 32)) burst(cx, y + c.h / 2, '#6a6070', 18, 60, 0.7, -20);
  // Soul Shuffle (or any class change): a swirl of cards and a spin
  if (s.cls !== cls) {
    s.spinT = 0.45;
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; particles.push({ x: cx + Math.cos(a) * 4, y: y + c.h / 2 + Math.sin(a) * 4, vx: Math.cos(a + 1.2) * 70, vy: Math.sin(a + 1.2) * 70 - 20, life: rnd(0.5, 0.8), max: 0.8, c: i % 4 ? '#f0f0f0' : '#d02030', s: 2, g: 60, kind: 2 }); }
  }
  // Ember Moss: "+N" ticks for you while healing
  if (isMe && itemN(pid, 'moss') && myInfo && myInfo[5] < myInfo[6]) {
    s.mossT -= dt;
    if (s.mossT <= 0) { s.mossT = 1; floaters.push({ x: cx, y: y - 4, text: '+' + Math.round(0.6 + 1.5 * itemN(pid, 'moss')), color: '#8aff6a', small: true, t: 0.8, vy: -20 }); }
  }
  s.px = x; s.py = y; s.air = air; s.moving = moving; s.cls = cls; s.invis = fl & 32;
  s.eyeT -= dt; s.plateT -= dt; s.echoT -= dt; s.spinT -= dt; if (s.flapT > 0) s.flapT -= dt;
  return s;
}
// Spin angle for Soul Shuffle (drawn by drawPlayer)
function spinOf(pid) { const s = pfx[pid]; return s && s.spinT > 0 ? (1 - s.spinT / 0.45) * Math.PI * 4 : 0; }

// Behind the body: item glow aura, low-health glow, coffee afterimages, bat wings.
function fxBehind(g, pid, cls, x, y, fl, a, hp, maxhp, t, s) {
  const c = S.CLASSES[cls], spr = SPR.get(cls, 0);
  const cx = x + c.w / 2, cy = y + c.h / 2, top = Math.round(y + c.h) - spr.height;
  const items = inv[pid] || {};
  let total = 0; for (const k in items) total += items[k];
  const invis = fl & 32;
  if (invis) return;
  // aura: the more loot you carry, the more you glow (in your class colour)
  if (total >= 5) {
    const al = Math.min(0.3, (total - 4) * 0.018) * (0.8 + 0.2 * Math.sin(t / 300));
    const r = 10 + Math.min(10, total * 0.3);
    const gr = g.createRadialGradient(cx, cy, 1, cx, cy, r);
    gr.addColorStop(0, hexA(c.color, al)); gr.addColorStop(1, hexA(c.color, 0));
    g.fillStyle = gr; g.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  // low health: a throbbing red glow and blood drips
  if (maxhp && hp / maxhp < 0.3) {
    const k = 0.5 + 0.5 * Math.sin(t / 120);
    const gr = g.createRadialGradient(cx, cy, 1, cx, cy, 12);
    gr.addColorStop(0, `rgba(255,20,20,${0.35 * k})`); gr.addColorStop(1, 'rgba(255,20,20,0)');
    g.fillStyle = gr; g.fillRect(cx - 12, cy - 12, 24, 24);
    if (Math.random() < 0.08) particles.push({ x: cx + rnd(-3, 3), y: cy + rnd(0, 3), vx: 0, vy: 10, life: 0.6, max: 0.6, c: '#a01010', s: 1, g: 300 });
  }
  // coffee: fading afterimages while running
  if (s.hist.length > 3) {
    const face = Math.cos(a) >= 0 ? 1 : -1;
    g.globalAlpha = 0.18; drawBody(g, cls, s.hist[3][0], s.hist[3][1], face, 1, false, false, 0);
    if (s.hist.length > 6) { g.globalAlpha = 0.08; drawBody(g, cls, s.hist[6][0], s.hist[6][1], face, 0, false, false, 0); }
    g.globalAlpha = 1;
  }
  // Bat Wings: folded on your back, spread wide while gliding, beat on every jump
  if (items.wings && !(fl & 7)) {
    const face = Math.cos(a) >= 0 ? 1 : -1;
    const glide = fl & 256, up = s.flapT > 0;
    if (glide || up) {
      const flap = up ? -3 : Math.round(Math.sin(t / 110) * 1.5);
      for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
        const wx = Math.round(cx + side * (2 + i)), yt = top + 3 + Math.round(Math.abs(i - 2) * 0.5) + Math.round(flap * i / 8);
        const len = Math.max(1, 6 - Math.floor(i * 0.6) - (i % 3 === 2 ? 1 : 0));
        g.fillStyle = '#3e1828'; g.fillRect(wx, yt, 1, len);
        g.fillStyle = '#8a4a5e'; g.fillRect(wx, yt, 1, 1);
      }
    } else {
      const bx = Math.round(cx - face * (c.w / 2 - 1));
      g.fillStyle = '#3e1828'; g.fillRect(bx - (face > 0 ? 2 : 0), top + 3, 3, 4);
      g.fillStyle = '#8a4a5e'; g.fillRect(bx - (face > 0 ? 2 : 0), top + 3, 3, 1);
    }
  }
}

// In front of the body: horns, electric eggshell, coil sparks, moss motes, barbed wire, Lucky Eye, quiver echo.
function fxFront(g, pid, cls, x, y, fl, a, t, s, mk = 1) {
  const c = S.CLASSES[cls], spr = SPR.get(cls, 0);
  const cx = x + c.w / 2, cy = y + c.h / 2, top = Math.round(y + c.h) - spr.height;
  const items = inv[pid] || {};
  const invis = fl & 32, upright = !(fl & 7);
  if (invis) return;
  // gun mark: the weapon hand glows in the mark's colour; Mk V+ sheds motes, Mk VIII+ wears a spinning
  // rune ring, Mk X a rainbow corona
  if (mk > 1 && upright) {
    const hx2 = cx + Math.cos(a) * 7, hy2 = cy + Math.sin(a) * 5 + 1, col = mkCol(mk, t);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.2 + mk * 0.025 + Math.sin(t / 120) * 0.05; g.fillStyle = col;
    g.beginPath(); g.arc(hx2, hy2, 2 + mk * 0.5, 0, Math.PI * 2); g.fill();
    if (mk >= 8) {
      g.globalAlpha = 0.6; g.strokeStyle = col; g.lineWidth = 1;
      const r = 5 + (mk - 8) * 1.5, sp = t / 300;
      for (let i = 0; i < 6; i++) { const q = sp + i * Math.PI / 3; g.fillStyle = i % 2 ? '#fff' : col; g.fillRect(Math.round(hx2 + Math.cos(q) * r), Math.round(hy2 + Math.sin(q) * r * 0.6), 1, 1); }
    }
    if (mk >= 10) { g.globalAlpha = 0.12; g.fillStyle = `hsl(${(t / 6) % 360},100%,60%)`; g.beginPath(); g.arc(cx, cy, 14 + Math.sin(t / 90) * 1.5, 0, Math.PI * 2); g.fill(); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    if (mk >= 5 && particles.length < 1100 && Math.random() < 0.04 * (mk - 4))
      particles.push({ x: hx2 + rnd(-2, 2), y: hy2 + rnd(-2, 2), vx: rnd(-6, 6), vy: rnd(-22, -8), life: 0.5, max: 0.5, c: mk >= 10 ? `hsl(${(Math.random() * 360) | 0},100%,65%)` : S.MK_COL[mk], s: 1, g: 0 });
  }
  // Devil's Horn: a pair of horns that grow and glow with stacks
  if (items.horn && upright) {
    const n = Math.min(4, items.horn), hx = Math.round(cx);
    for (const side of [-1, 1]) {
      const bx = hx + side * 2 - (side > 0 ? 1 : 0);
      g.fillStyle = '#8a1010'; g.fillRect(bx, top - 1, 1, 1);
      g.fillStyle = '#d02020'; g.fillRect(bx + side * (n > 1 ? 1 : 0), top - 2, 1, 1);
      if (n > 2) { g.fillStyle = '#ff6040'; g.fillRect(bx + side, top - 3, 1, 1); }
    }
    if (n > 2) { g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(255,60,30,${0.15 + 0.1 * Math.sin(t / 150)})`; g.fillRect(hx - 4, top - 4, 8, 3); g.globalCompositeOperation = 'source-over'; }
  }
  // Cinder Plating: a transparent electric eggshell; flares and sparks when you get hit
  if (items.plating) {
    const n = Math.min(5, items.plating), hit = s.plateT > 0;
    const rx = spr.width / 2 + 4, ry = spr.height / 2 + 5, ey = cy - 1;
    g.save();
    g.beginPath(); g.ellipse(cx, ey, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = `rgba(120,200,255,${hit ? 0.25 : 0.04 + 0.015 * n})`; g.fill();
    g.strokeStyle = `rgba(170,230,255,${hit ? 0.9 : 0.18 + 0.05 * n})`; g.lineWidth = 1; g.stroke();
    // a bright band sweeping around the shell
    const a0 = t / 260;
    g.beginPath(); g.ellipse(cx, ey, rx, ry, 0, a0, a0 + 0.9);
    g.strokeStyle = `rgba(220,245,255,${0.35 + 0.1 * n})`; g.stroke();
    // crackles along the surface
    if (hit || Math.random() < 0.08 * n) {
      const b = Math.random() * Math.PI * 2;
      g.beginPath(); g.moveTo(cx + Math.cos(b) * rx, ey + Math.sin(b) * ry);
      for (let k = 1; k <= 3; k++) { const bb = b + k * 0.25; g.lineTo(cx + Math.cos(bb) * (rx - rnd(0, 2)), ey + Math.sin(bb) * (ry - rnd(0, 2))); }
      g.strokeStyle = '#e0f4ff'; g.stroke();
    }
    g.restore();
    if (hit && Math.random() < 0.5) burst(cx + rnd(-rx, rx), ey + rnd(-ry, ry), '#9fd8ff', 2, 60, 0.2, 0);
  }
  // Static Coil: little arcs jumping across your body
  if (items.coil && Math.random() < Math.min(0.45, 0.07 * items.coil)) {
    let px = cx + rnd(-c.w / 2, c.w / 2), py = top + rnd(0, spr.height);
    g.strokeStyle = Math.random() < 0.5 ? '#9fd8ff' : '#ffffff'; g.lineWidth = 1; g.beginPath(); g.moveTo(px, py);
    for (let k = 0; k < 3; k++) { px += rnd(-3, 3); py += rnd(-3, 3); g.lineTo(px, py); }
    g.stroke();
  }
  // Ember Moss: green and orange motes drifting up
  if (items.moss && Math.random() < Math.min(0.5, 0.1 * items.moss))
    particles.push({ x: cx + rnd(-c.w / 2, c.w / 2), y: top + rnd(2, spr.height), vx: rnd(-4, 4), vy: rnd(-22, -10), life: rnd(0.5, 0.9), max: 0.9, c: Math.random() < 0.6 ? '#7cff6a' : '#ff9a3a', s: 1, g: 0 });
  // Barbed Wire: a twisted, barbed coil spinning around you (radius matches the server's damage ring)
  if (items.wire) {
    const n = items.wire, r = S.wireRadius(n), steps = Math.round(r * 2.2), rot = t / (700 - Math.min(300, n * 40));
    for (let i = 0; i < steps; i++) {
      const ang = i / steps * Math.PI * 2 + rot;
      for (const strand of [0, Math.PI]) {
        const rr = r + Math.sin(ang * 9 + strand + t / 200) * 1.2;
        g.fillStyle = (i + (strand ? 1 : 0)) % 3 === 0 ? '#d8d8e0' : '#6a6a74';
        g.fillRect(Math.round(cx + Math.cos(ang) * rr), Math.round(cy + Math.sin(ang) * rr), 1, 1);
      }
      if (i % Math.max(6, Math.round(steps / (8 + 2 * n))) === 0) { // barbs: little x marks
        const bx = Math.round(cx + Math.cos(ang) * r), by = Math.round(cy + Math.sin(ang) * r);
        g.fillStyle = '#c8c8d4'; g.fillRect(bx - 1, by - 1, 1, 1); g.fillRect(bx + 1, by + 1, 1, 1); g.fillRect(bx + 1, by - 1, 1, 1); g.fillRect(bx - 1, by + 1, 1, 1);
      }
    }
  }
  // Lucky Eye: a golden eye blinks open over your head when you crit
  if (s.eyeT > 0 && upright) {
    const ex = Math.round(cx), ey = top - 6, open = s.eyeT > 0.1 && s.eyeT < 0.55;
    g.fillStyle = '#ffcf40';
    if (open) { g.fillRect(ex - 2, ey, 5, 1); g.fillRect(ex - 3, ey + 1, 7, 1); g.fillRect(ex - 2, ey + 2, 5, 1); g.fillStyle = '#2a1000'; g.fillRect(ex, ey + 1, 1, 1); }
    else g.fillRect(ex - 2, ey + 1, 5, 1);
  }
  // Spare Quiver: a ghost of you echoes the extra shot
  if (s.echoT > 0) {
    g.globalAlpha = s.echoT / 0.22 * 0.45;
    drawBody(g, cls, x - Math.cos(a) * 5, y - Math.sin(a) * 3, Math.cos(a) >= 0 ? 1 : -1, 0, true, false, 0);
    g.globalAlpha = 1;
  }
}
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }

// Ash Boots footprints on the ground
function drawDecals(g, dt) {
  for (const d of decals) {
    d.t -= dt;
    const k = d.t / d.max;
    g.fillStyle = k > 0.7 ? `rgba(255,150,60,${k})` : `rgba(120,90,80,${k * 1.2})`;
    g.fillRect(d.x, d.y, 2, 1);
  }
  decals = decals.filter((d) => d.t > 0);
  if (decals.length > 300) decals.splice(0, decals.length - 300);
}
// pickup beams and medkit rings
function drawBeams(g, dt) {
  g.globalCompositeOperation = 'lighter';
  for (const b of beams) {
    b.t -= dt;
    const k = Math.max(0, b.t / b.max);
    if (b.ring) { // a ring of light rising from feet to head
      const ry = b.y - (1 - k) * 22;
      g.strokeStyle = `rgba(${b.col},${k})`; g.lineWidth = 1;
      g.beginPath(); g.ellipse(b.x, ry, b.w, 2.5, 0, 0, Math.PI * 2); g.stroke();
      continue;
    }
    const w = Math.max(1, b.w * k);
    g.fillStyle = `rgba(${b.col},${0.35 * k})`; g.fillRect(b.x - w / 2, b.y - 260, w, 260);
    g.fillStyle = `rgba(${b.col},${0.6 * k})`; g.fillRect(b.x - w / 6, b.y - 260, Math.max(1, w / 3), 260);
  }
  g.globalCompositeOperation = 'source-over';
  beams = beams.filter((b) => b.t > 0);
}
// coins (kind 0) and Leech Fang blood (kind 1) that pop out, then home in on their owner
function drawSeekers(g, dt, t) {
  for (const s of seekers) {
    s.t += dt;
    const tgt = playerCenter(s.pid);
    if (s.t < s.delay || !tgt) { s.vy += 380 * dt; s.vx *= 0.98; if (!tgt && s.t > 1) s.dead = true; }
    else {
      const dx = tgt[0] - s.x, dy = tgt[1] - s.y, d = Math.hypot(dx, dy) || 1, sp = 120 + (s.t - s.delay) * 700;
      s.vx += (dx / d * sp - s.vx) * Math.min(1, dt * 10); s.vy += (dy / d * sp - s.vy) * Math.min(1, dt * 10);
      if (d < 5) { s.dead = true; if (s.kind === 0 && s.pid === myId) SFX.play('coin'); if (s.kind === 0) particles.push({ x: tgt[0], y: tgt[1], vx: 0, vy: -20, life: 0.2, max: 0.2, c: '#fff3b0', s: 1, g: 0 }); }
    }
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.t > 2.5) s.dead = true;
    const X = Math.round(s.x), Y = Math.round(s.y);
    if (s.kind === 0) {
      const spin = Math.floor(t / 70 + s.delay * 50) % 3;
      g.fillStyle = '#b8860b'; g.fillRect(X - (spin ? 1 : 0), Y - 1, spin ? 2 : 1, 2);
      g.fillStyle = '#ffd23f'; g.fillRect(X - (spin === 1 ? 1 : 0), Y - 1, 1, 1);
    } else { g.fillStyle = '#c01020'; g.fillRect(X, Y, 1, 1); }
  }
  seekers = seekers.filter((s) => !s.dead);
  if (seekers.length > 400) seekers.splice(0, seekers.length - 400);
}
// little floating pixel icons (skull of smoke from Skull Shrapnel)
function drawIcons(g, dt) {
  for (const ic of icons) {
    ic.t -= dt; ic.y += ic.vy * dt;
    g.globalAlpha = clamp(ic.t / ic.max, 0, 1) * 0.8;
    g.fillStyle = '#d8d0c0';
    const ox = Math.round(ic.x) - 2, oy = Math.round(ic.y) - 2;
    SKULL.forEach((row, ry) => { for (let rx = 0; rx < 5; rx++) if (row[rx] === '#') g.fillRect(ox + rx, oy + ry, 1, 1); });
  }
  g.globalAlpha = 1; icons = icons.filter((i) => i.t > 0);
}
// Frog Ray: a pop of smoke and a ribbit as each monster turns into a frog
function frogCheck(e) {
  const isFrog = e[6] & 1;
  if (isFrog && !frogSeen.has(e[0])) {
    frogSeen.add(e[0]);
    const def = S.ENEMIES[S.ENEMY_KEYS[e[1]]], x = e[2] + def.w / 2, y = e[3] + def.h / 2;
    burst(x, y, '#9a9aa8', 12, 50, 0.6, -30); burst(x, y, '#7cff6a', 6, 60, 0.4, 0);
    SFX.play('ribbit', x, y, 0.6);
  } else if (!isFrog && frogSeen.has(e[0])) frogSeen.delete(e[0]);
}

// Brimstone Match (the fire item): you leave a trail of embers when you move. More matches, more embers.
function emberTrail(pid, cls, x, y, moving, dt) {
  const n = (inv[pid] && inv[pid].match) || 0;
  if (!n || !moving) return;
  const c = S.CLASSES[cls];
  let k = Math.min(4, 0.25 + 0.35 * n) * dt * 60;
  for (; k > 0; k--) {
    if (k < 1 && Math.random() > k) break;
    const hot = Math.random();
    particles.push({ x: x + rnd(1, c.w - 1), y: y + c.h - rnd(0, 3), vx: rnd(-12, 12), vy: rnd(-35, -10), life: rnd(0.35, 0.8), max: 0.8,
      c: hot < 0.2 ? '#fff3b0' : hot < 0.6 ? '#ffb627' : '#ff5a1f', s: Math.random() < 0.25 ? 2 : 1, g: 40 });
  }
}

// The Hellgate: a horned, skull-crowned arch. gt = [state, tenths left, total]
// 0 sealed (chained, dead runes)  1 ready (chains glow, a crack of fire)  2 horde (blazing vortex, light pillar,
// countdown ring)  3 open (green portal = the exit).
function drawGate(g, t, gt, dt) {
  const st = gt[0], x = Math.round(level.exit.x), y = Math.round(level.exit.y);
  const spr = SPR.get('gate' + st);
  const top = y + 2 - spr.height, left = x - spr.width / 2;
  const ox = x - 12, oy = top + 13, ow = 24, oh = 28, cx = x, cy = oy + oh / 2;
  const pulse = 0.5 + 0.5 * Math.sin(t / 220);
  // ground glow under the dais
  if (st > 0) {
    g.globalCompositeOperation = 'lighter';
    const col = st === 3 ? '60,255,150' : '255,70,30';
    for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(${col},${(st === 2 ? 0.07 : 0.04) * (0.6 + pulse * 0.4)})`; g.fillRect(x - 30 - i * 8, y - 2 - i, 60 + i * 16, 4 + i * 2); }
    g.globalCompositeOperation = 'source-over';
  }
  // pillar of light into the sky while the horde rages
  if (st === 2 || st === 3) {
    g.globalCompositeOperation = 'lighter';
    const col = st === 2 ? '255,50,25' : '70,255,160', a = st === 2 ? 0.1 + 0.05 * pulse : 0.05;
    for (let i = 0; i < 3; i++) { const w = 22 - i * 7; g.fillStyle = `rgba(${col},${a})`; g.fillRect(cx - w / 2, cy - 420, w, 420); }
    g.globalCompositeOperation = 'source-over';
  }
  // the opening
  g.fillStyle = st === 2 ? '#1a0204' : st === 3 ? '#021208' : '#07030a';
  g.fillRect(ox, oy, ow, oh);
  if (st === 1) { // a crack of fire down the middle, flickering
    g.globalCompositeOperation = 'lighter';
    for (let yy = 0; yy < oh; yy++) {
      const wob = Math.round(Math.sin(yy * 0.9 + t / 150) * 1.2);
      g.fillStyle = `rgba(255,${90 + (yy * 5) % 80},30,${0.35 + 0.5 * pulse * Math.random()})`;
      g.fillRect(cx + wob, oy + yy, 1, 1);
    }
    g.globalCompositeOperation = 'source-over';
    if (Math.random() < 0.35) particles.push({ x: x + rnd(-20, 20), y: y - 2, vx: rnd(-4, 4), vy: rnd(-40, -20), life: 0.9, max: 0.9, c: Math.random() < 0.5 ? '#ff6a2a' : '#ffcf40', s: 1, g: 0 });
  } else if (st === 2) { // spinning hell-vortex with a burning eye
    g.globalCompositeOperation = 'lighter';
    const cols = ['#ff2a1a', '#ff8a2a', '#ffd060'];
    for (let i = 0; i < 90; i++) {
      const ring = i % 15, r = 1.5 + ring * 0.75;
      const a = t / (140 + ring * 20) * (ring % 2 ? 1 : -1) + i * 2.4;
      g.fillStyle = cols[ring % 3]; g.globalAlpha = 0.35 + 0.6 * (1 - ring / 15);
      g.fillRect((cx + Math.cos(a) * r) | 0, (cy + Math.sin(a) * r * 1.2) | 0, 1, 1);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(cx - 2, cy - 4, 4, 8); g.fillRect(cx - 3, cy - 2, 6, 4);
    g.fillStyle = pulse > 0.5 ? '#ffcf40' : '#ff3020'; g.fillRect(cx, cy - 3, 1, 6);
    // lightning crawling from the pillars into the eye
    if (Math.random() < 0.18) {
      const side = Math.random() < 0.5 ? -1 : 1;
      let px = cx + side * 12, py = oy + rnd(2, oh - 2);
      g.strokeStyle = Math.random() < 0.5 ? '#ffb0a0' : '#ff5030'; g.lineWidth = 1; g.beginPath(); g.moveTo(px, py);
      for (let k = 0; k < 5; k++) { px += (cx - px) / (5 - k) + rnd(-2, 2); py += (cy - py) / (5 - k) + rnd(-3, 3); g.lineTo(px, py); }
      g.stroke();
    }
    // embers sucked into the gate
    for (let k = 0; k < 2; k++) {
      const a = Math.random() * Math.PI * 2, r = rnd(50, 90), sp = rnd(60, 110);
      particles.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.8, vx: -Math.cos(a) * sp, vy: -Math.sin(a) * sp * 0.8, life: r / sp, max: r / sp, c: Math.random() < 0.3 ? '#ffcf40' : '#ff3020', s: 1, g: 0 });
    }
  } else if (st === 3) { // calm green portal: the way down
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 60; i++) {
      const a = t / 300 + i * 0.6, r = (i % 12) * 0.9;
      g.fillStyle = i % 3 ? '#3cff9a' : '#b0ffd8'; g.globalAlpha = 0.7;
      g.fillRect((cx + Math.cos(a) * r) | 0, (cy + Math.sin(a) * r * 1.2) | 0, 1, 1);
    }
    g.fillStyle = 'rgba(60,255,150,0.16)'; g.fillRect(ox, oy, ow, oh);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    if (Math.random() < 0.4) particles.push({ x: cx + rnd(-10, 10), y: oy + rnd(0, oh), vx: 0, vy: -20, life: 0.7, max: 0.7, c: '#3cff9a', s: 1, g: 0 });
  }
  // chains across the opening until the gate is woken
  if (st <= 1) {
    for (let k = 0; k <= ow; k++) {
      const yy = oy + 2 + Math.round(k * (oh - 6) / ow);
      const lit = st === 1 && (k + Math.floor(t / 90)) % 6 < 2;
      g.fillStyle = st === 1 ? (lit ? '#ffcf40' : '#a04020') : k % 2 ? '#4a4252' : '#6a6074';
      g.fillRect(ox + k, yy, 1, 2); g.fillRect(ox + ow - k, yy, 1, 2);
    }
    g.fillStyle = st === 1 ? '#ff6a2a' : '#2a2030'; g.fillRect(cx - 2, oy + oh / 2 - 2, 4, 5); // padlock
  }
  g.drawImage(spr.r, left, top);
  // rune shimmer on top of the stone while active
  if (st === 2) {
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.25 + 0.25 * pulse;
    g.drawImage(spr.r, left, top);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    // countdown ring: fills as the 90 seconds run out
    const frac = 1 - gt[1] / 10 / gt[2];
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(90,10,10,0.6)'; g.beginPath(); g.arc(cx, cy, 34, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = gt[1] <= 100 && Math.floor(t / 200) % 2 ? '#ffffff' : '#ff6a2a';
    g.beginPath(); g.arc(cx, cy, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); g.stroke();
  }
}

let bodySkin = 0; // set by drawPlayer while it draws a hero in an unlocked skin (legacy.js)
function drawBody(g, cls, x, y, face, frame, white, flipV, rot) {
  const c = S.CLASSES[cls], s = bodySkin ? SPR.skin(cls, frame, bodySkin) : SPR.get(cls, frame);
  const img = white ? (face < 0 ? s.wl : s.w) : (face < 0 ? s.l : s.r);
  const cx = Math.round(x + c.w / 2), by = Math.round(y + c.h);
  if (rot || flipV) {
    g.save(); g.translate(Math.round(x + c.w / 2), Math.round(y + c.h / 2));
    if (rot) g.rotate(rot);
    if (flipV) g.scale(1, -1);
    g.drawImage(img, -Math.round(s.width / 2), -Math.round(s.height / 2));
    g.restore();
  } else if (bodySq) { // squash & stretch around the feet
    const k = bodySq * 0.3;
    g.save(); g.translate(cx, by); g.scale(1 + k, 1 - k); g.drawImage(img, -Math.round(s.width / 2), -s.height); g.restore();
  } else g.drawImage(img, cx - Math.round(s.width / 2), by - s.height);
}

function drawPlayer(g, cls, x, y, a, fl, isMe, t, gunIdx, spin = 0, skin = 0) {
  bodySkin = skin | 0;
  try { drawPlayerBody(g, cls, x, y, a, fl, isMe, t, gunIdx, spin); } finally { bodySkin = 0; }
}
function drawPlayerBody(g, cls, x, y, a, fl, isMe, t, gunIdx, spin) {
  const c = S.CLASSES[cls];
  const face = Math.cos(a) >= 0 ? 1 : -1;
  const moving = fl & 16;
  const frame = cls === 'wisp' ? Math.floor(t / 110) % 2 : moving ? Math.floor(t / 130) % 2 : 0;
  const invis = fl & 32, hit = (fl & 64) && Math.floor(t / 60) % 2 === 0;
  let rot = spin, flipV = false;
  if (fl & 1) rot += Math.PI / 2; else if (fl & 2) rot -= Math.PI / 2; else if (fl & 4) flipV = true;
  if (invis) {
    // Shroud of Nobody: you see a faint shimmering ghost of yourself; teammates see only a thin outline
    if (isMe) {
      g.globalAlpha = 0.2 + 0.06 * Math.sin(t / 70);
      drawBody(g, cls, x + (Math.random() < 0.15 ? (Math.random() < 0.5 ? -1 : 1) : 0), y, face, frame, false, flipV, rot);
    } else {
      g.globalAlpha = 0.14;
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) drawBody(g, cls, x + ox, y + oy, face, frame, true, flipV, rot);
      g.globalAlpha = 0.05; drawBody(g, cls, x, y, face, frame, false, flipV, rot);
    }
    g.globalAlpha = 1;
    return;
  }
  g.globalAlpha = 1;
  drawBody(g, cls, x, y, face, frame, hit, flipV, rot);
  // weapon
  const gun = S.GUN_KEYS[gunIdx];
  if (gun === 'bow') drawBow(g, x + c.w / 2, y + c.h / 2, a, t, fl);
  else if (gun === 'axe') drawHeldAxe(g, x + c.w / 2, y + c.h / 2, a, t);
  else if (gun && gun !== 'claw' && gun !== 'ember' && gun !== 'shuriken' && gun !== 'hex') {
    const cx = x + c.w / 2, cy = y + c.h / 2 + (cls === 'stalker' ? 0 : 1);
    const len = gun === 'rail' || gun === 'rocket' ? 8 : gun === 'smg' ? 5 : 6;
    g.fillStyle = gun === 'rail' ? '#d8e8f0' : gun === 'flamer' ? '#ff7b1f' : gun === 'storm' ? '#9fd8ff' : '#2a2a30';
    for (let i = 2; i < len; i++) g.fillRect(Math.round(cx + Math.cos(a) * i), Math.round(cy + Math.sin(a) * i), 1, 1);
    g.fillStyle = '#888'; g.fillRect(Math.round(cx + Math.cos(a) * len), Math.round(cy + Math.sin(a) * len), 1, 1);
  }
  if (fl & 128) { g.fillStyle = 'rgba(200,120,255,0.5)'; g.fillRect(Math.round(x - 1), Math.round(y - 1), c.w + 2, c.h + 2); }
  g.globalAlpha = 1;
}

function drawEnemy(g, type, def, e, t) {
  const [, , x, y, hp, face, fl] = e;
  const frog = fl & 1, flash = fl & 4;
  if (frog) {
    const s = SPR.get('frog', Math.floor(t / 300) % 2);
    g.drawImage(face < 0 ? s.l : s.r, Math.round(x + def.w / 2 - s.width / 2), Math.round(y + def.h - s.height));
  } else {
    const animated = type === 'bat' ? Math.floor(t / 90) % 2 : Math.floor(t / 160 + e[0]) % 2;
    const s = SPR.get(type, animated);
    const white = flash || ((fl & 16) && Math.floor(t / 70) % 2 === 0);
    const tier = e[7] || 0;
    let img, pad = 0;
    if (white) img = face < 0 ? s.wl : s.w;
    else if (def.boss) img = face < 0 ? s.l : s.r;
    else { const ts = SPR.tier(type, animated, tier); img = face < 0 ? ts.l : ts.r; pad = ts.pad; }
    let oy = 0;
    if (type === 'gazer' || type === 'warden' || type === 'lich') oy = Math.round(Math.sin(t / 300 + e[0]) * (type === 'gazer' ? 1 : 2));
    const dx = Math.round(x + def.w / 2 - s.width / 2), dy = Math.round(y + def.h - s.height) + oy;
    const xf = enemyXform(g, e, def, dx - pad, dy - pad, s.width + pad * 2, s.height + pad * 2);
    if (type === 'wraith') g.globalAlpha = 0.55 + 0.25 * Math.sin(t / 150 + e[0]);
    g.drawImage(img, dx - pad, dy - pad);
    g.globalAlpha = 1;
    if (type === 'shaman' && Math.random() < 0.25) particles.push({ x: dx + 9, y: dy + 1, vx: rnd(-6, 6), vy: -18, life: 0.5, max: 0.5, c: '#7cff6a', s: 1, g: 0 });
    if (type === 'wraith' && Math.random() < 0.2) particles.push({ x: dx + rnd(1, 9), y: dy + 13, vx: rnd(-4, 4), vy: 8, life: 0.5, max: 0.5, c: '#9aa0c0', s: 1, g: 0 });
    if (fl & 2) { // burning: an orange tint and a little flickering flame over the head
      const fx0 = Math.round(x + def.w / 2), fy0 = dy - 4 - pad - ((fl & 64) ? 5 : 0), k = Math.floor(t / 90 + e[0]) % 3;
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.22 + 0.1 * Math.sin(t / 80 + e[0]);
      g.drawImage(img, dx - pad, dy - pad); g.drawImage(img, dx - pad, dy - pad);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#ff5a1f'; g.fillRect(fx0 - 1, fy0, 3, 2);
      g.fillStyle = '#ffb627'; g.fillRect(fx0 - (k === 1 ? 1 : 0), fy0 - 1, 1 + (k === 2 ? 1 : 0), 1);
      g.fillStyle = '#fff3b0'; g.fillRect(fx0, fy0 - 2 + (k === 0 ? 0 : 1), 1, 1);
    }
    if (xf) g.restore();
    if (fl & 64) { // hexed: a spinning green sigil overhead
      const sx = x + def.w / 2, sy = dy - 6 - pad;
      g.fillStyle = '#50e0a0';
      for (let i = 0; i < 4; i++) { const a = t / 200 + i * Math.PI / 2; g.fillRect(Math.round(sx + Math.cos(a) * 3), Math.round(sy + Math.sin(a) * 1.5), 1, 1); }
    }
    if (type === 'colossus' && Math.random() < 0.6) particles.push({ x: dx + rnd(6, 34), y: dy + rnd(0, 10), vx: rnd(-6, 6), vy: -35, life: 0.5, max: 0.5, c: Math.random() < 0.5 ? '#ff7b1f' : '#ffd23f', s: 1, g: 0 });
    if (type === 'lich' && Math.random() < 0.35) particles.push({ x: dx + rnd(8, 22), y: dy + 30, vx: rnd(-5, 5), vy: 12, life: 0.6, max: 0.6, c: '#40fff0', s: 1, g: 0 });
    if (type === 'brood' && Math.random() < 0.08) particles.push({ x: dx + rnd(4, 32), y: dy + 18, vx: 0, vy: 10, life: 0.5, max: 0.5, c: '#7ccf4a', s: 1, g: 200 });
    if (type === 'gazer' && !white) {
      const px = dx + 5 + face * 2, py = dy + 4;
      g.fillStyle = '#d02030'; g.fillRect(px - 1, py, 4, 4);
      g.fillStyle = '#000'; g.fillRect(px + (face > 0 ? 1 : 0), py + 1, 2, 2);
      g.fillStyle = '#8a1a2a';
      for (let i = 0; i < 3; i++) g.fillRect(dx + 3 + i * 3, dy + 12 + (Math.floor(t / 150 + i) % 2), 1, 2);
    }
    if (type === 'bomber' && Math.random() < 0.3) particles.push({ x: dx + 4, y: dy, vx: rnd(-10, 10), vy: -20, life: 0.25, max: 0.25, c: '#ffcc33', s: 1, g: 0 });
    if (type === 'knight' && Math.random() < 0.5) particles.push({ x: dx + (face < 0 ? s.width - 29 : 28) + rnd(-2, 2), y: dy + 2, vx: rnd(-5, 5), vy: -rnd(20, 40), life: 0.4, max: 0.4, c: Math.random() < 0.5 ? '#ff6a1a' : '#fff2a0', s: 1, g: 0 });
    if (type === 'warden' && Math.random() < 0.4) particles.push({ x: dx + rnd(4, 32), y: dy + rnd(0, 6), vx: 0, vy: -25, life: 0.5, max: 0.5, c: '#ffb020', s: 1, g: 0 });
  }
  if (hp < 100 && !def.boss) {
    const w = Math.max(8, def.w);
    const bx = Math.round(x + def.w / 2 - w / 2), by = Math.round(y) - 5;
    g.fillStyle = '#1a0505'; g.fillRect(bx, by, w, 2);
    g.fillStyle = S.TIERS[e[7] || 0].color; g.fillRect(bx, by, Math.max(1, Math.round(w * hp / 100)), 2);
  }
  if (e[8] && !frog) drawAffixes(g, e, def, t);
}

// ---- gun marks: every mark makes the shots louder to look at. Mk II-III a coloured glow, IV+ a longer
// burning trail and sparks, VI+ a twin helix, VIII+ crackling arcs, Mk X a rainbow comet.
function mkCol(mk, t) { return mk >= 10 ? `hsl(${(t / 4) % 360},100%,65%)` : S.MK_COL[mk] || '#fff'; }
function drawMkAura(g, x, y, vx, vy, mk, t) {
  const sp = Math.hypot(vx, vy) || 1, ux = vx / sp, uy = vy / sp, px = -uy, py = ux;
  const col = mkCol(mk, t), X = Math.round(x), Y = Math.round(y), busy = particles.length > 1100;
  // glow halo, growing with the mark and breathing a little
  const r = 1.5 + mk * 0.55 + Math.sin(t / 70 + x) * 0.6;
  g.globalAlpha = 0.18 + mk * 0.02; g.fillStyle = col;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 0.35; g.beginPath(); g.arc(x, y, r * 0.5, 0, Math.PI * 2); g.fill();
  // coloured trail
  if (mk >= 3) {
    const len = 3 + mk * 2.2;
    for (let i = 2; i < len; i++) {
      const k = 1 - i / len, w = mk >= 7 ? 2 : 1;
      g.globalAlpha = 0.5 * k; g.fillStyle = mk >= 10 ? `hsl(${(t / 4 + i * 18) % 360},100%,60%)` : col;
      g.fillRect(Math.round(x - ux * i - (w - 1) * px * 0.5), Math.round(y - uy * i - (w - 1) * py * 0.5), w, w);
    }
  }
  // twin helix: two motes corkscrewing around the shot
  if (mk >= 6) {
    const ph = t / 45, a = Math.sin(ph) * (2 + mk * 0.3);
    g.globalAlpha = 0.9; g.fillStyle = '#fff';
    g.fillRect(Math.round(x + px * a), Math.round(y + py * a), 1, 1);
    g.fillStyle = col; g.fillRect(Math.round(x - px * a), Math.round(y - py * a), 1, 1);
    for (let i = 1; i <= 6; i++) { // the helix leaves a twisting ribbon
      const b = Math.sin(ph - i * 0.6) * (2 + mk * 0.3); g.globalAlpha = 0.45 * (1 - i / 7);
      g.fillRect(Math.round(x - ux * i * 2 + px * b), Math.round(y - uy * i * 2 + py * b), 1, 1);
      g.fillRect(Math.round(x - ux * i * 2 - px * b), Math.round(y - uy * i * 2 - py * b), 1, 1);
    }
  }
  // crackling arcs jumping off the shot
  if (mk >= 8 && Math.random() < 0.35) {
    g.globalAlpha = 0.8; g.strokeStyle = mk >= 10 ? '#fff' : col; g.lineWidth = 1;
    let ax = x, ay = y; g.beginPath(); g.moveTo(ax, ay);
    const dir = Math.random() < 0.5 ? 1 : -1;
    for (let i = 0; i < 3; i++) { ax += px * dir * rnd(2, 4) - ux * rnd(0, 3); ay += py * dir * rnd(2, 4) - uy * rnd(0, 3); g.lineTo(ax, ay); }
    g.stroke();
  }
  // white-hot core
  if (mk >= 5) { g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillRect(X - (mk >= 9), Y - (mk >= 9), 1 + (mk >= 9) * 2, 1 + (mk >= 9) * 2); }
  g.globalAlpha = 1;
  // sparks shed behind
  if (mk >= 4 && !busy && Math.random() < 0.12 * (mk - 3)) {
    particles.push({ x: x - ux * 3, y: y - uy * 3, vx: -ux * 30 + rnd(-25, 25), vy: -uy * 30 + rnd(-25, 25), life: 0.25 + mk * 0.03, max: 0.25 + mk * 0.03,
      c: mk >= 10 ? `hsl(${(Math.random() * 360) | 0},100%,65%)` : Math.random() < 0.3 ? '#fff' : S.MK_COL[mk], s: 1, g: 0 });
  }
}
// a high-mark shot landing: a coloured pop that grows with the mark (Mk VII+ add a shock ring)
function mkImpact(x, y, mk) {
  if (particles.length > 1200 || x < cam.x - 60 || x > cam.x + VW + 60 || y < cam.y - 60 || y > cam.y + VH + 60) return;
  const col = S.MK_COL[Math.min(mk, 10)];
  burst(x, y, col, 3 + (mk - 3) * 2, 40 + mk * 10, 0.25 + mk * 0.02, 0);
  if (mk >= 7) rings.push({ x, y, r: 6 + mk * 1.5, t: 0.18, max: 0.18, c: col });
  if (mk >= 10) { burst(x, y, '#ffffff', 6, 120, 0.3, 0); }
}

function drawBullet(g, x, y, vx, vy, kind, t) {
  const sp = Math.hypot(vx, vy) || 1, ux = vx / sp, uy = vy / sp;
  const X = Math.round(x), Y = Math.round(y);
  const line = (len, col) => { g.fillStyle = col; for (let i = 0; i < len; i++) g.fillRect(Math.round(x - ux * i), Math.round(y - uy * i), 1, 1); };
  if (kind === 0 || kind === 9 || kind === 10 || kind === 12) { // tracer streak behind fast rounds
    const len = Math.min(22, sp * 0.045), col = kind === 9 ? '127,248,255' : kind === 12 ? '200,200,216' : '255,220,120';
    for (let i = 3; i < len; i += 1) { g.fillStyle = `rgba(${col},${0.35 * (1 - i / len)})`; g.fillRect(Math.round(x - ux * i), Math.round(y - uy * i), 1, 1); }
  }
  switch (kind) {
    case 0: line(4, '#fff3a0'); break;
    case 10: line(3, '#ffd23f'); break;
    case 9: line(3, '#7ff8ff'); break;
    case 1: g.fillStyle = '#ffb060'; g.fillRect(X, Y, 2, 1); break;
    case 2: g.fillStyle = 'rgba(255,120,30,0.4)'; g.fillRect(X - 2, Y - 2, 5, 5); g.fillStyle = '#ffd23f'; g.fillRect(X - 1, Y - 1, 3, 3); g.fillStyle = '#fff'; g.fillRect(X, Y, 1, 1); break;
    case 3: g.fillStyle = '#4a6a2a'; g.fillRect(X - 1, Y - 1, 3, 3); if (Math.floor(t / 100) % 2) { g.fillStyle = '#ff3030'; g.fillRect(X, Y - 1, 1, 1); } break;
    case 4: g.fillStyle = 'rgba(200,60,255,0.35)'; g.fillRect(X - 2, Y - 2, 5, 5); g.fillStyle = '#f080ff'; g.fillRect(X - 1, Y - 1, 3, 3); break;
    case 5: g.fillStyle = '#7ccf4a'; g.fillRect(X - 1, Y - 1, 3, 3); g.fillStyle = '#d0ff80'; g.fillRect(X, Y - 1, 1, 1); break;
    case 6: g.fillStyle = 'rgba(255,40,40,0.35)'; g.fillRect(X - 3, Y - 3, 7, 7); g.fillStyle = '#ff4040'; g.fillRect(X - 2, Y - 2, 5, 5); g.fillStyle = '#ffd0d0'; g.fillRect(X - 1, Y - 1, 2, 2); break;
    case 7: g.fillStyle = Math.random() < 0.5 ? '#ff7b1f' : '#ffd23f'; g.fillRect(X - 1, Y - 1, 2 + (Math.random() < 0.5), 2); break;
    case 11: { // spinning shuriken
      const k = Math.floor(t / 40) % 2;
      g.fillStyle = '#e8e8f0';
      if (k) { g.fillRect(X - 2, Y, 5, 1); g.fillRect(X, Y - 2, 1, 5); } else { g.fillRect(X - 1, Y - 1, 1, 1); g.fillRect(X + 1, Y - 1, 1, 1); g.fillRect(X - 1, Y + 1, 1, 1); g.fillRect(X + 1, Y + 1, 1, 1); g.fillRect(X - 2, Y - 2, 1, 1); g.fillRect(X + 2, Y + 2, 1, 1); g.fillRect(X + 2, Y - 2, 1, 1); g.fillRect(X - 2, Y + 2, 1, 1); }
      g.fillStyle = '#e03040'; g.fillRect(X, Y, 1, 1);
      break;
    }
    case 12: line(3, '#c8c8d8'); g.fillStyle = '#ffffff'; g.fillRect(X, Y, 1, 1); break;
    case 16: drawAxe(g, x, y, t / 40 * (vx >= 0 ? 1 : -1), 1); break;
    case 17: { // Wailing Skull: a pale screaming skull trailing ghost fire
      g.fillStyle = 'rgba(160,220,255,0.3)'; g.fillRect(X - 3, Y - 3, 7, 7);
      g.fillStyle = '#e8f4ff'; g.fillRect(X - 2, Y - 2, 5, 4); g.fillRect(X - 1, Y + 2, 3, 1);
      g.fillStyle = '#1a2030'; g.fillRect(X - 1, Y - 1, 1, 1); g.fillRect(X + 1, Y - 1, 1, 1); g.fillRect(X, Y + 1, 1, 1);
      particles.push({ x: x - ux * 3, y: y - uy * 3, vx: rnd(-10, 10), vy: rnd(-25, -5), life: 0.4, max: 0.4, c: Math.random() < 0.5 ? '#9fd8ff' : '#e8f4ff', s: 1, g: 0 });
      break; }
    case 18: { // Malgrath's Abyssal Orb: a hole in the world with a burning red rim
      const r = 6 + Math.sin(t / 90);
      g.fillStyle = 'rgba(255,20,40,0.25)'; g.beginPath(); g.arc(x, y, r + 4, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ff1a2a'; g.beginPath(); g.arc(x, y, r + 1, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#050003'; g.beginPath(); g.arc(x, y, r - 1, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 2; i++) { const a = t / 200 + i * Math.PI; g.fillStyle = '#ff6a70'; g.fillRect(Math.round(x + Math.cos(a) * (r + 3)), Math.round(y + Math.sin(a) * (r + 3)), 1, 1); }
      if (Math.random() < 0.5) particles.push({ x: x + rnd(-r, r), y: y + rnd(-r, r), vx: -ux * 20, vy: -uy * 20, life: 0.5, max: 0.5, c: Math.random() < 0.5 ? '#2a0008' : '#ff1a2a', s: 1, g: 0 });
      break; }
    case 14: case 15: drawArrow(g, x, y, ux, uy, kind === 15, t); break;
    case 13:
      g.fillStyle = 'rgba(80,224,160,0.35)'; g.fillRect(X - 2, Y - 2, 5, 5); g.fillStyle = '#50e0a0'; g.fillRect(X - 1, Y - 1, 3, 3); g.fillStyle = '#e0fff0'; g.fillRect(X, Y, 1, 1);
      if (Math.random() < 0.4) particles.push({ x: X, y: Y, vx: rnd(-6, 6), vy: rnd(-6, 6), life: 0.35, max: 0.35, c: '#2a9a70', s: 1, g: 0 });
      break;
    case 8:
      line(4, '#c0c0c8'); g.fillStyle = '#ff4020'; g.fillRect(X, Y, 1, 1);
      particles.push({ x: x - ux * 4, y: y - uy * 4, vx: rnd(-8, 8), vy: rnd(-8, 8), life: 0.3, max: 0.3, c: Math.random() < 0.5 ? '#888' : '#ff9030', s: 1, g: 0 });
      break;
  }
}

// ---------------- HUD (full resolution, crisp text) ----------------
function txt(s, x, y, color = '#fff', size = 14, align = 'left', bold = true) {
  hx.font = `${bold ? 'bold ' : ''}${size}px 'Courier New', Consolas, monospace`;
  hx.textAlign = align; hx.textBaseline = 'alphabetic';
  hx.fillStyle = 'rgba(0,0,0,0.85)'; hx.fillText(s, x + 2, y + 2);
  hx.fillStyle = color; hx.fillText(s, x, y);
}
function bar(x, y, w, h, frac, col, bg = '#1a0505') {
  hx.fillStyle = '#000'; hx.fillRect(x - 2, y - 2, w + 4, h + 4);
  hx.fillStyle = bg; hx.fillRect(x, y, w, h);
  hx.fillStyle = col; hx.fillRect(x, y, Math.round(w * clamp(frac, 0, 1)), h);
  hx.fillStyle = 'rgba(255,255,255,0.18)'; hx.fillRect(x, y, Math.round(w * clamp(frac, 0, 1)), Math.max(1, h / 4));
}
// The weapon box on the bottom bar: hero gun on the left, looted gun on the right, the one in hand lit up.
function drawGunSlot(x, y, w, h, key, cls) {
  box(x, y, w, h);
  const heroKey = S.CLASSES[cls].gun, active = S.GUN_KEYS[myInfo[12]];
  const loot = myInfo[15] >= 0 ? (active === heroKey ? { key: S.GUN_KEYS[myInfo[15]], mk: myInfo[16] || 1 } : { key: active, mk: myInfo[13] || 1 }) : null;
  const heroMk = active === heroKey ? myInfo[13] || 1 : myInfo[16] || 1;
  const halves = [{ key: heroKey, mk: heroMk, on: active === heroKey }, loot ? { ...loot, on: active !== heroKey } : null];
  const hw = (w - 6) / 2;
  halves.forEach((g, i) => {
    const gx = x + 3 + i * hw;
    if (!g) { txt('—', gx + hw / 2, y + h / 2 + 6, '#4a3a40', 16, 'center', false); return; }
    const def = S.GUNS[g.key];
    if (g.on) {
      hx.fillStyle = 'rgba(255,207,64,0.14)'; hx.fillRect(gx + 2, y + 15, hw - 4, h - 18);
      hx.strokeStyle = '#ffcf40'; hx.lineWidth = 2; hx.strokeRect(gx + 3, y + 16, hw - 6, h - 20);
    }
    hx.globalAlpha = g.on ? 1 : 0.4;
    txt(def ? def.icon : '?', gx + hw / 2, y + 38, '#fff', 20, 'center', false);
    if (g.mk > 1) txt(S.roman(g.mk), gx + hw - 7, y + h - 7, S.MK_COL[g.mk], 10, 'right');
    hx.globalAlpha = 1;
  });
  hx.fillStyle = '#4a141a'; hx.fillRect(x + w / 2 - 1, y + 16, 2, h - 20);
  txt(key, x + 4, y + 12, '#c9b0a0', 10);
  if (loot) txt((padIndex !== null ? padLabel('swap') : keyLabel('swap')).replace(/[[\]]/g, '') + ' ⇄', x + w - 4, y + 12, '#8a7880', 9, 'right');
}
function box(x, y, w, h) { hx.fillStyle = 'rgba(10,3,6,0.78)'; hx.fillRect(x, y, w, h); hx.strokeStyle = '#4a141a'; hx.lineWidth = 2; hx.strokeRect(x + 1, y + 1, w - 2, h - 2); }
function fmtTime(s) { s = Math.floor(s); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }

function drawHud(dt, t, I, sx, sy) {
  const W = innerWidth, H = innerHeight - BAR_H; // H = bottom of the game view
  hx.setTransform(dpr, 0, 0, dpr, 0, 0);
  hx.clearRect(0, 0, W, innerHeight);
  const L = lastSnap;
  const toScr = (wx, wy) => [(wx - sx) * scale, (wy - sy) * scale];

  // the Hell Knight's taunts: a speech bubble over his head (following him while he moves)
  for (const b of bubbles) {
    b.t -= dt;
    let wx = b.x, wy = b.y;
    if (b.follow && I) { const e = I.enemies.find((q) => q[0] === b.follow); if (e) { wx = e[2] + 10; wy = e[3] - 6; } }
    else if (L && L.kn) { wx = L.kn[0]; wy = L.kn[1] - 50; }
    const [x0, y0] = toScr(wx, wy);
    hx.font = "bold 13px 'Courier New', Consolas, monospace";
    const words = b.text.split(' '), lines = []; let cur = '';
    for (const w of words) { const tryL = cur ? cur + ' ' + w : w; if (hx.measureText(tryL).width > 250 && cur) { lines.push(cur); cur = w; } else cur = tryL; }
    if (cur) lines.push(cur);
    const bw = Math.max(...lines.map((l) => hx.measureText(l).width)) + 20, bh = lines.length * 16 + 12;
    const bx = clamp(x0 - bw / 2, 8, W - bw - 8), by = clamp(y0 - bh - 14, 8, H - bh - 8);
    hx.globalAlpha = clamp(b.t / 0.4, 0, 1) * clamp((b.max = b.max || b.t, (b.max - b.t) / 0.15), 0, 1);
    hx.fillStyle = 'rgba(20,4,6,0.92)'; hx.strokeStyle = '#ff3a1c'; hx.lineWidth = 2;
    hx.beginPath(); hx.rect(bx, by, bw, bh); hx.fill(); hx.stroke();
    const tx = clamp(x0, bx + 12, bx + bw - 12);
    hx.beginPath(); hx.moveTo(tx - 7, by + bh); hx.lineTo(tx, by + bh + 10); hx.lineTo(tx + 7, by + bh); hx.closePath(); hx.fill();
    hx.beginPath(); hx.moveTo(tx - 7, by + bh); hx.lineTo(tx, by + bh + 10); hx.lineTo(tx + 7, by + bh); hx.stroke();
    lines.forEach((l, i) => txt(l, bx + 10, by + 20 + i * 16, '#ffd8c8', 13));
    txt('MALGRATH', bx + 10, by - 3, '#ff3a1c', 10);
    hx.globalAlpha = 1;
  }
  bubbles = bubbles.filter((b) => b.t > 0);

  // floaters (damage numbers)
  for (const f of floaters) {
    f.t -= dt; f.y += f.vy * dt; f.vy += 40 * dt;
    const [pop, jx, jy] = floaterPop(f, dt);
    const [x, y] = toScr(f.x, f.y);
    hx.globalAlpha = clamp(f.t / 0.4, 0, 1);
    txt(f.text, x + jx, y + jy, f.color, Math.round((f.size || (f.big ? 18 : f.small ? 10 : 13)) * pop), 'center');
  }
  hx.globalAlpha = 1; floaters = floaters.filter((f) => f.t > 0);

  if (I) {
    // other players' name tags
    for (const p of I.players) {
      if (p[0] === myId || p[7] >= 0) continue;
      const c = S.CLASSES[S.CLASS_KEYS[p[4]]];
      const [x, y] = toScr(p[1] + c.w / 2, p[2]);
      if (p[9] & 32) continue;
      txt(names[p[0]] || '?', x, y - 14, c.color, 12, 'center');
      bar(x - 18, y - 9, 36, 3, p[5] / p[6], '#5fd35f');
    }
    // loot lying on the ground: icon always, label + take prompt for the one you're standing on
    let nearPk = null;
    if (L && L.pk) {
      const cx = me.x + me.w / 2, fy = me.y + me.h;
      let bd = S.PICKUP_RANGE;
      if (!isDead()) for (const k of L.pk) { const d = Math.hypot(k[3] - cx, k[4] - fy); if (d < bd) { bd = d; nearPk = k; } }
      for (const k of L.pk) {
        const [id, type, key, wx, wy] = k, pmk = k[5] || 1;
        const def = pkDef(type, key); if (!def) continue;
        const relic = type === 'i' && def.relic, col = relic ? '#c080ff' : PK_COL[type];
        const [x, y] = toScr(wx, wy - 12 + Math.sin(t / 350 + id) * 2);
        if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;
        const gr = hx.createRadialGradient ? hx.createRadialGradient(x, y - 6, 2, x, y - 6, 22) : null;
        if (gr) { gr.addColorStop(0, col + 'aa'); gr.addColorStop(1, col + '00'); hx.fillStyle = gr; hx.fillRect(x - 22, y - 28, 44, 44); }
        txt(def.icon, x, y + 2, '#fff', 22, 'center', false);
        if (k !== nearPk) continue;
        // label card
        let title = def.name, desc = def.desc || '', swap = '', swapCol = '#ff9070';
        const key2 = padIndex !== null ? padLabel('use') : keyLabel('use');
        if (type === 'g' && myInfo && myInfo[12] >= 0) {
          const heroKey = S.CLASSES[S.CLASS_KEYS[myInfo[4]]].gun, loot = lootSlot();
          const heroMk = loot && S.GUN_KEYS[myInfo[12]] !== heroKey ? myInfo[16] || 1 : myInfo[13] || 1;
          if (pmk > 1) title += ' Mk ' + S.roman(pmk);
          if (key === heroKey) { swap = heroMk >= S.MAX_MK ? 'your hero gun is already Mk X' : `upgrades your hero gun to Mk ${S.roman(Math.min(S.MAX_MK, heroMk + pmk))}`; swapCol = '#7cff6a'; }
          else if (loot && key === loot.key) { swap = loot.mk >= S.MAX_MK ? 'already Mk X' : `upgrades it to Mk ${S.roman(Math.min(S.MAX_MK, loot.mk + pmk))}`; swapCol = '#7cff6a'; }
          else if (loot) swap = `replaces your second gun, ${S.GUNS[loot.key].name}${loot.mk > 1 ? ' Mk ' + S.roman(loot.mk) : ''}`;
          else { swap = `second weapon: ${padIndex !== null ? padLabel('swap') : keyLabel('swap')} switches`; swapCol = '#ff8fc8'; }
        }
        if (type === 'e' && myInfo && myInfo[10] >= 0) swap = `drops your ${S.EQUIP[S.EQUIP_KEYS[myInfo[10]]].name}`;
        if (k[6]) { swap = 'gilded offer: choose ONE, the others vanish'; swapCol = '#ffcf40'; }
        const kind = relic ? 'RELIC (double-edged)' : type === 'i' ? 'ITEM' : type === 'g' ? 'WEAPON' : 'EQUIPMENT';
        hx.font = 'bold 12px "Courier New", monospace';
        const bw = Math.max(170, Math.min(340, Math.max(hx.measureText(desc).width, hx.measureText(title).width * 1.25) + 24)), bh = swap ? 78 : 64;
        const bx = clamp(x - bw / 2, 4, W - bw - 4), by = Math.max(4, y - 30 - bh);
        box(bx, by, bw, bh); hx.fillStyle = col; hx.fillRect(bx + 2, by + 2, bw - 4, 3);
        txt(kind, bx + 10, by + 18, col, 10);
        txt(title, bx + 10, by + 34, '#fff', 15);
        txt(desc, bx + 10, by + 50, '#c9b0a0', 11, 'left', false);
        if (swap) txt(swap, bx + 10, by + 66, swapCol, 11, 'left', false);
        txt(`${key2} Take`, x, y + 22, '#7cff6a', 13, 'center');
      }
    }
    // chest prompts
    if (!isDead()) {
      const cx = me.x + me.w / 2, fy = me.y + me.h;
      for (const c of level.chests) {
        if (opened.has(c.id) || hzSealed(c)) continue;
        const near = !nearPk && Math.hypot(c.x - cx, c.y - fy) < 26;
        const [x, y] = toScr(c.x, c.y - 12);
        if (c.kind === 3 && c.sec != null) txt('secret cache', x, y - (near ? 18 : 0), '#ffd860', 11, 'center');
        else if (c.kind === 3) txt(`${L ? L.gc : '?'}g`, x, y - (near ? 18 : 0), '#ffcf40', 12, 'center');
        const ek = padIndex !== null ? padLabel('use') : keyLabel('use');
        if (c.kind === 4) txt('relic altar', x, y - (near ? 18 : 0), '#c080ff', 11, 'center');
        if (near) txt(c.kind === 3 && c.sec != null ? ek + ' Open (free)' : c.kind === 3 ? ek + ' Buy gilded chest' : c.kind === 4 ? ek + ' Offer blood (30% HP)' : ek + ' Open', x, y, c.kind === 4 ? '#e0b0ff' : '#fff', 13, 'center');
      }
      lorePrompt(toScr, cx, fy, nearPk);
      const gs = L && L.gt ? L.gt[0] : 0, ek = padIndex !== null ? padLabel('use') : keyLabel('use');
      const gd = Math.hypot(level.exit.x - cx, level.exit.y - fy);
      if (L && L.ex && gd < 30) {
        const [x, y] = toScr(level.exit.x, level.exit.y - 56);
        txt(ek + ' Descend', x, y, '#7cff6a', 15, 'center');
      } else if (gs === 1 && gd < 34) {
        const [x, y] = toScr(level.exit.x, level.exit.y - 62);
        txt(ek + ' Wake the Hellgate', x, y, Math.floor(t / 300) % 2 ? '#ffcf40' : '#ff6a2a', 16, 'center');
        txt('summons the big bad and a 90-second horde', x, y + 16, '#e8c8b0', 11, 'center');
      } else if (gs === 0 && gd < 40) {
        const [x, y] = toScr(level.exit.x, level.exit.y - 62);
        txt(`Sealed - slay every monster (${L ? L.rm[0] : '?'} left)`, x, y, '#a08a90', 12, 'center');
      }
    }
    // horde countdown
    let barY = 34;
    if (L && L.gt && L.gt[0] === 2) {
      const left = L.gt[1] / 10, bw = Math.min(520, W * 0.5);
      if (left > 0) {
        const last10 = left <= 10;
        txt(`THE HORDE  ${fmtTime(Math.ceil(left))}`, W / 2, barY, last10 && Math.floor(t / 250) % 2 ? '#ffffff' : '#ff8a3a', 16, 'center');
        bar(W / 2 - bw / 2, barY + 8, bw, 8, 1 - left / L.gt[2], '#ff6a2a');
      } else txt('THE HORDE BREAKS - SLAY THE BIG BAD', W / 2, barY, Math.floor(t / 300) % 2 ? '#ffcf40' : '#ff5050', 16, 'center');
      barY += 40;
    }
    // boss bar
    const bosses = I.enemies.filter((e) => isBoss(e[1]) && (e[6] & 8));
    bosses.slice(0, 2).forEach((boss, i) => {
      const bw = Math.min(520, W * 0.5), y = barY + i * 40;
      txt(S.ENEMIES[S.ENEMY_KEYS[boss[1]]].name.toUpperCase(), W / 2, y, '#ff5050', 16, 'center');
      bar(W / 2 - bw / 2, y + 8, bw, 10, boss[4] / 100, '#d02030');
    });
  }

  // ----- top-left: gold + objective
  const gold = myInfo ? myInfo[8] : 0;
  box(12, 12, 250, 62);
  txt(`$ ${gold}`, 24, 38, '#ffcf40', 20);
  if (L) {
    const gs = L.gt ? L.gt[0] : 0;
    if (L.ex) txt('EXIT OPEN - find the portal', 24, 62, '#7cff6a', 13);
    else if (gs === 1) txt('WAKE THE HELLGATE', 24, 62, Math.floor(t / 400) % 2 ? '#ffcf40' : '#ff6a2a', 13);
    else if (gs === 2) txt(L.gt[1] > 0 ? `SURVIVE  ${fmtTime(Math.ceil(L.gt[1] / 10))}` : 'SLAY THE BIG BAD', 24, 62, '#ff6a4a', 13);
    else txt(`Monsters ${L.rm[0]}  Chests ${L.rm[1]}`, 24, 62, '#e8c8b0', 13);
  }

  // ----- top-right: stage, timer, difficulty, minimap
  if (L) {
    const bw = 230, bxx = W - bw - 12;
    box(bxx, 12, bw, 70);
    txt(`STAGE ${L.st}`, bxx + 12, 34, '#fff', 15);
    if (savedSt === L.st) { // saved marker: bright for a few seconds after the save, then a quiet reminder
      const age = (performance.now() - savedAt) / 1000, hot = age < 4;
      hx.globalAlpha = hot ? 0.6 + 0.4 * Math.abs(Math.sin(age * 4)) : 0.45;
      txt(hot ? '\u{1F4BE} SAVED' : '\u{1F4BE}', bxx + 118, 33, hot ? '#7cff6a' : '#a0b0a0', 11, 'center');
      hx.globalAlpha = 1;
    }
    txt(fmtTime(L.tm / 1000), bxx + bw - 12, 34, '#fff', 15, 'right');
    const [lab, col] = S.diffLabel(L.df);
    txt(lab, bxx + 12, 54, col, 13);
    const MD = S.MODES[L.md ?? 1]; txt(MD.name, bxx + bw - 12, 54, MD.color, 11, 'right');
    bar(bxx + 12, 62, bw - 24, 8, (L.df % 1), col);
    // minimap
    const ms = Math.min(2.4, (bw * 1.5) / level.W, 225 / level.H), mw = level.W * ms, mh = level.H * ms;
    const mx = W - mw - 12, my = 92;
    box(mx - 4, my - 4, mw + 8, mh + 8);
    hx.imageSmoothingEnabled = false;
    hx.drawImage(miniCv, mx, my, mw, mh);
    const dot = (wx, wy, col, s = 3) => { hx.fillStyle = col; hx.fillRect(mx + wx / TILE * ms - s / 2, my + wy / TILE * ms - s / 2, s, s); };
    for (const c of level.chests) if (!opened.has(c.id) && !hzSealed(c)) dot(c.x, c.y - 4, c.kind === 3 ? '#ff80c0' : c.kind === 4 ? '#c080ff' : '#ffcf40', 3);
    if (I) for (const e of I.enemies) dot(e[2], e[3], isBoss(e[1]) ? '#ffffff' : S.TIERS[e[7] || 0].color, isBoss(e[1]) ? 5 : 2);
    { const gs = L.gt ? L.gt[0] : 0;
      if (gs > 0 || Math.floor(t / 400) % 2) dot(level.exit.x, level.exit.y - 10, ['#6a4a5a', '#ff8a3a', '#ff2a1a', '#7cff6a'][gs], gs === 1 || gs === 2 ? 6 : 5); }
    if (I) for (const p of I.players) if (p[0] !== myId && p[7] < 0) dot(p[1], p[2], S.CLASSES[S.CLASS_KEYS[p[4]]].color, 4);
    if (!isDead()) dot(me.x, me.y, '#ffffff', 4);
  }

  // ----- team list
  if (L) {
    let y = 96;
    for (const p of L.p) {
      if (p[0] === myId) continue;
      const c = S.CLASSES[S.CLASS_KEYS[p[4]]];
      box(12, y - 4, 200, 38);
      txt(names[p[0]] || '?', 22, y + 12, c.color, 13);
      if (p[7] >= 0) txt(`dead ${p[7]}s`, 200, y + 12, '#ff5050', 12, 'right');
      else txt(`$${p[8]}`, 200, y + 12, '#ffcf40', 12, 'right');
      bar(22, y + 20, 180, 6, p[7] >= 0 ? 0 : p[5] / p[6], '#5fd35f');
      y += 44;
    }
  }

  // ----- bottom panel (its own strip below the game view, never covers the level)
  {
    const py = H;
    hx.fillStyle = '#0d0408'; hx.fillRect(0, py, W, BAR_H);
    hx.fillStyle = '#4a141a'; hx.fillRect(0, py, W, 2);
    hx.fillStyle = '#1a0508'; hx.fillRect(0, py + 2, W, 2);
  }
  if (myInfo) {
    const py = H;
    const cls = S.CLASS_KEYS[myInfo[4]], c = S.CLASSES[cls];
    // skills, centred
    const gun = S.GUNS[S.GUN_KEYS[myInfo[12]]], gmk = myInfo[13] || 1;
    const eqMul = S.stats(cls, inv[myId] || {}).eqCdMul;
    const kl = (a) => (padIndex !== null ? padLabel(a) : keyLabel(a)).replace(/[[\]]/g, '');
    const slots = [
      { k: kl('fire'), guns: true, w: 112 },
      { k: kl('alt'), icon: myInfo[23] ? S.ALTS2[cls].icon : { brute: '✸', stalker: '➚', wisp: '✧', gunner: '●', ninja: '≫', tinker: '⚙', hexer: '✺', archer: '☔', lumberjack: '🪓' }[cls], name: myInfo[23] ? S.ALTS2[cls].name : { brute: 'Quake Slam', stalker: 'Pounce', wisp: 'Blink', gunner: 'Grenade', ninja: 'Shadow Step', tinker: 'Turret', hexer: 'Hex Nova', archer: 'Arrow Rain', lumberjack: 'Timber!' }[cls], cd: Math.max(0, altCd), max: c.altCd, alt2: !!myInfo[23] },
      myInfo[10] >= 0 ? { k: kl('equip'), icon: S.EQUIP[S.EQUIP_KEYS[myInfo[10]]].icon, name: S.EQUIP[S.EQUIP_KEYS[myInfo[10]]].name, cd: myInfo[11] / 10, max: S.EQUIP[S.EQUIP_KEYS[myInfo[10]]].cd * eqMul } : { k: kl('equip'), icon: '', name: '(no equipment)', cd: 0 },
      { k: kl('ult'), ult: true, icon: S.ULTS[cls].icon, name: S.ULTS[cls].name, pct: myInfo[21] | 0, on: myInfo[22] / 10 },
    ];
    const sw = 50, gap = 8, total = slots.reduce((a, s) => a + (s.w || sw), 0) + (slots.length - 1) * gap;
    const sx0 = W / 2 - total / 2, sy2 = py + 4 + (BAR_H - 4 - sw) / 2;
    let x = sx0;
    for (const s of slots) {
      if (s.guns) { drawGunSlot(x, sy2, s.w, sw, s.k, cls); x += s.w + gap; continue; }
      if (s.ult) { drawUltSlot(x, sy2, sw, s, t); x += sw + gap; continue; }
      box(x, sy2, sw, sw);
      txt(s.icon, x + sw / 2, sy2 + 34, '#fff', 24, 'center', false);
      if (s.cd > 0 && s.max) {
        hx.fillStyle = 'rgba(0,0,0,0.65)'; hx.fillRect(x + 2, sy2 + 2, sw - 4, (sw - 4) * clamp(s.cd / s.max, 0, 1));
        txt(Math.ceil(s.cd) + '', x + sw / 2, sy2 + 32, '#fff', 16, 'center');
      }
      txt(s.k, x + 4, sy2 + 12, '#c9b0a0', 10);
      if (s.alt2) { hx.strokeStyle = '#ffd860'; hx.lineWidth = 1; hx.strokeRect(x + 3.5, sy2 + 3.5, sw - 7, sw - 7); txt('M', x + sw - 5, sy2 + 12, '#ffd860', 9, 'right'); }
      x += sw + gap;
    }
    // health + class + weapon, left of the skills
    const hw = Math.max(120, Math.min(340, sx0 - 40)), hx0 = 16;
    txt(c.name.toUpperCase(), hx0, py + 24, c.color, 13);
    if (myInfo[15] >= 0) { // the other weapon, waiting in its slot
      const og = S.GUNS[S.GUN_KEYS[myInfo[15]]], omk = myInfo[16] || 1;
      txt(`${padIndex !== null ? padLabel('swap') : keyLabel('swap')} ${og.icon}${omk > 1 ? S.roman(omk) : ''}`, hx0 + hw, py + 12, '#8a7880', 10, 'right', false);
    }
    txt(`${gun ? gun.icon + ' ' + gun.name : ''}${gmk > 1 ? ' Mk ' + S.roman(gmk) : ''}`, hx0 + hw, py + 24, gmk > 1 ? S.MK_COL[gmk] : '#9fd8ff', 11, 'right');
    if (myInfo[14] > 0) txt('✚'.repeat(myInfo[14]), hx0 + 6 + hx.measureText(c.name.toUpperCase()).width + 8, py + 24, '#ffe680', 11);
    bar(hx0, py + 32, hw, 18, myInfo[5] / myInfo[6], myInfo[5] / myInfo[6] < 0.3 ? '#e04030' : '#5fd35f');
    txt(`${Math.max(0, myInfo[5])} / ${myInfo[6]}`, hx0 + hw / 2, py + 46, '#fff', 13, 'center');
    // items, right of the skills (two rows max)
    const items = inv[myId] || {};
    const left0 = sx0 + total + 24;
    let ix = left0, iy = py + 34, row = 0;
    for (const k of Object.keys(items)) {
      if (ix > W - 50) { if (row === 1) { txt('…', ix, iy, '#c9b0a0', 16); break; } row++; ix = left0; iy += 30; }
      txt(S.ITEMS[k].icon, ix + 12, iy, '#fff', 20, 'center', false);
      if (items[k] > 1) txt('x' + items[k], ix + 24, iy + 2, '#fff', 11, 'left');
      ix += 40;
    }
  }
  // ----- feed
  let fy = H - 16;
  for (let i = feed.length - 1; i >= 0; i--) {
    const f = feed[i]; f.t -= dt;
    hx.globalAlpha = clamp(f.t, 0, 1);
    txt(f.text, 16, fy, f.color, 13);
    fy -= 20;
  }
  hx.globalAlpha = 1; feed = feed.filter((f) => f.t > 0);

  // ----- banner
  if (fall) drawFall(hx, W, H, dt, t);
  if (L && L.bt > 0) {
    const last3 = L.bt <= 3;
    txt(`THE BARS FALL IN ${L.bt}`, W / 2, H - 60, last3 && Math.floor(t / 200) % 2 ? '#ffffff' : '#ff8a3a', 18, 'center');
    txt('everyone through, or be dragged', W / 2, H - 40, '#e8c8b0', 11, 'center');
  }
  if (banner && !fall) {
    if (!banner.held) { banner.held = 1; banner.t = Math.max(3.5, banner.t * 2); } // centred messages stay up twice as long (3.5s at least)
    banner.t -= dt;
    hx.globalAlpha = clamp(banner.t, 0, 1);
    txt(banner.text, W / 2, H * 0.3, banner.color, 28, 'center');
    if (banner.sub) txt(banner.sub, W / 2, H * 0.3 + 28, '#e8d8c8', 15, 'center');
    hx.globalAlpha = 1;
    if (banner.t <= 0) banner = null;
  }

  // ----- edge arrows to exit / last remaining targets
  if (L && me && !isDead()) {
    const targets = [];
    const gs = L.gt ? L.gt[0] : 0;
    if (L.ex) targets.push([level.exit.x, level.exit.y - 14, '#7cff6a']);
    else if (gs === 1) targets.push([level.exit.x, level.exit.y - 20, Math.floor(t / 300) % 2 ? '#ffcf40' : '#ff6a2a']);
    else if (gs === 2) { if (I) for (const e of I.enemies) if (isBoss(e[1])) targets.push([e[2], e[3], '#ff2a1a']); }
    else if (L.rm[0] <= 8) {
      if (I) for (const e of I.enemies) targets.push([e[2], e[3], S.TIERS[e[7] || 0].color]);
    }
    for (const [wx, wy, col] of targets) {
      const [px, py] = toScr(wx, wy);
      if (px > 0 && px < W && py > 0 && py < H) continue;
      const ang = Math.atan2(py - H / 2, px - W / 2);
      const r = Math.min(W, H) / 2 - 30;
      const ax = W / 2 + Math.cos(ang) * r, ay = H / 2 + Math.sin(ang) * r;
      hx.save(); hx.translate(ax, ay); hx.rotate(ang);
      hx.fillStyle = col; hx.beginPath(); hx.moveTo(10, 0); hx.lineTo(-6, -7); hx.lineTo(-6, 7); hx.closePath(); hx.fill();
      hx.restore();
    }
  }

  // ----- dead
  if (isDead() && myInfo) {
    hx.fillStyle = 'rgba(40,0,0,0.35)'; hx.fillRect(0, 0, W, H);
    txt('YOU DIED', W / 2, H * 0.42, '#ff4040', 40, 'center');
    txt(`Clawing back in ${myInfo[7]}s...`, W / 2, H * 0.42 + 34, '#e8d8c8', 16, 'center');
    if (myInfo[20] > 0) { txt('A FRIEND IS PULLING YOU BACK', W / 2, H * 0.42 + 64, '#7cff6a', 15, 'center'); bar(W / 2 - 110, H * 0.42 + 74, 220, 8, myInfo[20] / 100, '#7cff6a'); }
    else if (lastSnap && lastSnap.p.some((p) => p[0] !== myId && p[7] < 0)) txt('a friend can revive you: they stand on your body for 3 seconds', W / 2, H * 0.42 + 64, '#a89890', 12, 'center');
  }

  // wisp hover fuel
  if (!isDead() && me.move === 'fly' && me.fuel !== undefined) {
    const max = S.WISP_FUEL + 0.35 * S.stats(me.cls, inv[myId]).airJumps;
    if (me.fuel < max - 0.01) {
      const [x, y] = toScr(me.x + me.w / 2, me.y);
      bar(x - 16, y - 10, 32, 4, me.fuel / max, me.fuel > 0.25 ? '#ffb627' : '#ff4040');
    }
  }
  candyHud(hx, W, H, toScr, I, dt, t);
  balHud(W, H, I, t);
  pwHud(hx, W, H, toScr, I, dt, t, sx, sy);
}

// ---------------- menus ----------------
function show(name) {
  screen = name;
  for (const id of ['menu', 'lobby', 'over']) $(id).classList.toggle('hidden', id !== name);
  if (name !== 'game' && typeof toggleStats === 'function') toggleStats(false);
  cv.style.cursor = name === 'game' ? (KEY_MAPS[keyMap].mouse ? 'crosshair' : 'none') : 'default';
  if (typeof onShow === 'function') onShow(name);
}
let toastT = null;
function toast(msg, ms = 2200) {
  const el = $('toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms);
}
function classPicker(containerId, descId, onPick) {
  const el = $(containerId); el.innerHTML = '';
  const opts = ['random', ...S.CLASS_KEYS];
  for (const k of opts) {
    const d = document.createElement('div'); d.className = 'cls'; d.dataset.k = k;
    const c = document.createElement('canvas'); c.width = 16; c.height = 16;
    const g = c.getContext('2d');
    if (k === 'random') { g.fillStyle = '#ffcf40'; g.font = 'bold 14px monospace'; g.textAlign = 'center'; g.fillText('?', 8, 13); }
    else { const s = SPR.get(k, 0); g.drawImage(s.r, Math.round(8 - s.width / 2), 16 - s.height); }
    const n = document.createElement('div'); n.className = 'n';
    n.textContent = k === 'random' ? 'Random' : S.CLASSES[k].name;
    if (k !== 'random') n.style.color = S.CLASSES[k].color;
    d.append(c, n); d.tabIndex = -1; d.dataset.nav = '';
    d.onclick = () => { onPick(k); refresh(); SFX.play('ui'); };
    el.append(d);
  }
  function refresh() {
    for (const d of el.children) d.classList.toggle('sel', d.dataset.k === selCls);
    $(descId).textContent = selCls === 'random' ? 'A new random body every life (and every respawn).' : S.CLASSES[selCls].desc;
    if (typeof onHeroPicked === 'function') onHeroPicked();
  }
  refresh();
  return refresh;
}
const refreshPick1 = classPicker('classPick', 'classDesc', (k) => { selCls = k; localStorage.setItem('pe_cls', k); });
const refreshPick2 = classPicker('classPick2', 'classDesc2', (k) => { selCls = k; localStorage.setItem('pe_cls', k); send({ t: 'cls', cls: k }); });

$('name').value = localStorage.getItem('pe_name') || '';
const myName = () => { const n = $('name').value.trim() || 'Sinner'; localStorage.setItem('pe_name', n); return n; };
$('createBtn').onclick = () => send({ t: 'create', name: myName(), cls: selCls, skin: loreSkin() });
$('joinBtn').onclick = () => {
  const code = $('codeIn').value.trim();
  if (!/^\d{4}$/.test(code)) return toast('Enter the 4-digit room code');
  send({ t: 'join', code, name: myName(), cls: selCls, skin: loreSkin() });
};
$('codeIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('joinBtn').click(); } });
$('codeIn').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
$('startBtn').onclick = () => send({ t: 'start' });
$('resumeBtn').onclick = () => send({ t: 'start', resume: 1 });
$('leaveBtn').onclick = () => send({ t: 'leave' });
$('backBtn').onclick = () => { if (lobby) { renderLobby(); show('lobby'); } else show('menu'); };

function renderLobby() {
  if (!lobby) return;
  $('roomCode').textContent = lobby.code;
  const ul = $('playerList'); ul.innerHTML = '';
  for (let i = 0; i < S.MAX_PLAYERS; i++) {
    const p = lobby.players[i], li = document.createElement('li');
    if (!p) { li.className = 'empty'; li.textContent = 'open slot'; ul.append(li); continue; }
    if (p.id === myId) li.className = 'me';
    const c = document.createElement('canvas'); c.width = 16; c.height = 16;
    const g = c.getContext('2d');
    if (p.cls === 'random') { g.fillStyle = '#ffcf40'; g.font = 'bold 14px monospace'; g.textAlign = 'center'; g.fillText('?', 8, 13); }
    else { const s = SPR.get(p.cls, 0); g.drawImage(s.r, Math.round(8 - s.width / 2), 16 - s.height); }
    const d = document.createElement('div');
    const n = document.createElement('div'); n.className = 'pn'; n.textContent = p.name + (p.id === myId ? ' (you)' : '');
    const r = document.createElement('div'); r.className = 'pc';
    r.textContent = p.cls === 'random' ? 'Random hero' : S.CLASSES[p.cls].name;
    if (p.cls !== 'random') r.style.color = S.CLASSES[p.cls].color;
    if (p.id === lobby.hostId) { const h = document.createElement('span'); h.className = 'host'; h.textContent = '  ♛ host'; r.append(h); }
    d.append(n, r); li.append(c, d); ul.append(li);
  }
  const isHost = lobby.hostId === myId;
  $('startBtn').classList.toggle('hidden', !isHost);
  $('startBtn').innerHTML = lobby.inGame ? 'In progress...' : lobby.resume ? 'New run &#9660;' : 'Descend &#9660;';
  // a saved run in this room (the server restarted mid-run): resume starts that stage over, loot and all
  const rs = !lobby.inGame && lobby.resume;
  $('resumeBtn').classList.toggle('hidden', !(rs && isHost));
  $('resumeTxt').classList.toggle('hidden', !rs);
  if (rs) {
    $('resumeBtn').innerHTML = `Resume stage ${rs.stage} &#9654;`;
    $('resumeTxt').textContent = `Saved run: ${rs.names.join(', ')} - ${S.MODES[rs.mode] ? S.MODES[rs.mode].name : ''}. Resume restarts stage ${rs.stage} with all your loot.`;
  }
  $('waitTxt').classList.toggle('hidden', isHost);
  $('waitTxt').textContent = lobby.inGame ? 'Game in progress, joining...' : 'Waiting for the host to start...';
  refreshPick2();
}
// Controller help: show this page's real address in the Chrome/Edge flag steps; clicking the red status bar opens the steps.
for (const el of document.querySelectorAll('.padOrigin')) el.textContent = location.origin;
$('padStatus').addEventListener('click', () => {
  if (!$('padStatus').classList.contains('bad')) return;
  if (typeof openPage === 'function') openPage('howto', 'pad');
});
// Share line: if this page was opened through a public address (e.g. a Cloudflare tunnel), share exactly that;
// if it was opened locally, share the Wi-Fi addresses.
fetch('/info').then((r) => r.json()).then((info) => {
  const h = location.hostname;
  const local = h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || info.ips.includes(h);
  if (!local) { $('shareInfo').innerHTML = `Friends open <b>${location.origin}</b> and enter this code.`; return; }
  const urls = info.ips.map((ip) => `http://${ip}:${info.port}`);
  $('shareInfo').innerHTML = (urls.length ? 'On your Wi-Fi, friends open <b>' + urls.join('</b> or <b>') + '</b> and enter this code.' : `Friends open <b>http://localhost:${info.port}</b> on this PC.`) +
    '<br><small>Over the internet: share your tunnel address instead.</small>';
}).catch(() => { $('shareInfo').innerHTML = `Friends open <b>${location.origin}</b> and enter this code.`; });

function showOver(m) {
  achOver(m);
  SFX.play('over');
  me = null; myInfo = null; level = null; snaps = [];
  $('overSub').textContent = `Reached stage ${m.stage} in ${fmtTime(m.time)}`;
  const tbl = $('results');
  tbl.innerHTML = '<tr><th>Sinner</th><th>Body</th><th>Kills</th><th>Damage</th><th>Gold</th><th>Taken</th><th>Items</th><th>Score</th></tr>';
  for (const r of m.results) {
    const tr = document.createElement('tr');
    const cells = [r.name, S.CLASSES[r.cls].name, r.kills, r.dmg, r.gold, r.taken | 0, r.items, r.score];
    for (const v of cells) { const td = document.createElement('td'); td.textContent = v; tr.append(td); }
    const tr2 = document.createElement('tr');
    const td2 = document.createElement('td'); td2.colSpan = 8; td2.className = 'title'; td2.textContent = `Eternal job: ${r.title}`;
    tr2.append(td2);
    tbl.append(tr, tr2);
  }
  pwOver(m);
  show('over');
}

connect();
requestAnimationFrame(frame);

// ---------------- corridor bars (Long Hall portcullis / Shaft grates) ----------------
function barsFromSnap(br) {
  for (let i = 0; i < level.bars.length; i++) {
    const b = level.bars[i], o = br[i] === '1';
    if (o === b.open) continue;
    b.open = o;
    for (const [x, y] of b.cells) level.tiles[y * level.W + x] = o ? 0 : 1;
    const cx = (b.x0 + b.x1) / 2, cy = b.axis === 'v' ? b.y1 - 4 : (b.y0 + b.y1) / 2;
    if (o) { SFX.play('grind', cx, cy); burst(cx, b.y0 + 4, '#8a7a6a', 14, 40, 0.8, 120); }
    else {
      SFX.play('clang', cx, cy); cam.shake = Math.max(cam.shake, 10);
      burst(cx, cy, '#a89888', 30, 120, 0.7, 200); burst(cx, cy, '#ffcf80', 10, 160, 0.3, 0);
    }
  }
}
function drawBars(g, t, dt, L) {
  for (const b of level.bars) {
    // open slowly (ratchet), slam fast
    b.anim = b.open ? Math.min(1, b.anim + dt * 0.9) : Math.max(0, b.anim - dt * 9);
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    g.save(); g.beginPath(); g.rect(b.x0 - 6, b.y0, w + 12, h); g.clip();
    if (b.axis === 'v') {
      const off = -b.anim * (h - 2), x = b.x0, top = b.y0 + off, bot = b.y1 + off;
      g.fillStyle = '#2a2224';
      for (let bx = x + 1; bx < x + w; bx += 5) g.fillRect(bx, top, 3, h);
      g.fillStyle = '#5a4c4c';
      for (let bx = x + 1; bx < x + w; bx += 5) g.fillRect(bx, top, 1, h);
      g.fillStyle = '#3a3034';
      for (let y = top + 10; y < bot - 6; y += 26) g.fillRect(x - 3, y, w + 6, 4);
      g.fillStyle = '#6a5a5a';
      for (let y = top + 10; y < bot - 6; y += 26) g.fillRect(x - 3, y, w + 6, 1);
      g.fillStyle = '#8a7c78'; // spikes
      for (let bx = x + 1; bx < x + w; bx += 5) { g.beginPath(); g.moveTo(bx, bot - 2); g.lineTo(bx + 1.5, bot + 4); g.lineTo(bx + 3, bot - 2); g.fill(); }
    } else {
      const off = b.anim * (w + 8), x = b.x0 + off, y = b.y0;
      g.fillStyle = '#2a2224'; g.fillRect(x, y, w, 4); g.fillRect(x, y + h - 4, w, 4);
      for (let gx = x; gx <= x + w - 3; gx += 6) g.fillRect(gx, y, 3, h);
      g.fillStyle = '#5a4c4c'; for (let gx = x; gx <= x + w - 3; gx += 6) g.fillRect(gx, y, 1, h);
      g.fillRect(x, y, w, 1);
    }
    g.restore();
    // a closing warning: red glow under the open bar while the countdown runs
    if (b.open && L && L.bt > 0 && b.anim > 0.9) {
      g.globalAlpha = 0.25 + 0.2 * Math.sin(t / 120);
      g.fillStyle = '#ff3020';
      if (b.axis === 'v') g.fillRect(b.x0, b.y1 - 2, w, 2); else g.fillRect(b.x0, b.y0, w, 2);
      g.globalAlpha = 1;
    }
  }
}
// dropping into the next layer: rushing streaks and a depth label
function drawFall(hx, W, H, dt, t) {
  fall.t += dt;
  const k = fall.t / fall.max;
  if (k >= 1) { fall = null; return; }
  if (!fall.streaks) fall.streaks = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), v: 0.8 + Math.random() * 1.6, l: 20 + Math.random() * 60 }));
  const fade = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
  hx.globalAlpha = 0.85 * fade; hx.fillStyle = '#070205'; hx.fillRect(0, 0, W, H);
  hx.globalAlpha = 0.5 * fade; hx.fillStyle = level.theme.glow;
  for (const s of fall.streaks) { const y = ((s.y - fall.t * s.v) % 1 + 1) % 1 * H; hx.fillRect(s.x * W, y, 2, s.l); }
  hx.globalAlpha = fade;
  txt(`LAYER ${level.stage}`, W / 2, H * 0.5, '#ffffff', 26, 'center');
  txt(`${level.stage * 333} fathoms below the gate`, W / 2, H * 0.5 + 26, '#e8c8b0', 14, 'center');
  hx.globalAlpha = 1;
}

// ---------------- Sanctuary Dome: a shimmering shield bubble that ignores walls ----------------
function drawDomes(g, t, wd) {
  for (const [, x, y, r, left] of wd) {
    if (left < 3 && Math.floor(t / 120) % 2) continue; // flickers out in the last 3s
    const pulse = 1 + Math.sin(t / 300) * 0.015, R = r * pulse;
    const grd = g.createRadialGradient(x, y, R * 0.2, x, y, R);
    grd.addColorStop(0, 'rgba(120,220,255,0.04)'); grd.addColorStop(0.85, 'rgba(120,220,255,0.12)'); grd.addColorStop(1, 'rgba(180,240,255,0.32)');
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(190,245,255,0.75)'; g.lineWidth = 1.5; g.stroke();
    // a hex shimmer band sweeping around the shell
    g.strokeStyle = 'rgba(220,250,255,0.45)'; g.lineWidth = 1;
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2 + t / 2500, a2 = a + 0.18;
      g.beginPath(); g.moveTo(x + Math.cos(a) * R * 0.9, y + Math.sin(a) * R * 0.9); g.lineTo(x + Math.cos(a2) * R * 0.9, y + Math.sin(a2) * R * 0.9); g.stroke();
    }
    // rising motes, and a healing glint on anyone inside
    if (Math.random() < 0.35) { const a = Math.random() * Math.PI * 2, d = Math.random() * R * 0.9; particles.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: 0, vy: -18, life: 0.9, max: 0.9, c: '#b8f4ff', g: 0, s: 1 }); }
    if (me && !isDead() && Math.hypot(me.x + me.w / 2 - x, me.y + me.h / 2 - y) < r && Math.random() < 0.2)
      particles.push({ x: me.x + Math.random() * me.w, y: me.y + me.h, vx: 0, vy: -30, life: 0.7, max: 0.7, c: '#7cff6a', g: 0, s: 1 });
  }
}

// ---------------- Archer: the longbow, arrows in flight, arrows stuck in walls, Focus pips ----------------
function drawBow(g, cx, cy, a, t, fl) {
  const ux = Math.cos(a), uy = Math.sin(a), px = -uy, py = ux;
  const bx = cx + ux * 5, by = cy + 1 + uy * 5;
  // limbs: a curved recurve, 9px tall, bowed away from the archer
  for (let i = -5; i <= 5; i++) {
    const bend = 2.6 - (i * i) / 10;
    g.fillStyle = Math.abs(i) >= 5 ? '#f0e0a0' : Math.abs(i) <= 1 ? '#3a2008' : '#a06a30';
    g.fillRect(Math.round(bx + px * i + ux * bend), Math.round(by + py * i + uy * bend), 1, 1);
  }
  // string, pulled back a little, with a nocked arrow pointing at the target
  g.fillStyle = 'rgba(240,240,230,0.8)';
  for (let i = -4; i <= 4; i++) { const pull = (4 - Math.abs(i)) * 0.6; g.fillRect(Math.round(bx + px * i - ux * pull), Math.round(by + py * i - uy * pull), 1, 1); }
  g.fillStyle = '#d8b080'; for (let i = -2; i < 6; i++) g.fillRect(Math.round(bx + ux * i), Math.round(by + uy * i), 1, 1);
  g.fillStyle = '#e8e8f0'; g.fillRect(Math.round(bx + ux * 6), Math.round(by + uy * 6), 1, 1);
}
function drawArrow(g, x, y, ux, uy, gold, t) {
  const px = -uy, py = ux, P = (dx, dy, c) => { g.fillStyle = c; g.fillRect(Math.round(x + dx), Math.round(y + dy), 1, 1); };
  if (gold) { // a gold streak and sparks behind a full-Focus arrow
    for (let i = 2; i < 16; i++) { g.fillStyle = `rgba(255,216,96,${0.5 * (1 - i / 16)})`; g.fillRect(Math.round(x - ux * i), Math.round(y - uy * i), 1, 1); }
    if (Math.random() < 0.5) particles.push({ x: x - ux * 4, y: y - uy * 4, vx: rnd(-15, 15), vy: rnd(-15, 15), life: 0.3, max: 0.3, c: Math.random() < 0.5 ? '#ffd860' : '#fff3b0', s: 1, g: 0 });
  } else for (let i = 8; i < 14; i++) { g.fillStyle = `rgba(230,240,220,${0.18 * (1 - (i - 8) / 6)})`; g.fillRect(Math.round(x - ux * i), Math.round(y - uy * i), 1, 1); }
  P(0, 0, gold ? '#ffffff' : '#f0f0f8'); P(-ux, -uy, gold ? '#ffe890' : '#a0a0b0'); P(-ux + px, -uy + py, '#808090'); P(-ux - px, -uy - py, '#808090');
  for (let i = 2; i < 7; i++) P(-ux * i, -uy * i, gold ? '#ffd860' : '#a07040');
  const fc = gold ? '#fff3b0' : '#e03030';
  P(-ux * 6 + px, -uy * 6 + py, fc); P(-ux * 6 - px, -uy * 6 - py, fc); P(-ux * 7 + px, -uy * 7 + py, fc); P(-ux * 7 - px, -uy * 7 - py, fc);
}
function drawStuck(g, dt) {
  for (const s of stuck) {
    s.t -= dt;
    const ux = Math.cos(s.a), uy = Math.sin(s.a), px = -uy, py = ux;
    g.globalAlpha = Math.min(1, s.t);
    if (s.axe) { drawAxe(g, s.x - ux * 4, s.y - uy * 4, s.a + Math.PI, g.globalAlpha); continue; }
    g.fillStyle = s.gold ? '#ffd860' : '#a07040';
    for (let i = 1; i < 6; i++) g.fillRect(Math.round(s.x - ux * i), Math.round(s.y - uy * i), 1, 1); // the head is buried in the wall
    g.fillStyle = s.gold ? '#fff3b0' : '#e03030';
    g.fillRect(Math.round(s.x - ux * 5 + px), Math.round(s.y - uy * 5 + py), 1, 1); g.fillRect(Math.round(s.x - ux * 5 - px), Math.round(s.y - uy * 5 - py), 1, 1);
  }
  g.globalAlpha = 1;
  stuck = stuck.filter((s) => s.t > 0);
}
function drawFocus(g, pid, x, y, w, t) {
  const n = focusOf[pid], full = n >= S.FOCUS_MAX, cx = x + w / 2, top = Math.round(y - 5);
  for (let i = 0; i < S.FOCUS_MAX; i++) {
    const on = i < n;
    g.fillStyle = full ? (Math.floor(t / 90 + i) % 3 ? '#ffd860' : '#ffffff') : on ? '#8fd14f' : 'rgba(40,60,30,0.7)';
    g.fillRect(Math.round(cx - S.FOCUS_MAX + i * 2), top, 1, 1);
  }
  if (full && Math.random() < 0.25) particles.push({ x: cx + rnd(-6, 6), y: y + rnd(0, 12), vx: 0, vy: -20, life: 0.5, max: 0.5, c: '#ffd860', s: 1, g: 0 });
}

// ---------------- Lumberjack: a hand axe, spinning in flight or stuck in the wall (blade toward angle r) ----------------
function drawAxe(g, x, y, r, alpha) {
  const ux = Math.cos(r), uy = Math.sin(r), px = -uy, py = ux, P = (dx, dy, c) => { g.fillStyle = c; g.fillRect(Math.round(x + dx), Math.round(y + dy), 1, 1); };
  for (let i = -4; i <= 2; i++) P(ux * i, uy * i, i === -4 ? '#4a2a10' : '#8a5a2a'); // haft
  for (let k = 0; k <= 2; k++) for (let j = 1; j <= 3; j++) { // wedge head on one side of the haft tip
    if (k === 0 && j === 3) continue;
    P(ux * (2 + k) - px * j, uy * (2 + k) - py * j, j === 3 || (k === 0 && j === 2) ? '#f0f4ff' : '#9aa4b4');
  }
  P(ux * 3 + px, uy * 3 + py, '#606a78'); // poll
}
function drawHeldAxe(g, cx, cy, a, t) {
  const face = Math.cos(a) >= 0 ? 1 : -1, sw = Math.sin(t / 160) * 0.15;
  drawAxe(g, cx + face * 4, cy - 1, -Math.PI / 2 + face * (0.5 + sw), 1);
}

// ---------------- telegraphs: red warnings before monster attacks land ----------------
function drawWarns(g, t, dt) {
  for (const w of warns) {
    w.t -= dt;
    const k = 1 - Math.max(0, w.t) / w.max, blink = 0.65 + 0.35 * Math.sin(t / 40), a = Math.min(1, w.t * 8) * (0.6 + 0.4 * k);
    g.save();
    g.shadowColor = '#ff2020'; g.shadowBlur = 6;
    if (w.sh === 0) { // line: a marching dashed lane, solid where the shot is about to fly
      const ux = Math.cos(w.a), uy = Math.sin(w.a), ex = w.x + ux * w.len, ey = w.y + uy * w.len;
      g.lineWidth = 2; g.lineCap = 'butt';
      g.setLineDash([4, 3]); g.lineDashOffset = -t / 25;
      g.strokeStyle = `rgba(255,40,30,${a * 0.55 * blink})`;
      g.beginPath(); g.moveTo(w.x + ux * 6, w.y + uy * 6); g.lineTo(ex, ey); g.stroke();
      g.setLineDash([]); g.strokeStyle = `rgba(255,80,50,${a})`;
      g.beginPath(); g.moveTo(w.x + ux * 6, w.y + uy * 6); g.lineTo(w.x + ux * (6 + (w.len - 6) * k), w.y + uy * (6 + (w.len - 6) * k)); g.stroke();
      // arrow head
      g.fillStyle = `rgba(255,70,40,${a * blink})`; g.beginPath();
      g.moveTo(ex + ux * 4, ey + uy * 4); g.lineTo(ex - ux * 3 - uy * 4, ey - uy * 3 + ux * 4); g.lineTo(ex - ux * 3 + uy * 4, ey - uy * 3 - ux * 4); g.fill();
    } else if (w.sh === 1) { // floor strip: a glowing danger zone where something lands
      const x0 = Math.round(w.x - w.r), x1 = Math.round(w.x + w.r), y = Math.round(w.y), hgt = 10 + Math.round(8 * k);
      const gr = g.createLinearGradient(0, y - hgt, 0, y); gr.addColorStop(0, 'rgba(255,30,20,0)'); gr.addColorStop(1, `rgba(255,40,20,${a * 0.55})`);
      g.fillStyle = gr; g.fillRect(x0, y - hgt, x1 - x0, hgt);
      g.fillStyle = `rgba(255,70,40,${a * blink})`; g.fillRect(x0, y - 2, x1 - x0, 2);
      g.fillRect(x0, y - 9, 2, 9); g.fillRect(x1 - 2, y - 9, 2, 9); g.fillRect(x0, y - 9, 4, 2); g.fillRect(x1 - 4, y - 9, 4, 2);
      // a "!" over it
      g.fillRect(Math.round(w.x) - 1, y - hgt - 9, 2, 5); g.fillRect(Math.round(w.x) - 1, y - hgt - 3, 2, 2);
    } else { // ring: the blast area, with an inner ring swelling out to the edge
      g.lineWidth = 2;
      g.fillStyle = `rgba(255,30,20,${a * 0.18})`; g.beginPath(); g.arc(w.x, w.y, w.r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = `rgba(255,50,40,${a * blink})`; g.beginPath(); g.arc(w.x, w.y, w.r, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 1; g.strokeStyle = `rgba(255,160,90,${a})`; g.beginPath(); g.arc(w.x, w.y, Math.max(1, w.r * k), 0, Math.PI * 2); g.stroke();
    }
    g.restore();
  }
  warns = warns.filter((w) => w.t > 0);
}

// ---------------- Harvest Seed orbs, Bloodlust aura ----------------
function drawOrbs(g, t, dt) {
  for (const o of orbs) {
    o.t += dt;
    const pc = o.pid === myId ? [me.x + me.w / 2, me.y + me.h / 2] : playerCenter(o.pid);
    if (o.t > 0.3 && pc) { // hang a moment, then rush home
      const dx = pc[0] - o.x, dy = pc[1] - o.y, d = Math.hypot(dx, dy) || 1, sp = 120 + 500 * (o.t - 0.3);
      o.vx = dx / d * sp; o.vy = dy / d * sp;
      if (d < 6) { o.done = true; burst(pc[0], pc[1], '#7cff6a', 10, 60, 0.5, -30); continue; }
    } else { o.vy += 200 * dt; }
    o.x += o.vx * dt; o.y += o.vy * dt;
    if (o.t > 3) o.done = true;
    const X = Math.round(o.x), Y = Math.round(o.y), pulse = 1 + Math.round(Math.sin(t / 60));
    g.fillStyle = 'rgba(124,255,106,0.3)'; g.fillRect(X - 3 - pulse, Y - 3 - pulse, 7 + pulse * 2, 7 + pulse * 2);
    g.fillStyle = '#7cff6a'; g.fillRect(X - 2, Y - 2, 5, 5); g.fillStyle = '#eaffd8'; g.fillRect(X - 1, Y - 1, 2, 2);
    if (Math.random() < 0.5) particles.push({ x: X, y: Y, vx: 0, vy: 0, life: 0.3, max: 0.3, c: '#5ad04a', s: 1, g: 0 });
  }
  orbs = orbs.filter((o) => !o.done);
}
function lustFx(pid, x, y, w, h, dt) {
  const n = lustOf[pid];
  if (Math.random() < Math.min(1, n * 0.12) * dt * 60) particles.push({ x: x + rnd(0, w), y: y + rnd(2, h), vx: rnd(-6, 6), vy: rnd(-40, -20), life: 0.45, max: 0.45, c: Math.random() < 0.6 ? '#ff2a2a' : '#ff8a5a', s: n >= 8 ? 2 : 1, g: 0 });
}
