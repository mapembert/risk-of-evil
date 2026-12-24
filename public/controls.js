// Control layouts: keyboard and controller presets, an on-screen drawing of whichever device you're using
// (keyboard until a controller connects), with the keys/buttons you press lit up live.
// Classic script loaded before client.js; the functions here run later, once client.js globals exist.

// ---------------- controller ----------------
// Standard-mapping button numbers: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Start, 12-15 D-pad.
const PAD_MAPS = [
  { name: 'Classic', desc: 'Face buttons for everything, with the triggers as spares. RB switches weapon.',
    jump: [0], fire: [2, 7], alt: [1, 6], equip: [3], use: [4], swap: [5], ult: [11], ping: [10] },
  { name: 'Shooter', desc: 'Shoot with the triggers. X opens chests and picks up loot, Y switches weapon.',
    jump: [0], fire: [7], alt: [6, 1], equip: [5], use: [2, 4], swap: [3], ult: [11], ping: [10] },
  { name: 'Face', desc: 'X fire, Y ability, B equipment. RB opens chests and picks up loot, LB switches weapon.',
    jump: [0], fire: [2, 7], alt: [3, 6], equip: [1], use: [5], swap: [4], ult: [11], ping: [10] },
  { name: 'Bumper Jump', desc: 'Jump with LB so you can jump and fire (RT) at the same time without moving your thumb. B switches weapon.',
    jump: [4, 0], fire: [7, 2], alt: [6], equip: [5], use: [3], swap: [1], ult: [11], ping: [10] },
];
const ACTIONS = {
  jump: { name: 'Jump', col: '#9fe080' }, fire: { name: 'Fire', col: '#ff7a4a' }, alt: { name: 'Ability', col: '#c080ff' },
  equip: { name: 'Equipment', col: '#ffcf40' }, use: { name: 'Open / take', col: '#7fd8ff' }, swap: { name: 'Switch gun', col: '#ff8fc8' },
  ult: { name: 'Ultimate', col: '#ff3a5a' }, ping: { name: 'Ping', col: '#40fff0' },
  stats: { name: 'Stats page', col: '#e8dccc' }, mute: { name: 'Mute', col: '#a08a80' }, move: { name: 'Move / climb', col: '#e8dccc' },
};
const PAD_BTN = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Start', 'LS', 'RS'];
const clampIdx = (v, n) => Math.min(n - 1, Math.max(0, v | 0));
let padMap = clampIdx(+localStorage.getItem('pe_padmap') || 0, PAD_MAPS.length);

function padActionOf(b) {
  if (b === 8) return 'stats';
  if (b === 9) return 'mute';
  const M = PAD_MAPS[padMap];
  for (const a of ['jump', 'fire', 'alt', 'equip', 'use', 'swap', 'ult', 'ping']) if (M[a].includes(b)) return a;
  return null;
}
function padLabel(action) { return '[' + PAD_BTN[PAD_MAPS[padMap][action][0]] + ']'; }
function padSummary() {
  const M = PAD_MAPS[padMap], j = (a) => M[a].map((b) => `<b>${PAD_BTN[b]}</b>`).join('/');
  return `stick/D-pad move &middot; ${j('jump')} jump &middot; ${j('fire')} fire &middot; ${j('alt')} ability &middot; ${j('equip')} equipment &middot; ${j('use')} open / take &middot; ${j('swap')} switch weapon &middot; <b>RS click</b> ultimate &middot; <b>LS click</b> ping &middot; <b>View</b> stats &middot; <b>Start</b> mute`;
}

