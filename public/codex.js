'use strict';
// How to play: the Loot & weapons and Monsters tabs become browsable tables (one entry per row),
// split into sub-tabs. Numbers come straight from shared.js so the tables never drift from the game.

const CODEX_MON = {
  imp:      { from: 1, tip: 'Charges straight in and claws. The foot soldier of hell.' },
  crawler:  { from: 1, tip: 'Skitters along floors, walls and ceilings to get at you.' },
  bat:      { from: 1, tip: 'Fast, fragile flyer that bobs in and out of reach.' },
  gazer:    { from: 1, tip: 'Floating eye that hangs above you and fires bolts. It backs off if you get close.' },
  spitter:  { from: 1, tip: 'Lobs arcing acid from range and backs away when you close in.' },
  bomber:   { from: 1, tip: 'Runs up, lights its fuse and blows up for heavy damage. When it stops, get away!' },
  leaper:   { from: 1, tip: 'Crouches, flashes, then pounces across the room.' },
  wraith:   { from: 1, tip: 'Ghost that drifts through walls, hovers over you, flashes, then charges.' },
  hulk:     { from: 2, tip: 'Huge and slow, with a mountain of health and a crushing hit.' },
  bulwark:  { from: 2, tip: 'Its shield blocks shots from the front. Hit it from behind or with explosions.' },
  shaman:   { from: 2, tip: 'Heals the monsters around it and keeps its distance. Kill it first.' },
  warden:   { tip: 'Floats high overhead. Fires rings of bolts, aimed fans and scattered orbs, and calls in bats.' },
  brood:    { tip: 'Lobs fans of acid and lays eggs that hatch into crawlers.' },
  colossus: { tip: 'Leaps at you (with a shockwave on landing) and lobs a mortar fan of fireballs.' },
  lich:     { tip: 'Drifts overhead, teleports above you, fires spinning orb spirals and raises imps.' },
};
const CODEX_MOVE = { walk: 'Walks', crawl: 'Climbs walls', ghost: 'Flies' };
const CODEX_GUN = {
  pump: 'Close-range spread of pellets', claw: 'Melee swipe in front of you', ember: 'Slow fire bolt that ignites',
  rifle: 'Fast, accurate single shots', shuriken: 'Fast thrown stars', nailgun: 'Rapid nails that pierce',
  hex: 'Slow homing bolts',
  bow: 'Fast arrows that build Focus on one target',
  axe: 'Spinning axes that punch monsters back',
};
const CODEX_CHESTS = [
  ['📦', 'Chest', '#ffe680', 'Free. Holds one item.'],
  ['🔫', 'Gun chest', '#9fd8ff', 'Free. A new gun for your second slot, and sometimes a copy of the gun you hold (take it to upgrade it).'],
  ['🎒', 'Equipment chest', '#9fe080', 'Free. A piece of equipment: one active power with a recharge.'],
  ['💰', 'Gilded chest', '#ffcf40', 'Costs gold (more each stage). Offers three different items: you keep ONE, and the others vanish.'],
  ['🩸', 'Relic altar', '#c080ff', 'Costs 30% of your health (it can\'t kill you). Gives a relic, a big power with a real cost.'],
];

function cxEl(html) { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; }
const cxEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// sprite thumbnail of a monster (regular monsters drawn in their green tier)
function cxThumb(type, size) {
  const c = document.createElement('canvas'); c.width = c.height = size; c.className = 'cxspr';
  try {
    const boss = S.ENEMIES[type].boss, s = SPR.get(type, 0), img = boss ? s.r : SPR.tier(type, 0, 0).r;
    const fit = size / Math.max(img.width, img.height), k = boss ? Math.min(3, fit) : Math.max(1, Math.floor(fit));
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    g.drawImage(img, Math.round((size - img.width * k) / 2), Math.round(size - img.height * k), img.width * k, img.height * k);
  } catch (e) { /* sprite not ready */ }
  return c;
}

