'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');
const S = require('./public/shared.js');
const { Game } = require('./game.js');
const PROF = require('./profiles.js');
const TESTS = require('./testpaths.js');

const PORT = +process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon' };

function lanIPs() {
  const r = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) r.push(a.address);
  return r;
}

const server = http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/admin/clear-hof') return adminClearHof(req, res);
  if (url === '/test' || url === '/test/') { res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' }); return res.end(TESTS.page()); }
  if (url === '/info') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ips: lanIPs(), port: PORT })); }
  if (url === '/') url = '/index.html';
  const fp = path.normalize(path.join(PUB, url));
  if (!fp.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(fp)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  });
});

// Admin: wipe the Hall of Fame. Only the launcher can: it sends the secret from data/admin.key,
// which never leaves this PC (people on the Cloudflare link can't read it).
const ADMIN_KEY = PROF.adminKey();
function adminClearHof(req, res) {
  const got = Buffer.from(String(req.headers['x-admin-key'] || '')), want = Buffer.from(ADMIN_KEY);
  if (req.method !== 'POST' || got.length !== want.length || !require('crypto').timingSafeEqual(got, want)) { res.writeHead(403); return res.end('forbidden'); }
  const n = PROF.clearHof();
  console.log(`[hof] cleared by the launcher (${n} rows; copy kept in data/backups)`);
  for (const r of rooms.values()) for (const c of r.clients.values()) { try { c.ws.send(JSON.stringify(PROF.hof())); } catch (e) { /* ignore */ } }
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, cleared: n }));
}

// ---------------- saved runs (resume after a server restart) ----------------
// Each room's run is saved as it stood at the start of its current stage, keyed by room code. After a
// restart everyone drops back into the same room code, and the host can resume: that stage starts over.
const SAVES_FILE = path.join(process.env.PE_DATA || path.join(__dirname, 'data'), 'saves.json');
const SAVE_DAYS = 3;
let saves = {};
try { saves = JSON.parse(fs.readFileSync(SAVES_FILE, 'utf8')) || {}; } catch (e) { saves = {}; }
for (const [k, v] of Object.entries(saves)) if (!v || Date.now() - (v.t || 0) > SAVE_DAYS * 864e5) delete saves[k];
function writeSaves() {
  try { fs.mkdirSync(path.dirname(SAVES_FILE), { recursive: true }); const tmp = SAVES_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(saves)); fs.renameSync(tmp, SAVES_FILE); }
  catch (e) { console.warn('[resume] could not write saves:', e.message); }
}

// ---------------- rooms ----------------
const rooms = new Map();
let nextClientId = 1;

class Room {
  constructor(code) {
    this.code = code; this.clients = new Map(); this.hostId = null;
    this.game = null; this.loop = null; this.mode = 1; this.paused = false;
  }
  sendTo(id, obj) { const c = this.clients.get(id); if (c && c.ws.readyState === 1) c.ws.send(JSON.stringify(obj)); }
  broadcast(obj) { const s = JSON.stringify(obj); for (const c of this.clients.values()) if (c.ws.readyState === 1) c.ws.send(s); }
  lobbyMsg() {
    const sv = !this.game && saves[this.code];
    return { t: 'lobby', code: this.code, hostId: this.hostId, inGame: !!this.game, mode: this.mode,
      resume: sv ? { stage: (sv.game.stage | 0) + 1, names: sv.players.map((p) => p.name), mode: sv.mode } : null,
      players: [...this.clients.values()].map((c) => ({ id: c.id, name: c.name, cls: c.cls })) };
  }
  saveRun(run) { if (this.test) return; saves[this.code] = { ...run, t: Date.now() }; writeSaves(); }
  start(resume = false) {
    if (this.game) return;
    const sv = resume ? saves[this.code] : null;
    if (sv && S.MODES[sv.mode]) this.mode = sv.mode;
    this.game = new Game(this, [...this.clients.values()], this.mode, sv, this.test); this.paused = false;
    let last = process.hrtime.bigint(), acc = 0, snapAcc = 0;
    // Fixed 60Hz timestep driven by a fast timer (Windows timers are coarse).
    this.loop = setInterval(() => {
      const now = process.hrtime.bigint();
      acc += Number(now - last) / 1e9; last = now;
      if (acc > 0.25) acc = 0.25;
      if (this.paused) { acc = 0; return; } // solo player has the pause/stats page open: the world waits
      while (acc >= S.DT && this.game) {
        this.game.tick(); acc -= S.DT; snapAcc++;
        if (this.game && snapAcc >= 2) { snapAcc = 0; this.broadcast(this.game.snapshot()); }
      }
    }, 4);
  }
  endGame(summary) {
    clearInterval(this.loop); this.loop = null; this.game = null; this.paused = false;
    if (saves[this.code]) { delete saves[this.code]; writeSaves(); } // the run is over: nothing left to resume
    this.broadcast({ t: 'over', ...summary });
    this.broadcast(this.lobbyMsg());
  }
  remove(id) {
    this.clients.delete(id);
    if (this.game) this.game.removePlayer(id);
    if (this.clients.size === 0) { clearInterval(this.loop); rooms.delete(this.code); return; }
    if (this.hostId === id) this.hostId = this.clients.keys().next().value;
    this.broadcast(this.lobbyMsg());
  }
}