// ---------------- keyboard ----------------
// l/r/u/d move & climb, j jump. In every layout the left mouse button fires and the right one uses the ability;
// the mouse layout also aims at the cursor.
const KEY_MAPS = [
  { name: 'Classic', desc: 'WASD or arrows to move, Space jump. Fire with left click, J or Z; ability with right click, K or X; equipment C/Q/L; E to open and take; R, I or the mouse wheel switches weapon. F unleashes your ultimate, T (or middle click) pings.',
    l: ['KeyA', 'ArrowLeft'], r: ['KeyD', 'ArrowRight'], u: ['KeyW', 'ArrowUp'], d: ['KeyS', 'ArrowDown'], j: ['Space'],
    fire: ['KeyJ', 'KeyZ'], alt: ['KeyK', 'KeyX', 'ShiftLeft', 'ShiftRight'], equip: ['KeyC', 'KeyQ', 'KeyL'], use: ['KeyE'], swap: ['KeyR', 'KeyI'], ult: ['KeyF', 'KeyU'], ping: ['KeyT'] },
  { name: 'Arrows', desc: 'Right hand on the arrows, left hand resting on Z X C V with the thumb on Space. Index finger fires (V), middle finger ability (C), ring finger equipment (X), pinky switches weapon (Z), and the index finger reaches over to B to open / take. F is the ultimate, D pings. Left/right click also fire/ability.',
    l: ['ArrowLeft'], r: ['ArrowRight'], u: ['ArrowUp'], d: ['ArrowDown'], j: ['Space'],
    fire: ['KeyV'], alt: ['KeyC'], equip: ['KeyX'], use: ['KeyB'], swap: ['KeyZ'], ult: ['KeyF'], ping: ['KeyD'] },
  { name: 'WASD + Mouse aim', desc: 'Aim with the mouse: you face and shoot toward the crosshair, great for hitting flyers. Left click fires, right click (or Shift) is your ability. WASD move, Space jump, Q equipment, E open / take, R or the mouse wheel switches weapon, F ultimate, T or middle click pings.',
    l: ['KeyA'], r: ['KeyD'], u: ['KeyW'], d: ['KeyS'], j: ['Space'],
    fire: [], alt: ['ShiftLeft'], equip: ['KeyQ'], use: ['KeyE'], swap: ['KeyR'], ult: ['KeyF'], ping: ['KeyT'], mouse: true },
];
let keyMap = clampIdx(+localStorage.getItem('pe_keymap') || 0, KEY_MAPS.length);
const KEY_NAME = (c) => ({ Space: 'Space', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', ShiftLeft: 'Shift', ShiftRight: 'R-Shift', Escape: 'Esc' }[c] || c.replace(/^Key|^Digit/, ''));
// code -> held-key name used by client.js (l, r, u, d, j, fire, alt)
function buildKeyMap() {
  const M = KEY_MAPS[keyMap], out = {};
  for (const a of ['l', 'r', 'u', 'd', 'j', 'fire', 'alt']) for (const c of M[a]) out[c] = a;
  return out;
}
function keyIs(action, code) { return (KEY_MAPS[keyMap][action] || []).includes(code); }
function keyLabel(action) { const M = KEY_MAPS[keyMap]; return (M[action] || []).length ? '[' + KEY_NAME(M[action][0]) + ']' : action === 'fire' ? '[Click]' : '[?]'; }
function keyActionOf(code) {
  if (code === 'Escape') return 'stats';
  if (code === 'KeyM') return 'mute';
  const M = KEY_MAPS[keyMap];
  if (M.j.includes(code)) return 'jump';
  for (const a of ['l', 'r', 'u', 'd']) if (M[a].includes(code)) return 'move';
  for (const a of ['fire', 'alt', 'equip', 'use', 'swap', 'ult', 'ping']) if (M[a].includes(code)) return a;
  return null;
}
const mouseHeld = [], keysHeld = new Set();
const mousePos = { x: 0, y: 0, seen: false };
const mouseAimOn = () => !!KEY_MAPS[keyMap].mouse && mousePos.seen;
addEventListener('mousemove', (e) => { mousePos.x = e.clientX; mousePos.y = e.clientY; mousePos.seen = true; });
// mouse buttons: left fires, right uses the ability (every layout)
addEventListener('mousedown', (e) => {
  mouseHeld[e.button] = true; liveRedraw();
  if (typeof screen === 'undefined' || screen !== 'game') return;
  if (typeof statsOpen !== 'undefined' && statsOpen) return;
  if (e.button === 0) keys.fire = true;
  if (e.button === 2) { if (!keys.alt) input.altPress = true; keys.alt = true; }
  if (e.button === 1) { e.preventDefault(); if (typeof doPing === 'function') doPing(); }
});
addEventListener('mouseup', (e) => {
  mouseHeld[e.button] = false; liveRedraw();
  if (typeof keys === 'undefined') return;
  if (e.button === 0) keys.fire = false;
  if (e.button === 2) keys.alt = false;
});
// the mouse wheel switches weapon (every layout)
let wheelT = 0;
addEventListener('wheel', (e) => {
  if (typeof screen === 'undefined' || screen !== 'game' || (typeof statsOpen !== 'undefined' && statsOpen)) return;
  const now = performance.now(); if (now - wheelT < 250 || Math.abs(e.deltaY) < 1) return;
  wheelT = now; if (typeof doSwap === 'function') doSwap();
}, { passive: true });
addEventListener('keydown', (e) => { if (!keysHeld.has(e.code)) { keysHeld.add(e.code); liveRedraw(); } });
addEventListener('keyup', (e) => { keysHeld.delete(e.code); liveRedraw(); });
addEventListener('blur', () => { keysHeld.clear(); mouseHeld.length = 0; });

// ---------------- the controls panels ----------------
const ctrlUIs = [];
let padConnected = false;
function setPadMap(i, quiet) {
  padMap = (i + PAD_MAPS.length) % PAD_MAPS.length;
  localStorage.setItem('pe_padmap', padMap);
  refreshCtrlUIs();
  if (!quiet) { if (typeof SFX !== 'undefined') SFX.play('ui'); if (typeof toast === 'function') toast(`Controller layout: ${PAD_MAPS[padMap].name}`, 1400); }
}
function setKeyMap(i, quiet) {
  keyMap = (i + KEY_MAPS.length) % KEY_MAPS.length;
  localStorage.setItem('pe_keymap', keyMap);
  if (typeof KEYMAP !== 'undefined') KEYMAP = buildKeyMap();
  if (typeof keys !== 'undefined') for (const k in keys) keys[k] = false;
  if (typeof cv !== 'undefined' && typeof screen !== 'undefined' && screen === 'game') cv.style.cursor = KEY_MAPS[keyMap].mouse ? 'crosshair' : 'none';
  refreshCtrlUIs();
  if (!quiet) { if (typeof SFX !== 'undefined') SFX.play('ui'); if (typeof toast === 'function') toast(`Keyboard layout: ${KEY_MAPS[keyMap].name}`, 1400); }
}
// builds a controls panel (title, layout buttons, drawing, description) into the element with this id
function controlsUI(id) {
  const root = document.getElementById(id); if (!root) return;
  root.innerHTML = '';
  const head = document.createElement('div'); head.className = 'ctrlhead';
  const btns = document.createElement('div'); btns.className = 'padmaps';
  const cv = document.createElement('canvas'); cv.width = 560; cv.height = 268; cv.className = 'paddiagram';
  const desc = document.createElement('div'); desc.className = 'desc';
  // music / sound switches: the settings are remembered, so make them visible
  const snd = document.createElement('div'); snd.className = 'sndrow';
  const mb = document.createElement('button'), sb = document.createElement('button');
  mb.type = sb.type = 'button';
  mb.onclick = () => { SFX.init(); SFX.toggleMusic(); refreshSound(); };
  sb.onclick = () => { SFX.init(); SFX.toggleMute(); refreshSound(); };
  snd.append(mb, sb);
  root.append(head, btns, cv, desc, snd);
  ctrlUIs.push({ root, head, btns, cv, desc, mb, sb, mode: null });
  refreshSound();
  refreshCtrlUIs();
}
function refreshCtrlUIs(held) {
  const mode = padConnected ? 'pad' : 'kb', maps = mode === 'pad' ? PAD_MAPS : KEY_MAPS, cur = mode === 'pad' ? padMap : keyMap;
  for (const u of ctrlUIs) {
    if (u.mode !== mode) { // device changed: rebuild the layout buttons
      u.mode = mode; u.btns.innerHTML = '';
      maps.forEach((M, i) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = M.name; b.dataset.i = i;
        b.onclick = () => (u.mode === 'pad' ? setPadMap : setKeyMap)(i);
        u.btns.append(b);
      });
      u.head.innerHTML = mode === 'pad'
        ? '<b>🎮 Controller layout</b> <span class="desc">D-pad up/down picks</span>'
        : '<b>⌨ Keyboard layout</b> <span class="desc">plug in a controller to switch</span>';
    }
    for (const b of u.btns.children) b.classList.toggle('sel', +b.dataset.i === cur);
    u.desc.textContent = maps[cur].desc;
    if (mode === 'pad') drawPadDiagram(u.cv, held); else drawKeyDiagram(u.cv);
  }
  for (const el of document.getElementsByClassName ? document.getElementsByClassName('padLine') : []) el.innerHTML = padSummary();
}
function refreshSound() {
  if (typeof SFX === 'undefined') return;
  const m = SFX.musicOn ? '🎵 Music: on (N)' : '🔇 Music: OFF (N)', s = SFX.muted ? '🔇 Sound: OFF (M)' : '🔊 Sound: on (M)';
  for (const u of ctrlUIs) {
    if (u.mb.textContent !== m) { u.mb.textContent = m; u.mb.classList.toggle('off', !SFX.musicOn); }
    if (u.sb.textContent !== s) { u.sb.textContent = s; u.sb.classList.toggle('off', SFX.muted); }
  }
}
const uiVisible = (u) => u.root.offsetParent !== null;
function liveRedraw() { for (const u of ctrlUIs) if (u.mode === 'kb' && uiVisible(u)) drawKeyDiagram(u.cv); }

// ---------------- drawing: keyboard ----------------
const KB_U = 28, KB_G = 3;
const KB_KEYS = (() => {
  const out = [];
  const row = (y, x0, list) => {
    let x = x0;
    for (const k of list) {
      const [code, label, w = 1] = typeof k === 'string' ? ['Key' + k, k] : k;
      const px = w * KB_U + (w - 1) * KB_G;
      out.push({ code, label, x, y, w: px });
      x += px + KB_G;
    }
  };
  const L = 12, T = 14, R = KB_U + KB_G;
  row(T, L, [['Escape', 'Esc']]);
  row(T + R, L, [['Tab', 'Tab', 1.5], ...'QWERTYUIOP']);
  row(T + 2 * R, L, [['CapsLock', 'Caps', 1.8], ...'ASDFGHJKL']);
  row(T + 3 * R, L, [['ShiftLeft', 'Shift', 2.3], ...'ZXCVBNM', ['ShiftRight', 'Shift', 1.7]]);
  row(T + 4 * R, L, [['ControlLeft', 'Ctrl', 1.5], ['AltLeft', 'Alt', 1.3], ['Space', 'Space', 6.4], ['AltRight', 'Alt', 1.3]]);
  const ax = 368;
  row(T + 3 * R, ax + R, [['ArrowUp', '↑']]);
  row(T + 4 * R, ax, [['ArrowLeft', '←'], ['ArrowDown', '↓'], ['ArrowRight', '→']]);
  return out;
})();
function drawKeyDiagram(cv) {
  const g = cv.getContext('2d'); if (!g) return;
  const W = cv.width, H = cv.height, M = KEY_MAPS[keyMap];
  g.clearRect(0, 0, W, H);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const k of KB_KEYS) {
    const a = keyActionOf(k.code), A = a ? ACTIONS[a] : null, held = keysHeld.has(k.code);
    g.fillStyle = held ? '#ffffff' : A ? A.col : '#241c22';
    g.fillRect(k.x, k.y, k.w, KB_U);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(k.x, k.y + KB_U - 4, k.w, 4);
    g.strokeStyle = '#0a0608'; g.lineWidth = 1; g.strokeRect(k.x + 0.5, k.y + 0.5, k.w - 1, KB_U - 1);
    g.font = `bold ${k.label.length > 2 ? 10 : 13}px "Courier New", monospace`;
    g.fillStyle = A || held ? '#140a0e' : '#6a5a58';
    g.fillText(k.label, k.x + k.w / 2, k.y + KB_U / 2 - 1);
  }
  // the mouse (only does something in the mouse layout)
  const mx = 512, my = 46, mf = true;
  g.strokeStyle = '#0a0608'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(mx - 24, my + 14); g.lineTo(mx - 24, my + 60); g.quadraticCurveTo(mx - 24, my + 92, mx, my + 92); g.quadraticCurveTo(mx + 24, my + 92, mx + 24, my + 60); g.lineTo(mx + 24, my + 14); g.closePath();
  g.fillStyle = '#241c22'; g.fill(); g.stroke();
  const half = (side, a, held) => {
    g.beginPath(); g.moveTo(mx, my - 12); g.lineTo(mx, my + 14); g.lineTo(mx + side * 24, my + 14); g.quadraticCurveTo(mx + side * 24, my - 12, mx, my - 12); g.closePath();
    g.fillStyle = held ? '#ffffff' : a ? ACTIONS[a].col : '#3a3038'; g.fill(); g.stroke();
  };
  half(-1, mf ? 'fire' : null, mf && mouseHeld[0]); half(1, mf ? 'alt' : null, mf && mouseHeld[2]);
  g.font = 'bold 10px "Courier New", monospace'; g.fillStyle = mf ? '#e8dccc' : '#5a4a48';
  g.fillText(M.mouse ? 'mouse + aim' : 'mouse', mx, my + 104);
  // legend
  const list = [['move', [...M.l, ...M.r, ...M.u, ...M.d]], ['jump', M.j], ['fire', M.fire], ['alt', M.alt], ['equip', M.equip], ['use', M.use], ['swap', M.swap], ['ult', M.ult], ['ping', M.ping], ['stats', ['Escape']], ['mute', ['KeyM']]];
  g.textAlign = 'left';
  list.forEach(([a, codes], i) => {
    const x = 12 + (i % 2) * 290, y = 176 + Math.floor(i / 2) * 16;
    let names = [...new Set(codes.map(KEY_NAME))].join(' ');
    if (a === 'fire') names = names ? 'LMB ' + names : 'Left mouse';
    if (a === 'alt') names = 'RMB ' + names;
    if (a === 'swap') names += ' Wheel';
    if (a === 'ping') names += ' MMB';
    g.fillStyle = ACTIONS[a].col; g.fillRect(x, y - 5, 10, 10);
    g.font = 'bold 12px "Courier New", monospace'; g.fillText(ACTIONS[a].name, x + 16, y);
    g.fillStyle = '#c9b0a0'; g.font = '12px "Courier New", monospace'; g.fillText(names, x + 124, y);
  });
  g.textBaseline = 'alphabetic';
}

