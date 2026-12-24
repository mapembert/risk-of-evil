'use strict';
// Risk of Evil front end: title splash, first-start naming, main menu with pages, lobby pop-ups,
// keyboard/controller navigation of every menu, and the animated title-screen scene drawn behind it all.

const ABILITY = { brute: 'Quake Slam', stalker: 'Pounce', wisp: 'Blink', gunner: 'Grenade', ninja: 'Shadow Step', tinker: 'Turret', hexer: 'Hex Nova', archer: 'Arrow Rain', lumberjack: 'Timber!' };
const PAGES = { play: 'Play', heroes: 'Heroes', controls: 'Controls', howto: 'How to play', legacy: 'Legacy', records: 'Records', music: 'Soundtrack', settings: 'Settings' };
let menuState = sessionStorage.getItem('pe_rejoin') || sessionStorage.getItem('pe_splashed') ? 'title' : 'splash';
let paneOpen = null, paneFrom = null, navMode = false;

// ---------------- splash / first start / title ----------------
function menuStage(st) {
  menuState = st;
  $('splash').classList.toggle('hidden', st !== 'splash');
  $('firstRun').classList.toggle('hidden', st !== 'first');
  $('title').classList.toggle('hidden', st !== 'title');
  if (st === 'first') { $('firstName').value = localStorage.getItem('pe_name') || ''; setTimeout(() => $('firstName').focus(), 50); }
  if (st === 'title') {
    const t = $('title'); t.classList.remove('fadein'); void t.offsetWidth; t.classList.add('fadein');
    updateProfile(); menuHints();
    if (!paneOpen) focusEl(document.querySelector('.mi'), navMode);
  }
}
function dismissSplash() {
  if (menuState !== 'splash' || screen !== 'menu') return;
  sessionStorage.setItem('pe_splashed', '1');
  SFX.init(); SFX.play('ui');
  const sp = $('splash'); sp.classList.add('fadeout');
  setTimeout(() => { sp.classList.remove('fadeout'); menuStage(localStorage.getItem('pe_name') ? 'title' : 'first'); }, 420);
  menuState = 'leaving';
}
$('splash').addEventListener('pointerdown', dismissSplash);
$('firstGo').onclick = () => {
  const n = $('firstName').value.trim();
  if (!n) { toast('Type a name first'); $('firstName').focus(); return; }
  $('name').value = n; myName(); SFX.play('ui'); menuStage('title');
};
$('firstName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('firstGo').click(); } });

function heroArt(cv, cls, px) {
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, cv.width, cv.height);
  if (cls === 'random') { g.fillStyle = '#ffcf40'; g.font = `bold ${cv.height * 0.8}px monospace`; g.textAlign = 'center'; g.fillText('?', cv.width / 2, cv.height * 0.82); return; }
  const s = SPR.get(cls, 0), k = px || 1;
  g.drawImage(s.r, Math.round(cv.width / 2 - s.width * k / 2), cv.height - s.height * k - (k > 1 ? 2 * k : 0), s.width * k, s.height * k);
}
function heroName(k) { return k === 'random' ? 'Random' : S.CLASSES[k].name; }
function updateProfile() {
  $('profName').textContent = (($('name').value || '').trim() || localStorage.getItem('pe_name') || 'Sinner');
  $('profHero').textContent = '· ' + heroName(selCls);
  heroArt($('profCv'), selCls);
}
// called by classPicker's refresh (client.js) whenever the chosen hero changes
function onHeroPicked() {
  if (!$('heroDetail')) return;
  const k = selCls, C = k === 'random' ? null : S.CLASSES[k];
  heroArt($('heroBig'), k, 2);
  $('hdName').textContent = heroName(k);
  $('hdName').style.color = C ? C.color : '#ffcf40';
  const st = $('hdStats');
  if (!C) st.innerHTML = '<div class="hkit">Every life (and every respawn) you wake up in a <b>different body</b>. Good luck.</div>';
  else {
    const all = S.CLASS_KEYS.map((c) => S.CLASSES[c]);
    const maxHp = Math.max(...all.map((c) => c.hp)), maxSp = Math.max(...all.map((c) => c.speed));
    const bar = (lab, v, max, txt) => `<div class="hstat"><span>${lab}</span><span class="bar"><i style="width:${Math.round(v / max * 100)}%"></i></span><b>${txt}</b></div>`;
    const gun = S.GUNS[C.gun];
    const guns = all.map((c) => S.GUNS[c.gun] || {}), maxD = Math.max(...guns.map((g) => g.dps || 0)), maxR = Math.max(...guns.map((g) => g.reach || 0));
    const dps = gun && gun.dps ? bar('Damage', gun.dps, maxD, gun.dps + '/s') : '', reach = gun && gun.reach ? bar('Reach', gun.reach, maxR, (gun.reach / S.TILE).toFixed(gun.reach < 48 ? 1 : 0) + ' tiles') : '';
    st.innerHTML = bar('Health', C.hp, maxHp, C.hp) + bar('Speed', C.speed, maxSp, C.speed) + dps + reach +
      bar('Mobility', C.move === 'fly' ? 3 : C.jumps, 3, C.move === 'fly' ? 'fly' : C.jumps + (C.jumps > 1 ? ' jumps' : ' jump')) +
      `<div class="hkit">Weapon: <b>${gun ? gun.name : C.gun}</b><br>Ability: <b>${ABILITY[k] || 'Special'}</b> · ${C.altCd}s cooldown<br>Ultimate: <b>${S.ULTS[k].icon} ${S.ULTS[k].name}</b> · ${S.ULT_N} kills to charge</div>` +
      (typeof masteryHtml === 'function' ? masteryHtml(k) : '');
  }
  $('playHeroName').textContent = heroName(k);
  $('playHeroName').style.color = C ? C.color : '#ffcf40';
  $('playHeroDesc').textContent = C ? (C.desc.split(/Alt:/)[0].trim()) : 'A new random body every life.';
  heroArt($('playHeroCv'), k);
  updateProfile();
}
{ // "play as this hero" under the hero detail
  const b = document.createElement('button'); b.className = 'big'; b.dataset.nav = ''; b.style.marginTop = '12px'; b.style.width = '100%';
  b.innerHTML = 'Play as this hero &#9656;'; b.onclick = () => openPage('play');
  $('heroDetail').append(b);
}
$('name').addEventListener('input', updateProfile);
$('name').addEventListener('change', () => { myName(); updateProfile(); });

