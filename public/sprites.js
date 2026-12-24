// Procedural pixel-art sprites from text templates. '.' = transparent.
// Each sprite frame is pre-rendered once into small canvases (right/left/white-flash variants).
window.SPR = (() => {
  const cache = {};
  function build(rows, pal) {
    const h = rows.length, w = Math.max(...rows.map((r) => r.length));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    for (let y = 0; y < h; y++) for (let i = 0; i < rows[y].length; i++) {
      const ch = rows[y][i];
      if (ch !== '.' && pal[ch]) { x.fillStyle = pal[ch]; x.fillRect(i, y, 1, 1); }
    }
    return c;
  }
  function flip(c) {
    const f = document.createElement('canvas'); f.width = c.width; f.height = c.height;
    const x = f.getContext('2d'); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(c, 0, 0); return f;
  }
  function white(c) {
    const f = document.createElement('canvas'); f.width = c.width; f.height = c.height;
    const x = f.getContext('2d'); x.drawImage(c, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); return f;
  }
  function make(name, frames, pal) {
    cache[name] = frames.map((rows) => {
      const r = build(rows, pal), w = white(r);
      return { r, l: flip(r), w, wl: flip(w), width: r.width, height: r.height };
    });
  }

  // ---------------- players ----------------
  const gunTop = [
    '..1111..',
    '.111111.',
    '.1222222',
    '.133333.',
    '..3333..',
    '.444444.',
    '44455444',
    '44444444',
    '34444443',
    '.444444.',
  ];
  make('gunner', [
    [...gunTop, '.66..66.', '.66..66.', '.66..66.', '.77..77.'],
    [...gunTop, '.66.66..', '66...66.', '66....66', '77....77'],
  ], { 1: '#1e5f6b', 2: '#9ff8ff', 3: '#e8b48a', 4: '#3ec1d3', 5: '#1a7f8c', 6: '#2b2d42', 7: '#0e0e14' });

  const bruteTop = [
    '1........1',
    '11.2222.11',
    '.12222221.',
    '..232232..',
    '..222222..',
    '..224422..',
    '.55555555.',
    '5555555555',
    '5556666555',
    '5555555555',
    '2555555552',
  ];
  make('brute', [
    [...bruteTop, '..777777..', '..77..77..', '.888..888.'],
    [...bruteTop, '..777777..', '.77....77.', '888....888'],
  ], { 1: '#efe2c6', 2: '#b83a22', 3: '#ffe14d', 4: '#ffffff', 5: '#e0482b', 6: '#5a160c', 7: '#3a1d14', 8: '#140a08' });

  const stalkTop = [
    '....1111....',
    '...111111...',
    '..11211211..',
    '.1111111111.',
    '113333333311',
  ];
  make('stalker', [
    [...stalkTop, '3.11111111.3', '.3.3....3.3.', '3..3....3..3', '...3....3...'],
    [...stalkTop, '3.11111111.3', '3..3....3..3', '.3.3....3.3.', '..3......3..'],
  ], { 1: '#a05cf0', 2: '#ff3b3b', 3: '#5a2d8c' });

  make('wisp', [
    ['....1....', '...121...', '..12221..', '.1223221.', '.1242421.', '.1222221.', '..12221..', '...121...', '....1....'],
    ['...1.....', '...11....', '..12221..', '.1223221.', '.1242421.', '.1222221.', '..12221..', '...121...', '...1.1...'],
  ], { 1: '#ff7b1f', 2: '#ffb627', 3: '#fff3b0', 4: '#3a1000' });

  const ninTop = ['..1111..', '.111111.', '22222222', '.113443.', '.111111.', '..1111..', '.111111.', '11155111', '1.1111.1'];
  make('ninja', [
    [...ninTop, '..6..6..', '..6..6..', '.77..77.'],
    [...ninTop, '..6.6...', '.6...6..', '77....77'],
  ], { 1: '#1c1c28', 2: '#e03040', 3: '#e8b48a', 4: '#ffffff', 5: '#e8e8f0', 6: '#2a2a3a', 7: '#0e0e14' });

  const tinTop = ['..11111..', '.1111111.', '.1222221.', '..33333..', '...333...', '.444444..', '544444458', '544444448', '544444448', '.4444444.'];
  make('tinker', [
    [...tinTop, '..66.66..', '..66.66..', '.777.777.'],
    [...tinTop, '..66..66.', '.66...66.', '777...777'],
  ], { 1: '#5a3a1a', 2: '#9fd8ff', 3: '#e8b48a', 4: '#f0a030', 5: '#a06010', 6: '#3a3040', 7: '#141018', 8: '#a0a0b0' });

  const hexTop = ['....1...', '...11...', '...111..', '..1111..', '.122221.', '11111111', '..3434..', '..3333..', '.555555.', '55555555', '.555555.', '.555555.'];
  make('hexer', [
    [...hexTop, '.556655.', '..7..7..'],
    [...hexTop, '.556655.', '.7....7.'],
  ], { 1: '#2a1a40', 2: '#50e0a0', 3: '#d8c8b0', 4: '#50e0a0', 5: '#3a2060', 6: '#50e0a0', 7: '#140a1c' });

  const arcTop = ['9...11..', '9..1221.', '8.122221', '8.123331', '8.134341', '8..3333.', '8555555.', '85555555', '.5666655', '.5555555', '..5555..'];
  make('archer', [
    [...arcTop, '..7..7..', '..7..7..', '.77..77.'],
    [...arcTop, '..7.7...', '.7...7..', '77....77'],
  ], { 1: '#2f6a2a', 2: '#8fd14f', 3: '#e8b48a', 4: '#1a1a1a', 5: '#3f5a24', 6: '#7a4a20', 7: '#2a2418', 8: '#8a5a2a', 9: '#e03030' });

  // Lumberjack: red beanie, bushy beard, red-and-black plaid, blue suspenders, jeans, boots
  const ljTop = ['...1111...', '..111111..', '..222222..', '..343343..', '..355553..', '..555555..', '.69555596.', '6976556796', '6976996796', '.67699676.', '.88888888.'];
  make('lumberjack', [
    [...ljTop, '.888..888.', '.88....88.', '.bb....bb.'],
    [...ljTop, '..88..88..', '.88...88..', 'bb.....bb.'],
  ], { 1: '#c02828', 2: '#801818', 3: '#e8b48a', 4: '#1a1a1a', 5: '#7a4a20', 6: '#c83a2a', 7: '#2a3a8a', 8: '#3a5a9a', 9: '#3a1410', b: '#3a2818' });

  make('turret', [
    ['...111...', '..12221..', '..1222222', '..11111..', '...333...', '..3...3..', '.3.....3.', '33.....33'],
    ['...141...', '..12221..', '..1222222', '..11111..', '...333...', '..3...3..', '.3.....3.', '33.....33'],
  ], { 1: '#5a5a66', 2: '#a0a0b0', 3: '#f0a030', 4: '#ff4a1a' });

  // ---------------- enemies ----------------
  const wrTop = ['...1111...', '..111111..', '.11444411.', '.14344341.', '.11444411.', '.11111111.', '1111111111', '1122222211', '.12222221.', '.12222221.', '..222222..', '..222222..'];
  make('wraith', [
    [...wrTop, '.2.22.2...', '2...2...2.'],
    [...wrTop, '..2.22.2..', '.2...2...2'],
  ], { 1: '#c8d0e8', 2: '#7880a0', 3: '#40fff0', 4: '#30344a' });

  const lpTop = ['..2......2..', '.121....121.', '.1111111111.', '111111111111', '114444444411', '.1144444411.'];
  make('leaper', [
    [...lpTop, '.33......33.', '33........33', '333......333'],
    [...lpTop, '..33....33..', '..33....33..', '.333....333.'],
  ], { 1: '#d06a20', 2: '#ffd23f', 3: '#7a3010', 4: '#ffe0b0' });

  const bwTop = ['....11111.......', '...1111111..55..', '...1233321.5445.', '...1111111.5445.', '....11111.544445', '..11111111544445',
    '.111111111544445', '.112222211544445', '.111111111544445', '..1111111.544445', '..1111111.544445', '..2222222..5445.'];
  make('bulwark', [
    [...bwTop, '..66...66..5445.', '..66...66...55..', '..66...66.......', '.222..222.......'],
    [...bwTop, '...66.66...5445.', '...66.66....55..', '..66...66.......', '.222...222......'],
  ], { 1: '#8a8a96', 2: '#4a4a56', 3: '#ff3a30', 4: '#c0a040', 5: '#6a5020', 6: '#2a2a34' });

  const shTop = ['..4.4.4..6', '..11111.66', '.1121211.5', '.1111111.5', '..11711..5', '.3333333.5', '3333333335', '3.33333..5',
    '..33333..5', '..33333..5', '.3333333.5', '.3333333.5', '.3333333.5'];
  make('shaman', [
    [...shTop, '..7...7..5', '.77...77.5'],
    [...shTop, '...7.7...5', '..77.77..5'],
  ], { 1: '#e8dcc0', 2: '#7cff6a', 3: '#7a5a30', 4: '#e03040', 5: '#8a6a3a', 6: '#7cff6a', 7: '#2a1a10' });

  make('imp', [
    ['1........1', '.1......1.', '..222222..', '.22322322.', '.22222222.', '..244442..', '...2222...', '..222222.5', '.2.2222.25', '...2222..5', '...2..2...', '..22..22..'],
    ['1........1', '.1......1.', '..222222..', '.22322322.', '.22222222.', '..244442..', '...2222...', '..222222.5', '.2.2222.25', '...2222.5.', '..2....2..', '.22....22.'],
  ], { 1: '#f0e0c0', 2: '#c0302a', 3: '#ffe14d', 4: '#3a0a08', 5: '#8a1a14' });

  make('crawler', [
    ['...111111...', '..11211211..', '.1111111111.', '133111111331', '3.3.3..3.3.3', '3..3....3..3', '............'],
    ['...111111...', '..11211211..', '.1111111111.', '133111111331', '.3.3.33.3.3.', '3.3......3.3', '............'],
  ], { 1: '#3c6e3c', 2: '#ffd23f', 3: '#1f3d1f' });

  make('bat', [
    ['1........1', '11..22..11', '1112332111', '.11122111.', '...1221...', '....11....', '..........'],
    ['..........', '....22....', '...2332...', '1111221111', '11.1221.11', '1...11...1', '..........'],
  ], { 1: '#4a2a5a', 2: '#7b4d8a', 3: '#ff2a2a' });

  make('gazer', [
    ['....1111....', '..11222211..', '.1232222321.', '.1222222221.', '122222222221', '122222222221', '122222222221', '122222222221', '.1232222321.', '.1222222221.', '..11222211..', '....1111....'],
  ], { 1: '#8a1a2a', 2: '#f0e8e0', 3: '#d04040' });

  make('spitter', [
    ['....1111....', '..11222211..', '.1223223221.', '.1222222221.', '122244442221', '122224422221', '122222222221', '.1222222221.', '..12222221..', '.11.1111.11.', '11........11'],
    ['............', '....1111....', '..11222211..', '.1223223221.', '122222222221', '122244442221', '122224422221', '122222222221', '.1222222221.', '..11111111..', '.11......11.'],
  ], { 1: '#2f6b2a', 2: '#7ccf4a', 3: '#ffef5a', 4: '#1a3a10' });

  const bombTop = ['....4.....', '.....4....', '...1111...', '..111111..', '.11311311.', '.11111111.', '.11222211.', '.11111111.', '..111111..'];
  make('bomber', [
    [...bombTop, '..5....5..', '..5....5..', '.55....55.'],
    [...bombTop, '..5...5...', '.5.....5..', '55.....55.'],
  ], { 1: '#3a3a46', 2: '#8a8a96', 3: '#ff4a1a', 4: '#ffcc33', 5: '#22222a' });

  const hulkTop = [
    '....11........11....',
    '....111......111....',
    '.....1222222221.....',
    '....222222222222....',
    '....223322223322....',
    '....222222222222....',
    '....224444444422....',
    '.....2242442422.....',
    '...55555555555555...',
    '..5555555555555555..',
    '.555555555555555555.',
    '55555556666665555555',
    '555.555555555555.555',
    '222.555555555555.222',
    '222.555555555555.222',
    '22...5555555555...22',
    '.....5555555555.....',
    '.....7777777777.....',
  ];
  make('hulk', [
    [...hulkTop, '.....777....777.....', '.....777....777.....', '.....777....777.....', '....8888....8888....', '....8888....8888....', '....................'],
    [...hulkTop, '....777......777....', '....777......777....', '...777........777...', '...8888......8888...', '...8888......8888...', '....................'],
  ], { 1: '#d8c8a0', 2: '#6a4a3a', 3: '#ff5a1a', 4: '#efe2c6', 5: '#7a2a2a', 6: '#3a0a0a', 7: '#4a2a1a', 8: '#1a0a08' });

  // Warden: generated shape (hooded floating eye with crown of spikes)
  const wardenFrames = [0, 1].map((f) => {
    const rows = [];
    for (let y = 0; y < 36; y++) {
      let r = '';
      for (let x = 0; x < 36; x++) {
        const dx = x - 17.5, dy = y - 20;
        const body = (dx * dx) / (15 * 15) + (dy * dy) / (15 * 15) < 1;
        const edge = (dx * dx) / (15 * 15) + (dy * dy) / (15 * 15) > 0.78;
        const spike = y < 8 && y >= 1 && [5, 11, 17, 18, 24, 30].some((sx) => Math.abs(x - sx) <= (y - 1) * 0.35);
        const ex = x - 17.5, ey = y - 17;
        const eye = ex * ex + ey * ey < 36, iris = ex * ex + ey * ey < 10, pupil = ex * ex + ey * ey < 3;
        const tent = y > 30 && (x % 6 === (f ? 3 : 1) || x % 6 === (f ? 4 : 2)) && x > 6 && x < 30;
        let ch = '.';
        if (spike) ch = '5';
        if (body) ch = edge ? '1' : '2';
        if (tent) ch = '1';
        if (body && eye) ch = '3';
        if (body && iris) ch = '4';
        if (body && pupil) ch = '6';
        r += ch;
      }
      rows.push(r);
    }
    return rows;
  });
  make('warden', wardenFrames, { 1: '#1a0610', 2: '#3a0d22', 3: '#f4e8d8', 4: '#e0202a', 5: '#ffb020', 6: '#000000' });

  // ---------------- extra bosses ----------------
  const upscale = (rows, k) => rows.flatMap((r) => { const wide = [...r].map((c) => c.repeat(k)).join(''); return Array(k).fill(wide); });
  // Brood Mother: a huge bloated crawler with an egg sac
  const broodRows = (f) => {
    const base = f === 0
      ? ['...111111...', '..11211211..', '.1111111111.', '133111111331', '3.3.3..3.3.3', '3..3....3..3', '............']
      : ['...111111...', '..11211211..', '.1111111111.', '133111111331', '.3.3.33.3.3.', '3.3......3.3', '............'];
    const r = upscale(base, 3);
    // egg sac speckles on the back
    return r.map((row, y) => [...row].map((c, x) => (c === '1' && y < 9 && (x * 7 + y * 3) % 11 === 0 ? '4' : c)).join(''));
  };
  make('brood', [broodRows(0), broodRows(1)], { 1: '#2a1430', 2: '#ff3050', 3: '#120814', 4: '#d8c0a0' });

  // Pyre Colossus: a giant burning hulk
  const colRows = (f) => upscale([...hulkTop, ...(f === 0
    ? ['.....777....777.....', '.....777....777.....', '.....777....777.....', '....8888....8888....', '....8888....8888....', '....................']
    : ['....777......777....', '....777......777....', '...777........777...', '...8888......8888...', '...8888......8888...', '....................'])], 2);
  make('colossus', [colRows(0), colRows(1)], { 1: '#ffe680', 2: '#3a2a2a', 3: '#ffffff', 4: '#ffb020', 5: '#ff5a1a', 6: '#ffd23f', 7: '#2a1a1a', 8: '#120808' });

  // Hollow King: crowned skull over a tattered robe
  const lichFrames = [0, 1].map((f) => {
    const rows = [];
    for (let y = 0; y < 34; y++) {
      let r = '';
      for (let x = 0; x < 30; x++) {
        const dx = x - 14.5;
        let ch = '.';
        const crown = y >= 0 && y < 5 && Math.abs(dx) < 7 && (y >= 3 || [8, 11, 14, 15, 18, 21].includes(x));
        const skull = (dx * dx) / 49 + ((y - 10) * (y - 10)) / 36 < 1 && y >= 4;
        const jaw = y >= 15 && y < 18 && Math.abs(dx) < 4;
        const robeW = 4 + (y - 16) * 0.55;
        const hem = 31 + ((x + f * 2) % 4 < 2 ? 1 : -1);
        const robe = y >= 17 && y < hem && Math.abs(dx) < robeW;
        if (crown) ch = '5';
        if (skull) ch = '1';
        if (jaw) ch = (x % 2 ? '1' : '2');
        if (skull && y >= 8 && y <= 10 && (Math.abs(dx + 3) < 1.6 || Math.abs(dx - 3) < 1.6)) ch = '6';
        if (robe) ch = Math.abs(dx) > robeW - 1.2 ? '4' : '3';
        if (robe && y > 20 && y < 24 && Math.abs(dx) < 2) ch = '6';
        r += ch;
      }
      rows.push(r);
    }
    return rows;
  });
  make('lich', lichFrames, { 1: '#e8e0cc', 2: '#3a3040', 3: '#3a1a5a', 4: '#1a0a2a', 5: '#ffcf40', 6: '#40fff0' });

  // Malgrath, the Hell Knight: black plate, a towering flared collar rising past his horned helm,
  // a long cape, and a staff crowned with hellfire. Faces right; the staff is in his front hand.
  const knightFrames = [0, 1].map((f) => {
    const rows = [];
    const W = 36, H = 48, cx = 15.5;
    for (let y = 0; y < H; y++) {
      let r = '';
      for (let x = 0; x < W; x++) {
        const dx = x - cx, ax = Math.abs(dx);
        let ch = '.';
        // cape (behind him, billowing out to the back)
        const capeBack = 6 + (y - 16) * 0.3 + (f ? Math.sin(y * 0.5) * 0.8 : Math.sin(y * 0.5 + 1.5) * 0.8);
        const hem = 47 - ((x + f * 2) % 3 === 0 ? 1 : 0);
        if (y >= 16 && y < hem && dx > -capeBack && dx < 3) ch = dx < -capeBack + 1.2 ? 'c' : '6';
        // legs and boots
        if (y >= 33 && y < 46 && (Math.abs(dx + 3) < 2.3 || Math.abs(dx - 3) < 2.3)) ch = y >= 43 ? '2' : '1';
        if (y >= 46 && y < 48 && ((dx > -6 && dx < -0.5) || (dx > 0.5 && dx < 7))) ch = '1';
        // armoured torso: broad chest tapering to the belt
        const tw = 7 - (y > 27 ? (y - 27) * 0.35 : 0);
        if (y >= 18 && y < 34 && ax < tw) ch = ax > tw - 1.2 ? '2' : '1';
        if (y >= 31 && y < 33 && ax < tw) ch = '4';
        // chest rune, glowing
        if ((y >= 21 && y < 27 && ax < 0.8) || (y === 23 && ax < 2.6)) ch = 'a';
        // spiked pauldrons
        const pw = 10.5 - (y - 15) * 0.6;
        if (y >= 15 && y < 21 && ax < pw && ax > 3) ch = y === 15 ? '4' : '2';
        if (y >= 12 && y < 15 && Math.abs(ax - 9.5 + (y - 12) * 0.2) < 0.7) ch = '2';
        // the tall flared collar: a plate either side of the head, rising high above the helm
        const xo = 5.2 + (18 - y) * 0.34;
        if (y >= 0 && y < 19 && ax <= xo && ax > xo - 2.4) ch = ax > xo - 0.9 ? '4' : '3';
        // horned helm with a burning visor slit
        if (y >= 6 && y < 16 && ax < 4.3) ch = '1';
        if (y >= 6 && y < 16 && ax >= 3.3 && ax < 4.3) ch = '2';
        if (y === 10 && dx > -1.5 && dx < 3.8) ch = '5';
        if (y === 11 && dx > 0 && dx < 3) ch = '5';
        if (y >= 2 && y < 7 && Math.abs(ax - (3.2 + (6 - y) * 0.55)) < 0.75) ch = '2';
        // the staff, in front: a long haft topped by a horned crown holding the hellfire
        if (x === 28 && y >= 5 && y < 48) ch = y % 6 === 0 ? '2' : '7';
        if (y >= 24 && y < 27 && x >= 24 && x <= 29) ch = x === 28 ? '7' : '2'; // gauntlet
        const ox = 28, oy = 3.5 + (f ? 0.5 : 0);
        const od = Math.hypot(x - ox, (y - oy) * 1.1);
        if (od < 2.8) ch = od < 1.3 ? '9' : '8';
        if (y >= 0 && y < 5 && (x === 25 || x === 31) && y > (f ? 0 : 1)) ch = '2';
        if (y === 5 && x >= 25 && x <= 31 && od >= 2.8) ch = '2';
        r += ch;
      }
      rows.push(r);
    }
    return rows;
  });
  make('knight', knightFrames, { 1: '#191216', 2: '#4a3a46', 3: '#6a0e1c', 4: '#ff3a1c', 5: '#ffcf40', 6: '#4a0812', c: '#2a0408', 7: '#5a3a24', 8: '#ff6a1a', 9: '#fff2a0', a: '#ff5a2a' });

  make('frog', [
    ['.11..11.', '1311131.', '11111111', '12222221', '.111111.', '1.1..1.1'],
    ['.11..11.', '1311131.', '11111111', '12222221', '11111111', '.1....1.'],
  ], { 1: '#4caf50', 2: '#c5e1a5', 3: '#111' });

  // ---------------- chests ----------------
  const chestClosed = ['.111111111111.', '12222222222221', '12222222222221', '13333333333331', '12222244222221', '12222244222221', '12222222222221', '12222222222221', '13333333333331', '.111111111111.'];
  const chestOpen = ['..............', '..............', '.1111111111111', '15555555555551', '15555555555551', '13333333333331', '12222222222221', '12222222222221', '13333333333331', '.111111111111.'];
  const chestPals = [
    { 1: '#2a1a0a', 2: '#8a5a2a', 3: '#d4a040', 4: '#ffe680', 5: '#0a0503' },
    { 1: '#151a22', 2: '#4a5a6a', 3: '#9aabbb', 4: '#ff5050', 5: '#05070a' },
    { 1: '#0e2412', 2: '#2a6a3a', 3: '#9fe080', 4: '#ffffff', 5: '#030a04' },
    { 1: '#3a2400', 2: '#d4a020', 3: '#fff0a0', 4: '#ff40a0', 5: '#1a0e00' },
    { 1: '#1a0a24', 2: '#5a3a6a', 3: '#d8d0c0', 4: '#ff3050', 5: '#0a0310' }, // relic altar: bone and old blood
  ];
  chestPals.forEach((pal, i) => make('chest' + i, [chestClosed, chestOpen], pal));

  // ---------------- the Hellgate ----------------
  // Left half only; mirrored into a 44x45 arch. The opening between the pillars is transparent:
  // the client paints the vortex / portal behind it. 4 = runes, 7 = skull eyes.
  const P = '...1322221............', PR = '...1324421............', PS = '...1324221............';
  const gateHalf = [
    '.5....................', '.56...................', '.556..................', '..556.................', '..5566................',
    '...5566...........5555', '...55666.........55555', '....55666.......555555', '..11111111111111555555', '..13333333333333557755',
    '..12424242424242557755', '..12222222222222555556', '..11111111111111151515', '..133333331...........', '...1222221............',
    P, P, PR, PS, PR, P, P, PS, PR, PS, P, P, PR, PR, P, P, PS, PR, PS, P, P, P, P, P,
    '..11111111............', '1111111111111111111111', '1333333333333333333333', '1242424242424242424242', '1222222222222222222222',
    '1111111111111111111111',
  ];
  const gateRows = gateHalf.map((r) => r + [...r].reverse().join(''));
  const gateBase = { 1: '#120a16', 2: '#3a3046', 3: '#5e5070', 5: '#c8b896', 6: '#6e5e4a' };
  make('gate0', [gateRows], { ...gateBase, 4: '#3a1220', 7: '#1a0508' });         // sealed: dead runes
  make('gate1', [gateRows], { ...gateBase, 4: '#ff6a2a', 7: '#ffcf40' });         // ready: runes smoulder
  make('gate2', [gateRows], { ...gateBase, 2: '#4a2a3a', 3: '#7a4058', 4: '#ff2a1a', 7: '#ff3030' }); // horde: blazing
  make('gate3', [gateRows], { ...gateBase, 4: '#5aff9a', 7: '#b0ffd8' });         // open: calm green

  // ---------------- threat tiers ----------------
  // Recolour a monster into its tier colour (green < yellow < red < purple), keeping highlights/eyes,
  // and give elite tiers a 1px outline so they read at a glance.
  const tierCache = {};
  function tint(c, rgb, outline) {
    const pad = outline ? 1 : 0;
    const f = document.createElement('canvas'); f.width = c.width + pad * 2; f.height = c.height + pad * 2;
    const x = f.getContext('2d');
    x.drawImage(c, pad, pad);
    const img = x.getImageData(0, 0, f.width, f.height), d = img.data;
    const src = new Uint8ClampedArray(d);
    for (let i = 0; i < d.length; i += 4) {
      if (!src[i + 3]) continue;
      const L = (0.3 * src[i] + 0.59 * src[i + 1] + 0.11 * src[i + 2]) / 255;
      if (L > 0.7) continue;
      const k = Math.min(1, L * 1.4);
      if (k < 0.6) { const m = 0.18 + k * 1.35; d[i] = rgb[0] * m; d[i + 1] = rgb[1] * m; d[i + 2] = rgb[2] * m; }
      else { const w = (k - 0.6) * 1.2; d[i] = rgb[0] + (255 - rgb[0]) * w; d[i + 1] = rgb[1] + (255 - rgb[1]) * w; d[i + 2] = rgb[2] + (255 - rgb[2]) * w; }
    }
    if (outline) {
      const W = f.width, H = f.height, on = (px, py) => px >= 0 && py >= 0 && px < W && py < H && src[(py * W + px) * 4 + 3] > 0;
      for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
        const i = (py * W + px) * 4;
        if (src[i + 3]) continue;
        if (on(px - 1, py) || on(px + 1, py) || on(px, py - 1) || on(px, py + 1)) { d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 200; }
      }
    }
    x.putImageData(img, 0, 0);
    return f;
  }

  // skins: hue shift (deg), saturation and value multipliers, and an optional glint colour for highlights
  const SKINS = [null,
    { h: 0, s: 0.12, v: 0.95 },                       // 1 Ashen
    { h: 0, s: 1.3, v: 1, to: 0 },                    // 2 Bloodmoon (everything pulled to crimson)
    { h: 150, s: 0.9, v: 1 },                         // 3 Verdigris
    { h: 0, s: 1.2, v: 1.1, to: 44, glint: '#fff2a0' }, // 4 Gilded
    { h: 0, s: 0.8, v: 1.25, to: 185, glint: '#e0ffff' }, // 5 Spectral
    { h: 0, s: 1.4, v: 0.8, to: 18 },                 // 6 Hellforged
    { h: 0, s: 0.9, v: 0.85, to: 222, glint: '#ffd860' }, // 7 Cartographer
  ];
  function rgb2hsv(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx / 255];
  }
  function hsv2rgb(h, s, v) {
    const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
  }
  function reskin(c, k) {
    const f = document.createElement('canvas'); f.width = c.width; f.height = c.height;
    const x = f.getContext('2d'); x.drawImage(c, 0, 0);
    const img = x.getImageData(0, 0, f.width, f.height), d = img.data;
    const gl = k.glint ? [parseInt(k.glint.slice(1, 3), 16), parseInt(k.glint.slice(3, 5), 16), parseInt(k.glint.slice(5, 7), 16)] : null;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      let [h, s, v] = rgb2hsv(d[i], d[i + 1], d[i + 2]);
      const skinTone = h > 10 && h < 45 && s > 0.2 && s < 0.6 && v > 0.6; // faces and hands stay as they are
      if (skinTone || v < 0.12) continue;
      if (gl && v > 0.85 && s < 0.3) { d[i] = gl[0]; d[i + 1] = gl[1]; d[i + 2] = gl[2]; continue; }
      h = k.to != null ? k.to + (h % 30) / 3 : (h + k.h) % 360;
      s = Math.min(1, (k.to != null ? Math.max(s, 0.35) : s) * k.s); v = Math.min(1, v * k.v);
      const o = hsv2rgb(h, s, v); d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2];
    }
    x.putImageData(img, 0, 0);
    return f;
  }

  return {
    // Tier-coloured variant: { r, l, pad }
    tier(name, frame, tier) {
      const key = name + '|' + frame + '|' + tier;
      let v = tierCache[key];
      if (!v) {
        const s = this.get(name, frame), t = SHARED.TIERS[tier], o = tier > 0;
        const r = tint(s.r, t.rgb, o);
        v = tierCache[key] = { r, l: flip(r), pad: o ? 1 : 0 };
      }
      return v;
    },
    // Hero skin (unlocked through achievements): recolour the body, keeping skin-light and dark pixels
    skin(name, frame, k) {
      const key = name + '|' + frame + '|s' + k;
      let v = tierCache[key];
      if (!v) {
        const s = this.get(name, frame), def = SKINS[k];
        if (!def) return s;
        const r = reskin(s.r, def);
        v = tierCache[key] = { r, l: flip(r), w: s.w, wl: s.wl, width: r.width, height: r.height };
      }
      return v;
    },
    get(name, frame = 0) { const a = cache[name]; return a[frame % a.length]; },
    has(name) { return !!cache[name]; },
  };
})();