// ---------------- drawing: controller ----------------
function drawPadDiagram(cv, held) {
  const g = cv.getContext('2d'); if (!g) return;
  const W = cv.width, H = cv.height, cx = W / 2, top = 60;
  g.clearRect(0, 0, W, H);
  const on = (b) => held && held[b];
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const P = {
    6: [cx - 80, top - 40], 7: [cx + 80, top - 40],           // triggers
    4: [cx - 80, top - 19], 5: [cx + 80, top - 19],           // bumpers
    ls: [cx - 72, top + 42], dp: [cx - 38, top + 92], rs: [cx + 38, top + 92],
    3: [cx + 72, top + 24], 2: [cx + 56, top + 40], 1: [cx + 88, top + 40], 0: [cx + 72, top + 56],
    8: [cx - 22, top + 40], 9: [cx + 22, top + 40],
  };
  const left = [[6, 'LT'], [4, 'LB'], [8, 'View'], ['ls', 'L stick'], [2, 'X'], ['dp', 'D-pad']];
  const right = [[7, 'RT'], [5, 'RB'], [9, 'Start'], [3, 'Y'], [1, 'B'], [0, 'A']];
  const actOf = (k) => (k === 'ls' || k === 'dp' ? 'move' : k === 'rs' ? null : padActionOf(k));
  for (const b of [6, 7]) { const [x, y] = P[b]; rr(x - 22, y - 12, 44, 26, 8); g.fillStyle = on(b) ? '#e8e0d8' : '#3a3440'; g.fill(); g.strokeStyle = '#141018'; g.lineWidth = 2; g.stroke(); }
  for (const b of [4, 5]) { const [x, y] = P[b]; rr(x - 30, y - 7, 60, 14, 6); g.fillStyle = on(b) ? '#e8e0d8' : '#4a4452'; g.fill(); g.stroke(); }
  g.beginPath();
  g.moveTo(cx - 70, top - 8);
  g.bezierCurveTo(cx - 30, top - 14, cx + 30, top - 14, cx + 70, top - 8);
  g.bezierCurveTo(cx + 125, top - 6, cx + 140, top + 60, cx + 150, top + 140);
  g.bezierCurveTo(cx + 155, top + 175, cx + 110, top + 185, cx + 95, top + 150);
  g.bezierCurveTo(cx + 85, top + 125, cx + 60, top + 118, cx, top + 118);
  g.bezierCurveTo(cx - 60, top + 118, cx - 85, top + 125, cx - 95, top + 150);
  g.bezierCurveTo(cx - 110, top + 185, cx - 155, top + 175, cx - 150, top + 140);
  g.bezierCurveTo(cx - 140, top + 60, cx - 125, top - 6, cx - 70, top - 8);
  g.closePath();
  const grad = g.createLinearGradient ? g.createLinearGradient(0, top - 10, 0, top + 180) : null;
  if (grad) { grad.addColorStop(0, '#4a4452'); grad.addColorStop(1, '#25202a'); }
  g.fillStyle = grad || '#3a3440'; g.fill(); g.strokeStyle = '#141018'; g.lineWidth = 3; g.stroke();
  g.font = 'bold 13px "Courier New", monospace';
  g.textBaseline = 'middle';
  const rowY = (i) => 16 + i * 40;
  const label = (list, side) => list.forEach(([k, nm], i) => {
    const a = actOf(k), A = a ? ACTIONS[a] : null, y = rowY(i), [bx, by] = P[k];
    const lx = side < 0 ? 108 : W - 108;
    g.strokeStyle = A ? 'rgba(232,220,204,0.35)' : 'rgba(232,220,204,0.12)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(lx, y); g.lineTo(bx + (side < 0 ? -10 : 10) * (k === 'ls' || k === 'dp' ? 1.6 : 1), by); g.stroke();
    g.textAlign = side < 0 ? 'right' : 'left';
    g.fillStyle = '#a08a80'; g.fillText(nm, lx, y - 8);
    const lit = typeof k === 'number' && on(k);
    g.fillStyle = lit ? '#ffffff' : A ? A.col : '#5a4a48'; g.fillText(A ? A.name : '-', lx, y + 7);
  });
  label(left, -1); label(right, 1);
  for (const k of ['ls', 'rs']) {
    const [x, y] = P[k];
    g.beginPath(); g.arc(x, y, 15, 0, Math.PI * 2); g.fillStyle = '#18141c'; g.fill();
    g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fillStyle = '#3c3644'; g.fill(); g.strokeStyle = '#5a5464'; g.lineWidth = 2; g.stroke();
  }
  { const [x, y] = P.dp; g.fillStyle = '#18141c'; g.fillRect(x - 13, y - 4.5, 26, 9); g.fillRect(x - 4.5, y - 13, 9, 26);
    g.fillStyle = '#3c3644'; g.fillRect(x - 11, y - 3, 22, 6); g.fillRect(x - 3, y - 11, 6, 22);
    for (const [b, dx, dy] of [[12, 0, -8], [13, 0, 8], [14, -8, 0], [15, 8, 0]]) if (on(b)) { g.fillStyle = '#e8e0d8'; g.fillRect(x + dx - 3, y + dy - 3, 6, 6); } }
  for (const b of [8, 9]) { const [x, y] = P[b]; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fillStyle = on(b) ? '#e8e0d8' : '#18141c'; g.fill(); }
  g.font = 'bold 10px "Courier New", monospace'; g.textAlign = 'center';
  for (const [k, b] of [['ls', 10], ['rs', 11]]) { const a = padActionOf(b); if (!a) continue; const [x, y] = P[k]; g.fillStyle = on(b) ? '#ffffff' : ACTIONS[a].col; g.fillText('click: ' + ACTIONS[a].name, x + (k === 'rs' ? 30 : -10), y + 26); }
  g.beginPath(); g.arc(cx, top + 14, 9, 0, Math.PI * 2); g.fillStyle = '#18141c'; g.fill(); g.strokeStyle = '#9fe080'; g.lineWidth = 1.5; g.stroke();
  const FACE = { 0: '#4fbf4f', 1: '#e04848', 2: '#4a8ae8', 3: '#e8c440' };
  for (const b of [0, 1, 2, 3]) {
    const [x, y] = P[b];
    g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fillStyle = on(b) ? '#ffffff' : '#18141c'; g.fill();
    g.strokeStyle = FACE[b]; g.lineWidth = 2; g.stroke();
    g.fillStyle = on(b) ? '#18141c' : FACE[b]; g.textAlign = 'center'; g.font = 'bold 11px "Courier New", monospace'; g.fillText(PAD_BTN[b], x, y + 1);
  }
  g.font = 'bold 10px "Courier New", monospace'; g.textAlign = 'center';
  for (const b of [4, 5, 6, 7]) { const [x, y] = P[b]; g.fillStyle = on(b) ? '#18141c' : '#c9b0a0'; g.fillText(PAD_BTN[b], x, y + 1); }
  g.textBaseline = 'alphabetic';
}

