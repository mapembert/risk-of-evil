'use strict';
// Procedural sound effects (Web Audio): no audio files, everything synthesised on the fly.
// SFX.play(name, x, y) — x/y optional world position; volume falls off with distance from the listener.
window.SFX = (() => {
  let ac = null, master = null, comp = null, noiseBuf = null, musicBus = null;
  let musicOn = localStorage.getItem('pe_music') !== '0';
  const MUSIC_VOL = 0.55;
  let vol = +(localStorage.getItem('pe_vol') ?? 0.7), muted = localStorage.getItem('pe_mute') === '1';
  const listener = { x: 0, y: 0 };
  const last = {}; // per-sound rate limiting so 6 SMGs don't melt your ears

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    master = ac.createGain(); master.gain.value = muted ? 0 : vol;
    master.connect(comp); comp.connect(ac.destination);
    musicBus = ac.createGain(); musicBus.gain.value = musicOn ? MUSIC_VOL : 0; musicBus.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    startMusic();
  }
  // Browsers only allow audio after a user gesture.
  for (const ev of ['keydown', 'pointerdown', 'touchstart']) addEventListener(ev, init, { capture: true });

  // --- building blocks ---
  function env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  function tone(out, { type = 'square', f0 = 440, f1 = f0, dur = 0.15, vol = 0.3, a = 0.004, delay = 0, slide = 'exp', lp = 0, detune = 0 }) {
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (detune) o.detune.value = detune;
    if (lp) { const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); fl.connect(g); } else o.connect(g);
    if (f1 !== f0) (slide === 'lin' ? o.frequency.linearRampToValueAtTime(f1, t + dur) : o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur));
    env(g, t, a, vol, dur);
    g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(out, { dur = 0.2, vol = 0.3, a = 0.002, type = 'lowpass', f0 = 2000, f1 = f0, q = 0.7, delay = 0 }) {
    const t = ac.currentTime + delay, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true;
    fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    env(g, t, a, vol, dur);
    s.connect(fl); fl.connect(g); g.connect(out);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  const R = (a, b) => a + Math.random() * (b - a);

  // --- the sound bank ---
  const BANK = {
    // player guns
    pump: (o) => { noise(o, { dur: 0.25, vol: 0.5, f0: 3000, f1: 300 }); tone(o, { type: 'square', f0: 140, f1: 50, dur: 0.12, vol: 0.25 }); },
    scatter: (o) => { noise(o, { dur: 0.3, vol: 0.55, f0: 2500, f1: 200 }); tone(o, { type: 'sawtooth', f0: 110, f1: 40, dur: 0.18, vol: 0.25 }); },
    rifle: (o) => { noise(o, { dur: 0.08, vol: 0.35, type: 'bandpass', f0: 2600, f1: 900, q: 1.2 }); tone(o, { f0: R(700, 760), f1: 200, dur: 0.06, vol: 0.12 }); },
    smg: (o) => { noise(o, { dur: 0.05, vol: 0.28, type: 'bandpass', f0: 3200, f1: 1200, q: 1.5 }); tone(o, { f0: R(900, 1000), f1: 300, dur: 0.04, vol: 0.08 }); },
    shuriken: (o) => { noise(o, { dur: 0.09, vol: 0.22, type: 'bandpass', f0: 5000, f1: 2500, q: 3 }); tone(o, { type: 'triangle', f0: R(1800, 2000), f1: 1400, dur: 0.05, vol: 0.05 }); },
    nailgun: (o) => { noise(o, { dur: 0.04, vol: 0.22, type: 'highpass', f0: 2500 }); tone(o, { type: 'square', f0: R(380, 420), f1: 180, dur: 0.035, vol: 0.06 }); },
    hex: (o) => { tone(o, { type: 'sine', f0: 330, f1: 660, dur: 0.18, vol: 0.14 }); tone(o, { type: 'sine', f0: 336, f1: 670, dur: 0.18, vol: 0.1 }); },
    hexnova: (o) => { tone(o, { type: 'sawtooth', f0: 110, f1: 55, dur: 0.5, vol: 0.18, lp: 900 }); [440, 554, 659].forEach((f, i) => tone(o, { type: 'sine', f0: f * 1.5, f1: f, dur: 0.3, vol: 0.08, delay: i * 0.05 })); },
    clink: (o) => { tone(o, { type: 'square', f0: R(1900, 2200), dur: 0.06, vol: 0.08 }); tone(o, { type: 'triangle', f0: 3200, dur: 0.12, vol: 0.06 }); },
    mend: (o) => { tone(o, { type: 'sine', f0: 600, f1: 900, dur: 0.2, vol: 0.08 }); },
    claw: (o) => { noise(o, { dur: 0.1, vol: 0.35, type: 'highpass', f0: 1500, f1: 6000 }); },
    ember: (o) => { noise(o, { dur: 0.25, vol: 0.3, type: 'bandpass', f0: 600, f1: 1800, q: 2 }); tone(o, { type: 'triangle', f0: 300, f1: 600, dur: 0.15, vol: 0.15 }); },
    flamer: (o) => { noise(o, { dur: 0.12, vol: 0.2, type: 'bandpass', f0: R(500, 900), q: 1 }); },
    rail: (o) => { tone(o, { type: 'sawtooth', f0: 2400, f1: 120, dur: 0.35, vol: 0.22 }); noise(o, { dur: 0.15, vol: 0.3, type: 'highpass', f0: 3000 }); },
    rocket: (o) => { noise(o, { dur: 0.45, vol: 0.35, type: 'bandpass', f0: 400, f1: 1500, q: 1.5 }); tone(o, { type: 'sawtooth', f0: 90, f1: 160, dur: 0.3, vol: 0.15 }); },
    storm: (o) => { tone(o, { type: 'square', f0: 1800, f1: 600, dur: 0.12, vol: 0.12 }); noise(o, { dur: 0.12, vol: 0.25, type: 'highpass', f0: 4000 }); },
    // impacts
    hit: (o) => { tone(o, { type: 'square', f0: R(260, 320), f1: 120, dur: 0.05, vol: 0.12 }); },
    crit: (o) => { tone(o, { type: 'square', f0: 900, f1: 1500, dur: 0.07, vol: 0.14 }); tone(o, { type: 'square', f0: 300, f1: 140, dur: 0.06, vol: 0.12 }); },
    hurt: (o) => { tone(o, { type: 'sawtooth', f0: 220, f1: 70, dur: 0.18, vol: 0.35 }); noise(o, { dur: 0.12, vol: 0.3, f0: 1200, f1: 200 }); },
    kill0: (o) => { noise(o, { dur: 0.18, vol: 0.35, f0: 1800, f1: 200 }); tone(o, { type: 'square', f0: 400, f1: 90, dur: 0.12, vol: 0.15 }); },
    kill1: (o) => { noise(o, { dur: 0.25, vol: 0.4, f0: 1500, f1: 150 }); tone(o, { type: 'square', f0: 320, f1: 70, dur: 0.18, vol: 0.18 }); },
    kill2: (o) => { noise(o, { dur: 0.35, vol: 0.45, f0: 1200, f1: 100 }); tone(o, { type: 'sawtooth', f0: 240, f1: 50, dur: 0.25, vol: 0.22 }); },
    kill3: (o) => { noise(o, { dur: 0.5, vol: 0.5, f0: 1000, f1: 60 }); tone(o, { type: 'sawtooth', f0: 180, f1: 35, dur: 0.4, vol: 0.28 }); tone(o, { type: 'square', f0: 900, f1: 1800, dur: 0.1, vol: 0.08, delay: 0.05 }); },
    bossdie: (o) => {
      for (let i = 0; i < 4; i++) noise(o, { dur: 0.6, vol: 0.5, f0: 1500, f1: 60, delay: i * 0.18 });
      tone(o, { type: 'sawtooth', f0: 160, f1: 25, dur: 1.6, vol: 0.4 });
    },
    boom: (o) => { noise(o, { dur: 0.55, vol: 0.6, f0: 1400, f1: 50 }); tone(o, { type: 'sine', f0: 110, f1: 30, dur: 0.45, vol: 0.5 }); },
    bell: (o) => { for (const [f, v] of [[660, 0.16], [1320, 0.07], [1980, 0.04]]) tone(o, { type: 'sine', f0: f, dur: 2.2, vol: v, a: 0.005 }); tone(o, { type: 'triangle', f0: 330, dur: 1.6, vol: 0.08 }); },
    raise: (o) => { tone(o, { type: 'sawtooth', f0: 70, f1: 140, dur: 0.6, vol: 0.12, lp: 600 }); noise(o, { dur: 0.5, vol: 0.18, type: 'bandpass', f0: 400, f1: 1600, q: 2 }); tone(o, { type: 'sine', f0: 220, f1: 330, dur: 0.7, vol: 0.06, a: 0.2, delay: 0.1 }); },
    geyser: (o) => { noise(o, { dur: 0.9, vol: 0.35, type: 'lowpass', f0: 600, f1: 2400 }); tone(o, { type: 'sawtooth', f0: 60, f1: 120, dur: 0.6, vol: 0.12, lp: 500 }); },
    bubble: (o) => { for (let i = 0; i < 5; i++) tone(o, { type: 'sine', f0: R(180, 320), f1: R(400, 700), dur: 0.06, vol: 0.06, delay: i * 0.12 + R(0, 0.05) }); },
    creak: (o) => { tone(o, { type: 'sawtooth', f0: 220, f1: 160, dur: 0.4, vol: 0.06, lp: 900 }); noise(o, { dur: 0.3, vol: 0.08, type: 'bandpass', f0: 1800, f1: 900, q: 4 }); },
    swish: (o) => { noise(o, { dur: 0.35, vol: 0.18, type: 'bandpass', f0: 500, f1: 2500, q: 2 }); },
    splash: (o) => { noise(o, { dur: 0.35, vol: 0.2, type: 'lowpass', f0: 2500, f1: 400 }); tone(o, { type: 'sine', f0: 600, f1: 200, dur: 0.12, vol: 0.06 }); },
    crumble: (o) => { noise(o, { dur: 0.45, vol: 0.2, f0: 900, f1: 120 }); },
    tick: (o) => { tone(o, { type: 'square', f0: 1500, f1: 1400, dur: 0.03, vol: 0.05 }); noise(o, { dur: 0.03, vol: 0.06, type: 'highpass', f0: 4000 }); },
    crush: (o) => { noise(o, { dur: 0.3, vol: 0.4, f0: 1400, f1: 80 }); tone(o, { type: 'square', f0: 90, f1: 40, dur: 0.2, vol: 0.2 }); tone(o, { type: 'triangle', f0: 1200, f1: 900, dur: 0.08, vol: 0.05, delay: 0.02 }); },
    grab: (o) => { noise(o, { dur: 0.35, vol: 0.22, type: 'lowpass', f0: 1800, f1: 300 }); tone(o, { type: 'sawtooth', f0: 120, f1: 70, dur: 0.3, vol: 0.08, lp: 600 }); },
    hush: (o) => { tone(o, { type: 'sine', f0: 880, f1: 220, dur: 0.4, vol: 0.08 }); noise(o, { dur: 0.4, vol: 0.12, type: 'bandpass', f0: 3000, f1: 1200, q: 3 }); },
    volley: (o) => { [0, 0.18, 0.36].forEach((d) => noise(o, { dur: 0.1, vol: 0.14, type: 'bandpass', f0: 2600, f1: 1200, q: 2, delay: d })); },
    glint: (o) => { tone(o, { type: 'sine', f0: 2600, f1: 3400, dur: 0.12, vol: 0.05 }); },
    rock: (o) => { noise(o, { dur: 0.3, vol: 0.3, f0: 700, f1: 90 }); tone(o, { type: 'triangle', f0: 120, f1: 50, dur: 0.15, vol: 0.15 }); },
    gust: (o) => { noise(o, { dur: 2.2, vol: 0.16, a: 0.5, type: 'bandpass', f0: 500, f1: 1400, q: 1.2 }); },
    lift: (o) => { [330, 440, 554, 659].forEach((f, i) => tone(o, { type: 'sine', f0: f, f1: f * 1.5, dur: 0.6, vol: 0.05, delay: i * 0.08 })); },
    rumble: (o) => { noise(o, { dur: 2.6, vol: 0.28, a: 0.6, type: 'lowpass', f0: 140, f1: 90 }); tone(o, { type: 'sine', f0: 38, f1: 32, dur: 2.6, vol: 0.18, a: 0.6 }); },
    quake: (o) => { noise(o, { dur: 1.2, vol: 0.5, type: 'lowpass', f0: 500, f1: 60 }); tone(o, { type: 'square', f0: 55, f1: 30, dur: 0.8, vol: 0.2, lp: 300 }); },
    punch: (o) => { noise(o, { dur: 0.08, vol: 0.3, type: 'lowpass', f0: 1400, f1: 300 }); tone(o, { type: 'sine', f0: 160, f1: 60, dur: 0.1, vol: 0.3 }); },
    // iron bars: a ratcheting grind going up, a ringing clang coming down
    dome: (o) => { tone(o, { type: 'sine', f0: 220, f1: 440, dur: 0.9, vol: 0.18, a: 0.05 }); tone(o, { type: 'triangle', f0: 660, f1: 880, dur: 1.4, vol: 0.07, a: 0.2, delay: 0.15 }); noise(o, { dur: 0.6, vol: 0.08, type: 'bandpass', f0: 2500, f1: 5000, q: 3 }); },
    synergy: (o) => { [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone(o, { type: 'square', f0: f, dur: 0.18, vol: 0.06, lp: 3000, delay: i * 0.06 })); tone(o, { type: 'triangle', f0: 2093, dur: 0.6, vol: 0.08, delay: 0.36 }); },
    orb: (o) => { tone(o, { type: 'sine', f0: 700, f1: 1400, dur: 0.18, vol: 0.08 }); },
    warn: (o) => { tone(o, { type: 'square', f0: 660, f1: 640, dur: 0.06, vol: 0.035, lp: 2000 }); tone(o, { type: 'square', f0: 880, dur: 0.05, vol: 0.03, lp: 2000, delay: 0.07 }); },
    axe: (o) => { noise(o, { dur: 0.16, vol: 0.16, type: 'bandpass', f0: 700, f1: 1800, q: 1.5 }); tone(o, { type: 'triangle', f0: 220, f1: 330, dur: 0.1, vol: 0.06 }); },
    timber: (o) => { noise(o, { dur: 0.35, vol: 0.4, type: 'lowpass', f0: 1400, f1: 120 }); tone(o, { type: 'square', f0: 120, f1: 40, dur: 0.3, vol: 0.18, lp: 700 }); tone(o, { type: 'triangle', f0: 900, f1: 500, dur: 0.08, vol: 0.12 }); },
    bow: (o) => { tone(o, { type: 'triangle', f0: R(300, 340), f1: 120, dur: 0.12, vol: 0.16 }); noise(o, { dur: 0.12, vol: 0.14, type: 'bandpass', f0: 3000, f1: 1200, q: 2 }); },
    focus: (o) => { for (const [f, d] of [[880, 0], [1175, 0.06], [1760, 0.12]]) tone(o, { type: 'sine', f0: f, dur: 0.35, vol: 0.09, delay: d }); },
    rain: (o) => { for (let i = 0; i < 6; i++) noise(o, { dur: 0.25, vol: 0.12, type: 'bandpass', f0: 2600, f1: 900, q: 2, delay: i * 0.06 }); tone(o, { type: 'triangle', f0: 260, f1: 110, dur: 0.15, vol: 0.12 }); },
    thunk: (o) => { noise(o, { dur: 0.06, vol: 0.18, type: 'lowpass', f0: 900, f1: 200 }); tone(o, { type: 'sine', f0: 180, f1: 90, dur: 0.07, vol: 0.12 }); },
    grind: (o) => { tone(o, { type: 'sawtooth', f0: 45, f1: 60, dur: 1.1, vol: 0.14, lp: 400 }); for (let i = 0; i < 8; i++) noise(o, { dur: 0.04, vol: 0.12, type: 'bandpass', f0: 1800, q: 4, delay: i * 0.12 }); },
    clang: (o) => { noise(o, { dur: 0.5, vol: 0.6, f0: 900, f1: 40 }); tone(o, { type: 'sine', f0: 70, f1: 22, dur: 0.6, vol: 0.7 });
      for (const [f, v] of [[523, 0.12], [1109, 0.08], [1661, 0.05]]) tone(o, { type: 'square', f0: f, f1: f * 0.98, dur: 1.2, vol: v, lp: 3000, delay: 0.02 }); },
    // the Hell Knight: a deep, slow three-beat laugh, and the roar of hellfire when he steps through it
    klaugh: (o) => { [0, 0.24, 0.48].forEach((d, i) => { tone(o, { type: 'sawtooth', f0: 150 - i * 12, f1: 95 - i * 10, dur: 0.2, vol: 0.32, delay: d, lp: 700 }); tone(o, { type: 'square', f0: 75 - i * 6, f1: 50, dur: 0.2, vol: 0.18, delay: d, lp: 400 }); }); },
    kport: (o) => { noise(o, { dur: 0.7, vol: 0.4, a: 0.05, type: 'bandpass', f0: 300, f1: 1800, q: 1.2 }); tone(o, { type: 'sine', f0: 60, f1: 30, dur: 0.6, vol: 0.5 }); },
    kpillar: (o) => { noise(o, { dur: 0.6, vol: 0.5, f0: 2400, f1: 200 }); tone(o, { type: 'sawtooth', f0: 90, f1: 40, dur: 0.5, vol: 0.35, lp: 600 }); },
    slam: (o) => { noise(o, { dur: 0.4, vol: 0.55, f0: 700, f1: 40 }); tone(o, { type: 'sine', f0: 80, f1: 25, dur: 0.45, vol: 0.6 }); },
    zap: (o) => { tone(o, { type: 'sawtooth', f0: R(1200, 1600), f1: 300, dur: 0.1, vol: 0.12 }); noise(o, { dur: 0.08, vol: 0.18, type: 'highpass', f0: 4000 }); },
    // movement / abilities
    jump: (o) => { tone(o, { type: 'square', f0: 220, f1: 440, dur: 0.08, vol: 0.08 }); },
    dash: (o) => { noise(o, { dur: 0.22, vol: 0.3, type: 'bandpass', f0: 800, f1: 3000, q: 1 }); },
    blink: (o) => { tone(o, { type: 'sine', f0: 400, f1: 1600, dur: 0.15, vol: 0.2 }); tone(o, { type: 'triangle', f0: 1600, f1: 500, dur: 0.15, vol: 0.12, delay: 0.1 }); },
    hop: (o) => { tone(o, { type: 'square', f0: 120, f1: 300, dur: 0.12, vol: 0.15 }); },
    heal: (o) => { [523, 659, 784].forEach((f, i) => tone(o, { type: 'triangle', f0: f, dur: 0.18, vol: 0.15, delay: i * 0.06 })); },
    teleport: (o) => { tone(o, { type: 'sine', f0: 200, f1: 1200, dur: 0.3, vol: 0.18 }); noise(o, { dur: 0.3, vol: 0.15, type: 'bandpass', f0: 500, f1: 4000, q: 3 }); },
    // loot
    chest: (o) => { noise(o, { dur: 0.12, vol: 0.25, f0: 900 }); [392, 523, 659, 784, 1046].forEach((f, i) => tone(o, { type: 'square', f0: f, dur: 0.1, vol: 0.09, delay: 0.08 + i * 0.05 })); },
    crate: (o) => { noise(o, { dur: 0.09, vol: 0.22, type: 'bandpass', f0: 900, f1: 400, q: 2 }); tone(o, { type: 'square', f0: 160, f1: 90, dur: 0.07, vol: 0.06 }); },
    blip: (o) => { tone(o, { type: 'square', f0: 880, f1: 1320, dur: 0.06, vol: 0.07 }); tone(o, { type: 'square', f0: 1320, dur: 0.05, vol: 0.05, delay: 0.06 }); },
    combo: (o) => { [523, 659, 784, 1046].forEach((f, i) => tone(o, { type: 'square', f0: f, dur: 0.08, vol: 0.08, delay: i * 0.045 })); },
    whoosh: (o) => { noise(o, { dur: 0.6, vol: 0.18, a: 0.25, type: 'bandpass', f0: 300, f1: 2400, q: 1.5 }); },
    shatter: (o) => { noise(o, { dur: 0.35, vol: 0.25, type: 'highpass', f0: 3000, f1: 1500, q: 1 }); [1760, 2349, 2093].forEach((f, i) => tone(o, { type: 'triangle', f0: f, f1: f * 0.9, dur: 0.12, vol: 0.05, delay: 0.02 + i * 0.04 })); },
    crack: (o) => { noise(o, { dur: 0.5, vol: 0.4, type: 'lowpass', f0: 2000, f1: 200, q: 1 }); tone(o, { type: 'sawtooth', f0: 70, f1: 35, dur: 0.8, vol: 0.18, lp: 400 }); },
    item: (o) => { [659, 784, 988, 1318].forEach((f, i) => tone(o, { type: 'triangle', f0: f, dur: 0.22, vol: 0.18, delay: i * 0.07 })); },
    gold: (o) => { tone(o, { type: 'square', f0: 1318, dur: 0.05, vol: 0.07 }); tone(o, { type: 'square', f0: 1760, dur: 0.09, vol: 0.07, delay: 0.05 }); },
    nogold: (o) => { tone(o, { type: 'square', f0: 180, dur: 0.1, vol: 0.15 }); tone(o, { type: 'square', f0: 140, dur: 0.15, vol: 0.15, delay: 0.1 }); },
    equip: (o) => { tone(o, { type: 'square', f0: 600, f1: 1200, dur: 0.1, vol: 0.12 }); },
    // story beats
    boss: (o) => {
      tone(o, { type: 'sawtooth', f0: 55, dur: 1.6, vol: 0.35, a: 0.2 });
      tone(o, { type: 'sawtooth', f0: 58, dur: 1.6, vol: 0.3, a: 0.2 });
      noise(o, { dur: 1.4, vol: 0.2, f0: 200, f1: 1200, a: 0.3 });
      [0, 0.45, 0.9].forEach((d) => tone(o, { type: 'square', f0: 110, f1: 100, dur: 0.3, vol: 0.2, delay: d }));
    },
    // item flavour
    coin: (o) => { const f = R(1900, 2300); tone(o, { type: 'square', f0: f, dur: 0.04, vol: 0.035 }); tone(o, { type: 'square', f0: f * 1.5, dur: 0.06, vol: 0.03, delay: 0.035 }); },
    ribbit: (o) => { for (let i = 0; i < 2; i++) tone(o, { type: 'square', f0: R(180, 220), f1: 420, dur: 0.07, vol: 0.09, lp: 1400, delay: i * 0.09 }); },
    echo: (o) => { tone(o, { type: 'triangle', f0: 1400, f1: 700, dur: 0.12, vol: 0.06 }); tone(o, { type: 'triangle', f0: 1400, f1: 700, dur: 0.12, vol: 0.03, delay: 0.08 }); },
    // the Hellgate
    gateready: (o) => { // chains rattle, a low growl, a rising minor chord
      for (let i = 0; i < 6; i++) tone(o, { type: 'square', f0: R(1500, 2400), dur: 0.05, vol: 0.05, delay: i * 0.07 });
      tone(o, { type: 'sawtooth', f0: 45, f1: 60, dur: 1.6, vol: 0.25, a: 0.3, lp: 400 });
      [220, 262, 330].forEach((f, i) => tone(o, { type: 'triangle', f0: f, dur: 1.2, vol: 0.09, a: 0.2, delay: 0.4 + i * 0.18 }));
    },
    gatewake: (o) => {
      // sub-bass drop + thunder
      tone(o, { type: 'sine', f0: 120, f1: 28, dur: 2.2, vol: 0.7 });
      noise(o, { dur: 2.4, vol: 0.55, f0: 2400, f1: 60, a: 0.01 });
      // gong: inharmonic partials, long decay
      [92, 151, 233, 317, 446].forEach((f, i) => tone(o, { type: 'sine', f0: f, f1: f * 0.98, dur: 3.5 - i * 0.4, vol: 0.18 - i * 0.025, a: 0.005, delay: 0.05 }));
      // dark choir: stacked detuned saws on a minor chord, slow swell
      [[110, 0], [131, 0], [165, 0], [220, 0], [110, 9], [165, -8]].forEach(([f, dt]) => tone(o, { type: 'sawtooth', f0: f, dur: 3.6, vol: 0.06, a: 0.9, delay: 0.3, lp: 1400, detune: dt }));
      // war drums: three hits
      [0.0, 0.5, 0.85, 1.2].forEach((d) => { tone(o, { type: 'sine', f0: 110, f1: 38, dur: 0.5, vol: 0.55, delay: d }); noise(o, { dur: 0.2, vol: 0.25, f0: 500, f1: 100, delay: d }); });
    },
    horn: (o) => { // a war horn from below
      tone(o, { type: 'sawtooth', f0: 98, f1: 104, dur: 1.4, vol: 0.18, a: 0.15, lp: 900, slide: 'lin' });
      tone(o, { type: 'sawtooth', f0: 147, f1: 156, dur: 1.4, vol: 0.12, a: 0.2, lp: 1100, slide: 'lin', detune: 6 });
      tone(o, { type: 'sine', f0: 49, dur: 1.4, vol: 0.25, a: 0.2 });
    },
    summon: (o) => { noise(o, { dur: 0.35, vol: 0.18, type: 'bandpass', f0: 200, f1: 1200, q: 2 }); tone(o, { type: 'sawtooth', f0: 70, f1: 140, dur: 0.3, vol: 0.08, lp: 700 }); },
    tick: (o) => { tone(o, { type: 'square', f0: 1046, dur: 0.06, vol: 0.12 }); tone(o, { type: 'sine', f0: 80, f1: 50, dur: 0.15, vol: 0.3 }); },
    gatedone: (o) => {
      [92, 151, 233].forEach((f, i) => tone(o, { type: 'sine', f0: f, dur: 2.5, vol: 0.14 - i * 0.03 }));
      [262, 330, 392, 523, 659, 784].forEach((f, i) => tone(o, { type: 'triangle', f0: f, dur: 1.4 - i * 0.1, vol: 0.12, delay: 0.15 + i * 0.1 }));
      [523, 659, 784].forEach((f) => tone(o, { type: 'sawtooth', f0: f, dur: 1.8, vol: 0.03, a: 0.3, delay: 0.8, lp: 2400 }));
    },
    exit: (o) => { [262, 330, 392, 523, 392, 523, 659].forEach((f, i) => tone(o, { type: 'triangle', f0: f, dur: 0.25, vol: 0.18, delay: i * 0.09 })); },
    stage: (o) => { tone(o, { type: 'sine', f0: 60, f1: 40, dur: 1.2, vol: 0.4 }); noise(o, { dur: 1.2, vol: 0.18, f0: 300, f1: 2000, a: 0.4 }); [196, 233, 294].forEach((f, i) => tone(o, { type: 'sawtooth', f0: f, dur: 0.6, vol: 0.06, delay: 0.3 + i * 0.15 })); },
    down: (o) => { [392, 349, 311, 262].forEach((f, i) => tone(o, { type: 'square', f0: f, dur: 0.22, vol: 0.12, delay: i * 0.14 })); },
    mydeath: (o) => { tone(o, { type: 'sawtooth', f0: 400, f1: 40, dur: 1.2, vol: 0.35 }); noise(o, { dur: 0.8, vol: 0.3, f0: 2000, f1: 100 }); },
    ult: (o) => { // the ultimate: a rising roar and a power chord
      noise(o, { dur: 0.9, vol: 0.45, type: 'bandpass', f0: 200, f1: 3000, q: 0.8 });
      tone(o, { type: 'sawtooth', f0: 55, f1: 220, dur: 0.7, vol: 0.22, lp: 1200 });
      [220, 277, 330, 440].forEach((f) => tone(o, { type: 'square', f0: f, dur: 0.9, vol: 0.05, lp: 2400, delay: 0.45, a: 0.02 }));
    },
    ultready: (o) => { [392, 523, 659, 784].forEach((f, i) => tone(o, { type: 'triangle', f0: f, dur: 0.16, vol: 0.09, delay: i * 0.05 })); },
    ping: (o) => { tone(o, { type: 'sine', f0: 1320, dur: 0.12, vol: 0.14 }); tone(o, { type: 'sine', f0: 1760, dur: 0.2, vol: 0.1, delay: 0.08 }); },
    shrine: (o) => { for (const [f, v] of [[196, 0.12], [294, 0.08], [392, 0.05]]) tone(o, { type: 'sine', f0: f, dur: 1.4, vol: v, a: 0.01 }); noise(o, { dur: 0.6, vol: 0.12, type: 'highpass', f0: 4000, a: 0.05 }); },
    shrinebad: (o) => { tone(o, { type: 'sawtooth', f0: 180, f1: 60, dur: 0.5, vol: 0.14, lp: 900 }); },
    descent: (o) => { // the pit grows crueler: a sub drone with a tolling bell on top
      tone(o, { type: 'sawtooth', f0: 41, f1: 36, dur: 3, vol: 0.25, lp: 300, a: 0.3 });
      for (const [f, v] of [[220, 0.12], [233, 0.08], [440, 0.05]]) tone(o, { type: 'sine', f0: f, dur: 2.6, vol: v, a: 0.005, delay: 0.4 });
    },
    peck: (o) => { tone(o, { type: 'square', f0: R(1800, 2200), f1: 900, dur: 0.04, vol: 0.06 }); },
    reviving: (o) => { tone(o, { type: 'sine', f0: R(600, 640), dur: 0.08, vol: 0.06 }); },
    ach: (o) => { [523, 659, 784, 1046].forEach((f, i) => tone(o, { type: 'square', f0: f, dur: 0.22, vol: 0.07, lp: 2600, delay: i * 0.09 })); tone(o, { type: 'triangle', f0: 1568, dur: 0.8, vol: 0.09, delay: 0.36 }); },
    revive: (o) => { [262, 392, 523, 784].forEach((f, i) => tone(o, { type: 'triangle', f0: f, dur: 0.2, vol: 0.15, delay: i * 0.07 })); },
    over: (o) => { [262, 247, 233, 220, 196].forEach((f, i) => tone(o, { type: 'sawtooth', f0: f, dur: 0.5, vol: 0.12, delay: i * 0.3 })); tone(o, { type: 'sine', f0: 65, dur: 2.2, vol: 0.3, a: 0.3, delay: 0.2 }); },
    ui: (o) => { tone(o, { type: 'square', f0: 880, dur: 0.04, vol: 0.08 }); },
    pad: (o) => { tone(o, { type: 'square', f0: 523, dur: 0.07, vol: 0.12 }); tone(o, { type: 'square', f0: 784, dur: 0.1, vol: 0.12, delay: 0.07 }); },
  };
  // minimum gap between repeats of the same sound (seconds)
  const GAP = { klaugh: 1.2, kport: 0.3, kpillar: 0.08, geyser: 0.3, bubble: 0.8, creak: 0.2, swish: 0.25, splash: 0.25, orb: 0.06, warn: 0.12, thunk: 0.05, focus: 0.15, grind: 0.5, clang: 0.3, crate: 0.04, blip: 0.1, combo: 0.2, whoosh: 0.5, shatter: 0.08, crack: 1, coin: 0.035, ribbit: 0.12, echo: 0.06, summon: 0.09, horn: 1, gatewake: 2, smg: 0.05, flamer: 0.08, hit: 0.035, crit: 0.05, gold: 0.05, kill0: 0.04, kill1: 0.05, rifle: 0.05, zap: 0.06, boom: 0.06, hurt: 0.08, punch: 0.07, bell: 0.6, raise: 0.12, crumble: 0.1, tick: 0.08, crush: 0.12, grab: 0.2, hush: 0.3, volley: 0.3, glint: 0.3, rock: 0.15, gust: 3, lift: 2, rumble: 3, quake: 1 };

  function play(name, x, y, gainMul = 1) {
    if (!ac || muted || ac.state !== 'running') return;
    const fn = BANK[name]; if (!fn) return;
    const now = ac.currentTime;
    if (now - (last[name] || 0) < (GAP[name] ?? 0.02)) return;
    let g = gainMul, pan = 0;
    if (x !== undefined) {
      const dx = x - listener.x, dy = y - listener.y, d = Math.hypot(dx, dy);
      if (d > 520) return;
      g *= d < 120 ? 1 : Math.max(0, 1 - (d - 120) / 400);
      pan = Math.max(-0.8, Math.min(0.8, dx / 300));
      if (g < 0.03) return;
    }
    last[name] = now;
    const out = ac.createGain(); out.gain.value = g;
    if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; out.connect(p); p.connect(master); }
    else out.connect(master);
    fn(out);
    setTimeout(() => out.disconnect(), 3000);
  }

  // ================= background music =================
  // A small procedural composer: dark minor-key adventure loop (pad, arpeggio, bass, drums, lead).
  // mode: 'menu' (pad + soft arp), 'stage' (full band, lead every other phrase), 'boss' (driving, darker chords).
  const mus = { mode: 'menu', step: 0, next: 0, timer: null, root: 50, seed: 1, melody: null, fade: 1 };
  const BPM = 112, STEP = 60 / BPM / 4;
  const PROG = { normal: [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]], boss: [[0, 3, 7], [1, 5, 8], [0, 3, 7], [-2, 2, 6]] };
  const SCALE = [0, 2, 3, 5, 7, 8, 10];
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function makeMelody(seed) {
    const r = rng(seed), mel = [];
    for (let bar = 0; bar < 4; bar++) {
      const ch = PROG.normal[bar];
      for (let s = 0; s < 16; s += 2) {
        if (s === 0 || r() < 0.55) {
          const useChord = s % 4 === 0 || r() < 0.5;
          const n = useChord ? ch[Math.floor(r() * 3)] : SCALE[Math.floor(r() * SCALE.length)];
          const len = r() < 0.3 ? 4 : 2;
          mel.push({ at: bar * 16 + s, n, len });
          if (len === 4) s += 2;
        }
      }
    }
    return mel;
  }
  function sched() {
    if (!ac || ac.state !== 'running') return;
    if (mus.next < ac.currentTime - 0.2) mus.next = ac.currentTime + 0.05; // tab was asleep: resync
    while (mus.next < ac.currentTime + 0.15) { playStep(mus.step, mus.next - ac.currentTime); mus.step++; mus.next += STEP; }
  }
  function playStep(step, dly) {
    const o = musicBus, m = mus.mode, horde = m === 'horde', boss = m === 'boss' || horde, menu = m === 'menu';
    // horde: everything from boss mode, plus four-on-the-floor war drums, low toms and a choir pad
    if (horde) {
      const s = step % 16;
      if (s % 4 === 0) tone(o, { type: 'sine', f0: 120, f1: 36, dur: 0.3, vol: 0.34, delay: dly });
      if (s === 6 || s === 7 || s === 14) tone(o, { type: 'sine', f0: 95, f1: 55, dur: 0.18, vol: 0.2, delay: dly });
      if (s === 0) { const ch = PROG.boss[Math.floor(step / 16) % 4]; for (const n of ch) tone(o, { type: 'sine', f0: mtof(mus.root + 24 + n), dur: STEP * 16, vol: 0.025, a: 0.6, delay: dly }); }
    }
    const s = step % 16, bar = Math.floor(step / 16) % 4, phrase = Math.floor(step / 64);
    const ch = (boss ? PROG.boss : PROG.normal)[bar], R0 = mus.root;
    // pad: sustained chord each bar
    if (s === 0) for (const n of ch) {
      tone(o, { type: 'sawtooth', f0: mtof(R0 + 12 + n), dur: STEP * 16 + 0.3, vol: boss ? 0.03 : 0.026, a: 0.5, delay: dly, lp: boss ? 1400 : 900, detune: -6 });
      tone(o, { type: 'sawtooth', f0: mtof(R0 + 12 + n), dur: STEP * 16 + 0.3, vol: boss ? 0.03 : 0.026, a: 0.5, delay: dly, lp: boss ? 1400 : 900, detune: 7 });
    }
    // arpeggio
    const ARP = [0, 1, 2, 1, 0, 1, 2, 3];
    if (!menu || s % 2 === 0) {
      const idx = ARP[s % 8], n = idx === 3 ? ch[0] + 12 : ch[idx];
      tone(o, { type: 'triangle', f0: mtof(R0 + 24 + n + (s >= 8 && !menu ? 12 : 0)), dur: STEP * 1.6, vol: menu ? 0.03 : 0.04, delay: dly, lp: 3000 });
    }
    if (menu) return;
    // bass
    if (s % 2 === 0) {
      const n = s % 4 === 0 ? ch[0] - 12 : (boss && s % 8 === 6 ? ch[0] - 11 : ch[0]);
      tone(o, { type: 'sawtooth', f0: mtof(R0 + n), dur: STEP * 1.8, vol: boss ? 0.11 : 0.085, delay: dly, lp: boss ? 700 : 500 });
    }
    // each biome has its own texture on top
    if (!boss) switch (mus.flav || 0) {
      case 0: if (s === 6 || (s === 14 && bar % 2)) tone(o, { type: 'square', f0: 1760, f1: 1700, dur: 0.12, vol: 0.02, delay: dly, lp: 5000 }); break; // anvil
      case 1: if (s === 0 && bar === 0) for (const f of [1, 2, 3]) tone(o, { type: 'sine', f0: mtof(R0 + 36) * f, dur: 2.5, vol: 0.02 / f, delay: dly }); break; // tolling bell
      case 2: if (Math.random() < 0.06) tone(o, { type: 'sine', f0: R(900, 1600), f1: R(1800, 2600), dur: 0.05, vol: 0.025, delay: dly }); break; // drips
      case 3: if (s % 2 === 0) noise(o, { dur: 0.02, vol: s % 4 ? 0.03 : 0.05, type: 'bandpass', f0: s % 4 ? 3200 : 2200, q: 6, delay: dly }); break; // tick-tock
      case 4: if (s === 0) tone(o, { type: 'sawtooth', f0: mtof(R0 - 12), dur: STEP * 16, vol: 0.03, a: 1, delay: dly, lp: 300, detune: 12 }); break; // drone
      case 5: if (s % 4 === 3 && Math.random() < 0.5) tone(o, { type: 'sine', f0: mtof(R0 + 48 + ch[Math.floor(Math.random() * 3)]), dur: 0.6, vol: 0.018, delay: dly }); break; // ice chimes
    }
    // drums
    const kick = s === 0 || s === 8 || (boss && (s === 10 || s === 14)) || (!boss && s === 11 && bar === 3);
    if (kick) tone(o, { type: 'sine', f0: 140, f1: 40, dur: 0.22, vol: 0.32, delay: dly });
    if (s === 4 || s === 12) noise(o, { dur: 0.16, vol: boss ? 0.16 : 0.12, type: 'bandpass', f0: 1800, q: 0.8, delay: dly });
    if (boss ? true : s % 2 === 0) noise(o, { dur: 0.035, vol: s % 4 === 2 ? 0.05 : 0.03, type: 'highpass', f0: 7000, delay: dly });
    if (bar === 3 && s >= 12 && phrase % 2 === 1) noise(o, { dur: 0.08, vol: 0.06, type: 'bandpass', f0: 900 + s * 120, q: 1.5, delay: dly }); // fill
    // lead melody: every other phrase in stage, always in boss (an octave up, brighter)
    if (boss || phrase % 2 === 1) {
      const at = step % 64;
      for (const nt of mus.melody) if (nt.at === at) {
        const lw = boss ? 'square' : ['square', 'sine', 'triangle', 'square', 'sawtooth', 'triangle'][mus.flav || 0];
        tone(o, { type: lw, f0: mtof(R0 + 24 + nt.n + (boss ? 12 : 0)), dur: STEP * nt.len * 0.95, vol: lw === 'sine' || lw === 'triangle' ? 0.05 : 0.035, a: 0.01, delay: dly, lp: boss ? 2600 : lw === 'sawtooth' ? 1100 : 1800 });
      }
    }
  }
  function startMusic() {
    if (!ac || mus.timer) return;
    if (!mus.melody) mus.melody = makeMelody(mus.seed);
    mus.next = ac.currentTime + 0.1; mus.step = 0;
    mus.timer = setInterval(sched, 25);
  }
  // Jukebox (the Soundtrack page): pins one track and plays it even if music is switched off.
  let juke = null;
  function jukebox(t) {
    if (!ac) init();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume();
    juke = t || null;
    if (juke) { musicStage(juke.stage || 1); mus.mode = juke.mode; mus.step = 0; mus.next = ac.currentTime + 0.12; }
    else { mus.mode = 'menu'; musicStage(1); }
    musicBus.gain.setTargetAtTime(juke || musicOn ? MUSIC_VOL : 0, ac.currentTime, 0.05);
  }
  function setMusicMode(mode) {
    if (juke || mode === mus.mode) return;
    mus.mode = mode;
    // jump to the next bar line so changes land on the beat
    mus.step = Math.ceil(mus.step / 16) * 16;
  }
  function setMusicStage(stage) { if (!juke) musicStage(stage); }
  function musicStage(stage) {
    const roots = [50, 52, 48, 53, 47, 51];
    mus.root = roots[(stage - 1) % roots.length];
    mus.flav = (stage - 1) % 6;
    mus.seed = 7919 * stage + 13;
    mus.melody = makeMelody(mus.seed);
    mus.step = 0;
  }

  function apply() { if (master) master.gain.setTargetAtTime(muted ? 0 : vol, ac.currentTime, 0.02); localStorage.setItem('pe_vol', vol); localStorage.setItem('pe_mute', muted ? '1' : '0'); }
  return {
    init, play, setMusicMode, setMusicStage, jukebox,
    get jukeTrack() { return juke; }, get musicStep() { return mus.step; },
    toggleMusic() { musicOn = !musicOn; localStorage.setItem('pe_music', musicOn ? '1' : '0'); if (musicBus) musicBus.gain.setTargetAtTime(musicOn ? MUSIC_VOL : 0, ac.currentTime, 0.1); return musicOn; },
    get musicOn() { return musicOn; },
    setListener(x, y) { listener.x = x; listener.y = y; },
    toggleMute() { muted = !muted; apply(); return muted; },
    setVolume(v) { vol = Math.max(0, Math.min(1, v)); muted = false; apply(); return vol; },
    get volume() { return vol; }, get muted() { return muted; },
  };
})();
