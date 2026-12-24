// Legacy: things that outlive a run. Lore tablets (one per stage, a 12-part journal with a secret ending),
// achievements tracked across runs, and the hero skins they unlock. The server's profile (profile.js) is the
// source of truth once it answers; localStorage is the offline fallback and the cache.
'use strict';

// ---------------- the Cartographer's journal ----------------
const LORE = [
  { b: 'Furnace', t: 'The gates closed behind us like a jaw. I am keeping a record in the soft stone, so that whoever comes next will know the way down. The walls here are warm. Warmer than fire has any right to make them.' },
  { b: 'Bone', t: 'Whole galleries of bones, shelved like books, sorted by sin and by size. Nothing is broken, nothing is wasted. They are not punishing us. They are filing us.' },
  { b: 'Crypt', t: 'The flood in the crypts is warm and tastes of salt. I told the others it was groundwater. I do not think it is groundwater. It rises and falls, slowly, the way a mouth waters.' },
  { b: 'Clockwork', t: 'The gears do not keep time. They keep a pulse. I lay with my ear against a cog-wall for an hour and counted. Something down here is breathing, and the machines breathe with it.' },
  { b: 'Velvet', t: 'The velvet halls bleed when you cut them. Not paint, not dye. It closes over by morning, if there are mornings. I have stopped cutting.' },
  { b: 'Frozen', t: 'The wind in the Frozen Throat blows in, then out, then in. Always the same count. These are not rooms. I should have known from the name.' },
  { b: 'Furnace', t: 'Back in the furnace again, or a furnace like it. The fires are not for burning us; they are for breaking us down. Digestion. I wrote my name on the wall to remember it, and now I cannot read the hand.' },
  { b: 'Bone', t: 'I found one of my own tablets today, in my own hand, describing this very room. I have never been here. I have been here many times.' },
  { b: 'Crypt', t: 'Something in the deep pools hums. A lullaby. I knew the words before it reached the second verse, and I have never in my life heard it.' },
  { b: 'Clockwork', t: 'One beat for every soul it holds. When sinners fight side by side, the beat quickens; it is afraid of that. Do not go down alone.' },
  { b: 'Velvet', t: 'The bosses are its fever. Every horde, every crowned thing behind the gates: antibodies, sent to keep us from reaching the bottom. We are the sickness. Good.' },
  { b: 'Frozen', t: 'At the bottom there is a heart, black and very small, and it is afraid. You thought you were descending. You were being swallowed. Do not stop. Go down.' },
];
const ENDING = [
  'Hell was never a place. It was a mouth, and it has been eating for a very long time.',
  'The Cartographer left these tablets for whoever came next. The handwriting was always yours.',
  'You lay your hand on the black heart. It beats once more, then the gates open the other way: outward. Every soul it swallowed walks up behind you, into air.',
];

const legacy = (() => {
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const lore = new Set(load('pe_lore', []));
  const st = Object.assign({ got: {}, kills: 0, gold: 0, syn: 0, secrets: 0, best: 0, runs: 0 }, load('pe_ach', {}));
  return { lore, st, skin: Math.max(0, localStorage.getItem('pe_skin') | 0), server: false };
})();
// the server sent our profile: mirror it (and cache it locally)
function legacyFromProfile(p, fresh) {
  legacy.server = true;
  legacy.st = Object.assign({ got: {} }, p.st, { got: p.got || {} });
  legacy.lore = new Set(p.lore || []);
  if (p.skin != null && skinUnlocked(p.skin)) { legacy.skin = p.skin; localStorage.setItem('pe_skin', p.skin); }
  saveLore(); saveAch();
  for (const id of fresh || []) { const a = ACH.find((q) => q.id === id); if (a) achPop(a, SKIN_DEFS.find((sk) => sk.ach === id)); }
}
const saveLore = () => localStorage.setItem('pe_lore', JSON.stringify([...legacy.lore]));
let achDirty = false;
const saveAch = () => { localStorage.setItem('pe_ach', JSON.stringify(legacy.st)); achDirty = false; };
setInterval(() => { if (achDirty) saveAch(); }, 3000);
addEventListener('beforeunload', () => { if (achDirty) saveAch(); });