// Which connected "gamepad" is the real controller? Some Bluetooth keyboards, mice and headsets
// announce themselves as gamepads (for media keys); an Xbox/PlayStation pad has the standard
// layout, 16+ buttons and two sticks, so it always outranks them.
function padScore(p) {
  if (!p || !p.connected) return -1;
  const fake = /keyboard|mouse|headset|consumer control|remote|keypad/i.test(p.id);
  if (fake && p.mapping !== 'standard') return -1; // not a controller at all: never use it
  return (p.mapping === 'standard' ? 8 : 0) + (p.buttons.length >= 16 ? 4 : 0) + (p.axes.length >= 4 ? 2 : 0)
    + (/xbox|xinput|045e|playstation|dualsense|dualshock|054c|gamepad|controller/i.test(p.id) ? 3 : 0)
    - (/keyboard|mouse|headset|consumer control|remote/i.test(p.id) ? 10 : 0);
}
function bestPad(pads) {
  let best = null, bs = -0.5;
  for (const p of pads || []) { const s = padScore(p); if (s > bs) { bs = s; best = p; } }
  return best;
}
function listPads() { try { return navigator.getGamepads ? Array.from(navigator.getGamepads() || []) : []; } catch (e) { return []; } }

// watch for a controller connecting/disconnecting; light up held buttons while a panel is on screen
setInterval(() => {
  const gp = (typeof padIndex !== 'undefined' && padIndex !== null && listPads()[padIndex]) || bestPad(listPads());
  refreshSound();
  if (!!gp !== padConnected) { padConnected = !!gp; refreshCtrlUIs(); }
  if (!gp || !ctrlUIs.some(uiVisible)) return;
  const held = gp.buttons.map((b) => !!(b && (b.pressed || b.value > 0.4)));
  for (const u of ctrlUIs) if (uiVisible(u)) drawPadDiagram(u.cv, held);
}, 80);
