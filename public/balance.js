// Balance-related client bits: the stats page (Esc / controller View), the lobby difficulty picker,
// elite-monster modifier visuals, Last Stand + calm effects, relic altar touches.
// Classic script loaded after client.js and candy.js; shares their globals, so names here are prefixed or unique.

// ---------------- lobby: difficulty picker (host chooses, everyone sees it) ----------------
function renderModes() {
  const el = $('modePick'); if (!el || !lobby) return;
  const isHost = lobby.hostId === myId, cur = lobby.mode ?? 1;
  if (!el.children.length) {
    S.MODES.forEach((M, i) => {
      const d = document.createElement('div'); d.className = 'mode'; d.dataset.i = i;
      d.innerHTML = `<div class="n" style="color:${M.color}">${M.name}</div><div class="s">${['Easy', 'Medium', 'Hard', 'Nightmare'][i]}</div>`;
      d.onclick = () => { if (lobby && lobby.hostId === myId && !lobby.inGame) { send({ t: 'mode', m: i }); SFX.play('ui'); } };
      el.append(d);
    });
  }
  for (const d of el.children) { d.classList.toggle('sel', +d.dataset.i === cur); d.classList.toggle('locked', !isHost); }
  $('modeDesc').textContent = S.MODES[cur].desc + (isHost ? '' : '  (the host picks)');
}
function cycleMode(dir) {
  if (!lobby || lobby.hostId !== myId || lobby.inGame) return;
  send({ t: 'mode', m: ((lobby.mode ?? 1) + dir + S.MODES.length) % S.MODES.length }); SFX.play('ui');
}