// ---------------- pages ----------------
function openPage(name, tab) {
  if (screen === 'game') return;
  if (screen === 'lobby' && name !== 'controls' && name !== 'howto') return;
  if (screen === 'menu' && menuState !== 'title') menuStage('title');
  if (!paneOpen) paneFrom = document.activeElement;
  if (name !== 'music' && SFX.jukeTrack) SFX.jukebox(null);
  paneOpen = name;
  const P = $('pane'); P.classList.remove('hidden'); P.classList.toggle('modal', screen !== 'menu'); P.classList.toggle('wide', name === 'records');
  P.style.animation = 'none'; void P.offsetWidth; P.style.animation = '';
  $('paneTitle').textContent = PAGES[name];
  for (const s of document.querySelectorAll('.page')) s.classList.toggle('hidden', s.dataset.page !== name);
  for (const m of document.querySelectorAll('.mi')) m.classList.toggle('on', m.dataset.page === name);
  if (name === 'howto') howTab(tab || howTab.cur || 'basics');
  if (name === 'settings') refreshSettings();
  if (name === 'music' && typeof jukeRender === 'function') jukeRender();
  if (name === 'controls') refreshCtrlUIs();
  if (name === 'legacy') legacyRender();
  if (name === 'records') recOpen();
  if (name === 'heroes') onHeroPicked();
  SFX.play('ui');
  const first = name === 'heroes' ? document.querySelector('#classPick .cls.sel') : name === 'howto' ? document.querySelector('.htabs button.sel') : name === 'music' ? document.querySelector('#juke .jt') : name === 'legacy' ? document.querySelector('#legacy .skin.sel')
    : name === 'play' ? (/^\d{4}$/.test($('codeIn').value) ? $('joinBtn') : $('createBtn')) : null;
  focusEl(first || navCandidates().find((el) => $('pane').contains(el) && el !== $('paneBack')), navMode);
  menuHints();
}
function closePane() {
  if (!paneOpen) return false;
  paneOpen = null; $('pane').classList.add('hidden');
  if (SFX.jukeTrack) SFX.jukebox(null);
  for (const m of document.querySelectorAll('.mi')) m.classList.remove('on');
  SFX.play('ui');
  if (paneFrom && paneFrom.offsetParent !== null) focusEl(paneFrom, navMode); else if (screen === 'menu') focusEl(document.querySelector('.mi'), navMode);
  menuHints();
  return true;
}
$('paneBack').onclick = closePane;
for (const m of document.querySelectorAll('.mi')) {
  m.onclick = () => (paneOpen === m.dataset.page ? closePane() : openPage(m.dataset.page));
  m.addEventListener('mouseenter', () => { if (!navMode) SFX.play('ui'); });
}
$('profile').onclick = () => openPage('heroes');
$('playHero').onclick = () => openPage('heroes');
$('lobCtrl').onclick = () => openPage('controls');
$('lobHelp').onclick = () => openPage('howto');