function cxMonRow(k, note) {
  const d = S.ENEMIES[k], info = CODEX_MON[k] || {};
  const tr = document.createElement('tr'); tr.dataset.nav = ''; tr.tabIndex = -1;
  const td0 = document.createElement('td'); td0.className = 'cxpic'; td0.appendChild(cxThumb(k, d.boss ? 72 : 40));
  tr.appendChild(td0);
  tr.insertAdjacentHTML('beforeend', `
    <td class="cxname"><b style="color:${d.boss ? '#ff6a4a' : '#e8d8c8'}">${cxEsc(d.name)}</b>${note ? `<div class="cxnote">${note}</div>` : ''}</td>
    <td class="cxnum">${d.hp}</td><td class="cxnum">${d.dmg}</td><td class="cxmv">${CODEX_MOVE[d.move] || d.move}</td><td class="cxnum">${d.gold}g</td>
    <td class="cxdesc">${cxEsc(info.tip || '')}</td>`);
  return tr;
}
function cxTable(head, rows) {
  const t = document.createElement('table'); t.className = 'cxtable';
  t.innerHTML = `<thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>`;
  const tb = document.createElement('tbody'); for (const r of rows) tb.appendChild(r); t.appendChild(tb);
  return t;
}
const MON_HEAD = ['', 'Monster', 'HP', 'Hit', 'Moves', 'Gold', 'What it does'];
function cxRow(cells, cls) { // simple row from HTML cells
  const tr = document.createElement('tr'); tr.dataset.nav = ''; tr.tabIndex = -1; if (cls) tr.className = cls;
  tr.innerHTML = cells.map((c) => `<td${c[1] ? ` class="${c[1]}"` : ''}>${c[0]}</td>`).join(''); return tr;
}
// loot exactly as it lies on the floor in game: its icon over a coloured glow, gently bobbing
const CX_PK = { i: '#ffffff', g: '#9fd8ff', e: '#9fe080', r: '#c080ff' };
const cxPk = (i, kind = 'i') => [`<span class="cxpk" style="--pc:${CX_PK[kind]}aa;animation-delay:-${(Math.random() * 2).toFixed(2)}s">${i}</span>`, 'cxpic'];
// a game sprite as an <img>, scaled up by whole pixels
function cxSprImg(img, k, cls = 'cxspr') {
  try {
    const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, c.width, c.height);
    return `<img class="${cls}" src="${c.toDataURL()}" width="${c.width}" height="${c.height}" alt="">`;
  } catch (e) { return ''; }
}

