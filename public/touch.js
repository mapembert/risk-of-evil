// Risk of Evil - touch controls for phones and tablets: a floating stick on the left, action buttons on the right.
// Shown only in a game, and only once the device has been touched.
'use strict';

const touchUI = (() => {
  let used = false;
  const el = document.createElement('div');
  el.id = 'touch'; el.className = 'hidden';
  el.innerHTML = `
    <div class="t-stickzone"><div class="t-base"><div class="t-knob"></div></div></div>
    <div class="t-btns">
      <button data-t="ult" class="t-b t-ult">ULT</button>
      <button data-t="ping" class="t-b t-sm">◆</button>
      <button data-t="swap" class="t-b t-sm">⇄</button>
      <button data-t="use" class="t-b">USE</button>
      <button data-t="equip" class="t-b">EQ</button>
      <button data-t="alt" class="t-b t-alt">ALT</button>
      <button data-t="fire" class="t-b t-fire">FIRE</button>
      <button data-t="j" class="t-b t-jump">JUMP</button>
    </div>
    <button data-t="stats" class="t-b t-menu">☰</button>`;
  document.body.append(el);
  const zone = el.querySelector('.t-stickzone'), base = el.querySelector('.t-base'), knob = el.querySelector('.t-knob');
  let stickId = null, ox = 0, oy = 0;
  const DEAD = 16, R = 46;
  const setDir = (dx, dy) => {
    keys.l = dx < -DEAD; keys.r = dx > DEAD;
    keys.u = dy < -R * 0.6; keys.d = dy > R * 0.6;
  };
  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch (err) {}
    ox = e.clientX; oy = e.clientY;
    base.style.left = ox - 50 + 'px'; base.style.top = oy - 50 + 'px'; base.classList.add('on');
    knob.style.transform = 'translate(0,0)';
    e.preventDefault();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    setDir(dx, dy);
  });
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null; base.classList.remove('on'); setDir(0, 0);
  };
  zone.addEventListener('pointerup', endStick); zone.addEventListener('pointercancel', endStick);

  for (const b of el.querySelectorAll('[data-t]')) {
    const a = b.dataset.t;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (err) {} b.classList.add('on');
      if (navigator.vibrate) navigator.vibrate(8);
      if (a === 'j') { if (!keys.j) input.jPress = true; keys.j = true; }
      else if (a === 'fire') keys.fire = true;
      else if (a === 'alt') { if (!keys.alt) input.altPress = true; keys.alt = true; }
      else if (a === 'use') doUse();
      else if (a === 'equip') doEquip();
      else if (a === 'swap') doSwap();
      else if (a === 'ult') doUlt();
      else if (a === 'ping') doPing();
      else if (a === 'stats') toggleStats();
    });
    const up = () => {
      b.classList.remove('on');
      if (a === 'j') keys.j = false; else if (a === 'fire') keys.fire = false; else if (a === 'alt') keys.alt = false;
    };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  addEventListener('touchstart', () => { used = true; }, { passive: true, once: true });
  if (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0) used = true;
  setInterval(() => {
    const show = used && screen === 'game' && !isDead();
    el.classList.toggle('hidden', !show);
    document.body.classList.toggle('touching', used);
    if (!show && stickId !== null) { stickId = null; base.classList.remove('on'); setDir(0, 0); }
    const u = el.querySelector('.t-ult');
    if (u && myInfo) { u.classList.toggle('ready', (myInfo[21] | 0) >= 100); u.style.setProperty('--p', (myInfo[21] | 0) + '%'); }
  }, 150);
  return { get used() { return used; } };
})();
