// Risk of Evil - profiles kept by the server: a secret token in this browser, a recovery phrase for other devices.
// Also the Records page (run history with a damage chart, Hall of Fame) and hero mastery.
'use strict';

let profView = null, profRuns = null, profHof = null, profLife = null, lifeSort = 'time', recTab = 'runs', hofBoard = 'stage', hofScope = 'all', runSel = 0, phraseShown = false;

function profHello() {
  send({
    t: 'prof', tok: localStorage.getItem('pe_tok') || '', name: localStorage.getItem('pe_name') || '',
    local: { st: legacy.st, lore: [...legacy.lore], skin: legacy.skin },
  });
  if (typeof paneOpen !== 'undefined' && paneOpen === 'records') recOpen(); // opened before the socket was up
}
function profMsg(m) {
  switch (m.t) {
    case 'prof':
      if (m.tok) localStorage.setItem('pe_tok', m.tok);
      profView = m.p;
      legacyFromProfile(m.p, m.fresh);
      if (m.restored) { toast(`Profile restored: welcome back, ${m.p.name}`); if (m.p.name) { localStorage.setItem('pe_name', m.p.name); const n = $('name'); if (n) n.value = m.p.name; } }
      if (typeof paneOpen !== 'undefined') {
        if (paneOpen === 'legacy') legacyRender();
        if (paneOpen === 'heroes' && typeof onHeroPicked === 'function') onHeroPicked();
      }
      break;
    case 'proferr': toast(m.msg); break;
    case 'runs': profRuns = m.runs || []; runSel = 0; recRender(); break;
    case 'hof': profHof = m.boards; profLife = m.life || []; recRender(); break;
  }
}