// ----- the monster sub-tabs
function codexMonsters() {
  const regular = Object.keys(S.ENEMIES).filter((k) => !S.ENEMIES[k].boss);
  const order = regular.slice().sort((a, b) => (CODEX_MON[a].from - CODEX_MON[b].from) || S.ENEMIES[a].hp - S.ENEMIES[b].hp);
  const tabs = [
    { id: 'all', label: 'All monsters', build: () => [
      cxP('Every regular monster, weakest first. Monsters marked <b>stage 2+</b> only show up once you go deeper.'),
      cxTable(MON_HEAD, order.map((k) => cxMonRow(k, CODEX_MON[k].from > 1 ? `stage ${CODEX_MON[k].from}+` : ''))),
    ] },
    ...S.THEMES.map((th, i) => ({ id: 'th' + i, label: th.name, color: th.glow, build: () => {
      const pool = S.HORDE[i] || [], count = {};
      for (const k of pool) count[k] = (count[k] || 0) + 1;
      const extra = ['hulk', 'bulwark', 'shaman'].filter((k) => !count[k]);
      return [
        cxP(`Stages ${i + 1}, ${i + 1 + S.THEMES.length}, ${i + 1 + 2 * S.THEMES.length}&hellip; When you wake the Hellgate here, this is the horde that pours out.`),
        th.haz ? cxP(`<b>Hazard:</b> ${th.haz}. Hazards hurt monsters too: lure them in.`) : '',
        cxTable(MON_HEAD, [
          ...Object.keys(count).sort((a, b) => count[b] - count[a]).map((k) => cxMonRow(k, count[k] > 1 ? `<span style="color:${th.glow}">&#9733; common here</span>` : '')),
          ...extra.map((k) => cxMonRow(k, `joins the horde ${k === 'hulk' ? 'from stage 2' : 'from stage 3'}`)),
        ]),
      ];
    } })),
    { id: 'boss', label: 'Bosses', color: '#ff6a4a', build: () => [
      cxP('One big bad comes through the Hellgate the moment you wake it. From <b>stage 4</b> it brings a second boss. Bosses always count as the deadliest tier.'),
      cxTable(MON_HEAD, S.BOSS_KEYS.map((k) => cxMonRow(k, 'boss'))),
      cxP('<b style="color:#ff3a1c">Malgrath, the Hell Knight</b> is your nemesis. All through each descent he steps out of hellfire nearby to taunt you, and deeper down he curses you with a spell before he vanishes: monsters, a fan of fire bolts, or pillars of hellfire under your feet. You cannot hurt him then. The <b>last stage of every descent</b> (12, 24, 36...) is <b>the Throne of Malgrath</b>, his own black chamber. Step past the bars and they slam shut; he rises from his throne, and here he is fast and far stronger. He <b>leaps</b> up to ledges after you, <b>Hellblinks</b> to the spot behind you (watch for the red ring), cuts with the <b>Hellblade</b>, and tears across the floor in a <b>Rending Charge</b>. He fights in named <b>combos</b> and calls each one out: Execution, Reaper&#39;s Dance, Hellrush, then The Ninth Gate and Chain and Cleave, and at the end Damnation and Hellstorm. At three quarters, under half, and near death he rises over the chamber for the <b>Rain of the Ninth Circle</b>: for seven seconds burning rock falls on the whole level, and some of it is aimed at you. Keep moving between the red rings. <b>Phase I:</b> hellfire lances, pillars of fire, the shadow step, and a reaping sweep of his staff if you stand too close. <b>Phase II</b> (two thirds health): brimstone falls from the vault, chains drag you in and hold you over rising fire, and his Hell Guard joins the fight (kill the shamans, as they heal him). <b>Phase III</b> (one third): enraged. Hellwaves roll along the floor (jump them), an abyssal orb hunts you, and the eclipse puts out the light. Every attack is marked in red first. Beat him and he swears to be waiting deeper down.'),
      cxTable(MON_HEAD, [cxMonRow('knight', 'nemesis: the duel at stage 12, 24, 36...')]),
    ] },
    { id: 'elite', label: 'Threat & elites', color: '#60b8ff', build: () => [
      cxP('A monster\'s <b>colour</b> shows how dangerous it is. The deeper you go, the more of the stronger colours you meet.'),
      cxTable(['', 'Tier', 'Health', 'Damage', 'Speed', 'Gold'], S.TIERS.map((t, i) => cxRow([
        [cxSprImg(SPR.tier('imp', 0, i).r, 2), 'cxpic'], [`<b style="color:${t.color}">${t.name}</b>`],
        [`&times;${t.hp}`, 'cxnum'], [`&times;${t.dmg}`, 'cxnum'], [`&times;${t.speed}`, 'cxnum'], [`&times;${t.gold}`, 'cxnum']]))),
      cxP(`<b style="color:#60b8ff">Elites</b> carry modifiers, shown as coloured pips over their heads (the nearest one\'s are listed at the top left). They start appearing from stage ${S.MODES.map((m) => `<b style="color:${m.color}">${m.affStage}</b> on ${m.name}`).join(', ')}.`),
      cxTable(['', 'Modifier', 'Effect'], S.AFFIXES.map((a) => cxRow([[`<span class="cxdot" style="background:${a.color}"></span>`, 'cxpic'], [`<b style="color:${a.color}">${a.name}</b>`], [cxEsc(a.desc), 'cxdesc']]))),
    ] },
    { id: 'tips', label: 'Tips', build: () => [cxEl(`<ul>
      <li><b>Bulwarks</b> block shots from the front, so hit them from behind or with explosions.</li>
      <li><b>Shamans</b> heal other monsters, so kill them first.</li>
      <li><b>Leapers</b> and <b>Wraiths</b> flash just before they lunge: that is your cue to move.</li>
      <li>A <b>Bomber</b> that stops running has lit its fuse. Get clear!</li>
      <li>When only a few monsters are left, arrows at the edge of the screen point to them.</li>
      <li>The dead lie where they fall for about 30 seconds. Ring a <b style="color:#60ff9a">Gravecaller's Bell</b> near them and up to four rise to fight for you.</li></ul>`)] },
  ];
  return tabs;
}

