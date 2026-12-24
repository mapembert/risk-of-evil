'use strict';
// Player profiles: progress that outlives the browser. No email, no password, no personal data.
// The browser keeps a secret token; a short recovery phrase (ember-raven-skull-42) brings the profile
// to another device. The server does the scoring: run results, achievements, mastery and the Hall of Fame
// are all worked out here from what happened in the game, so editing the browser can't fake them.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const S = require('./public/shared.js');

const DIR = process.env.PE_DATA || path.join(__dirname, 'data');
const FILE = path.join(DIR, 'profiles.json');
const BACKUPS = path.join(DIR, 'backups');
const HOF_FILE = path.join(DIR, 'hof.json');      // the Hall of Fame, kept on its own so it can be cleared alone
const KEY_FILE = path.join(DIR, 'admin.key');     // the launcher's secret for admin actions (clear leaderboards)
const KEEP_BACKUPS = 20, MAX_RUNS = 40, HOF_N = 10, HOF_KEEP = 50;
const BOARDS = ['stage', 't6', 'kills', 'gold'];
const LIFE_N = 50; // rows on the Lifetime board

const WORDS = ('ember raven skull ash bone crypt grave wraith imp ghoul lantern candle iron rust thorn moth ' +
  'crow wolf viper hollow cinder soot brim smoke frost hex rune omen dusk gloom fang claw ' +
  'hook chain bell coffin tomb relic idol altar shade spook banshee goblin troll ogre lich ' +
  'pyre torch scythe sickle maw husk shroud veil mire bog fen cairn barrow ruin vault spire').split(' ');

let db = { v: 1, profiles: {} }; // token -> profile
const byPhrase = new Map();
let dirty = false, hofCache = null;
let hdb = null, hofDirty = false; // { v, cleared, boards: { stage|t6|kills: { all|clsKey: [{ id, name, v, cls, mode, at }] } } }