function howTab(t) {
  howTab.cur = t;
  for (const b of document.querySelectorAll('.htabs button')) b.classList.toggle('sel', b.dataset.tab === t);
  for (const d of document.querySelectorAll('.htab')) d.classList.toggle('hidden', d.dataset.tab !== t);
}
for (const b of document.querySelectorAll('.htabs button')) b.onclick = () => { howTab(b.dataset.tab); SFX.play('ui'); };
howTab('basics');

// settings
function setTog(id, on, txt) { const b = $(id); b.textContent = on ? 'ON' : 'OFF'; b.classList.toggle('off', !on); if (txt) b.title = txt; }
function refreshSettings() {
  setTog('setMusic', SFX.musicOn); setTog('setSound', !SFX.muted);
  setTog('setLight', !!(typeof CANDY !== 'undefined' && CANDY.light)); setTog('setCrt', !!(typeof CANDY !== 'undefined' && CANDY.crt));
  const v = Math.round(SFX.volume * 100); $('setVol').value = v; $('setVolV').textContent = v + '%';
  if (typeof refreshSound === 'function') refreshSound();
}
$('setMusic').onclick = () => { SFX.init(); SFX.toggleMusic(); refreshSettings(); };
$('setSound').onclick = () => { SFX.init(); SFX.toggleMute(); refreshSettings(); SFX.play('ui'); };
$('setLight').onclick = () => { CANDY.light = !CANDY.light; localStorage.setItem('pe_light', CANDY.light ? '1' : '0'); refreshSettings(); };
$('setCrt').onclick = () => { CANDY.crt = !CANDY.crt; localStorage.setItem('pe_crt', CANDY.crt ? '1' : '0'); refreshSettings(); };
$('setVol').addEventListener('input', () => { SFX.init(); SFX.setVolume($('setVol').value / 100); refreshSettings(); });
$('setVol').addEventListener('change', () => SFX.play('ui'));