// ---------------- stats page ----------------
let statsOpen = false, statsT = 0;
function toggleStats(force) {
  statsOpen = force === undefined ? !statsOpen : force;
  if (statsOpen && screen !== 'game') statsOpen = false;
  $('stats').classList.toggle('hidden', !statsOpen);
  if (statsOpen) { renderStats(); SFX.play('ui'); }
  // playing alone: Esc pauses the whole game (with friends the world keeps going)
  const solo = isSolo();
  if (screen === 'game' && (solo || !statsOpen)) send({ t: 'pause', on: statsOpen && solo ? 1 : 0 });
  const d = $('statsDesc'); if (d) d.textContent = solo ? 'Esc / View to resume' : 'Esc / View to close. The game keeps running!';
  $('stats').classList.toggle('paused', statsOpen && solo);
}
function isSolo() { return !!(lobby && lobby.players && lobby.players.length === 1); }
function gamePaused() { return statsOpen && isSolo(); }
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || e.repeat) return;
  if (screen === 'game') { toggleStats(); e.preventDefault(); }
});
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (v) => (v >= 0 ? '+' : '') + Math.round(v * 100) + '%';
function renderStats() {
  const el = $('statsBody'); if (!el) return;
  if (!myInfo) { el.innerHTML = '<p>Waiting for the game...</p>'; return; }
  const cls = S.CLASS_KEYS[myInfo[4]], C = S.CLASSES[cls], items = inv[myId] || {};
  const st = S.stats(cls, items), L = lastSnap || {};
  const gunKey = S.GUN_KEYS[myInfo[12]], gun = S.GUNS[gunKey], mk = myInfo[13] || 1, mm = S.mkMul(mk);
  const eq = myInfo[10] >= 0 ? S.EQUIP[S.EQUIP_KEYS[myInfo[10]]] : null;
  const M = S.MODES[L.md ?? 1], [thr, thrCol] = S.diffLabel(L.df || 1);
  const stands = myInfo[14] ?? 0;
  const regen = (0.6 + st.regen) * st.healMul;
  const critAvg = (1 - st.crit) * st.nonCrit + st.crit * st.critMul;
  const rows = [
    ['Damage', `x${st.dmgMul.toFixed(2)}`, pct(st.dmgMul - 1) + ' on everything you deal'],
    ['Attack speed', `x${st.atkSpd.toFixed(2)}`, pct(st.atkSpd - 1) + ' fire rate'],
    ['Move speed', `${Math.round(st.speed)}`, pct(st.speed / C.speed - 1) + ' vs. base'],
    ['Max health', `${st.maxhp}`, `base ${C.hp}`],
    ['Critical hits', `${Math.round(st.crit * 100)}%`, `crits deal x${st.critMul}` + (st.nonCrit < 1 ? `, other hits x${st.nonCrit.toFixed(2)}` : '') + ` (avg x${critAvg.toFixed(2)})`],
    ['Damage taken', `x${((1 - st.armor) * st.dmgTaken).toFixed(2)}`, st.armor ? `${Math.round(st.armor * 100)}% blocked` + (st.dmgTaken > 1 ? `, +${Math.round((st.dmgTaken - 1) * 100)}% from relics` : '') : st.dmgTaken > 1 ? `+${Math.round((st.dmgTaken - 1) * 100)}% from relics` : 'no armour'],
    ['Regeneration', `${regen.toFixed(1)} HP/s`, st.healMul < 1 ? `healing x${st.healMul}` : ''],
    st.leech ? ['Lifesteal', `${(st.leech * st.healMul).toFixed(1)} HP`, 'per hit'] : null,
    st.burnCh ? ['Ignite chance', `${Math.round(st.burnCh * 100)}%`, 'sets monsters on fire'] : null,
    st.coil ? ['Chain lightning', `${Math.round(st.coil * 100)}%`, 'arcs to 2 nearby monsters'] : null,
    st.quiver ? ['Double attack', `${Math.round(st.quiver * 100)}%`, 'chance to fire twice'] : null,
    st.shrap ? ['Kill explosions', `x${st.shrap}`, `${Math.round(14 * st.shrap * st.dmgMul)} damage each`] : null,
    st.wail ? ['Wailing Skulls', `${Math.round(20 * st.wail * st.dmgMul)}`, 'damage per skull, one per kill'] : null,
    st.seed ? ['Healing orbs', `${Math.round(st.seed * 100)}%`, 'of kills: +8% max health'] : null,
    st.flask ? ['Plague Flask', `${34 + 12 * Math.min(6, st.flask)}px`, 'kills spread fire this far'] : null,
    st.totem ? ['Bloodlust', `up to +${Math.round(st.totem * 4 * (st.syn('berserk') ? 2 : 1))}%`, '4s after each kill'] : null,
    st.wire ? ['Barbed Wire', `${S.wireRadius(st.wire)}px`, `${(12 * st.wire * st.dmgMul).toFixed(0)} damage/s to anything close`] : null,
    ['Air jumps', `${st.airJumps}`, st.glide ? 'hold jump to glide' : ''],
    (st.goldBonus || st.goldMul > 1) ? ['Gold per kill', (st.goldMul > 1 ? `x${st.goldMul}` : '') + (st.goldBonus ? ` +${st.goldBonus}` : ''), ''] : null,
    st.fury ? ['Fury', `up to +${100 * st.fury}%`, `now ${pct(st.fury * Math.max(0, 1 - myInfo[5] / myInfo[6]))}`] : null,
    ['Last Stands', `${stands}`, M.standRun ? 'left this run' : 'left this stage'],
  ].filter(Boolean);
  const itemRow = (k) => {
    const d = S.ITEMS[k], n = items[k];
    return `<div class="it${d.relic ? ' relic' : ''}"><span class="ic">${d.icon}</span><div><b>${esc(d.name)}</b>${n > 1 ? ` <span class="x">x${n}</span>` : ''}<div class="dd">${esc(d.desc)}${n > 1 && !d.relic ? ' (each)' : ''}</div></div></div>`;
  };
  const keys = Object.keys(items).filter((k) => S.ITEMS[k]);
  const normal = keys.filter((k) => !S.ITEMS[k].relic), relics = keys.filter((k) => S.ITEMS[k].relic);
  // build power meter
  const [po, pd] = S.power(cls, st, mk), score = S.powerScore(po, pd);
  let ti = 0; S.POWER_TITLES.forEach((x, i) => { if (score >= x[0]) ti = i; });
  const [lo, tname, tcol] = S.POWER_TITLES[ti], next = S.POWER_TITLES[ti + 1];
  const frac = next ? (score - lo) / (next[0] - lo) : 1;
  const logBar = (v) => Math.max(3, Math.min(100, Math.log(v) / Math.log(30) * 100 + 8)) | 0;
  const powerHtml = `<div class="pmeter"><div class="pt"><span>BUILD POWER</span><b style="color:${tcol}">${score}</b><span class="tn" style="color:${tcol}">${tname}</span></div>
    <div class="pbar"><div style="width:${(frac * 100) | 0}%;background:${tcol}"></div></div>
    <div class="pnext">${next ? `${next[0] - score} to <b style="color:${next[2]}">${next[1]}</b>` : 'The top of the ladder'}</div>
    <div class="psub"><span>Offence x${po.toFixed(2)}</span><div class="pbar small"><div style="width:${logBar(po)}%;background:#ff7a50"></div></div>
    <span>Defence x${pd.toFixed(2)}</span><div class="pbar small"><div style="width:${logBar(pd)}%;background:#5ab0ff"></div></div></div></div>`;
  // synergies: active, and the ones one piece away
  const gunNow = myInfo[15] >= 0 ? S.GUN_KEYS[myInfo[15]] : null, loot = gunKey !== C.gun ? gunKey : gunNow;
  const active = S.synergies(cls, items, loot);
  const close = Object.keys(S.SYNERGIES).filter((k) => !active.includes(k) && S.SYNERGIES[k].need && S.SYNERGIES[k].need.filter((i) => !(items[i] > 0)).length === 1);
  const synHtml = (active.length || close.length) ? `<h3 class="sy">Synergies</h3>${active.map((k) => { const y = S.SYNERGIES[k]; return `<div class="it syn"><span class="ic">✦</span><div><b>${esc(y.name)}</b> <span class="x">${y.need ? y.need.map((i) => S.ITEMS[i].icon).join(' + ') : '🏹 + ' + S.GUNS.hex.icon}</span><div class="dd">${esc(y.desc)}</div></div></div>`; }).join('')}
    ${close.map((k) => { const y = S.SYNERGIES[k], miss = y.need.find((i) => !(items[i] > 0)); return `<div class="it" style="opacity:.55"><span class="ic">${S.ITEMS[miss].icon}</span><div><b>${esc(y.name)}</b> <span class="x">needs ${esc(S.ITEMS[miss].name)}</span><div class="dd">${esc(y.desc)}</div></div></div>`; }).join('')}` : '';
  const ability = (C.desc.match(/Alt: ([^.]*)/) || [, 'Ability'])[1];
  el.innerHTML = `
    <div class="sh"><span style="color:${C.color}"><b>${esc(names[myId] || 'You')}</b> &middot; ${C.name}</span>
      <span>Stage ${L.st || 1} &middot; <b style="color:${M.color}">${M.name}</b> &middot; threat <b style="color:${thrCol}">${thr}</b>${L.calm ? ' &middot; <span style="color:#9fe0ff">calm</span>' : ''}</span></div>
    <div class="cols">
      <div>
        <h3>Loadout</h3>
        <div class="it"><span class="ic">${gun.icon}</span><div><b>${esc(gun.name)} Mk ${S.roman(mk)}</b>
          <div class="dd">${gunKey === C.gun ? 'hero weapon' + (st.heroDmg > 1 ? ` (runes: ${pct(st.heroDmg - 1)} dmg, ${pct(st.heroRate - 1)} rate)` : '') : 'looted weapon'} &middot; ${mk > 1 ? `${pct(mm.dmg - 1)} damage, ${pct(mm.range - 1)} range${mm.pierce ? ', shots pierce' : ''}` : 'Pick up the same gun again to upgrade it (max Mk X)'}</div></div></div>
        ${myInfo[15] >= 0 ? (() => { const og = S.GUNS[S.GUN_KEYS[myInfo[15]]], omk = myInfo[16] || 1; return `<div class="it" style="opacity:.7"><span class="ic">${og.icon}</span><div><b>${esc(og.name)} Mk ${S.roman(omk)}</b><div class="dd">other slot &middot; switch with ${padIndex !== null ? padLabel('swap') : keyLabel('swap')} or the mouse wheel</div></div></div>`; })() : '<div class="dd">Second weapon slot: empty (open a gun chest)</div>'}
        <div class="it"><span class="ic">✦</span><div><b>${ability}</b><div class="dd">${esc(C.desc.replace(/\s*Alt:.*$/, ''))} &middot; ${+(C.altCd * st.altCdMul).toFixed(1)}s cooldown${st.altPow > 1 ? ` &middot; ${pct(st.altPow - 1)} power` : ''}${cls === 'tinker' && st.turrets > 2 ? ` &middot; ${st.turrets} turrets` : ''}</div></div></div>
        ${eq ? `<div class="it"><span class="ic">${eq.icon}</span><div><b>${esc(eq.name)}</b><div class="dd">${esc(eq.desc)} &middot; ${Math.round(eq.cd * st.eqCdMul)}s recharge</div></div></div>` : '<div class="dd">No equipment</div>'}
        <h3>Stats</h3>
        <table>${rows.map(([a, b, c]) => `<tr><td>${a}</td><td class="v">${b}</td><td class="dd">${esc(c)}</td></tr>`).join('')}</table>
      </div>
      <div>
        ${powerHtml}
        ${synHtml}
        ${relics.length ? `<h3 class="rh">Relics</h3>${relics.map(itemRow).join('')}` : ''}
        <h3>Items (${normal.reduce((a, k) => a + items[k], 0)})</h3>
        ${normal.length ? normal.map(itemRow).join('') : '<div class="dd">Nothing yet. Open some chests!</div>'}
      </div>
    </div>`;
}

