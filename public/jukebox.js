// ===== Soundtrack page: a jukebox for every music track (the music is composed live by audio.js) =====
const JUKE_LOOP = 128; // steps until a stage track's melody pattern comes round again (2 phrases)
const JUKE_TRACKS = (() => {
  const names = ['Embers Below', 'Ink and Marrow', 'Drowned Bells', 'Gears of Grief', 'Velvet Teeth', 'Frost in the Throat'];
  const T = [{ id: 'menu', title: 'Sinners at the Gate', sub: 'Title screen and menus', mode: 'menu', stage: 1, icon: '🚪' }];
  for (let i = 1; i <= 6; i++) {
    const th = S.THEMES[(i - 1) % S.THEMES.length];
    T.push({ id: 's' + i, title: names[i - 1], sub: `Stage ${i}: ${th.name}`, mode: 'stage', stage: i, icon: '🎵', col: th.glow });
  }
  T.push({ id: 'boss', title: 'Something Big Wakes', sub: 'Boss fight: drives harder, with darker chords', mode: 'boss', stage: 1, icon: '👹', col: '#ff5a3a' });
  T.push({ id: 'horde', title: 'The Hellgate Opens', sub: 'Hellgate horde: war drums and a choir', mode: 'horde', stage: 1, icon: '🔥', col: '#ff3050' });
  return T;
})();

function jukeRender() {
  const box = $('juke');
  if (!box.dataset.built) {
    box.dataset.built = '1';
    box.innerHTML = JUKE_TRACKS.map((t, i) => `<button class="jt" data-nav data-id="${t.id}"${t.col ? ` style="--jc:${t.col}"` : ''}>
      <span class="jn">${String(i + 1).padStart(2, '0')}</span><span class="ji">${t.icon}</span>
      <span class="jtx"><b>${t.title}</b><small>${t.sub}</small></span>
      <span class="jeq"><i></i><i></i><i></i><i></i></span><span class="jp">&#9654;</span>
      <span class="jbar"><span></span></span></button>`).join('') +
      `<div class="jfoot"><button id="jukeStop" class="tog" data-nav>&#9632; Stop</button><span class="desc">Plays even if music is switched off in Settings. Leaving this page stops it.</span></div>`;
    for (const b of box.querySelectorAll('.jt')) b.onclick = () => {
      const t = JUKE_TRACKS.find((x) => x.id === b.dataset.id);
      SFX.jukebox(SFX.jukeTrack && SFX.jukeTrack.id === t.id ? null : t);
      jukeRender();
    };
    $('jukeStop').onclick = () => { SFX.jukebox(null); jukeRender(); };
  }
  const cur = SFX.jukeTrack;
  for (const b of box.querySelectorAll('.jt')) {
    const on = !!cur && cur.id === b.dataset.id;
    b.classList.toggle('on', on);
    b.querySelector('.jp').innerHTML = on ? '&#10074;&#10074;' : '&#9654;';
  }
  if (cur && !jukeRender.raf) jukeRender.raf = requestAnimationFrame(jukeTick);
}
function jukeTick() {
  jukeRender.raf = 0;
  const cur = SFX.jukeTrack;
  if (!cur) { for (const s of document.querySelectorAll('#juke .jbar span')) s.style.width = '0'; return; }
  const el = document.querySelector(`#juke .jt[data-id="${cur.id}"] .jbar span`);
  if (el) el.style.width = ((SFX.musicStep % JUKE_LOOP) / JUKE_LOOP * 100).toFixed(1) + '%';
  for (const s of document.querySelectorAll(`#juke .jt:not(.on) .jbar span`)) s.style.width = '0';
  jukeRender.raf = requestAnimationFrame(jukeTick);
}