function load() {
  try { fs.mkdirSync(DIR, { recursive: true }); } catch (e) { /* ignore */ }
  try {
    const raw = fs.readFileSync(FILE, 'utf8');
    const d = JSON.parse(raw);
    if (d && d.profiles) db = d;
    backup(raw);
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('[profiles] could not read', FILE, e.message);
  }
  for (const p of Object.values(db.profiles)) { fix(p); byPhrase.set(p.phrase, p); }
  loadHof();
}
// The Hall of Fame file. The first time it is missing, it is seeded from everyone's personal records,
// so the boards people already had carry over.
function loadHof() {
  try {
    const raw = fs.readFileSync(HOF_FILE, 'utf8'), d = JSON.parse(raw);
    if (d && d.boards) { hdb = d; backup(raw, 'hof'); }
  } catch (e) { if (e.code !== 'ENOENT') console.warn('[hof] could not read', HOF_FILE, e.message); }
  if (!hdb) {
    hdb = { v: 1, cleared: 0, boards: {} };
    for (const p of Object.values(db.profiles)) for (const scope of Object.keys(p.rec)) for (const b of BOARDS) {
      const e = p.rec[scope][b]; if (e) hofPut(p, b, scope, e);
    }
    hofDirty = true;
  }
  for (const b of BOARDS) hdb.boards[b] = hdb.boards[b] || {};
}
// one row per player per board: replaced only when beaten
function hofPut(p, b, scope, e) {
  const B = hdb.boards[b] = hdb.boards[b] || {}, L = B[scope] = B[scope] || [];
  const low = b === 't6', i = L.findIndex((r) => r.id === p.id);
  if (i >= 0 && !(low ? e.v < L[i].v : e.v > L[i].v)) return;
  const row = { id: p.id, name: p.name, v: e.v, cls: e.cls, mode: e.mode, at: e.at };
  if (e.x) row.x = e.x; // the rest of that run: [stage, kills, gold, items, damage, run seconds, party]
  if (i >= 0) L[i] = row; else L.push(row);
  L.sort((x, y) => (low ? x.v - y.v : y.v - x.v) || x.at - y.at);
  if (L.length > HOF_KEEP) L.length = HOF_KEEP;
  hofDirty = true; hofCache = null;
}
function hofRun(p, run) {
  const x = [run.stage | 0, run.kills | 0, run.gold | 0, run.items | 0, run.dmg | 0, run.time | 0, run.party | 0];
  const ent = (v) => ({ v, cls: run.cls, mode: run.mode, at: run.at, x });
  for (const scope of ['all', run.cls]) {
    if (run.stage > 0) hofPut(p, 'stage', scope, ent(run.stage));
    if (run.kills > 0) hofPut(p, 'kills', scope, ent(run.kills));
    if (run.t6 > 0) hofPut(p, 't6', scope, ent(run.t6));
    if (run.gold > 0) hofPut(p, 'gold', scope, ent(run.gold));
  }
}
// wipe the Hall of Fame (from the launcher); a dated copy is kept in backups first
function clearHof() {
  let n = 0;
  for (const b of BOARDS) for (const L of Object.values(hdb.boards[b] || {})) n += L.length;
  try { fs.mkdirSync(BACKUPS, { recursive: true }); fs.writeFileSync(path.join(BACKUPS, `hof-cleared-${stamp()}.json`), JSON.stringify(hdb)); } catch (e) { /* ignore */ }
  hdb = { v: 1, cleared: Date.now(), boards: { stage: {}, t6: {}, kills: {}, gold: {} } };
  hofDirty = true; hofCache = null; save();
  return n;
}
// a random secret written to data/admin.key; the launcher reads it from disk, people on the link never see it
function adminKey() {
  try { const k = fs.readFileSync(KEY_FILE, 'utf8').trim(); if (/^[0-9a-f]{32,}$/.test(k)) return k; } catch (e) { /* make one */ }
  const k = crypto.randomBytes(24).toString('hex');
  try { fs.writeFileSync(KEY_FILE, k); } catch (e) { console.warn('[profiles] could not write', KEY_FILE, e.message); }
  return k;
}
const stamp = () => new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
// a dated copy each time the server starts (the launcher's Restart button), keeping the newest few
function backup(raw, kind = 'profiles') {
  try {
    fs.mkdirSync(BACKUPS, { recursive: true });
    fs.writeFileSync(path.join(BACKUPS, `${kind}-${stamp()}.json`), raw);
    const old = fs.readdirSync(BACKUPS).filter((f) => new RegExp(`^${kind}-\\d.*\\.json$`).test(f)).sort();
    for (const f of old.slice(0, Math.max(0, old.length - KEEP_BACKUPS))) fs.unlinkSync(path.join(BACKUPS, f));
  } catch (e) { console.warn('[profiles] backup failed:', e.message); }
}
// written atomically (temp file, then rename) and at most every 2s
function save() {
  if (dirty) {
    dirty = false;
    try { writeAtomic(FILE, db); } catch (e) { console.warn('[profiles] save failed:', e.message); dirty = true; }
  }
  if (hofDirty && hdb) {
    hofDirty = false;
    try { writeAtomic(HOF_FILE, hdb); } catch (e) { console.warn('[hof] save failed:', e.message); hofDirty = true; }
  }
}
function writeAtomic(f, obj) { const tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(obj)); fs.renameSync(tmp, f); }
const timer = setInterval(save, 2000);
if (timer.unref) timer.unref();
process.on('exit', save);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => { save(); process.exit(0); });
function touch() { dirty = true; }