// ---------------- the card on the Legacy page ----------------
function profCard() {
  if (!profView) return `<div class="pcard"><b>Profile</b><span class="lgn">connecting to the server...</span></div>`;
  const ph = profView.phrase;
  return `<div class="pcard">
    <div class="pc-top"><b>${esc(profView.name)}</b><span class="lgn">${profView.nruns} runs · saved on the server</span></div>
    <div class="pc-row"><span>Recovery phrase</span><code id="pcPhrase">${phraseShown ? esc(ph) : '••••-••••-••••-••'}</code>
      <button class="btn sm" id="pcShow" data-nav>${phraseShown ? 'Hide' : 'Show'}</button><button class="btn sm" id="pcCopy" data-nav>Copy</button></div>
    <div class="lgn">Use it to load this profile on another device or browser. Keep it to yourself: anyone with it can play as you.</div>
    <div class="pc-row"><input id="pcIn" placeholder="ember-raven-skull-42" maxlength="40" spellcheck="false" autocomplete="off"><button class="btn sm" id="pcLoad" data-nav>Load profile</button></div>
  </div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('button'); if (!b) return;
  if (b.id === 'pcShow') { phraseShown = !phraseShown; SFX.play('ui'); legacyRender(); }
  else if (b.id === 'pcCopy' && profView) {
    const done = () => toast('Recovery phrase copied');
    if (navigator.clipboard && isSecureContext) navigator.clipboard.writeText(profView.phrase).then(done, () => toast(profView.phrase, 6000));
    else toast(profView.phrase, 6000);
  } else if (b.id === 'pcLoad') {
    const v = ($('pcIn').value || '').trim().toLowerCase();
    if (!/^[a-z]+-[a-z]+-[a-z]+-\d{1,3}$/.test(v)) { toast('A phrase looks like ember-raven-skull-42'); return; }
    send({ t: 'prof', phrase: v });
  } else if (b.dataset.rtab) { recTab = b.dataset.rtab; SFX.play('ui'); recOpen(); }
  else if (b.dataset.hb) { hofBoard = b.dataset.hb; SFX.play('ui'); recRender(); }
  else if (b.dataset.ls) { lifeSort = b.dataset.ls; SFX.play('ui'); recRender(); }
  else if (b.dataset.hs) { hofScope = b.dataset.hs; SFX.play('ui'); recRender(); }
  else if (b.dataset.run != null) { runSel = +b.dataset.run; SFX.play('ui'); recRender(); }
  else if (b.dataset.mast) { send({ t: 'mast', c: b.dataset.mast, on: b.dataset.on === '1' }); SFX.play('ui'); }
});

// ---------------- mastery, shown under the hero stats ----------------
function masteryHtml(k) {
  if (!S.CLASSES[k]) return '';
  const xp = (profView && profView.xp && profView.xp[k]) || 0, on = !!(profView && profView.mast && profView.mast[k]);
  const R = S.MAST_RANKS, rank = R.filter((r) => xp >= r).length, next = R[rank];
  const A = S.ALTS2[k], open = xp >= S.MAST_XP;
  const roman = ['Unproven', 'Adept', 'Veteran', 'Master', 'Grandmaster', 'Legend'][rank];
  return `<div class="mast">
    <div class="hstat"><span>Mastery</span><span class="bar"><i style="width:${next ? Math.round(((xp - (R[rank - 1] || 0)) / (next - (R[rank - 1] || 0))) * 100) : 100}%;background:#ffd860"></i></span><b>${roman}</b></div>
    <div class="lgn">${xp.toLocaleString()} xp${next ? ` · next rank at ${next.toLocaleString()}` : ' · max rank'} (1 xp per kill)</div>
    <div class="alt2${open ? '' : ' locked'}"><b>${A.icon} ${A.name}</b> <span>${A.desc}</span>
      ${!profView ? '' : open ? `<button class="btn sm${on ? ' on' : ''}" data-nav data-mast="${k}" data-on="${on ? 0 : 1}">${on ? 'Using it: switch back' : 'Use instead of ' + (typeof ABILITY !== 'undefined' ? ABILITY[k] : 'the ability')}</button>` : `<em>Unlocks at ${S.MAST_XP} xp</em>`}</div>
  </div>`;
}

// ---------------- Records page ----------------
function recOpen() {
  if (recTab === 'runs') send({ t: 'runs' }); else send({ t: 'hof' });
  recRender();
}
function recRender() {
  const root = document.getElementById('records'); if (!root) return;
  let h = `<div class="htabs">${[['runs', 'Run history'], ['hof', 'Hall of Fame']].map(([k, n]) => `<button data-nav data-rtab="${k}" class="${recTab === k ? 'sel' : ''}">${n}</button>`).join('')}</div>`;
  if (recTab === 'runs') h += runsHtml(); else h += hofHtml();
  root.innerHTML = h;
  if (recTab === 'runs' && profRuns && profRuns.length) drawRunChart();
}
const modeName = (m) => (S.MODES[m] ? S.MODES[m].name : '?');
const clsName = (c) => (S.CLASSES[c] ? S.CLASSES[c].name : c || '?');
function runsHtml() {
  if (!profRuns) return '<p class="lgn">Loading...</p>';
  if (!profRuns.length) return '<p class="lgn">No runs yet. Every run you finish (or leave) is written down here.</p>';
  const runs = profRuns, r = runs[runSel] || runs[0];
  let h = `<div class="rec-run"><div class="rr-head"><b style="color:${S.CLASSES[r.cls] ? S.CLASSES[r.cls].color : '#fff'}">${clsName(r.cls)}</b> · stage ${r.stage} · ${fmtTime(r.time || 0)} · ${modeName(r.mode)}${r.left ? ' · <i>left early</i>' : ''}
    <span class="lgn">${new Date(r.at).toLocaleString()}</span></div>
    <canvas id="runChart" width="640" height="200"></canvas>
    <div class="rr-stats">Kills <b>${r.kills}</b> · Damage <b>${(r.dmg | 0).toLocaleString()}</b> · Taken <b>${(r.taken | 0).toLocaleString()}</b> · Gold <b>${r.gold}</b> · Items <b>${r.items}</b> · Revives <b>${r.revs | 0}</b> · Deaths <b>${r.deaths | 0}</b> · Score <b>${(r.score | 0).toLocaleString()}</b>
    ${(r.aw || []).map((a) => S.AWARDS[a] ? `<span class="awchip" title="${S.AWARDS[a].desc}">${S.AWARDS[a].icon} ${S.AWARDS[a].name}</span>` : '').join('')}</div></div>`;
  h += '<div class="runlist">';
  runs.slice(0, 40).forEach((q, i) => {
    h += `<button data-nav data-run="${i}" class="${i === runSel ? 'sel' : ''}"><span style="color:${S.CLASSES[q.cls] ? S.CLASSES[q.cls].color : '#fff'}">${clsName(q.cls)}</span><span>stage ${q.stage}</span><span>${q.kills} kills</span><span>${(q.score | 0).toLocaleString()}</span><span class="lgn">${new Date(q.at).toLocaleDateString()}</span></button>`;
  });
  return h + '</div>';
}
// Damage done in each stage of the selected run, as bars, with the biome colour of each stage.
function drawRunChart() {
  const cv = document.getElementById('runChart'); if (!cv) return;
  const runs = profRuns, r = runs[runSel] || runs[0], g = cv.getContext('2d');
  const W = cv.width, H = cv.height, padL = 54, padB = 26, padT = 18;
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(10,3,6,0.6)'; g.fillRect(0, 0, W, H);
  const st0 = r.st0 || 1, curve = (r.curve || []).slice(0, 60);
  if (!curve.length) { g.fillStyle = '#8a7880'; g.font = '13px monospace'; g.fillText('No per-stage damage recorded for this run', 20, H / 2); return; }
  const max = Math.max(1, ...curve), n = curve.length, bw = Math.min(46, (W - padL - 10) / n - 4);
  // grid
  g.font = '10px "Courier New", monospace'; g.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const v = (max * i) / 4, y = H - padB - ((H - padB - padT) * i) / 4;
    g.strokeStyle = 'rgba(201,176,160,0.15)'; g.beginPath(); g.moveTo(padL, y + 0.5); g.lineTo(W - 6, y + 0.5); g.stroke();
    g.fillStyle = '#8a7880'; g.fillText(v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v), padL - 6, y + 3);
  }
  g.save(); g.translate(12, H / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillStyle = '#8a7880'; g.fillText('damage dealt', 0, 0); g.restore();
  // bars
  g.textAlign = 'center';
  curve.forEach((v, i) => {
    const stage = st0 + i, th = S.THEMES[(stage - 1) % S.THEMES.length];
    const x = padL + 6 + i * (bw + 4), h = ((H - padB - padT) * v) / max, y = H - padB - h;
    const gr = g.createLinearGradient(0, y, 0, H - padB); gr.addColorStop(0, th.glow); gr.addColorStop(1, th.wall);
    g.fillStyle = gr; g.fillRect(x, y, bw, h);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x, y, bw, 2);
    g.fillStyle = '#c9b0a0'; g.fillText(String(stage), x + bw / 2, H - padB + 14);
    if (bw > 26 && v > 0) { g.fillStyle = '#f0e6d8'; g.fillText(v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v | 0), x + bw / 2, y - 4); }
  });
  g.fillStyle = '#8a7880'; g.textAlign = 'right'; g.fillText('stage', W - 6, H - 4);
}
// big numbers stay readable: 12,400 / 1.2M; play time as 3h 12m
const fmtBig = (v) => (v >= 1e7 ? (v / 1e6).toFixed(1) + 'M' : (v | 0).toLocaleString());
const fmtLong = (s) => { s |= 0; const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}h ${String(m).padStart(2, '0')}m` : m ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`; };
const LIFE_COLS = [['time', 'Time played', fmtLong], ['gold', 'Total gold', fmtBig], ['kills', 'Total kills', fmtBig], ['stages', 'Stages cleared', fmtBig],
  ['best', 'Deepest', (v) => v], ['runs', 'Runs', fmtBig], ['deaths', 'Deaths', fmtBig], ['dmg', 'Damage dealt', fmtBig], ['items', 'Most items', (v) => v], ['ach', 'Trophies', (v) => v]];
function lifeHtml() {
  const rows = (profLife || []).slice().sort((a, b) => (b[lifeSort] - a[lifeSort]) || (b.time - a.time));
  if (!rows.length) return '<p class="lgn">Nobody has played here yet.</p>';
  let h = '<p class="lgn">Everything each sinner has done here, across every run. Click a column to rank by it.</p>';
  h += '<div class="hofwrap"><table class="hof life"><tr><th>#</th><th>Sinner</th><th>Favourite hero</th>' +
    LIFE_COLS.map(([k, n]) => `<th><button data-nav data-ls="${k}" class="hsort ${lifeSort === k ? 'sel' : ''}">${n}${lifeSort === k ? ' ▼' : ''}</button></th>`).join('') + '</tr>';
  rows.forEach((r, i) => {
    const mine = profView && r.id === profView.id;
    h += `<tr class="${mine ? 'mine' : ''}"><td>${['🥇', '🥈', '🥉'][i] || i + 1}</td><td>${esc(r.name)}</td><td style="color:${S.CLASSES[r.cls] ? S.CLASSES[r.cls].color : '#8a7880'}">${r.cls ? clsName(r.cls) : '-'}</td>` +
      LIFE_COLS.map(([k, , f]) => `<td class="${lifeSort === k ? 'hot' : ''}">${f(r[k] || 0)}</td>`).join('') + '</tr>';
  });
  return h + '</table></div>';
}
function hofHtml() {
  if (!profHof) return '<p class="lgn">Loading...</p>';
  const B = { stage: 'Deepest stage', t6: 'Fastest to stage 6', kills: 'Most kills', gold: 'Most gold', life: 'Lifetime totals' };
  let h = `<div class="htabs sub">${Object.entries(B).map(([k, n]) => `<button data-nav data-hb="${k}" class="${hofBoard === k ? 'sel' : ''}">${n}</button>`).join('')}</div>`;
  if (hofBoard === 'life') return h + lifeHtml();
  h += `<div class="htabs sub">${['all', ...S.CLASS_KEYS].map((k) => `<button data-nav data-hs="${k}" class="${hofScope === k ? 'sel' : ''}" ${k !== 'all' ? `style="color:${S.CLASSES[k].color}"` : ''}>${k === 'all' ? 'Everyone' : S.CLASSES[k].name}</button>`).join('')}</div>`;
  const rows = (profHof[hofBoard] && profHof[hofBoard][hofScope]) || [];
  if (!rows.length) return h + '<p class="lgn">Nobody has made this board yet. Be the first.</p>';
  // the board's own number first, then the rest of that same run (older rows from before these columns show -)
  const X = [['stage', 'Stage', 0, (v) => v], ['kills', 'Kills', 1, fmtBig], ['gold', 'Gold', 2, fmtBig], ['items', 'Items', 3, (v) => v],
    ['dmg', 'Damage', 4, fmtBig], ['time', 'Run time', 5, fmtLong], ['party', 'Party', 6, (v) => (v > 1 ? v + ' players' : 'solo')]].filter(([k]) => k !== hofBoard);
  const main = { stage: 'Stage', t6: 'Time to stage 6', kills: 'Kills', gold: 'Gold' }[hofBoard];
  h += `<div class="hofwrap"><table class="hof"><tr><th>#</th><th>Sinner</th><th>Hero</th><th class="hot">${main}</th>${X.map((c) => `<th>${c[1]}</th>`).join('')}<th>Mode</th><th>When</th></tr>`;
  rows.forEach((r, i) => {
    const mine = profView && r.id === profView.id;
    h += `<tr class="${mine ? 'mine' : ''}"><td>${['🥇', '🥈', '🥉'][i] || i + 1}</td><td>${esc(r.name)}</td><td style="color:${S.CLASSES[r.cls] ? S.CLASSES[r.cls].color : '#fff'}">${clsName(r.cls)}</td>
      <td class="hot"><b>${hofBoard === 't6' ? fmtTime(r.v) : r.v.toLocaleString()}</b></td>${X.map((c) => `<td>${r.x ? c[3](r.x[c[2]] || 0) : '-'}</td>`).join('')}<td>${modeName(r.mode)}</td><td class="lgn">${new Date(r.at).toLocaleDateString()}</td></tr>`;
  });
  return h + '</table></div>';
}