// ---------------- skins ----------------
// index matches SPR's SKINS table; `ach` is the achievement that unlocks it
const SKIN_DEFS = [
  { name: 'Classic', col: '#c8b8a8' },
  { name: 'Ashen', col: '#9a9a9a', ach: 'stage3' },
  { name: 'Bloodmoon', col: '#d02030', ach: 'butcher' },
  { name: 'Verdigris', col: '#3ac8a0', ach: 'secret' },
  { name: 'Gilded', col: '#ffcf40', ach: 'hoard' },
  { name: 'Spectral', col: '#9ff0ff', ach: 'alchemy' },
  { name: 'Hellforged', col: '#ff6a1a', ach: 'stage6' },
  { name: 'Cartographer', col: '#3050a0', ach: 'truth' },
];
function skinUnlocked(i) { const d = SKIN_DEFS[i]; return !!d && (!d.ach || !!legacy.st.got[d.ach]); }
function loreSkin() { return skinUnlocked(legacy.skin) ? legacy.skin : 0; }
function setSkin(i) {
  if (!skinUnlocked(i)) return;
  legacy.skin = i; localStorage.setItem('pe_skin', i);
  if (typeof send === 'function') send({ t: 'skin', s: i });
}

// ---------------- achievements ----------------
// v(): progress value, n: goal
// the list lives in shared.js (the server checks it too); v(): progress value, n: goal
const ACH = S.ACH.map((a) => Object.assign({}, a, { v: () => (a.k === 'lore' ? legacy.lore.size : legacy.st[a.k] || 0) }));
function achCheck() {
  if (legacy.server) return; // the server decides, and tells us what's new
  for (const a of ACH) {
    if (legacy.st.got[a.id] || a.v() < a.n) continue;
    legacy.st.got[a.id] = Date.now(); achDirty = true;
    const sk = SKIN_DEFS.find((s) => s.ach === a.id);
    achPop(a, sk);
  }
}
let achQueue = [];
function achPop(a, sk) {
  achQueue.push({ a, sk });
  if (achQueue.length === 1) achNext();
}
function achNext() {
  const q = achQueue[0]; if (!q) return;
  let el = document.getElementById('achPop');
  if (!el) { el = document.createElement('div'); el.id = 'achPop'; document.body.append(el); }
  el.innerHTML = `<div class="ak">ACHIEVEMENT UNLOCKED</div><b></b><div class="ad"></div>${q.sk ? `<div class="as">New skin: <span style="color:${q.sk.col}">${q.sk.name}</span></div>` : ''}`;
  el.querySelector('b').textContent = '★ ' + q.a.name;
  el.querySelector('.ad').textContent = q.a.desc;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  if (typeof SFX !== 'undefined') SFX.play('ach');
  setTimeout(() => { el.classList.remove('show'); achQueue.shift(); setTimeout(achNext, 400); }, 4200);
}
function achBump(k, n) { legacy.st[k] = (legacy.st[k] || 0) + n; achDirty = true; achCheck(); }
// live tracking from snapshots: stage, kills and gold deltas for me
let achLast = null;
function achSnap(s) {
  if (!myInfo || legacy.server) return;
  const kills = myInfo[18] | 0, gold = myInfo[19] | 0;
  if (achLast && achLast.id === myId && kills >= achLast.kills && gold >= achLast.gold) {
    if (kills > achLast.kills) { legacy.st.kills += kills - achLast.kills; achDirty = true; }
    if (gold > achLast.gold) { legacy.st.gold += gold - achLast.gold; achDirty = true; }
  }
  achLast = { id: myId, kills, gold };
  if (s.st > legacy.st.best) { legacy.st.best = s.st; achDirty = true; }
  if (s.inv && typeof inv !== 'undefined' && inv[myId]) {
    let n = 0; for (const k in inv[myId]) n += inv[myId][k] | 0;
    if (n > (legacy.st.items || 0)) { legacy.st.items = n; achDirty = true; }
  }
  if (achDirty) achCheck();
}
function achSecret(f) {
  if (!me || legacy.server) return;
  if (Math.hypot(f[1] - (me.x + me.w / 2), f[2] - (me.y + me.h / 2)) < 400) achBump('secrets', 1);
}
function achOver(m) { achLast = null; if (legacy.server) return; legacy.st.runs++; saveAch(); }

