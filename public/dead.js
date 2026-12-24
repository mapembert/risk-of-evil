// ===== The dead: monster corpses that linger on the floor, and the Gravecaller's Bell's undead servants =====
let corpses = []; // [{ id, ti, tier, x, y, face, t (seconds left at recv), recv, born }]
const corpseBorn = new Map(), deadCache = new Map();

function corpsesFromSnap(cp) {
  const now = performance.now();
  const live = new Set();
  corpses = cp.map(([id, ti, tier, x, y, face, t]) => {
    live.add(id);
    if (!corpseBorn.has(id)) corpseBorn.set(id, now);
    return { id, ti, tier, x, y, face, t, recv: now, born: corpseBorn.get(id) };
  });
  for (const id of corpseBorn.keys()) if (!live.has(id)) corpseBorn.delete(id);
}
function clearDead() { corpses = []; corpseBorn.clear(); }

// a sprite laid on its side and darkened (cached per monster/tier/facing)
function corpseImg(type, tier, face) {
  const key = 'c|' + type + '|' + tier + '|' + face;
  let c = deadCache.get(key);
  if (c) return c;
  const def = S.ENEMIES[type];
  const src = def.boss ? SPR.get(type, 0).r : SPR.tier(type, 0, tier).r;
  c = document.createElement('canvas'); c.width = src.height; c.height = src.width;
  const x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2); x.rotate(face > 0 ? -Math.PI / 2 : Math.PI / 2);
  x.drawImage(src, -src.width / 2, -src.height / 2);
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(28,4,6,0.55)'; x.fillRect(0, 0, c.width, c.height);
  deadCache.set(key, c);
  return c;
}
// an undead servant: the monster's own sprite washed in grave-light green
function undeadImg(type, frame, face) {
  const key = 'u|' + type + '|' + frame + '|' + face;
  let c = deadCache.get(key);
  if (c) return c;
  const s = SPR.get(type, frame), src = face < 0 ? s.l : s.r;
  c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const x = c.getContext('2d');
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(70,255,150,0.5)'; x.fillRect(0, 0, c.width, c.height);
  deadCache.set(key, c);
  return c;
}

function drawCorpses(g, t, onScreen) {
  const now = performance.now();
  for (const c of corpses) {
    if (!onScreen(c.x, c.y, 50)) continue;
    const left = c.t - (now - c.recv) / 1000, age = (now - c.born) / 1000;
    if (left <= 0) continue;
    const type = S.ENEMY_KEYS[c.ti], def = S.ENEMIES[type];
    const img = corpseImg(type, c.tier, c.face);
    const fade = Math.min(1, left / 4);
    // blood pool spreads out over the first second
    const pw = Math.min(1, age * 1.5) * (img.width / 2 + 2);
    g.globalAlpha = 0.55 * fade; g.fillStyle = type === 'wraith' || type === 'lich' ? '#2a4a50' : '#4a080c';
    g.beginPath(); g.ellipse(c.x, c.y - 0.5, pw, 1.8, 0, 0, Math.PI * 2); g.fill();
    // the body: settles with a small bounce, then sinks away as it fades
    const drop = age < 0.25 ? -Math.round(Math.sin(age / 0.25 * Math.PI) * 3) : 0;
    g.globalAlpha = fade;
    g.drawImage(img, Math.round(c.x - img.width / 2), Math.round(c.y - img.height + 1 + drop + (1 - fade) * img.height * 0.4));
    g.globalAlpha = 1;
    // flies find the old ones
    if (age > 8 && !def.boss) for (let i = 0; i < 2; i++) {
      const a = t / (180 + i * 70) + c.id * 1.7 + i * 3;
      g.fillStyle = '#100808'; g.fillRect(Math.round(c.x + Math.cos(a) * (5 + i * 2)), Math.round(c.y - img.height - 3 + Math.sin(a * 1.7) * 3), 1, 1);
    }
  }
}