// screen changes (called from show() in client.js)
let leaveArmed = 0;
function onShow(name) {
  closePaneQuiet();
  if (name === 'menu') { if (menuState !== 'splash') menuStage('title'); }
  else if (name === 'lobby') focusEl(lobby && lobby.hostId === myId ? $(lobby.resume && !lobby.inGame ? 'resumeBtn' : 'startBtn') : document.querySelector('#classPick2 .cls.sel'), navMode);
  else if (name === 'over') focusEl($('backBtn'), navMode);
  menuHints();
}
function closePaneQuiet() { paneOpen = null; $('pane').classList.add('hidden'); for (const m of document.querySelectorAll('.mi')) m.classList.remove('on'); }

// ---------------- focus navigation (arrows / D-pad / stick, Enter / A, Esc / B) ----------------
const NAV_SEL = '[data-nav], .mi, .cls, .mode, .ctrlwrap button, .padmaps button, .sndrow button';
function navRoot() {
  if (paneOpen) return $('pane');
  if (screen === 'menu') return menuState === 'first' ? $('firstRun') : menuState === 'title' ? $('title') : null;
  if (screen === 'lobby') return $('lobby');
  if (screen === 'over') return $('over');
  return null;
}
function navCandidates() {
  const root = navRoot(); if (!root) return [];
  return [...root.querySelectorAll(NAV_SEL)].filter((el) => {
    if (el.tabIndex < 0 && !/^(BUTTON|INPUT)$/.test(el.tagName)) el.tabIndex = -1;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.offsetParent !== null && !el.disabled;
  });
}
function focusEl(el, show) {
  for (const o of document.querySelectorAll('.kfocus')) o.classList.remove('kfocus');
  if (!el) return;
  if (el.tabIndex < 0 && !/^(BUTTON|INPUT)$/.test(el.tagName)) el.tabIndex = -1;
  try { el.focus({ preventScroll: false }); } catch (e) { /* old browsers */ }
  if (show) el.classList.add('kfocus');
  if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
}
function navMove(dx, dy) {
  navMode = true;
  const list = navCandidates(); if (!list.length) return;
  const cur = list.includes(document.activeElement) ? document.activeElement : null;
  if (!cur) { focusEl(list[0], true); return; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bs = Infinity;
  for (const el of list) {
    if (el === cur) continue;
    const r = el.getBoundingClientRect(), bx = r.left + r.width / 2, by = r.top + r.height / 2;
    const px = (bx - ax) * dx + (by - ay) * dy; // distance along the direction
    if (px <= 4) continue;
    const ox = Math.abs(dx ? by - ay : bx - ax); // sideways miss
    const s = px + ox * 2.2;
    if (s < bs) { bs = s; best = el; }
  }
  if (best) { focusEl(best, true); SFX.play('ui'); }
  else focusEl(cur, true);
}
function navActivate() {
  const el = document.activeElement;
  if (!el || !navCandidates().includes(el)) { navMove(0, 1); return; }
  if (el.tagName === 'INPUT') {
    if (el.id === 'codeIn') $('joinBtn').click(); else if (el.id === 'firstName') $('firstGo').click();
    return;
  }
  el.click();
  if (el.classList.contains('cls') || el.classList.contains('mode')) focusEl(el, true);
}
function navBack() {
  if (closePane()) return;
  if (screen === 'lobby') {
    if (performance.now() - leaveArmed < 1800) { leaveArmed = 0; $('leaveBtn').click(); }
    else { leaveArmed = performance.now(); toast('Press again to leave the room', 1600); }
  } else if (screen === 'over') $('backBtn').click();
}
function slideRange(el, dir) { el.value = +el.value + dir * (+el.step || 1); el.dispatchEvent(new Event('input')); }

addEventListener('keydown', (e) => {
  if (screen === 'game') return;
  if (menuState === 'splash' && screen === 'menu') { if (!e.repeat) { e.preventDefault(); dismissSplash(); } return; }
  if (menuState === 'leaving') return;
  const t = e.target, typing = t && t.tagName === 'INPUT' && t.type !== 'range';
  const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.code];
  if (dir) {
    if ((typing || (t && t.type === 'range')) && dir[0]) return; // left/right edit the field
    e.preventDefault(); navMove(dir[0], dir[1]); return;
  }
  if (e.code === 'Escape') { e.preventDefault(); if (typing && !paneOpen && screen === 'menu') { t.blur(); return; } navBack(); return; }
  if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !typing && t && t.tagName !== 'BUTTON' && navCandidates().includes(t)) { e.preventDefault(); navActivate(); }
  if (e.code === 'Tab') navMode = true;
});
addEventListener('mousemove', () => { if (navMode) { navMode = false; for (const o of document.querySelectorAll('.kfocus')) o.classList.remove('kfocus'); menuHints(); } });