// ---------------- events from the server ----------------
function balFx(f) {
  switch (f[0]) {
    case 'noblood': if (f[1] === myId) toast('Too weak to pay the blood price'); break;
    case 'ward': { // Warded shield hit (0), broken (1), Mirrored reflect (2), shield back up (3)
      const col = f[3] === 2 ? '#e0e8f0' : '#60b8ff';
      if (Math.abs(f[1] - cam.x - VW / 2) < VW / 2 + 40 && Math.abs(f[2] - cam.y - VH / 2) < VH / 2 + 40) {
        burst(f[1], f[2], col, f[3] === 1 ? 18 : 4, f[3] === 1 ? 110 : 60, 0.3, 0);
        if (f[3] === 1 || f[3] === 3) rings.push({ x: f[1], y: f[2], r: 16, t: 0.35, max: 0.35, c: col });
        if (f[3] !== 3) SFX.play('clink', f[1], f[2], f[3] === 1 ? 1 : 0.5);
      }
      break;
    }
    case 'stand': { // Last Stand: a shockwave and a gasp of light
      const [, pid, x, y] = f;
      rings.push({ x, y, r: 110, t: 0.6, max: 0.6, c: '#fff0b0' }, { x, y, r: 60, t: 0.4, max: 0.4, c: '#ffffff' });
      burst(x, y, '#ffe680', 40, 160, 0.8, 0);
      if (typeof addFlash === 'function') addFlash(x, y, 160, '255,240,180', 0.9, 1);
      if (pid === myId) { banner = { text: 'LAST STAND', sub: 'You refused to die. The pit eases off for a moment.', t: 2.5, color: '#ffe680' }; cam.shake = Math.max(cam.shake, 10); whiteFlash = Math.max(whiteFlash || 0, 0.5); }
      SFX.play('revive', x, y, 1);
      break;
    }
  }
}