// ----- the loot sub-tabs
function codexLoot(rules) {
  const items = S.ITEM_KEYS, relics = Object.keys(S.ITEMS).filter((k) => S.ITEMS[k].relic);
  const heroOf = {}; for (const c of S.CLASS_KEYS) heroOf[S.CLASSES[c].gun] = S.CLASSES[c];
  const gunRow = (k) => { const g = S.GUNS[k], h = heroOf[k];
    return cxRow([cxPk(g.icon, 'g'), [`<b>${cxEsc(g.name)}</b>`], [h ? `<span style="color:${h.color}">${h.name}'s weapon</span>` : '<span style="color:#ff8fc8">loot</span>', 'cxmv'], [cxEsc(g.desc || CODEX_GUN[k] || ''), 'cxdesc']]); };
  return [
    { id: 'rules', label: 'How loot works', build: () => [rules] },
    { id: 'items', label: `Items (${items.length})`, color: '#ffe680', build: () => [
      cxP('Items are passive and they <b>stack</b>: carry two and you get the effect twice.'),
      cxTable(['', 'Item', 'Effect'], items.map((k) => cxRow([cxPk(S.ITEMS[k].icon, 'i'), [`<b>${cxEsc(S.ITEMS[k].name)}</b>`], [cxEsc(S.ITEMS[k].desc), 'cxdesc']]))),
    ] },
    { id: 'relics', label: `Relics (${relics.length})`, color: '#c080ff', build: () => [
      cxP('Relics come from <b style="color:#c080ff">relic altars</b> and are paid for in blood. Each is a big power with a real cost.'),
      cxTable(['', 'Relic', 'Blessing and curse'], relics.map((k) => cxRow([cxPk(S.ITEMS[k].icon, 'r'), [`<b style="color:#c080ff">${cxEsc(S.ITEMS[k].name)}</b>`], [cxEsc(S.ITEMS[k].desc), 'cxdesc']]))),
    ] },
    { id: 'syn', label: `Synergies (${Object.keys(S.SYNERGIES).length})`, color: '#ffd860', build: () => [
      cxP('Some loot works better together. Carry both halves of a pair and you unlock its <b style="color:#ffd860">synergy</b>: a bonus neither has alone. Your stats page (Esc) shows the ones you have, and the ones one piece away.'),
      cxTable(['', 'Synergy', 'Needs', 'Effect'], Object.keys(S.SYNERGIES).map((k) => { const y = S.SYNERGIES[k];
        const need = y.need ? y.need.map((i) => `${S.ITEMS[i].icon} ${cxEsc(S.ITEMS[i].name)}`).join(' + ') : `${cxEsc(S.CLASSES[y.cls].name)} + ${S.GUNS[y.gun].icon} ${cxEsc(S.GUNS[y.gun].name)}`;
        return cxRow([cxPk('✦', 'i'), [`<b style="color:#ffd860">${cxEsc(y.name)}</b>`], [need, 'cxmv'], [cxEsc(y.desc), 'cxdesc']]); })),
    ] },
    { id: 'guns', label: 'Weapons', color: '#9fd8ff', build: () => [
      cxP('Every hero keeps their own weapon. Looted guns go in the <b>second slot</b>. Take the same gun again to raise it to <b>Mk II&ndash;V</b> (more damage and range, and shots pierce from Mk III). The <b>Heirloom Rune</b> item powers up your hero\'s own weapon.'),
      cxTable(['', 'Weapon', 'Found', 'How it fires'], [...S.GUN_KEYS.filter((k) => !S.GUNS[k].cls), ...S.GUN_KEYS.filter((k) => S.GUNS[k].cls)].map(gunRow)),
    ] },
    { id: 'equip', label: 'Equipment', color: '#9fe080', build: () => [
      cxP('You carry one piece of equipment. Use it with <b>equip</b>, then wait for it to recharge. Taking a new one drops the old one for someone else.'),
      cxTable(['', 'Equipment', 'Recharge', 'Effect'], S.EQUIP_KEYS.map((k) => { const e = S.EQUIP[k]; return cxRow([cxPk(e.icon, 'e'), [`<b>${cxEsc(e.name)}</b>`], [e.cd + 's', 'cxnum'], [cxEsc(e.desc), 'cxdesc']]); })),
    ] },
    { id: 'chests', label: 'Chests', color: '#ffcf40', build: () => [
      cxP('Chests spill their loot on the ground. Stand on it to read it, then take it or leave it for a teammate.'),
      cxTable(['', 'Chest', 'What you get'], CODEX_CHESTS.map(([i, n, c, d], kind) => cxRow([[cxSprImg(SPR.get('chest' + kind, 0).r, 3), 'cxpic'], [`<b style="color:${c}">${n}</b>`], [cxEsc(d), 'cxdesc']]))),
    ] },
  ];
}
function cxP(html) { const p = document.createElement('p'); p.className = 'cxp'; p.innerHTML = html; return p; }