function drawUndead(g, a, t) {
  // a: [id, x, y, -2, face, ti, tier, hp%, lifeLeft]
  const type = S.ENEMY_KEYS[a[5]], def = S.ENEMIES[type];
  const frame = type === 'bat' ? Math.floor(t / 90) % 2 : Math.floor(t / 160 + a[0]) % 2;
  const s = SPR.get(type, frame), img = undeadImg(type, frame, a[4]);
  const dx = Math.round(a[1] + def.w / 2 - s.width / 2), dy = Math.round(a[2] + def.h - s.height);
  const flick = a[8] <= 3 && Math.floor(t / 90) % 2 === 0;
  g.globalAlpha = flick ? 0.35 : 0.9;
  g.drawImage(img, dx, dy);
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.18 + 0.1 * Math.sin(t / 120 + a[0]);
  g.drawImage(img, dx, dy);
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  // soul-flame eyes: two green pixels on the facing side, and wisps rising off it
  const ex = Math.round(a[1] + def.w / 2 + a[4] * def.w * 0.2), ey = dy + Math.max(2, Math.round(s.height * 0.3));
  g.fillStyle = '#d0ffe0'; g.fillRect(ex, ey, 1, 1); g.fillRect(ex - a[4] * 2, ey, 1, 1);
  if (Math.random() < 0.3) particles.push({ x: dx + rnd(0, s.width), y: dy + rnd(0, s.height), vx: rnd(-5, 5), vy: rnd(-30, -15), life: 0.6, max: 0.6, c: Math.random() < 0.6 ? '#60ff9a' : '#c0ffd8', s: 1, g: 0 });
  if (a[7] < 100) { // health bar
    const w = Math.max(10, def.w);
    g.fillStyle = '#0a1a10'; g.fillRect(Math.round(a[1] + def.w / 2 - w / 2), dy - 4, w, 2);
    g.fillStyle = '#60ff9a'; g.fillRect(Math.round(a[1] + def.w / 2 - w / 2), dy - 4, Math.round(w * a[7] / 100), 2);
  }
}

function deadFx(f) {
  switch (f[0]) {
    case 'raise': { // the body claws back up in a column of grave-light
      const [, x, y, ti] = f, def = S.ENEMIES[S.ENEMY_KEYS[ti]];
      rings.push({ x, y: y - 1, r: 16 + def.w, t: 0.5, max: 0.5, c: '#60ff9a', flat: 0.3 });
      for (let i = 0; i < 26; i++) particles.push({ x: x + rnd(-def.w / 2 - 3, def.w / 2 + 3), y: y - rnd(0, 3), vx: rnd(-8, 8), vy: rnd(-110, -30), life: rnd(0.5, 1), max: 1, c: i % 3 ? '#60ff9a' : '#e0fff0', s: Math.random() < 0.3 ? 2 : 1, g: 0 });
      for (let i = 0; i < 8; i++) particles.push({ x: x + rnd(-6, 6), y: y - 1, vx: rnd(-50, 50), vy: rnd(-80, -30), life: rnd(0.4, 0.7), max: 0.7, c: '#5a4636', s: 1, g: 300 });
      SFX.play('bell', x, y); SFX.play('raise', x, y);
      break;
    }
    case 'unraise': { // its time is up: it crumbles to grave dust
      const [, x, y] = f;
      burst(x, y, '#8a9a8a', 16, 50, 0.8, 80); burst(x, y, '#60ff9a', 8, 40, 0.5, -30);
      SFX.play('crumble', x, y);
      break;
    }
    case 'bite': burst(f[1], f[2], '#60ff9a', 4, 50, 0.2, 0); burst(f[1], f[2], '#c02030', 3, 40, 0.3, 80); SFX.play('hit', f[1], f[2], 0.6); break;
    case 'pmsg': if (f[1] === myId) toast(f[2]); break;
  }
}
