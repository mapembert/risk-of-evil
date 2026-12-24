const { Game } = require('../../game.js'); const S = require('../../public/shared.js');
let pass = 0, fail = 0; const check = (n, ok, info = '') => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + n, ok ? '' : info); };
let saved = null; const mk = () => ({ sendTo() {}, broadcast() {}, endGame() {}, clients: new Map(), saveRun(r) { saved = JSON.parse(JSON.stringify(r)); } });
const room = mk();
const g = new Game(room, [{ id: 1, name: 'Ann', cls: 'tinker' }, { id: 2, name: 'Bob', cls: 'archer' }], 2);
check('stage 1 saved', saved && saved.game.stage === 0 && saved.players.length === 2);
for (let i = 0; i < 300; i++) g.tick();
const a = g.players.get(1), b = g.players.get(2);
a.items = { heirloom: 3, sigil: 1 }; a.gun = 'rail'; a.gunMk = 4; a.heroMk = 7; a.gold = 321; a.kills = 55; a.eq = S.EQUIP_KEYS[0];
b.items = { [S.ITEM_KEYS[2]]: 2 }; b.heroMk = 10;
g.startStage(); g.startStage(); // now on stage 3
const st = g.stage, t = g.time, curses = JSON.stringify(g.curses || []);
check('save is for stage 3', saved.game.stage === 2, saved.game.stage);
check('save survives JSON', !!JSON.stringify(saved));
// "restart": new room, players back with new ids and in another order; Bob picked a different hero in the lobby
const room2 = mk(); const sv = saved;
const g2 = new Game(room2, [{ id: 7, name: 'bob', cls: 'brute' }, { id: 8, name: 'Ann', cls: 'random' }], 1, sv);
const A = g2.players.get(8), B = g2.players.get(7);
check('resumes on stage 3', g2.stage === st, g2.stage);
check('run clock restored', Math.abs(g2.time - t) < 0.01, [g2.time, t]);
check('curses restored', JSON.stringify(g2.curses || []) === curses);
check('Ann keeps her loot', A.cls === 'tinker' && A.items.heirloom === 3 && A.items.sigil === 1 && A.gun === 'rail' && A.gunMk === 4 && A.heroMk === 7 && A.gold === 321 && A.kills === 55 && A.eq === S.EQUIP_KEYS[0], JSON.stringify([A.cls, A.items, A.gun, A.gunMk, A.heroMk, A.gold]));
check('Bob matched by name (case-blind), keeps archer and Mk X', B.cls === 'archer' && B.heroMk === 10 && B.items[S.ITEM_KEYS[2]] === 2, JSON.stringify([B.cls, B.heroMk, B.items]));
check('new ids kept', A.id === 8 && B.id === 7);
check('alive with hp', !A.dead && A.hp > 0 && B.hp > 0);
check('fresh map built', !!g2.map && g2.enemies.length > 0);
for (let i = 0; i < 600; i++) g2.tick();
check('runs fine after resume', !g2.over && g2.players.size === 2);
check('resume re-saves the same stage', saved.game.stage === 2);
// a stranger who wasn't in the run gets a stranger's leftovers only if a saved hero is unclaimed
const g3 = new Game(mk(), [{ id: 1, name: 'Ann', cls: 'gunner' }, { id: 2, name: 'Zed', cls: 'gunner' }, { id: 3, name: 'Kim', cls: 'gunner' }], 1, sv);
check('third player starts fresh', g3.players.get(3).heroMk === 1 && Object.keys(g3.players.get(3).items).length === 0);
console.log(pass + '/' + (pass + fail));