// ---------------- elite modifiers: drawn over the monster ----------------
function drawAffixes(g, e, def, t) {
  const aff = e[8] | 0; if (!aff) return;
  const [, , x, y] = e, cx = x + def.w / 2, cy = y + def.h / 2, r = Math.max(def.w, def.h) * 0.7 + 3;
  g.save();
  g.globalCompositeOperation = 'lighter';
  if (aff & 1 && e[9] > 0) { // Warded: a blue hex bubble, fades as it's worn down
    const a = 0.15 + 0.45 * e[9] / 100;
    g.strokeStyle = `rgba(96,184,255,${a})`; g.lineWidth = 1;
    g.beginPath(); for (let i = 0; i <= 6; i++) { const ang = i / 6 * Math.PI * 2 + t / 1500; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(ang) * r, cy + Math.sin(ang) * r); } g.stroke();
    g.fillStyle = `rgba(96,184,255,${a * 0.2})`; g.fill();
  }
  if (aff & 2) { // Splitting: a green seam that pulses
    const p = 0.5 + 0.5 * Math.sin(t / 150 + e[0]);
    g.fillStyle = `rgba(128,224,96,${0.25 + 0.35 * p})`; g.fillRect(Math.round(cx), Math.round(y), 1, def.h);
  }
  if (aff & 4 && Math.random() < 0.12) particles.push({ x: cx + rnd(-def.w / 2, def.w / 2), y: y + def.h, vx: 0, vy: rnd(-25, -10), life: 0.6, max: 0.6, c: '#ff3050', s: 1, g: 0 });
  if (aff & 8) { // Phasing: a violet after-image flickering beside it
    const o = Math.sin(t / 90 + e[0]) * 3;
    g.fillStyle = 'rgba(192,128,255,0.18)'; g.fillRect(Math.round(x + o), Math.round(y), def.w, def.h);
  }
  if (aff & 16) { // Mirrored: a silver glint sweeping across
    const sx = x + ((t / 6 + e[0] * 13) % (def.w + 20)) - 10;
    g.fillStyle = 'rgba(230,240,255,0.5)'; g.fillRect(Math.round(sx), Math.round(y), 2, def.h);
  }
  g.restore();
  // a ring of modifier pips above the head so you can read them at a glance
  let n = 0; for (let i = 0; i < S.AFFIXES.length; i++) if (aff & (1 << i)) n++;
  let k = 0;
  for (let i = 0; i < S.AFFIXES.length; i++) {
    if (!(aff & (1 << i))) continue;
    g.fillStyle = S.AFFIXES[i].color;
    g.fillRect(Math.round(cx - n * 2 + k * 4), Math.round(y) - 9, 3, 3); k++;
  }
}
// names of the modifiers of the elite closest to you, under the objective box
function nearestEliteLabel(I) {
  if (!I || !me) return null;
  let best = null, bd = 140;
  for (const e of I.enemies) if (e[8]) { const d = Math.hypot(e[2] - me.x, e[3] - me.y); if (d < bd) { bd = d; best = e; } }
  if (!best) return null;
  const out = [];
  for (let i = 0; i < S.AFFIXES.length; i++) if (best[8] & (1 << i)) out.push(S.AFFIXES[i]);
  return out;
}

// ---------------- HUD extras ----------------
function balHud(W, H, I, t) {
  const L = lastSnap; if (!L || !myInfo) return;
  if (L.calm) {
    hx.globalAlpha = 0.6 + 0.3 * Math.sin(t / 300);
    txt('the pit catches its breath', W / 2, 100, '#9fe0ff', 13, 'center');
    hx.globalAlpha = 1;
  }
  const el = nearestEliteLabel(I);
  if (el) {
    let y = 92;
    for (const a of el) { txt(`${a.name}: ${a.desc}`, 16, y, a.color, 11, 'left', false); y += 15; }
  }
  if (statsOpen) $('stats').classList.toggle('paused', gamePaused());
  if (statsOpen) { statsT -= 1 / 60; if (statsT <= 0) { statsT = 0.4; renderStats(); } }
}

// controller layout pickers on the menu, lobby and stats page
for (const id of ['ctrlMenu', 'ctrlLobby', 'ctrlStats']) controlsUI(id);