function newCode() {
  for (let i = 0; i < 1000; i++) {
    const c = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    if (!rooms.has(c)) return c;
  }
  return null;
}
const cleanName = (n) => String(n || '').replace(/[^\w \-.!?']/g, '').trim().slice(0, 14) || 'Sinner';
const cleanSkin = (v) => Math.max(0, Math.min(15, v | 0));
const cleanCls = (c) => (c === 'random' || S.CLASSES[c]) ? c : 'random';

const wss = new WebSocketServer({ server });
wss.on('connection', (ws) => {
  const id = nextClientId++;
  let room = null, prof = null, pingT = 0;
  const send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
  send({ t: 'hello', id });

  const join = (r, m) => {
    if (r.clients.size >= S.MAX_PLAYERS) return send({ t: 'err', msg: 'Room is full (6 players max)' });
    room = r;
    let skin = cleanSkin(m.skin);
    if (prof && !r.test) { PROF.rename(prof, m.name); if (!PROF.setSkin(prof, skin)) skin = 0; }
    r.clients.set(id, { id, ws, name: cleanName(m.name), cls: cleanCls(m.cls), skin, prof: r.test ? null : prof });
    r.paused = false; // pausing is for solo play only
    if (r.hostId == null) r.hostId = id;
    r.broadcast(r.lobbyMsg());
    if (r.game) r.game.addPlayer(id, cleanName(m.name), cleanCls(m.cls));
  };

  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    const g = room && room.game;
    if (m.t === 'kc') { if (g) g.onSplashOk(id); return; }
    if (g && g.splash && ['st', 'alt', 'stomp', 'eq', 'sw', 'use', 'ult'].includes(m.t)) return; // frozen during Malgrath's splash
    switch (m.t) {
      case 'st': if (g) g.onState(id, m); break;
      case 'alt': if (g) g.onAlt(id, m); break;
      case 'stomp': if (g) g.onStomp(id, m); break;
      case 'eq': if (g) g.onEquip(id); break;
      case 'sw': if (g) g.onSwap(id); break;
      case 'use': if (g) g.onInteract(id); break;
      case 'ult': if (g) g.onUlt(id); break;
      case 'lore': if (g) g.onLore(id, m); break;
      case 'ping': { // mark a monster / loot / spot for the whole team
        const now = Date.now();
        if (!room || now - pingT < 400 || !['e', 'k', 'c', 's', 'l', 't'].includes(m.k)) return;
        pingT = now;
        room.broadcast({ t: 'ping', from: id, k: m.k, id: m.id | 0, x: Math.round(+m.x || 0), y: Math.round(+m.y || 0) });
        break;
      }
      case 'prof': { // profile: by token (this browser), by recovery phrase (another device), or a brand-new one
        let p = null, fresh = [];
        if (m.phrase) {
          p = PROF.fromPhrase(m.phrase);
          if (!p) return send({ t: 'proferr', msg: 'No profile with that recovery phrase' });
        } else { p = PROF.byToken(m.tok); if (p && m.name) PROF.rename(p, String(m.name)); }
        if (!p) { p = PROF.create(m.name); PROF.importLocal(p, m.local); fresh = []; }
        prof = p; PROF.seen(p);
        if (room && !room.test) {
          const c = room.clients.get(id); if (c) c.prof = p;
          if (g) { const gp = g.players.get(id); if (gp && !gp.prof) gp.prof = p; }
        }
        send({ t: 'prof', tok: p.tok, p: PROF.view(p), fresh, restored: !!m.phrase });
        break;
      }
      case 'mast': if (prof && PROF.setMast(prof, String(m.c), !!m.on)) send({ t: 'prof', p: PROF.view(prof), fresh: [] }); break;
      case 'hof': send(PROF.hof()); break;
      case 'runs': send({ t: 'runs', runs: prof ? prof.runs : [] }); break;
      case 'pause': if (g) room.paused = !!m.on && room.clients.size === 1; break;
      case 'create': {
        if (room) return;
        const code = newCode();
        if (!code) return send({ t: 'err', msg: 'No free room codes' });
        const r = new Room(code); rooms.set(code, r);
        join(r, m);
        break;
      }
      case 'test': { // a private solo sandbox run from /test: never saved, never on a profile
        if (room) return;
        const t = TESTS.BY_KEY[String(m.k || '')];
        if (!t) return send({ t: 'err', msg: 'No such test' });
        let code; do code = 'T' + Math.floor(Math.random() * 1e6); while (rooms.has(code));
        const r = new Room(code); r.test = { k: t.k, stage: t.stage }; r.mode = 1; rooms.set(code, r);
        join(r, m); r.start(); r.broadcast(r.lobbyMsg());
        send({ t: 'testOn', k: t.k, name: t.name });
        break;
      }
      case 'rejoin': { // after a server restart: back into the same room code (recreated by whoever is back first)
        if (room) return;
        const code = String(m.code || '').trim();
        if (!/^\d{4}$/.test(code)) return;
        let r = rooms.get(code);
        if (!r) { r = new Room(code); rooms.set(code, r); }
        join(r, m);
        break;
      }
      case 'join': {
        if (room) return;
        const r = rooms.get(String(m.code || '').trim());
        if (!r || r.test) return send({ t: 'err', msg: 'No room with that code' });
        join(r, m);
        break;
      }
      case 'cls': {
        if (!room) return;
        const c = room.clients.get(id);
        if (c) { c.cls = cleanCls(m.cls); room.broadcast(room.lobbyMsg()); }
        if (g) { const p = g.players.get(id); if (p) p.pref = c.cls; }
        break;
      }
      case 'skin': { // a hero skin unlocked through achievements (cosmetic only)
        let sk = cleanSkin(m.s);
        if (prof && !PROF.setSkin(prof, sk)) sk = 0;
        if (!room) return;
        const c = room.clients.get(id);
        if (c) c.skin = sk;
        if (g) { const p = g.players.get(id); if (p) p.skin = sk; }
        break;
      }
      case 'mode':
        if (room && room.hostId === id && !room.game && S.MODES[m.m | 0]) { room.mode = m.m | 0; room.broadcast(room.lobbyMsg()); }
        break;
      case 'start':
        if (room && room.hostId === id && !room.game) { room.start(!!m.resume); room.broadcast(room.lobbyMsg()); }
        break;
      case 'leave':
        if (room) { room.remove(id); room = null; send({ t: 'left' }); }
        break;
    }
  });
  ws.on('close', () => { if (room) room.remove(id); });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  Risk of Evil server running`);
  console.log(`  Local:   http://localhost:${PORT}`);
  for (const ip of lanIPs()) console.log(`  Network: http://${ip}:${PORT}`);
  console.log('');
});