// Turn a How to play tab into sub-tabs + a scrolling table area.
function codexMount(tabName, title, tabsFn) {
  const host = document.querySelector(`.htab[data-tab="${tabName}"]`); if (!host) return;
  const old = document.createElement('div'); while (host.firstChild) old.appendChild(host.firstChild);
  const h3 = old.querySelector('h3'); if (h3) h3.remove();
  const tabs = tabsFn(old);
  host.innerHTML = `<h3>${title}</h3>`;
  const bar = document.createElement('div'); bar.className = 'stabs';
  const body = document.createElement('div'); body.className = 'cxbody';
  host.appendChild(bar); host.appendChild(body);
  const built = {};
  const show = (id) => {
    for (const b of bar.children) b.classList.toggle('sel', b.dataset.sub === id);
    body.innerHTML = '';
    const t = tabs.find((x) => x.id === id);
    if (!built[id]) built[id] = t.build();
    for (const el of built[id]) body.appendChild(el);
    body.scrollTop = 0;
    host.dataset.sub = id;
  };
  for (const t of tabs) {
    const b = document.createElement('button'); b.dataset.sub = t.id; b.dataset.nav = ''; b.textContent = t.label;
    if (t.color) b.style.setProperty('--sc', t.color);
    b.onclick = () => { show(t.id); SFX.play('ui'); };
    bar.appendChild(b);
  }
  show(tabs[0].id);
  host.codexShow = show;
}
codexMount('loot', 'Loot &amp; weapons', (old) => codexLoot(old.querySelector('ul') || old));
codexMount('monsters', 'Bestiary', () => codexMonsters());

// The Hellgate tab: show the gate itself, as it stands in every stage
(function cxGatePic() {
  const tab = document.querySelector('.htab[data-tab=gate]');
  if (!tab || tab.querySelector('.cxgate')) return;
  try {
    const fig = document.createElement('figure'); fig.className = 'cxgate';
    fig.innerHTML = cxSprImg(SPR.get('gate0', 0).r, 3) + '<figcaption>The Hellgate, dormant</figcaption>';
    tab.querySelector('h3').after(fig);
  } catch (e) { /* sprites not ready */ }
})();