function fix(p) {
  p.st = Object.assign({ kills: 0, gold: 0, syn: 0, secrets: 0, best: 0, items: 0, runs: 0, revives: 0 }, p.st || {});
  p.got = p.got || {}; p.lore = p.lore || []; p.xp = p.xp || {}; p.mast = p.mast || {}; p.runs = p.runs || []; p.rec = p.rec || {};
  // lifetime totals added later: older profiles start from what their run history remembers
  if (p.st.time == null) p.st.time = p.runs.reduce((a, r) => a + (r.time | 0), 0);
  if (p.st.stages == null) p.st.stages = p.runs.reduce((a, r) => a + Math.max(0, (r.stage | 0) - (r.st0 || 1)), 0);
  if (p.st.deaths == null) p.st.deaths = p.runs.reduce((a, r) => a + (r.deaths | 0), 0);
  if (p.st.dmg == null) p.st.dmg = p.runs.reduce((a, r) => a + (r.dmg | 0), 0);
  p.skin = p.skin | 0;
  return p;
}
function newPhrase() {
  for (let i = 0; i < 500; i++) {
    const w = () => WORDS[crypto.randomInt(WORDS.length)];
    const ph = `${w()}-${w()}-${w()}-${crypto.randomInt(10, 100)}`;
    if (!byPhrase.has(ph)) return ph;
  }
  return 'soul-' + crypto.randomBytes(4).toString('hex');
}
const cleanName = (n) => String(n || '').replace(/[^\w \-.!?']/g, '').trim().slice(0, 14) || 'Sinner';

function create(name) {
  const tok = crypto.randomBytes(18).toString('hex');
  const p = fix({ id: crypto.randomBytes(6).toString('hex'), tok, phrase: newPhrase(), name: cleanName(name), made: Date.now(), seen: Date.now() });
  db.profiles[tok] = p; byPhrase.set(p.phrase, p); touch();
  return p;
}
function byToken(tok) { return typeof tok === 'string' && Object.prototype.hasOwnProperty.call(db.profiles, tok) ? db.profiles[tok] : null; }
function fromPhrase(ph) { return byPhrase.get(String(ph || '').trim().toLowerCase().replace(/\s+/g, '-')) || null; }

// One-time import of progress a browser saved before profiles existed (only into a brand-new profile).
function importLocal(p, L) {
  if (!L || typeof L !== 'object') return;
  const st = L.st || {}, n = (v, max) => Math.max(0, Math.min(max, Math.floor(+v || 0)));
  p.st.kills = n(st.kills, 1e6); p.st.gold = n(st.gold, 1e8); p.st.syn = n(st.syn, 1e4);
  p.st.secrets = n(st.secrets, 1e4); p.st.best = n(st.best, 200); p.st.items = n(st.items, 1000); p.st.runs = n(st.runs, 1e5);
  if (Array.isArray(L.lore)) p.lore = [...new Set(L.lore.map((i) => i | 0).filter((i) => i >= 0 && i < S.LORE_N))];
  p.skin = Math.max(0, Math.min(15, L.skin | 0));
  checkAch(p); touch();
}

// achievements (definitions shared with the client): returns the newly earned ids
function checkAch(p) {
  const out = [];
  for (const a of S.ACH) {
    if (p.got[a.id]) continue;
    const v = a.k === 'lore' ? p.lore.length : p.st[a.k] || 0;
    if (v >= a.n) { p.got[a.id] = Date.now(); out.push(a.id); }
  }
  if (out.length) touch();
  return out;
}

// what the browser sees of its own profile (no token in here; the client already has it)
function view(p) {
  return { id: p.id, name: p.name, phrase: p.phrase, st: p.st, got: p.got, lore: p.lore, skin: p.skin, xp: p.xp, mast: p.mast, nruns: p.runs.length };
}

// live progress from a game: the server's own counters on the player, as deltas since the last sync
function sync(p, pl, stage, played) {
  const f = pl.pf || (pl.pf = { kills: 0, gold: 0, syn: 0, sec: 0, rev: 0, time: 0, stages: 0, deaths: 0, dmg: 0, xp: {} });
  let ch = false;
  const d = (k, v, key) => { if (v > f[key]) { p.st[k] += v - f[key]; f[key] = v; ch = true; } };
  d('kills', pl.kills | 0, 'kills'); d('gold', pl.goldTotal | 0, 'gold'); d('syn', pl.synN | 0, 'syn'); d('secrets', pl.secN | 0, 'sec'); d('revives', pl.revs | 0, 'rev');
  d('time', Math.floor(played || 0), 'time'); d('stages', pl.stages | 0, 'stages'); d('deaths', pl.deaths | 0, 'deaths'); d('dmg', Math.round(pl.dmg || 0), 'dmg');
  if (stage > p.st.best) { p.st.best = stage; ch = true; }
  let n = 0; for (const k in pl.items) n += pl.items[k] | 0;
  if (n > p.st.items) { p.st.items = n; ch = true; }
  for (const c in pl.xpBy || {}) {
    const v = pl.xpBy[c], was = f.xp[c] || 0;
    if (v > was && S.CLASSES[c]) { p.xp[c] = (p.xp[c] || 0) + v - was; f.xp[c] = v; ch = true; }
  }
  if (ch) touch();
  return { changed: ch, fresh: checkAch(p) };
}
function addLore(p, i) {
  if (p.lore.includes(i)) return null;
  p.lore.push(i); touch();
  return checkAch(p);
}
function setSkin(p, s) {
  const def = S.SKIN_ACH[s];
  if (s && (!def || !p.got[def])) return false;
  p.skin = s; touch();
  return true;
}
function setMast(p, cls, on) {
  if (!S.CLASSES[cls]) return false;
  if (on && (p.xp[cls] || 0) < S.MAST_XP) return false;
  p.mast[cls] = on ? 1 : 0; touch();
  return true;
}

// a finished run (death of the whole party, or leaving mid-run): history + personal records
function recordRun(p, run) {
  p.st.runs++;
  p.runs.unshift(run);
  if (p.runs.length > MAX_RUNS) p.runs.length = MAX_RUNS;
  const better = (r, k, v, low) => !r[k] || (low ? v < r[k].v : v > r[k].v);
  for (const scope of ['all', run.cls]) {
    const r = p.rec[scope] = p.rec[scope] || {};
    const ent = (v) => ({ v, cls: run.cls, mode: run.mode, at: run.at });
    if (run.stage > 0 && better(r, 'stage', run.stage)) r.stage = ent(run.stage);
    if (run.kills > 0 && better(r, 'kills', run.kills)) r.kills = ent(run.kills);
    if (run.t6 > 0 && better(r, 't6', run.t6, true)) r.t6 = ent(run.t6);
    if (run.gold > 0 && better(r, 'gold', run.gold)) r.gold = ent(run.gold);
  }
  hofRun(p, run);
  hofCache = null; touch();
  return checkAch(p);
}
// mid-run checkpoint (each new stage): the Hall of Fame sees progress even if the server restarts mid-run
function checkpoint(p, run) { hofRun(p, run); }

// Hall of Fame: deepest stage, fastest to stage 6, most kills in one run; overall and per hero
let hofAt = 0;
function hof() {
  if (hofCache && Date.now() - hofAt < 5000) return hofCache; // lifetime totals move during play
  hofAt = Date.now();
  const boards = {}, byId = new Map(Object.values(db.profiles).map((p) => [p.id, p]));
  for (const b of BOARDS) {
    boards[b] = {};
    for (const scope of ['all', ...S.CLASS_KEYS]) {
      const rows = [];
      // names follow renames; a row stays even if its profile is gone
      boards[b][scope] = ((hdb.boards[b] || {})[scope] || []).slice(0, HOF_N).map((r) => ({ ...r, name: (byId.get(r.id) || r).name }));
    }
  }
  // Lifetime: everyone's totals across all their runs (the client sorts by any column)
  const life = Object.values(db.profiles).filter((p) => p.st.runs > 0 || p.st.time > 0)
    .sort((a, b) => b.st.time - a.st.time || b.st.gold - a.st.gold).slice(0, LIFE_N)
    .map((p) => {
      let fav = '', fx = -1; for (const c in p.xp) if (p.xp[c] > fx) { fx = p.xp[c]; fav = c; }
      return { id: p.id, name: p.name, cls: fav, time: p.st.time | 0, gold: p.st.gold | 0, kills: p.st.kills | 0, stages: p.st.stages | 0,
        best: p.st.best | 0, runs: p.st.runs | 0, deaths: p.st.deaths | 0, dmg: p.st.dmg | 0, items: p.st.items | 0, ach: Object.keys(p.got).length };
    });
  hofCache = { t: 'hof', boards, life };
  return hofCache;
}

function rename(p, name) { const n = cleanName(name); if (n !== p.name) { p.name = n; hofCache = null; touch(); } }
function seen(p) { p.seen = Date.now(); touch(); }

load();
module.exports = { checkpoint, clearHof, adminKey, create, byToken, fromPhrase, importLocal, view, sync, addLore, setSkin, setMast, recordRun, hof, rename, seen, checkAch, save, FILE };
