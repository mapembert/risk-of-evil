// Shared constants + physics for server (require) and browser (window.SHARED).
(function (root) {
  const S = {
    TILE: 16, CW: 24, CH: 12,
    T: { EMPTY: 0, SOLID: 1, LADDER: 2, PLAT: 3, LTOP: 4 },
    GRAV: 980, MAXFALL: 420, JUMPV: 330,
    MAX_PLAYERS: 6,
    DT: 1 / 60,

    CLASSES: {
      brute:   { name: 'Brute',   color: '#e0482b', hp: 170, speed: 82,  jumps: 1, move: 'walk',  w: 10, h: 14, altCd: 6, gun: 'pump',
                 desc: 'Tough walker with a pump shotgun. Alt: Quake Slam shockwave.' },
      stalker: { name: 'Stalker', color: '#a05cf0', hp: 130, speed: 100, jumps: 1, move: 'stick', w: 12, h: 9,  altCd: 4, gun: 'claw',
                 desc: 'Crawls on walls and ceilings. Wide-reaching claws. Alt: Pounce dash.' },
      wisp:    { name: 'Wisp',    color: '#ffb627', hp: 90,  speed: 88,  jumps: 0, move: 'fly',   w: 9,  h: 9,  altCd: 5, gun: 'ember',
                 desc: 'Hovers in short bursts (fuel refills on the ground). Burning fireballs. Alt: Blink with blasts.' },
      gunner:  { name: 'Gunner',  color: '#3ec1d3', hp: 120, speed: 92,  jumps: 2, move: 'walk',  w: 8,  h: 14, altCd: 5, gun: 'rifle',
                 desc: 'Double jump. Rapid rifle. Alt: Bouncing grenade.' },
      ninja:   { name: 'Ninja',   color: '#e03040', hp: 100, speed: 106, jumps: 2, move: 'walk',  w: 8,  h: 12, altCd: 4, gun: 'shuriken',
                 desc: 'Fastest hero. Double jump. Alt: Shadow Step, a dash that cuts through everything.' },
      tinker:  { name: 'Tinker',  color: '#f0a030', hp: 125, speed: 86,  jumps: 1, move: 'walk',  w: 9,  h: 13, altCd: 10, gun: 'nailgun',
                 desc: 'Piercing nailgun. Alt: Deploy an auto-turret (up to 2) that shoots nearby monsters and draws their attention.' },
      hexer:   { name: 'Hexer',   color: '#50e0a0', hp: 95,  speed: 90,  jumps: 1, move: 'walk',  w: 8,  h: 14, altCd: 7, gun: 'hex',
                 desc: 'Homing hex bolts. Alt: Hex Nova curses nearby monsters so they take +50% damage from everyone.' },
      archer:  { name: 'Archer',  color: '#8fd14f', hp: 100, speed: 96,  jumps: 2, move: 'walk',  w: 8,  h: 14, altCd: 6, gun: 'bow',
                 desc: 'Longbow with Focus: every arrow into the same monster adds a stack (+10% damage, up to 10). At full Focus arrows burn gold and pierce. Each Heirloom Rune adds an extra arrow. Double jump. Alt: Arrow Rain on the nearest monster.' },
      lumberjack: { name: 'Lumberjack', color: '#d0402c', hp: 150, speed: 80, jumps: 1, move: 'walk', w: 10, h: 14, altCd: 7, gun: 'axe',
                 desc: 'Tough. Throws spinning axes that punch monsters back (Boxing Gloves add to it, Heirloom Runes hit harder and shove further). Axes that miss stick in the wall. Alt: Timber! A huge chop that sends everything in front flying.' },
    },

    // dps / reach (px) on hero guns: Mk I with no buffs, kept in step with game.js fire() and GUN_CD
    GUNS: {
      pump:   { name: 'Pump Shotgun',    icon: '▤', cls: true, dps: 76, reach: 102 },
      claw:   { name: 'Claws',           icon: '⋔', cls: true, dps: 96, reach: 35 },
      ember:  { name: 'Ember Bolt',      icon: '✹', cls: true, dps: 49, reach: 330 },
      rifle:  { name: 'Service Rifle',   icon: '━', cls: true, dps: 80, reach: 384 },
      shuriken:{ name: 'Shuriken',       icon: '✦', cls: true, dps: 75, reach: 312 },
      nailgun:{ name: 'Nailgun',         icon: '⫶', cls: true, dps: 73, reach: 234 },
      hex:    { name: 'Hex Bolt',        icon: '☾', cls: true, dps: 47, reach: 374 },
      bow:    { name: 'Longbow',         icon: '➶', cls: true, dps: 80, reach: 374 },
      axe:    { name: 'Throwing Axes',   icon: '🪓', cls: true, dps: 68, reach: 250 },
      smg:    { name: 'Cinder SMG',      icon: '≡', desc: 'Very fast, low damage' },
      scatter:{ name: 'Grave Scattergun', icon: '⁂', desc: 'Huge spread, big burst' },
      rail:   { name: 'Bone Railgun',    icon: '⟶', desc: 'Pierces everything in a line' },
      flamer: { name: 'Hellfire Hose',   icon: '♨', desc: 'Short range, sets enemies on fire' },
      rocket: { name: 'Doom Tube',       icon: '➹', desc: 'Explosive rockets' },
      storm:  { name: 'Storm Rod',       icon: 'ϟ', desc: 'Lightning chains between enemies' },
    },

    ITEMS: {
      horn:    { name: "Devil's Horn",    icon: '😈', desc: '+15% damage' },
      coffee:  { name: 'Hellbrew Coffee', icon: '☕', desc: '+12% attack speed, +6% move speed' },
      heart:   { name: 'Spare Heart',     icon: '❤️', desc: '+25 max health' },
      fang:    { name: 'Leech Fang',      icon: '🩸', desc: 'Heal 2 HP per hit' },
      match:   { name: 'Brimstone Match', icon: '🔥', desc: '10% chance to ignite' },
      feather: { name: 'Burnt Feather',   icon: '🪶', desc: '+1 air jump' },
      eye:     { name: 'Lucky Eye',       icon: '👁️', desc: '+10% critical chance' },
      boots:   { name: 'Ash Boots',       icon: '👢', desc: '+10% move speed' },
      tooth:   { name: 'Gold Tooth',      icon: '🦷', desc: '+3 gold per kill' },
      skull:   { name: 'Skull Shrapnel',  icon: '💀', desc: 'Kills explode' },
      plating: { name: 'Cinder Plating',  icon: '🛡️', desc: 'Take 8% less damage' },
      moss:    { name: 'Ember Moss',      icon: '🌿', desc: 'Regenerate 1.5 HP/s' },
      coil:    { name: 'Static Coil',     icon: '⚡', desc: '15% chance to chain lightning' },
      quiver:  { name: 'Spare Quiver',    icon: '🏹', desc: '15% chance to attack twice' },
      wings:   { name: 'Bat Wings',       icon: '🦇', desc: 'Hold jump to glide' },
      wire:    { name: 'Barbed Wire',     icon: '➰', desc: 'A spinning coil hurts monsters near you (stacks: wider, harder)' },
      heirloom:{ name: 'Heirloom Rune',   icon: '🗡️', desc: "Your hero's own weapon: +20% damage and +10% fire rate" },
      glove:   { name: 'Boxing Glove',    icon: '🥊', desc: 'Your hits knock monsters back (stacks: harder shove). Bosses stand firm' },
      ironboots:{ name: 'Iron Boots',     icon: '🥾', desc: 'Landing from a jump or fall sends out a shockwave that hurts and flings nearby monsters (stacks: wider, harder)' },
      wail:    { name: 'Wailing Skull',   icon: '☠️', desc: 'Kills set loose a screaming skull that hunts the next monster (stacks: harder hits)' },
      seed:    { name: 'Harvest Seed',    icon: '🌱', desc: 'Kills have a 20% chance to drop a healing orb: +8% max health (stacks: more often)' },
      flask:   { name: 'Plague Flask',    icon: '🧪', desc: 'Kills spread fire to monsters nearby (stacks: wider)' },
      totem:   { name: 'Bloodlust Totem', icon: '🗿', desc: 'Each kill gives +4% damage for 4s, up to 10 stacks (stacks: +5 more)' },
      sigil:   { name: 'Power Sigil',     icon: '🔮', desc: 'Your ability: -15% cooldown and +25% power (Tinker: +1 turret)' },
      // Relics: rare, double-edged, bought at a Relic Altar with your own blood. They change how your hero plays.
      halo:    { name: 'Glass Halo',      icon: '😇', relic: true, desc: '+80% damage, but -40% max health' },
      shell:   { name: 'Iron Shell',      icon: '🐢', relic: true, desc: 'Take 35% less damage, but move 20% slower and attack 15% slower' },
      fury:    { name: 'Fury Brand',      icon: '💢', relic: true, desc: 'Up to +100% damage as your health runs low, but all healing is halved' },
      coin:    { name: "Gambler's Coin",  icon: '🪙', relic: true, desc: 'Double gold from kills, but you take 25% more damage' },
      hunt:    { name: "Hunter's Eye",    icon: '🎯', relic: true, desc: '+25% crit chance and crits deal triple, but other hits deal 30% less' },
      crown:   { name: 'Hollow Crown',    icon: '👑', relic: true, desc: 'Equipment recharges twice as fast, but -25% max health' },
    },

    EQUIP: {
      frog:   { name: 'Frog Ray',         icon: '🐸', cd: 30, desc: 'Nearby enemies become harmless frogs' },
      decoy:  { name: 'Decoy Double',     icon: '👥', cd: 40, desc: 'A copy of you fights and draws aggro' },
      shroud: { name: 'Shroud of Nobody', icon: '👻', cd: 35, desc: 'Invisible 7s (attacking ends it)' },
      medkit: { name: 'Infernal Medkit',  icon: '💉', cd: 25, desc: 'Heal 50% of max health' },
      bell:   { name: "Gravecaller's Bell", icon: '🔔', cd: 40, desc: 'Raise up to 20 dead monsters near you as undead servants that fight for you for 20s' },
      dome:   { name: 'Sanctuary Dome',   icon: '🫧', cd: 120, life: 20, r: 70, heal: 0.04, guard: 0.4,
                desc: 'Raise a shield dome 10 heroes wide for 20s. Everyone inside (through floors too) heals 4% max health/s and takes 40% less damage' },
      swap:   { name: 'Soul Shuffle',     icon: '🎲', cd: 20, desc: 'Become a random other class, heal 30%' },
      // drones: a follower that stays with you while you carry it; using the equipment overdrives it
      dmend:  { name: 'Mender Wisp',      icon: '💚', cd: 30, drone: 1, desc: 'A little wisp follows you and mends you (and friends near you). Use: a big healing pulse for everyone nearby' },
      dgun:   { name: 'Gun Drone',        icon: '🛸', cd: 25, drone: 2, desc: 'A drone follows you and shoots the nearest monster. Use: 6s of overdrive, firing 4x as fast' },
      dmag:   { name: 'Magpie',           icon: '🐦', cd: 35, drone: 3, desc: 'A greedy bird follows you: +30% gold from kills, and it pecks monsters. Use: 10s of plunder, kills drop double gold' },
    },

    ENEMIES: {
      imp:     { name: 'Imp',     w: 10, h: 12, hp: 40, dmg: 8, speed: 52, move: 'walk', gold: 5, aggro: 190 },
      crawler: { name: 'Crawler', w: 12, h: 7, hp: 30, dmg: 7, speed: 78, move: 'crawl', gold: 5, aggro: 170 },
      bat:     { name: 'Hellbat', w: 10, h: 7, hp: 22, dmg: 6, speed: 70, move: 'ghost', gold: 4, aggro: 200 },
      gazer:   { name: 'Gazer',   w: 12, h: 12, hp: 36, dmg: 9, speed: 26, move: 'ghost', gold: 7, aggro: 230 },
      spitter: { name: 'Spitter', w: 12, h: 11, hp: 55, dmg: 10, speed: 28, move: 'walk', gold: 8, aggro: 240 },
      bomber:  { name: 'Bomber',  w: 10, h: 12, hp: 30, dmg: 32, speed: 76, move: 'walk', gold: 6, aggro: 200 },
      hulk:    { name: 'Hulk',    w: 20, h: 24, hp: 320, dmg: 22, speed: 34, move: 'walk', gold: 28, aggro: 200 },
      warden:  { name: 'The Warden', w: 36, h: 36, boss: true, hp: 3000, dmg: 14, speed: 38, move: 'ghost', gold: 150, aggro: 250 },
      brood:   { name: 'The Brood Mother', w: 36, h: 21, boss: true, hp: 2600, dmg: 16, speed: 40, move: 'walk', gold: 150, aggro: 240 },
      colossus:{ name: 'The Pyre Colossus', w: 40, h: 48, boss: true, hp: 3800, dmg: 22, speed: 30, move: 'walk', gold: 170, aggro: 240 },
      lich:    { name: 'The Hollow King', w: 30, h: 34, boss: true, hp: 2500, dmg: 13, speed: 34, move: 'ghost', gold: 160, aggro: 260 },
      knight:  { name: 'Malgrath, the Hell Knight', w: 20, h: 44, boss: true, nemesis: true, hp: 6000, dmg: 20, speed: 36, move: 'walk', gold: 400, aggro: 400 },
      wraith:  { name: 'Wraith',  w: 10, h: 14, hp: 34, dmg: 11, speed: 46, move: 'ghost', gold: 8, aggro: 220 },
      leaper:  { name: 'Leaper',  w: 12, h: 9, hp: 45, dmg: 10, speed: 58, move: 'walk', gold: 7, aggro: 210 },
      bulwark: { name: 'Bulwark', w: 14, h: 16, hp: 120, dmg: 14, speed: 34, move: 'walk', gold: 14, aggro: 190 },
      shaman:  { name: 'Shaman',  w: 10, h: 15, hp: 60, dmg: 6, speed: 30, move: 'walk', gold: 12, aggro: 230 },
    },
    BOSS_KEYS: ['warden', 'brood', 'colossus', 'lich'],
    // The Hellgate horde: each stage theme (S.THEMES order) summons its own crowd (repeats = more common).
    HORDE: [
      ['imp', 'imp', 'bomber', 'leaper', 'bat', 'bomber'],           // The Furnace: fire imps and bombers
      ['crawler', 'wraith', 'wraith', 'shaman', 'gazer', 'crawler'], // Bone Library: restless dead
      ['spitter', 'crawler', 'wraith', 'bat', 'spitter', 'gazer'],   // Flooded Crypt: things from the water
      ['bulwark', 'bomber', 'gazer', 'leaper', 'leaper', 'imp'],     // Clockwork Pit: armoured and explosive
      ['bat', 'bat', 'wraith', 'gazer', 'shaman', 'imp'],            // Velvet Abyss: swarms from the dark
      ['wraith', 'bulwark', 'crawler', 'bat', 'gazer', 'wraith'],    // Frozen Throat: the frozen dead
      ['bulwark', 'wraith', 'shaman', 'imp', 'bulwark', 'gazer'],    // The Throne of Malgrath: his Hell Guard
    ],
    // Malgrath's own chamber (stages 12, 24, 36...): theme index 6, outside the six-stage biome cycle
    THRONE_TI: 6,
    THRONE: { name: 'The Throne of Malgrath', bg: '#030002', bg2: '#0c0204', far: '#080103', wall: '#1e0a0c', wall2: '#140608', top: '#b0141c', plat: '#3a0e10', rope: '#6a2a2a', glow: '#ff1a2a', haz: 'Malgrath fights in three phases. Watch the red warnings and keep moving' },

    // Monster threat tiers: colour tells you how dangerous a regular monster is.
    TIERS: [
      { name: 'Green',  color: '#5fd35f', rgb: [95, 211, 95],  hp: 1,   dmg: 1,   speed: 1,    gold: 1,   cd: 1 },
      { name: 'Yellow', color: '#f0d030', rgb: [240, 208, 48], hp: 1.8, dmg: 1.3, speed: 1.1,  gold: 1.8, cd: 0.9 },
      { name: 'Red',    color: '#ff3a30', rgb: [255, 58, 48],  hp: 3.2, dmg: 1.7, speed: 1.2,  gold: 3,   cd: 0.75 },
      { name: 'Purple', color: '#c050ff', rgb: [192, 80, 255], hp: 5.5, dmg: 2.2, speed: 1.3,  gold: 5,   cd: 0.6 },
    ],
    // Difficulty, picked by the host in the lobby. Scorch is the original game's numbers.
    // follow = how much of the party's growing power the monsters match (0 = none);
    // affStage = first stage where elite modifiers appear (and purple monsters from then on carry one).
    MODES: [
      { name: 'Simmer',  color: '#7fd17f', desc: 'Gentler monsters, slower escalation, 2 Last Stands per stage, quick respawns. Elite monsters from stage 7.',
        hp: 0.75, dmg: 0.65, count: 0.8, ramp: 0.7, follow: 0, elite: 0.1, affStage: 7, stand: 2, standRun: false, respawn: 8 },
      { name: 'Scorch',  color: '#f0b040', desc: 'The standard descent: the original difficulty. Monsters get tougher the deeper you go. 1 Last Stand per stage. Elite monsters from stage 5.',
        hp: 1, dmg: 1, count: 1, ramp: 1, follow: 0, elite: 0.2, affStage: 5, stand: 1, standRun: false, respawn: 12 },
      { name: 'Inferno', color: '#f04020', desc: 'Tougher and angrier, and monsters grow as your team gets stronger. Elites from stage 3. 1 Last Stand per run.',
        hp: 1.3, dmg: 1.35, count: 1.2, ramp: 1.3, follow: 0.5, elite: 0.35, affStage: 3, stand: 1, standRun: true, respawn: 15 },
      { name: 'Abyss',   color: '#ff00aa', desc: 'Elites from the very first stage, monsters match your power, and no Last Stand. Good luck.',
        hp: 1.7, dmg: 1.7, count: 1.35, ramp: 1.6, follow: 0.8, elite: 0.6, affStage: 1, stand: 0, standRun: true, respawn: 20 },
    ],
    // Elite modifiers (bit flags) for stronger monsters
    AFFIXES: [
      { name: 'Warded',    color: '#60b8ff', desc: 'a shield that recharges (fire burns straight through it)' },
      { name: 'Splitting', color: '#80e060', desc: 'splits in two when it dies' },
      { name: 'Vampiric',  color: '#ff3050', desc: 'regenerates, and heals when it hits you' },
      { name: 'Phasing',   color: '#c080ff', desc: 'blinks next to you' },
      { name: 'Mirrored',  color: '#e0e8f0', desc: 'reflects some bullets (melee, beams and explosions get through)' },
    ],
    MAX_MK: 10,
    // Gun marks: picking up the gun you already hold upgrades it.
    // damage keeps climbing +20% a mark all the way to Mk X; range and bullet speed slow down after Mk V
    // so a Mk X gun doesn't snipe across the whole map
    mkMul(mk) { const a = Math.min(mk, 5) - 1, b = Math.max(0, mk - 5); return { dmg: 1 + 0.2 * (mk - 1), range: 1 + 0.15 * a + 0.05 * b, speed: 1 + 0.06 * a + 0.02 * b, pierce: mk >= 3 }; },
    MK_COL: ['#9fd8ff', '#9fd8ff', '#7cff6a', '#ffe65a', '#ff7040', '#d070ff', '#ff5ab4', '#ff3a3a', '#ffb020', '#fff4c0', '#ffffff'],
    roman(n) { return ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] || String(n); },
    WISP_FUEL: 1.2,
    PICKUP_RANGE: 24, // px from your feet to take loot lying on the ground

    THEMES: [
      { name: 'The Furnace',   bg: '#140605', bg2: '#2c0e08', far: '#220a07', wall: '#4e1a12', wall2: '#3a120c', top: '#e0602a', plat: '#8a3a1a', rope: '#c99a4a', glow: '#ff5a1f', haz: 'Lava geysers bubble, then erupt from the floor' },
      { name: 'Bone Library',  bg: '#0c0a0f', bg2: '#1d1820', far: '#17131b', wall: '#454050', wall2: '#35303e', top: '#e8dcc0', plat: '#7a6a58', rope: '#b8a888', glow: '#e8d8a0', haz: 'Bone spikes drop from the ceiling, and haunted pages silence your ability for 2s' },
      { name: 'Flooded Crypt', bg: '#020d14', bg2: '#08222c', far: '#061820', wall: '#163c46', wall2: '#0f2e36', top: '#46d0bc', plat: '#2a6a6a', rope: '#7ac0b0', glow: '#40ffd0', haz: 'Flooded rooms slow you, and grasping hands rise from the floor to hold you' },
      { name: 'Clockwork Pit', bg: '#0e0a03', bg2: '#22190a', far: '#1a1307', wall: '#4a3818', wall2: '#382a10', top: '#f0b840', plat: '#7a5a22', rope: '#c8a050', glow: '#ffc040', haz: 'Blades, conveyors, gear crushers that tick before they slam, and moving platforms (some with saws)' },
      { name: 'Velvet Abyss',  bg: '#0a0310', bg2: '#1a0826', far: '#14061d', wall: '#3a1250', wall2: '#2a0c3a', top: '#c850ff', plat: '#6a2a80', rope: '#b080d0', glow: '#d060ff', haz: 'Ledges crumble, and now and then the abyss lets go and you float up' },
      { name: 'Frozen Throat', bg: '#02070d', bg2: '#0a1a2a', far: '#081520', wall: '#2a4864', wall2: '#1c364c', top: '#dff6ff', plat: '#5a88b0', rope: '#a8c8e0', glow: '#80e0ff', haz: 'Icy floors, icicles, thin ice over freezing water, and blizzard gusts that push you and your shots' },
    ],

    RANKS: [
      [0,     'Lint Collector of the Ninth Circle'],
      [300,   'Pitchfork Polisher (Trainee)'],
      [800,   'Brimstone Shoveler'],
      [1500,  'Imp Daycare Supervisor'],
      [2500,  'Lava Lifeguard'],
      [4000,  'Junior Tormentor'],
      [6000,  'Middle Management of the Damned'],
      [9000,  'Duke of Mild Discomfort'],
      [13000, 'Archfiend, Third Class'],
      [18000, 'Prince of Darkness (Acting)'],
    ],

    diffLabel(d) {
      if (d < 1.4) return ['Lukewarm', '#7fd17f'];
      if (d < 2.0) return ['Warm', '#d1d17f'];
      if (d < 2.7) return ['Hot', '#f0b040'];
      if (d < 3.5) return ['Scorching', '#f07a30'];
      if (d < 4.5) return ['Infernal', '#f04020'];
      if (d < 6.0) return ['Damned', '#d01050'];
      return ['HELL ITSELF', '#ff00aa'];
    },

    // Synergies: two things that work better together. need = items (or cls / gun for hero combos)
    SYNERGIES: {
      burnwire:  { name: 'Burning Wire', need: ['match', 'wire'],    desc: 'Barbed Wire sets monsters on fire' },
      wallslam:  { name: 'Wall Slam',    need: ['glove', 'ironboots'], desc: 'Monsters you knock into a wall take a crushing hit' },
      thunder:   { name: 'Thunderclap',  need: ['skull', 'coil'],    desc: 'Kill explosions are 50% bigger and arc lightning to 2 more monsters' },
      overgrowth:{ name: 'Overgrowth',   need: ['fang', 'moss'],     desc: 'Leech Fang and Ember Moss heal twice as much' },
      deadeye:   { name: 'Deadeye',      need: ['eye', 'quiver'],    desc: '+15% more critical chance' },
      skywalk:   { name: 'Skywalker',    need: ['feather', 'wings'], desc: '+1 more air jump' },
      wildfire:  { name: 'Wildfire',     need: ['flask', 'match'],   desc: 'Burning monsters burst into flame when they die, and burns hurt 50% more' },
      banshee:   { name: 'Banshee',      need: ['wail', 'skull'],    desc: 'Wailing skulls explode when they hit' },
      berserk:   { name: 'Berserker',    need: ['totem', 'fury'],    desc: 'Bloodlust stacks give double damage' },
      harvest:   { name: 'Second Harvest', need: ['seed', 'heart'],  desc: 'Healing orbs drop twice as often and heal everyone near you' },
      quarry:    { name: 'Hexed Quarry', cls: 'archer', gun: 'hex',   desc: 'Archer with the Hex Caster: cursed monsters start at 5 Focus' },
    },
    synergies(cls, it, gun) {
      it = it || {}; const out = [];
      for (const k in S.SYNERGIES) {
        const y = S.SYNERGIES[k];
        if (y.need ? y.need.every((i) => it[i] > 0) : (cls === y.cls && gun === y.gun)) out.push(k);
      }
      return out;
    },

    // Build power: how strong a build is, offence and defence (1 = a fresh hero). The server scales monsters by it;
    // the stats page shows it as a meter. st may carry live buffs (Bloodlust).
    power(cls, st, mk) {
      const mm = S.mkMul(mk || 1), sy = st.syn;
      const critF = (1 - st.crit) * st.nonCrit + st.crit * st.critMul;
      const off = st.dmgMul * st.atkSpd * (critF / 1.05) * (1 + st.quiver) * (1 + 0.6 * st.coil) * (1 + 0.3 * st.burnCh)
        * mm.dmg * (mm.pierce ? 1.15 : 1) * (1 + 0.08 * st.shrap) * (1 + 0.06 * st.wire) * (1 + 0.5 * st.fury)
        * (1 + 0.08 * st.wail) * (1 + 0.05 * st.flask) * (st.totem ? 1.12 : 1)
        * (sy && sy('thunder') ? 1.08 : 1) * (sy && sy('banshee') ? 1.06 : 1) * (sy && sy('burnwire') ? 1.05 : 1) * (sy && sy('wildfire') ? 1.06 : 1);
      const def = (st.maxhp / S.CLASSES[cls].hp) / ((1 - st.armor) * st.dmgTaken) * (1 + st.regen / 8 + st.leech / 6) * (1 + st.seed * 0.4);
      return [off, def];
    },
    // one number for the meter: 100 = fresh hero
    powerScore(o, d) { return Math.round(100 * Math.sqrt(o * d)); },
    POWER_TITLES: [[0, 'Fresh Meat', '#9a9a9a'], [160, 'Scrapper', '#c8c8c8'], [260, 'Brawler', '#7cff6a'], [420, 'Slayer', '#5ab0ff'],
      [700, 'Reaver', '#c070ff'], [1100, 'Demonbane', '#ffb030'], [1800, 'Hellwalker', '#ff5030'], [3000, 'Godslayer', '#ff40c0']],

    // Barbed Wire ring radius (from your centre) for n stacks
    wireRadius(n) { return n > 0 ? 16 + 7 * Math.min(n, 10) : 0; },

    stats(cls, it) {
      const c = S.CLASSES[cls]; it = it || {};
      const n = (k) => it[k] || 0;
      const sy = (k) => { const y = S.SYNERGIES[k]; return y.need ? y.need.every((i) => it[i] > 0) : false; };
      return {
        dmgMul: (1 + 0.15 * n('horn')) * 1.8 ** n('halo'),
        atkSpd: (1 + 0.12 * n('coffee')) * 0.85 ** n('shell'),
        speed: c.speed * (1 + 0.06 * n('coffee') + 0.1 * n('boots')) * 0.8 ** n('shell'),
        maxhp: Math.round((c.hp + 25 * n('heart')) * 0.6 ** n('halo') * 0.75 ** n('crown')),
        critMul: 2 + n('hunt'), nonCrit: 0.7 ** n('hunt'),
        dmgTaken: 1.25 ** n('coin'), goldMul: 2 ** n('coin'), healMul: 0.5 ** n('fury'), fury: n('fury'), eqCdMul: 0.5 ** n('crown'),
        leech: 2 * n('fang') * (sy('overgrowth') ? 2 : 1),
        burnCh: Math.min(1, 0.1 * n('match')),
        airJumps: Math.max(0, c.jumps - 1) + n('feather') + (sy('skywalk') ? 1 : 0),
        crit: Math.min(1, 0.05 + 0.1 * n('eye') + 0.25 * n('hunt') + (sy('deadeye') ? 0.15 : 0)),
        goldBonus: 3 * n('tooth'),
        shrap: n('skull'),
        armor: 1 - 0.65 ** n('shell') / (1 + 0.08 * n('plating')),
        regen: 1.5 * n('moss') * (sy('overgrowth') ? 2 : 1),
        wail: n('wail'), seed: n('seed') ? Math.min(0.8, 0.2 * n('seed')) * (sy('harvest') ? 2 : 1) : 0, flask: n('flask'), totem: n('totem') ? 5 + 5 * n('totem') : 0,
        syn: sy,
        coil: Math.min(1, 0.15 * n('coil')),
        quiver: Math.min(1, 0.15 * n('quiver')),
        glide: n('wings') > 0,
        wire: n('wire'), knock: n('glove') ? 110 + 60 * (n('glove') - 1) : 0, stomp: n('ironboots'),
        heroDmg: 1 + 0.2 * n('heirloom'), heroRate: 1 + 0.1 * n('heirloom'),
        altCdMul: 0.85 ** n('sigil'), altPow: 1 + 0.25 * n('sigil'), turrets: Math.min(6, 2 + n('sigil')),
      };
    },

    // ---------- tile physics ----------
    tileAt(m, tx, ty) {
      if (tx < 0 || ty < 0 || tx >= m.W || ty >= m.H) return 1;
      return m.tiles[ty * m.W + tx];
    },
    rectHits(m, x, y, w, h) {
      const T = S.TILE;
      const x0 = Math.floor(x / T), x1 = Math.floor((x + w - 0.01) / T);
      const y0 = Math.floor(y / T), y1 = Math.floor((y + h - 0.01) / T);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (S.tileAt(m, tx, ty) === 1) return true;
      return false;
    },
    pointSolid(m, x, y) { return S.tileAt(m, Math.floor(x / S.TILE), Math.floor(y / S.TILE)) === 1; },
    // clear line of sight between two points (walls block it)
    los(m, x0, y0, x1, y1) {
      const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 6);
      for (let i = 1; i < n; i++) if (S.pointSolid(m, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false;
      return true;
    },
    AIM_RANGE: 300, // auto-aim reach for every hero
    FOCUS_MAX: 10, FOCUS_STEP: 0.1, FOCUS_TIME: 3, // Archer: stacks on one target, bonus per stack, seconds before it fades
    approach(v, t, d) { return v < t ? Math.min(t, v + d) : Math.max(t, v - d); },

    moveBody(m, b, dt, oneWay, drop) {
      const T = S.TILE;
      b.onGround = false; b.hitWallL = b.hitWallR = b.hitCeil = false;
      let nx = b.x + b.vx * dt;
      const y0 = Math.floor(b.y / T), y1 = Math.floor((b.y + b.h - 0.01) / T);
      if (b.vx > 0) {
        const tx = Math.floor((nx + b.w - 0.01) / T);
        for (let ty = y0; ty <= y1; ty++) if (S.tileAt(m, tx, ty) === 1) { nx = tx * T - b.w; b.vx = 0; b.hitWallR = true; break; }
      } else if (b.vx < 0) {
        const tx = Math.floor(nx / T);
        for (let ty = y0; ty <= y1; ty++) if (S.tileAt(m, tx, ty) === 1) { nx = (tx + 1) * T; b.vx = 0; b.hitWallL = true; break; }
      }
      b.x = nx;
      let ny = b.y + b.vy * dt;
      const x0 = Math.floor(b.x / T), x1 = Math.floor((b.x + b.w - 0.01) / T);
      if (b.vy > 0) {
        const ty = Math.floor((ny + b.h - 0.01) / T), top = ty * T;
        for (let tx = x0; tx <= x1; tx++) {
          const t = S.tileAt(m, tx, ty);
          if (t === 1 || (oneWay && !drop && (t === 3 || t === 4) && b.y + b.h <= top + 0.01)) { ny = top - b.h; b.vy = 0; b.onGround = true; break; }
        }
      } else if (b.vy < 0) {
        const ty = Math.floor(ny / T);
        for (let tx = x0; tx <= x1; tx++) if (S.tileAt(m, tx, ty) === 1) { ny = (ty + 1) * T; b.vy = 0; b.hitCeil = true; break; }
      }
      b.y = ny;
    },
    overLadder(m, b) {
      const T = S.TILE, tx = Math.floor((b.x + b.w / 2) / T);
      const y0 = Math.floor(b.y / T), y1 = Math.floor((b.y + b.h - 0.01) / T);
      for (let ty = y0; ty <= y1; ty++) { const t = S.tileAt(m, tx, ty); if (t === 2 || t === 4) return tx; }
      return -1;
    },
    ladderBelow(m, b) {
      const T = S.TILE, tx = Math.floor((b.x + b.w / 2) / T), ty = Math.floor((b.y + b.h + 1) / T);
      return S.tileAt(m, tx, ty) === 4 ? tx : -1;
    },
    onOneWay(m, b) {
      const T = S.TILE, ty = Math.floor((b.y + b.h + 1) / T);
      const x0 = Math.floor(b.x / T), x1 = Math.floor((b.x + b.w - 0.01) / T);
      let any = false;
      for (let tx = x0; tx <= x1; tx++) { const t = S.tileAt(m, tx, ty); if (t === 1) return false; if (t === 3 || t === 4) any = true; }
      return any;
    },

    // Local player movement. i: {l,r,u,d,jPress,jHold}. st: stats.
    stepPlayer(m, p, i, dt, st) {
      if (p.root > 0) { p.root -= dt; i = { jHold: false }; } // grasping hands hold you in place
      const T = S.TILE, speed = st.speed, dir = (i.r ? 1 : 0) - (i.l ? 1 : 0);
      const upEdge = i.u && !p.prevU; p.prevU = i.u;
      if (p.dash > 0) {
        p.dash -= dt; p.vx = p.dvx; p.vy = p.dvy;
        S.moveBody(m, p, dt, false, true);
        if (p.hitWallL || p.hitWallR || p.hitCeil || p.onGround) p.dash = 0;
        return;
      }
      const lc = S.overLadder(m, p), lb = S.ladderBelow(m, p);
      if (p.move === 'fly' && !p.ladder) {
        // Limited hover: thrusting up burns fuel; it only refills while standing on something.
        const maxFuel = S.WISP_FUEL + 0.35 * st.airJumps;
        if (p.fuel === undefined) p.fuel = maxFuel;
        if (p.onGround) p.fuel = Math.min(maxFuel, p.fuel + dt * 1.2);
        const up = i.u || i.jHold;
        p.vx = S.approach(p.vx, dir * speed, 900 * dt);
        if (up && p.fuel > 0) { p.fuel = Math.max(0, p.fuel - dt); p.vy = S.approach(p.vy, -speed, 900 * dt); }
        else if (i.d) p.vy = S.approach(p.vy, speed * 1.6, 900 * dt);
        else if (p.fuel > 0) p.vy = S.approach(p.vy, 45, 600 * dt);              // gentle drift down
        else p.vy = Math.min(S.MAXFALL, p.vy + S.GRAV * dt);                      // out of fuel: fall
        if (i.d && p.onGround && S.onOneWay(m, p)) p.drop = 0.2;
        p.drop = Math.max(0, (p.drop || 0) - dt);
        S.moveBody(m, p, dt, true, p.drop > 0 || (i.d && !p.onGround));
        if (i.u && lc >= 0 && !p.onGround && p.fuel <= 0) { p.ladder = true; p.x = lc * T + T / 2 - p.w / 2; p.vx = 0; }
        return;
      }
      if (!p.ladder && ((i.u && lc >= 0) || (i.d && (lb >= 0 || (lc >= 0 && !p.onGround))))) {
        p.ladder = true; p.cling = null;
        const col = lc >= 0 ? lc : lb;
        p.x = col * T + T / 2 - p.w / 2; p.vx = 0;
        if (lc < 0) p.y += 2;
      }
      if (p.ladder) {
        if (S.overLadder(m, p) < 0) p.ladder = false;
        else if (i.jPress) { p.ladder = false; p.vy = -S.JUMPV * 0.8; p.jumps = st.airJumps; }
        else {
          p.vy = ((i.d ? 1 : 0) - (i.u ? 1 : 0)) * speed * 0.8;
          p.vx = 0;
          if (dir !== 0 && !i.u && !i.d) { p.ladder = false; p.vx = dir * speed * 0.6; }
          else {
            S.moveBody(m, p, dt, false, false);
            if (p.onGround && i.d) p.ladder = false;
            return;
          }
        }
      }
      if (p.move === 'stick') {
        const tl = S.rectHits(m, p.x - 1, p.y + 1, p.w, p.h - 2);
        const tr = S.rectHits(m, p.x + 1, p.y + 1, p.w, p.h - 2);
        const tc = S.rectHits(m, p.x + 1, p.y - 1, p.w - 2, p.h);
        if (p.cling === 'L' || p.cling === 'R') {
          const side = p.cling === 'L' ? -1 : 1, touching = side < 0 ? tl : tr, away = side < 0 ? i.r : i.l;
          if (i.jPress) { p.cling = null; p.vx = -side * speed * 1.4; p.vy = -S.JUMPV * 0.85; p.jumps = st.airJumps; S.moveBody(m, p, dt, true, false); return; }
          if (tc && i.u && away) p.cling = 'C';
          else if (!touching || away || (p.onGround && i.d)) p.cling = null;
          else { p.vx = side * 20; p.vy = ((i.d ? 1 : 0) - (i.u ? 1 : 0)) * speed * 0.85; S.moveBody(m, p, dt, true, false); return; }
        }
        if (p.cling === 'C') {
          if (!tc || !i.u || i.jPress) p.cling = null;
          else {
            p.vy = -20; p.vx = dir * speed * 0.8;
            S.moveBody(m, p, dt, true, false);
            if (dir < 0 && tl) p.cling = 'L'; else if (dir > 0 && tr) p.cling = 'R';
            return;
          }
        }
        if (!p.cling) {
          if (tl && i.l && (!p.onGround || i.u)) p.cling = 'L';
          else if (tr && i.r && (!p.onGround || i.u)) p.cling = 'R';
          else if (tc && i.u && !p.onGround) p.cling = 'C';
          if (p.cling) { p.vx = 0; p.vy = 0; return; }
        }
      }
      // biome footing: water slows and lets you swim, ice is slippery
      const wet = m.water && m.water.length ? S.inWater(m, p) : false;
      p.wet = wet;
      const acc = p.onGround ? (m.ice ? (dir ? 420 : 150) : 1400) : (wet ? 500 : 800);
      p.vx = S.approach(p.vx, dir * speed * (wet ? (wet === 2 ? 0.4 : 0.62) : 1), acc * dt);
      if (m.float) p.vy = S.approach(p.vy, i.d ? 45 : -70, 320 * dt); // the abyss lets go: drift up (hold down to sink)
      else p.vy = Math.min(wet ? 110 : S.MAXFALL, p.vy + S.GRAV * (wet ? 0.45 : 1) * dt);
      if (st.glide && i.jHold && p.vy > 35) p.vy = 35;
      if (p.onGround) { p.jumps = st.airJumps; p.coyote = 0.09; } else p.coyote = (p.coyote || 0) - dt;
      const jumpPressed = i.jPress || (upEdge && lc < 0);
      if (jumpPressed) {
        if (p.coyote > 0) { p.vy = -S.JUMPV; p.coyote = 0; }
        else if (p.jumps > 0) { p.vy = -S.JUMPV * 0.9; p.jumps--; }
        else if (wet) p.vy = -S.JUMPV * 0.62; // swim stroke
      }
      if (i.d && p.onGround && S.onOneWay(m, p)) p.drop = 0.2;
      p.drop = Math.max(0, (p.drop || 0) - dt);
      const belt = m.belts && p.onGround ? S.beltAt(m, p) : 0;
      const push = belt * 55 + (m.wind || 0) * (p.onGround ? 0.8 : 1);
      if (push) {
        p.vx += push;
        S.moveBody(m, p, dt, true, p.drop > 0);
        if (!p.hitWallL && !p.hitWallR) p.vx -= push;
      } else S.moveBody(m, p, dt, true, p.drop > 0);
      if (m.plats) S.ridePlats(m, p, i);
    },
    // moving platforms (one-way, from above): m.plats = [{x, y, w, dx, dy}] where dx/dy is this step's motion
    ridePlats(m, p, i) {
      const feet = p.y + p.h;
      if (p.ride != null) {
        const q = m.plats[p.ride];
        if (q && p.vy >= 0 && !(i.d && i.jPress) && p.x + p.w > q.x && p.x < q.x + q.w && Math.abs(feet - (q.y - q.dy)) < 4) {
          const nx = p.x + q.dx;
          if (!S.rectHits(m, nx, q.y - p.h, p.w, p.h)) p.x = nx;
          if (!S.rectHits(m, p.x, q.y - p.h, p.w, p.h)) { p.y = q.y - p.h; p.vy = 0; p.onGround = true; return; }
        }
        p.ride = null;
      }
      if (p.vy < 0 || p.drop > 0) return;
      for (let k = 0; k < m.plats.length; k++) {
        const q = m.plats[k];
        if (p.x + p.w <= q.x || p.x >= q.x + q.w) continue;
        const was = feet - p.vy * S.DT - Math.max(0, q.dy);
        if (feet >= q.y - 1 && was <= q.y + 3 && feet <= q.y + 8) {
          if (S.rectHits(m, p.x, q.y - p.h, p.w, p.h)) continue;
          p.y = q.y - p.h; p.vy = 0; p.onGround = true; p.ride = k; return;
        }
      }
    },
    // water pools: [x0, y0, x1, y1] in pixels; a body is in when its middle is under the surface
    inWater(m, b) {
      const cx = b.x + b.w / 2, cy = b.y + b.h * 0.55;
      for (const w of m.water) if (cx > w[0] && cx < w[2] && cy > w[1] && b.y < w[3]) return w[4] ? 2 : 1; // 2: freezing water
      return 0;
    },
    // conveyor belts: [x0, x1, y (floor top), dir]
    beltAt(m, b) {
      const cx = b.x + b.w / 2, feet = b.y + b.h;
      for (const k of m.belts) if (cx > k[0] && cx < k[1] && Math.abs(feet - k[2]) < 2) return k[3];
      return 0;
    },
  };
  // ---------- clocked hazards: server and client read the same numbers off the same clock ----------
  const fr = (t, h) => (((t + h.ph) % h.per) + h.per) % h.per; // where in its cycle a hazard is
  const hsh = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  S.HZC = {
    // gear crusher: rests, ticks (shudders), slams down, holds, winds back up. Returns 0..1 extension and the phase
    crush(h, t) {
      const u = fr(t, h), P = h.per;
      if (u < P - 1.6) return [0, 0];
      if (u < P - 0.9) return [0, 1];                                   // tick tick tick
      if (u < P - 0.8) return [(u - (P - 0.9)) / 0.1, 2];               // SLAM
      if (u < P - 0.45) return [1, 2];
      return [1 - (u - (P - 0.45)) / 0.45, 3];                          // winding back
    },
    // moving platform: eases back and forth along its track; returns its top-left corner
    plat(h, t) { const u = 0.5 - 0.5 * Math.cos(2 * Math.PI * (t + h.ph) / h.per); return [h.x0 + (h.x1 - h.x0) * u, h.y0 + (h.y1 - h.y0) * u]; },
    // grasping hands: ripples (warning), then they burst out and grab. 0 idle, 1 warn (k), 2 grab (k)
    hands(h, t) { const u = fr(t, h), P = h.per; return u < P - 2.2 ? [0, 0] : u < P - 1.2 ? [1, (u - (P - 2.2))] : [2, (u - (P - 1.2))]; },
    // haunted pages: a swarm drifting on a slow loop through the room
    page(h, t) { return [h.cx + h.ax * Math.sin(h.w1 * t + h.ph), h.cy + h.ay * Math.sin(h.w2 * t + h.ph * 1.7)]; },
    // arrow wall: a glint, then a volley of three; returns [glint 0..1 or -1, [arrow x offsets along its path]]
    ARROW_V: 330,
    arrows(h, t) {
      const u = fr(t, h), out = [];
      for (const f of [1, 1.18, 1.36]) { const d = (u - f) * S.HZC.ARROW_V; if (d >= 0 && d <= h.len) out.push(d); }
      return [u < 1 ? u : -1, out];
    },
    // falling debris: a shadow grows on the floor, then the rock drops. [0 idle | 1 shadow k | 2 falling y]
    DEB_WARN: 1.3,
    debris(h, t) {
      const u = fr(t, h), w = S.HZC.DEB_WARN;
      if (u < w) return [1, u / w];
      const y = h.y0 + 450 * (u - w) * (u - w);
      return y < h.fy ? [2, y] : [0, 0];
    },
    // blizzard: a howl (warning) then ~4s of wind one way or the other. Returns [push px/s, warning 0..1]
    gust(z, t) {
      if (!z) return [0, 0];
      const c = Math.floor((t + z.ph) / z.per), u = (t + z.ph) - c * z.per, dir = hsh(c + z.ph) < 0.5 ? -1 : 1;
      if (u < z.per - 5.5) return [0, 0];
      if (u < z.per - 4) return [0, dir * (u - (z.per - 5.5)) / 1.5];
      const k = Math.min(1, (u - (z.per - 4)) / 0.4, (z.per - u) / 0.4);
      return [dir * 95 * k, 0];
    },
    // the Velvet Abyss lets go of you now and then: [0 | 1 warning | 2 floating, seconds left]
    float(z, t) {
      if (!z) return [0, 0];
      const c = Math.floor((t + z.ph) / z.per), u = (t + z.ph) - c * z.per, at = 3 + hsh(c * 3.1 + z.ph) * (z.per - 12);
      if (u < at || u > at + 6.2) return [0, 0];
      return u < at + 1.2 ? [1, at + 1.2 - u] : [2, at + 6.2 - u];
    },
  };
  // ---------- legacy: achievements, skins, mastery (the server scores these; the client shows them) ----------
  S.LORE_N = 12;
  // k: the profile stat it counts (lore = journal fragments read), n: the goal
  S.ACH = [
    { id: 'stage3', name: 'Going Down', desc: 'Reach stage 3', k: 'best', n: 3 },
    { id: 'stage6', name: 'Into the Throat', desc: 'Reach stage 6', k: 'best', n: 6 },
    { id: 'stage12', name: 'Rock Bottom', desc: 'Reach stage 12', k: 'best', n: 12 },
    { id: 'descent2', name: 'Second Descent', desc: 'Reach stage 13 and start the descent again', k: 'best', n: 13 },
    { id: 'butcher', name: 'Butcher', desc: 'Slay 1,000 monsters (all runs)', k: 'kills', n: 1000 },
    { id: 'hoard', name: 'Dragon\'s Hoard', desc: 'Earn 10,000 gold (all runs)', k: 'gold', n: 10000 },
    { id: 'secret', name: 'Spelunker', desc: 'Blow open a secret room', k: 'secrets', n: 1 },
    { id: 'alchemy', name: 'Alchemist', desc: 'Trigger 5 synergies (all runs)', k: 'syn', n: 5 },
    { id: 'scholar', name: 'Scholar', desc: 'Read a lore tablet', k: 'lore', n: 1 },
    { id: 'stacked', name: 'Stacked', desc: 'Hold 30 items in one run', k: 'items', n: 30 },
    { id: 'angel', name: 'Guardian Angel', desc: 'Revive fallen friends 10 times (all runs)', k: 'revives', n: 10 },
    { id: 'veteran', name: 'Veteran', desc: 'Finish 25 runs', k: 'runs', n: 25 },
    { id: 'truth', name: 'The Truth Below', desc: 'Complete the Cartographer\'s journal', k: 'lore', n: 12 },
  ];
  // skin index -> the achievement that unlocks it (matches the client's SKIN_DEFS)
  S.SKIN_ACH = [null, 'stage3', 'butcher', 'secret', 'hoard', 'alchemy', 'stage6', 'truth'];
  // Hero mastery: XP per hero (1 per kill, 25 per stage cleared). At MAST_XP the alternate ability unlocks.
  S.MAST_XP = 300;
  S.MAST_RANKS = [300, 1000, 2500, 5000, 10000];
  S.ALTS2 = {
    brute: { name: 'Bull Rush', icon: '➤', desc: 'Charge forward, trampling everything in your way and flinging it aside' },
    stalker: { name: 'Shred', icon: '✺', desc: 'A whirl of claws that rips everything around you three times' },
    wisp: { name: 'Sunburst', icon: '☀', desc: 'Ten burning fireballs burst out in every direction' },
    gunner: { name: 'Rocket Salvo', icon: '➹', desc: 'Three rockets fanned out in front of you' },
    ninja: { name: 'Smoke Bomb', icon: '☁', desc: 'Vanish for 3s; nearby monsters are dazed and stop attacking' },
    tinker: { name: 'Mine Layer', icon: '✱', desc: 'Lob three bouncing mines that blow up on contact' },
    hexer: { name: 'Soul Drain', icon: '♥', desc: 'Drain every monster near you, healing for each one' },
    archer: { name: 'Ballista Bolt', icon: '⟹', desc: 'One huge bolt that pierces everything in a line' },
    lumberjack: { name: 'Whirlwind', icon: '↻', desc: 'Spin with your axe: hits and knocks back everything on both sides' },
  };
  // Ultimates: charged by kills (bosses count for 10), fired with the Ultimate button
  S.ULT_N = 30;
  S.MAGPIE_R = 240;
  S.BELL_MAX = 20; // Gravecaller's Bell: most dead raised at once (and most servants kept) // how far from its owner the magpie will fly to peck
  S.ULTS = {
    brute: { name: 'Earthquake', icon: '⛰', desc: 'The ground splits: every monster near you is hit hard and thrown into the air' },
    stalker: { name: 'Blood Frenzy', icon: '🩸', time: 8, desc: '8s of frenzy: 80% faster attacks and every hit heals you' },
    wisp: { name: 'Supernova', icon: '✹', desc: 'You explode like a small sun, burning everything around you' },
    gunner: { name: 'Bullet Hell', icon: '⁂', time: 6, desc: '6s of triple fire rate' },
    ninja: { name: 'Thousand Cuts', icon: '⚔', desc: 'Strike up to 12 monsters around you in an instant' },
    tinker: { name: 'Siege Works', icon: '⚙', desc: 'Deploy three extra turrets around you for 20s' },
    hexer: { name: 'Doom', icon: '☠', desc: 'Curse and wither every monster in sight' },
    archer: { name: 'Arrow Storm', icon: '☔', desc: 'Arrow Rain on the six nearest monsters at once' },
    lumberjack: { name: 'Timberfall', icon: '🪓', desc: 'Twelve spinning axes fly out in every direction, cutting through everything' },
  };
  // Shrines: one or two per stage, used with Open / take
  S.SHRINES = [
    { name: 'Gamble Shrine', col: '#ffcf40', desc: 'Pay gold for a random item (it might be junk, it might be a relic)' },
    { name: 'Shrine of Wrath', col: '#ff3a30', desc: 'Anger the pit: this stage\'s Hellgate boss is an enraged elite, but drops double loot' },
    { name: 'Blood Shrine', col: '#c01848', desc: 'Pay 20% of your max health to reroll one of your items into another' },
  ];
  // Second Descent: after stage 12 the biomes loop, and each loop stacks another curse on the monsters
  S.DESCENT = 12;
  S.CURSES = [
    { id: 'iron', icon: '🪨', col: '#a0a0b0', name: 'Ironhide', desc: 'monsters +50% health' },
    { id: 'blood', icon: '🌕', col: '#ff4040', name: 'Bloodmoon', desc: 'monsters +35% damage' },
    { id: 'swarm', icon: '🦇', col: '#c080ff', name: 'Swarm', desc: '+35% more monsters' },
    { id: 'haste', icon: '💨', col: '#80e0ff', name: 'Haste', desc: 'monsters +20% speed' },
    { id: 'elite', icon: '👑', col: '#ffcf40', name: 'Crowned', desc: 'many more elites' },
    { id: 'greed', icon: '💰', col: '#7cff6a', name: 'Greed', desc: '+50% gold (a small mercy)' },
  ];
  S.descentOf = (stage) => Math.floor((stage - 1) / S.DESCENT) + 1;
  S.themeOf = (i) => (i === S.THRONE_TI ? S.THRONE : S.THEMES[i]);
  S.themeIx = (th) => (th === S.THRONE ? S.THRONE_TI : S.THEMES.indexOf(th));
  // End-of-run awards
  S.AWARDS = {
    mvp: { name: 'MVP', icon: '👑', desc: 'highest score' },
    shield: { name: 'Human Shield', icon: '🛡', desc: 'took the most damage' },
    rat: { name: 'Pack Rat', icon: '🎒', desc: 'carried the most items' },
    butcher: { name: 'Butcher', icon: '🔪', desc: 'most kills' },
    cat: { name: 'Fat Cat', icon: '💰', desc: 'earned the most gold' },
    angel: { name: 'Guardian Angel', icon: '😇', desc: 'revived the most friends' },
    heavy: { name: 'Heavy Hitter', icon: '💥', desc: 'biggest single hit' },
    ghost: { name: 'Ghost', icon: '💀', desc: 'died the most' },
  };

  S.CLASS_KEYS = Object.keys(S.CLASSES);
  S.ITEM_KEYS = Object.keys(S.ITEMS).filter((k) => !S.ITEMS[k].relic);
  S.RELIC_KEYS = Object.keys(S.ITEMS).filter((k) => S.ITEMS[k].relic);
  S.EQUIP_KEYS = Object.keys(S.EQUIP);
  S.GUN_KEYS = Object.keys(S.GUNS);
  S.ENEMY_KEYS = Object.keys(S.ENEMIES);

  if (typeof module !== 'undefined' && module.exports) module.exports = S;
  else root.SHARED = S;
})(typeof window !== 'undefined' ? window : globalThis);