// controller in menus (called every frame from pollPad in client.js)
const padRep = { k: '', t: 0 };
function menuPad(pressed, ax, ay, now) {
  if (screen === 'menu' && menuState === 'splash') { if (now.some((b, i) => b && pressed(i))) dismissSplash(); return; }
  if (menuState === 'leaving') return;
  const dx = (now[14] || ax < -0.55 ? -1 : 0) + (now[15] || ax > 0.55 ? 1 : 0), dy = (now[12] || ay < -0.55 ? -1 : 0) + (now[13] || ay > 0.55 ? 1 : 0);
  const k = dx || dy ? dx + ',' + dy : '', tm = performance.now();
  if (k && (k !== padRep.k || tm > padRep.t)) {
    const first = k !== padRep.k;
    padRep.t = tm + (first ? 380 : 140);
    const el = document.activeElement;
    if (el && el.type === 'range' && dx && !dy) slideRange(el, dx);
    else if (dx && dy) navMove(0, dy); else navMove(dx, dy);
    if (!navMode) { navMode = true; menuHints(); }
  }
  padRep.k = k;
  if (pressed(0)) { if (!navMode) { navMode = true; menuHints(); } navActivate(); }
  if (pressed(1)) navBack();
  if (screen === 'lobby' && (pressed(4) || pressed(5))) cycleMode(pressed(5) ? 1 : -1);
  if (screen === 'lobby' && (pressed(6) || pressed(7))) cycleClass(pressed(7) ? 1 : -1);
  if (pressed(9) && screen === 'lobby' && lobby && lobby.hostId === myId && !lobby.inGame) $(lobby.resume ? 'resumeBtn' : 'startBtn').click();
  if (pressed(8) && !paneOpen) openPage('controls');
}

function menuHints() {
  const el = $('menuHints'); if (!el) return;
  const pad = padIndex !== null;
  el.innerHTML = pad ? '<b>✚</b> Move &nbsp; <b>A</b> Select &nbsp; <b>B</b> Back &nbsp; <b>View</b> Controls'
    : '<b>↑↓←→</b> Move &nbsp; <b>Enter</b> Select &nbsp; <b>Esc</b> Back &nbsp; or use the mouse';
  $('paneHint').textContent = pad ? 'B to go back' : 'Esc to go back';
}
addEventListener('gamepadconnected', () => setTimeout(menuHints, 0));
addEventListener('gamepaddisconnected', () => setTimeout(menuHints, 0));