// ---------------- the tablet in the level ----------------
let tablet = null, loreOpen = null, loreNear = false;
function loreLoad(m) {
  tablet = m.tab ? { x: m.tab[0], y: m.tab[1], i: m.tab[2], sec: m.tab[3] } : null;
  loreClose();
}
function tabletHidden() { return !tablet || (tablet.sec >= 0 && level.hz && level.hz[tablet.sec] && !level.hz[tablet.sec].st); }
function drawTablet(g, t) {
  if (tabletHidden()) return;
  const x = Math.round(tablet.x), y = Math.round(tablet.y), unread = !legacy.lore.has(tablet.i);
  // stone slab, slightly crooked headstone shape
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x - 7, y - 1, 14, 2);
  g.fillStyle = '#3a3440'; g.fillRect(x - 6, y - 16, 12, 16); g.fillRect(x - 5, y - 17, 10, 1);
  g.fillStyle = '#5a5262'; g.fillRect(x - 5, y - 15, 10, 1); g.fillRect(x - 6, y - 16, 1, 15);
  g.fillStyle = '#26222c'; g.fillRect(x + 5, y - 15, 1, 15);
  // runes: glow while unread, faint once read
  const k = unread ? 0.6 + 0.4 * Math.sin(t / 300) : 0.25;
  g.fillStyle = unread ? `rgba(120,220,255,${k})` : 'rgba(180,170,200,0.35)';
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) if (hash(tablet.i * 7 + r, c * 3 + 1) > 0.35) g.fillRect(x - 4 + c * 3, y - 13 + r * 3, 2, 1);
  if (unread) {
    const gr = g.createRadialGradient(x, y - 8, 1, x, y - 8, 18);
    gr.addColorStop(0, `rgba(120,220,255,${0.22 * k})`); gr.addColorStop(1, 'rgba(120,220,255,0)');
    g.fillStyle = gr; g.fillRect(x - 18, y - 26, 36, 36);
    if (Math.random() < 0.05) particles.push({ x: x + rnd(-5, 5), y: y - rnd(4, 14), vx: 0, vy: -12, life: 1.2, max: 1.2, c: '#9fe8ff', s: 1, g: -10 });
  }
}
function lorePrompt(toScr, cx, fy, nearPk) {
  loreNear = false;
  if (tabletHidden()) return;
  const d = Math.hypot(tablet.x - cx, tablet.y - fy);
  if (loreOpen && d > 48) loreClose();
  if (nearPk || d > 24) return;
  for (const c of level.chests) if (!opened.has(c.id) && !hzSealed(c) && Math.hypot(c.x - cx, c.y - fy) < Math.min(26, d)) return;
  loreNear = true;
  const [x, y] = toScr(tablet.x, tablet.y - 26), ek = padIndex !== null ? padLabel('use') : keyLabel('use');
  const unread = !legacy.lore.has(tablet.i);
  txt(unread ? 'lore tablet' : 'lore tablet (read)', x, y - 16, unread ? '#9fe8ff' : '#9a90a8', 11, 'center');
  txt(ek + (loreOpen ? ' Close' : ' Read'), x, y, '#fff', 13, 'center');
}
// called from doUse(): true when the tablet took the press
function loreUse() {
  if (loreOpen) { loreClose(); return true; }
  if (!loreNear || !tablet) return false;
  loreRead(tablet.i);
  return true;
}
function loreBox() {
  let el = document.getElementById('loreBox');
  if (!el) {
    el = document.createElement('div'); el.id = 'loreBox'; el.className = 'hidden';
    el.innerHTML = '<div class="lk"></div><p class="lt"></p><div class="ls">&mdash; the Cartographer</div><div class="lh"></div>';
    el.onclick = loreClose;
    document.body.append(el);
  }
  return el;
}
function loreRead(i) {
  const first = !legacy.lore.has(i);
  legacy.lore.add(i); saveLore();
  if (first && legacy.server && typeof send === 'function') send({ t: 'lore', i });
  const el = loreBox(), L = LORE[i];
  el.querySelector('.lk').textContent = `FRAGMENT ${i + 1} / ${LORE.length} · ${L.b.toUpperCase()}`;
  el.querySelector('.lt').textContent = L.t;
  el.querySelector('.lh').textContent = `${padIndex !== null ? padLabel('use') : keyLabel('use')} or walk away to close`;
  el.classList.remove('hidden');
  loreOpen = { i, ending: first && legacy.lore.size === LORE.length };
  if (typeof SFX !== 'undefined') SFX.play('ui');
  if (first) { toast(`Journal: fragment ${legacy.lore.size}/${LORE.length}`, 2600); achCheck(); }
}
function loreClose() {
  const el = document.getElementById('loreBox');
  if (el) el.classList.add('hidden');
  const end = loreOpen && loreOpen.ending;
  loreOpen = null;
  if (end) showEnding();
}
function showEnding() {
  let el = document.getElementById('loreEnd');
  if (!el) {
    el = document.createElement('div'); el.id = 'loreEnd';
    el.innerHTML = '<h2>THE TRUTH BELOW</h2>' + ENDING.map((p) => `<p>${p}</p>`).join('') +
      '<div class="le">SECRET ENDING &middot; You are the Cartographer.<br>Unlocked: Cartographer skin</div><button class="btn">Go down</button>';
    el.querySelector('button').onclick = () => el.remove();
    document.body.append(el);
  }
  if (typeof SFX !== 'undefined') SFX.play('stage');
}