// ---------------- the title-screen scene (drawn into the game canvas behind the menus) ----------------
const MS = { w: 0, h: 0, far: null, near: null, colossus: null };
function msLayer(w, h, seed, base, top, col, spire) {
  const c = document.createElement('canvas'); c.width = w * 2; c.height = h; const g = c.getContext('2d');
  g.fillStyle = col;
  let x = 0;
  while (x < w * 2) {
    const r = hash(x, seed), bw = 6 + (r * 26 | 0), bh = top * (0.35 + hash(x, seed + 1) * 0.65);
    g.fillRect(x, h - base - bh, bw, bh + base);
    if (spire && r > 0.55) { // a pointed tower with a window
      for (let i = 0; i < 10; i++) g.fillRect(x + (bw / 2 | 0) - (5 - i / 2 | 0), h - base - bh - i * 2 - 2, (10 - i | 0) || 1, 2);
      if (r > 0.75) { g.fillStyle = '#ff6a2a'; g.fillRect(x + (bw / 2 | 0), h - base - bh + 6, 1, 2); g.fillStyle = col; }
    }
    x += bw - 2 + (hash(x, seed + 2) * 8 | 0);
  }
  // seamless: copy the first half over the second
  g.clearRect(w, 0, w, h); g.drawImage(c, 0, 0, w, h, w, 0, w, h);
  return c;
}
function msBuild(W, H) {
  MS.w = W; MS.h = H;
  MS.sky = ctx.createLinearGradient(0, 0, 0, H);
  MS.sky.addColorStop(0, '#05010a'); MS.sky.addColorStop(0.55, '#1c0610'); MS.sky.addColorStop(0.82, '#4a1010'); MS.sky.addColorStop(1, '#120306');
  MS.far = msLayer(W, H, 11, H * 0.17, H * 0.42, '#1a0711', true);
  MS.near = msLayer(W, H, 23, H * 0.12, H * 0.3, '#0e030a', true);
  try { // a giant shadow behind the gate: the boss sprite, darkened once
    const s = SPR.get('colossus', 0).r, k = Math.max(3, Math.round(H / 95));
    const c = document.createElement('canvas'); c.width = s.width * k; c.height = s.height * k;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(s, 0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(14,2,8,0.93)'; g.fillRect(0, 0, c.width, c.height);
    MS.colossus = c; MS.ck = k;
  } catch (e) { MS.colossus = null; }
}
function menuScene(g, t) {
  const W = VW, H = VH; if (W !== MS.w || H !== MS.h) msBuild(W, H);
  const gy = Math.round(H * 0.84), gx = Math.round(W * 0.7);
  g.fillStyle = MS.sky; g.fillRect(0, 0, W, H);
  // stars, a blood moon
  for (let i = 0; i < 60; i++) { g.globalAlpha = 0.2 + 0.5 * Math.abs(Math.sin(t / 900 + i)); g.fillStyle = '#c8a0b0'; g.fillRect(hash(i, 7) * W | 0, hash(i, 8) * H * 0.45 | 0, 1, 1); }
  g.globalAlpha = 1;
  const mx = W * 0.86, my = H * 0.2, mr = Math.round(H * 0.07);
  g.fillStyle = 'rgba(255,60,30,0.08)'; g.beginPath(); g.arc(mx, my, mr * 2.2, 0, 7); g.fill();
  g.fillStyle = '#b8281c'; g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
  g.fillStyle = '#d8402a'; g.beginPath(); g.arc(mx - 2, my - 2, mr - 3, 0, 7); g.fill();
  // far spires, the colossus, near spires (parallax)
  const sc = (c, sp) => { const o = Math.floor(t * sp) % W; g.drawImage(c, -o, 0); g.drawImage(c, W - o, 0); };
  sc(MS.far, 0.004);
  if (MS.colossus) {
    const c = MS.colossus, bob = Math.sin(t / 1400) * 2;
    const cx = Math.round(gx - c.width / 2), cy = Math.round(gy - H * 0.1 - c.height + bob);
    g.drawImage(c, cx, cy);
    const k = MS.ck, glow = 0.6 + 0.4 * Math.sin(t / 500);
    g.fillStyle = `rgba(255,${60 + 60 * glow | 0},20,${glow})`;
    g.fillRect(cx + Math.round(c.width * 0.36), cy + 12 * k, k * 2, k); g.fillRect(cx + Math.round(c.width * 0.58), cy + 12 * k, k * 2, k);
  }
  // red haze on the horizon
  const hz = g.createLinearGradient(0, gy - H * 0.35, 0, gy); hz.addColorStop(0, 'rgba(255,50,20,0)'); hz.addColorStop(1, 'rgba(255,60,20,0.22)');
  g.fillStyle = hz; g.fillRect(0, gy - H * 0.35, W, H * 0.35);
  sc(MS.near, 0.009);
  // the Hellgate: two pillars, an arch, a swirling portal
  const pw = Math.max(8, Math.round(H * 0.04)), gh = Math.round(H * 0.34), gw = Math.round(H * 0.26);
  const L = gx - (gw >> 1) - pw, R = gx + (gw >> 1);
  const pr = g.createRadialGradient(gx, gy - gh * 0.45, 2, gx, gy - gh * 0.45, gw * 0.75);
  const pulse = 0.75 + 0.25 * Math.sin(t / 300);
  pr.addColorStop(0, `rgba(255,230,160,${pulse})`); pr.addColorStop(0.35, 'rgba(255,90,30,0.9)'); pr.addColorStop(1, 'rgba(120,10,40,0.85)');
  const ar = gw / 2, ay0 = gy - gh + ar; // arch centre
  const portal = () => { g.beginPath(); g.moveTo(L + pw, gy); g.lineTo(L + pw, ay0); g.arc(gx, ay0, ar, Math.PI, 0); g.lineTo(R, gy); g.closePath(); };
  g.save(); portal(); g.fillStyle = pr; g.fill(); g.clip();
  for (let i = 0; i < 90; i++) { // portal swirl
    const a = t / 600 + i * 0.55, rr = ((i * 7 + t / 40) % (gw * 0.7)), px = gx + Math.cos(a) * rr * 0.75, py = gy - gh * 0.45 + Math.sin(a) * rr;
    g.fillStyle = i % 3 ? '#ffd27a' : '#ff3a20'; g.globalAlpha = 1 - rr / (gw * 0.7); g.fillRect(px | 0, py | 0, 1, 1);
  }
  g.restore(); g.globalAlpha = 1;
  g.fillStyle = '#1e0a10'; g.fillRect(L, ay0, pw, gy - ay0); g.fillRect(R, ay0, pw, gy - ay0);
  g.fillStyle = '#2e1018'; g.fillRect(L + 2, ay0, 2, gy - ay0); g.fillRect(R + 2, ay0, 2, gy - ay0);
  g.strokeStyle = '#1e0a10'; g.lineWidth = pw; g.beginPath(); g.arc(gx, ay0, ar + pw / 2, Math.PI, 0); g.stroke();
  g.strokeStyle = '#3a1420'; g.lineWidth = 1; g.beginPath(); g.arc(gx, ay0, ar + pw - 2, Math.PI, 0); g.stroke();
  g.fillStyle = '#12040a';
  for (let i = 0; i < 2; i++) { const hx0 = i ? R + pw : L, d = i ? 1 : -1; for (let j = 0; j < 5; j++) g.fillRect(hx0 + d * j * 2 - (i ? 0 : 2), ay0 - ar - pw + j * 3 - 12 + j, 3, 4); } // horns
  g.fillStyle = '#ff3a20'; g.fillRect(gx - 1, ay0 - ar - pw + 2, 3, 2); // keystone eye
  for (const [x, ph] of [[L - 4, 0], [R + pw + 3, 2]]) { // torches
    const f = Math.sin(t / 90 + ph) > 0, ty = ay0 + 6;
    g.fillStyle = '#2a1014'; g.fillRect(x - 1, ty + 4, 3, 6);
    g.fillStyle = '#ff7a20'; g.fillRect(x - 1, ty - (f ? 1 : 0), 3, 4); g.fillStyle = '#ffe080'; g.fillRect(x, ty + 1, 1, 2);
    g.fillStyle = 'rgba(255,120,40,0.1)'; g.beginPath(); g.arc(x, ty + 2, 16, 0, 7); g.fill();
  }
  // ground with glowing cracks
  g.fillStyle = '#0a0306'; g.fillRect(0, gy, W, H - gy);
  g.fillStyle = '#1c070c'; g.fillRect(0, gy, W, 2);
  for (let i = 0; i < 26; i++) {
    const x = hash(i, 31) * W | 0, y = gy + 4 + (hash(i, 32) * (H - gy - 6) | 0), l = 4 + (hash(i, 33) * 14 | 0);
    g.globalAlpha = 0.35 + 0.35 * Math.sin(t / 700 + i); g.fillStyle = i % 2 ? '#ff4a1f' : '#ffa030';
    g.fillRect(x, y, l, 1); g.fillRect(x + l - 1, y + 1, 3, 1);
  }
  g.globalAlpha = 1;
  // heroes march into the gate, one after another
  const heroes = S.CLASS_KEYS, span = (gx - 20) + 40, cycle = span / 0.022;
  heroes.forEach((cls, i) => {
    const p = ((t + i * cycle / heroes.length) % cycle) / cycle, C = S.CLASSES[cls];
    const x = -20 + p * span, y = gy - C.h - (C.move === 'fly' ? 6 + Math.sin(t / 300 + i) * 3 : 0);
    if (x > gx - 6) return;
    g.globalAlpha = x > gx - 26 ? Math.max(0, (gx - 6 - x) / 20) : 1;
    drawBody(g, cls, Math.round(x), Math.round(y), 1, Math.floor(t / 140 + i) % 2, false, false, 0);
  });
  g.globalAlpha = 1;
  // things that fly out of the gate
  for (let i = 0; i < 6; i++) {
    const key = i % 3 === 2 ? 'gazer' : 'bat', per = 9000 + i * 1700, p = ((t + i * 3100) % per) / per;
    const s = SPR.get(key, Math.floor(t / 120) % 2);
    const x = gx + (i % 2 ? 1 : -1) * p * W * 0.9, y = gy - gh * 0.5 - p * H * (0.25 + 0.1 * (i % 3)) + Math.sin(t / 250 + i) * 4;
    g.globalAlpha = Math.min(1, p * 6); g.drawImage(i % 2 ? s.r : s.l, x | 0, y | 0);
  }
  g.globalAlpha = 1;
  // embers rise, ash falls
  for (let i = 0; i < 90; i++) {
    const x = (hash(i, 41) * W + Math.sin(t / 1300 + i) * 8) | 0, y = ((hash(i, 42) * H - t / (30 + hash(i, 43) * 50)) % H + H) % H | 0;
    g.fillStyle = i % 3 ? '#ff5a1f' : '#ffcf40'; g.globalAlpha = 0.3 + hash(i, 44) * 0.6; g.fillRect(x, y, 1, 1);
  }
  for (let i = 0; i < 40; i++) {
    const x = (hash(i, 51) * W + Math.sin(t / 2000 + i) * 12 + t / 200) % W | 0, y = ((hash(i, 52) * H + t / (90 + hash(i, 53) * 60)) % H) | 0;
    g.fillStyle = '#8a7a80'; g.globalAlpha = 0.25; g.fillRect(x, y, 1, 1);
  }
  g.globalAlpha = 1;
}

// first paint
onHeroPicked();
menuHints();
if (screen === 'menu') menuStage(menuState);
// dev/test shortcut: index.html#m=play (or heroes, controls, howto, settings, title, first) opens that screen directly
{ const m = /#m=(\w+)/.exec(location.hash); if (m) document.head.insertAdjacentHTML('beforeend', '<style>*{animation:none!important}</style>'); if (m && screen === 'menu') { sessionStorage.setItem('pe_splashed', '1'); if (m[1] === 'first') menuStage('first'); else { menuStage('title'); if (PAGES[m[1]]) openPage(m[1]); if (m[1] === 'lobby') setTimeout(() => $('createBtn').click(), 700); if (m[1] === 'lobbyhelp') setTimeout(() => { $('createBtn').click(); setTimeout(() => openPage('howto'), 1500); }, 700); } } }