// ---------------- the Legacy page in the menu ----------------
function legacyRender() {
  const root = document.getElementById('legacy'); if (!root) return;
  const got = ACH.filter((a) => legacy.st.got[a.id]).length;
  let h = `<h3>Skins <span class="lgn">pick one; it shows on every hero</span></h3><div class="skins">`;
  SKIN_DEFS.forEach((s, i) => {
    const ok = skinUnlocked(i), a = s.ach && ACH.find((q) => q.id === s.ach);
    h += `<button class="skin${ok ? '' : ' locked'}${loreSkin() === i ? ' sel' : ''}" data-skin="${i}" data-nav title="${ok ? s.name : 'Locked: ' + (a ? a.desc : '')}">
      <canvas width="20" height="20"></canvas><span style="color:${ok ? s.col : '#666'}">${ok ? s.name : '???'}</span></button>`;
  });
  h += `</div><h3>Achievements <span class="lgn">${got} / ${ACH.length}</span></h3><div class="achs">`;
  for (const a of ACH) {
    const ok = legacy.st.got[a.id], v = Math.min(a.n, a.v()), sk = SKIN_DEFS.find((s) => s.ach === a.id);
    h += `<div class="ach${ok ? ' ok' : ''}"><b>${ok ? '★' : '☆'} ${a.name}</b><span>${a.desc}${sk ? ` · unlocks <i style="color:${sk.col}">${a.id === 'truth' && !ok ? '???' : sk.name}</i>` : ''}</span>
      <div class="abar"><i style="width:${(v / a.n) * 100}%"></i></div><em>${v.toLocaleString()} / ${a.n.toLocaleString()}</em></div>`;
  }
  if (typeof profCard === 'function') h = profCard() + h;
  h += `</div><h3>The Cartographer's Journal <span class="lgn">${legacy.lore.size} / ${LORE.length} fragments · one tablet per stage</span></h3><div class="jour">`;
  LORE.forEach((L, i) => {
    const ok = legacy.lore.has(i);
    h += `<div class="jf${ok ? '' : ' unk'}"><div class="lk">${i + 1}. ${ok ? L.b : '???'}</div><p>${ok ? L.t : 'An unread tablet waits somewhere in stage ' + (i + 1) + ' (or ' + (i + 13) + ', or ' + (i + 25) + '...).'}</p></div>`;
  });
  h += '</div>';
  if (legacy.lore.size === LORE.length) h += '<button class="btn" id="rereadEnd" data-nav>Read the ending again</button>';
  root.innerHTML = h;
  for (const b of root.querySelectorAll('.skin')) {
    const i = +b.dataset.skin, cv = b.querySelector('canvas'), g = cv.getContext('2d');
    const cls = S.CLASSES[selCls] ? selCls : 'gunner', s = i ? SPR.skin(cls, 0, i) : SPR.get(cls, 0);
    g.imageSmoothingEnabled = false;
    if (!skinUnlocked(i)) g.filter = 'brightness(0.15)';
    g.drawImage(s.r, Math.round(10 - s.width / 2), 20 - s.height);
    b.onclick = () => { if (skinUnlocked(i)) { setSkin(i); legacyRender(); if (typeof SFX !== 'undefined') SFX.play('ui'); } };
  }
  const rr = document.getElementById('rereadEnd'); if (rr) rr.onclick = showEnding;
}
