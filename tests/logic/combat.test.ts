import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { initial } from '../../src/core/SaveManager.js';
import type { CharacterId } from '../../src/data/characters.js';
import type { Rarity } from '../../src/data/types.js';
import type { WeaponId } from '../../src/data/weapons.js';
import {
  applyUpgradeChoice,
  axeCount,
  createGame,
  damage,
  die,
  finishUpgrade,
  fire,
  generateUpgradeOptions,
  hurt,
  kill,
  passiveDescription,
  pickup,
  rollRarity,
  spawnEnemy,
  step,
} from '../../src/gameplay/Simulation.js';
import type { Enemy, GameState, SaveData, StepInput, Viewport } from '../../src/gameplay/Simulation.js';

const viewport: Viewport = { w: 1280, h: 720 };
const idle: StepInput = { keys: {}, joy: { x: 0, y: 0 } };

function boot(charId: CharacterId = 'warrior') {
  const save = initial();
  const game = createGame(charId, save);
  return { save, game };
}

function holdSpawns(game: GameState) {
  game.spawn = 99;
  game.reinforce = 99;
  game.eliteSpawn = 99;
  game.hazardSpawn = 99;
  game.bossSpawn = 99;
  game.bossSpawned = true;
}

function sealObstacles(game: GameState) {
  for (let x = -8; x <= 8; x++) {
    for (let y = -8; y <= 8; y++) game.destroyed.add(x + ',' + y);
  }
  game.obstacles.clear();
}

function fakeEnemy(partial: Partial<Enemy> = {}): Enemy {
  return {
    x: 0,
    y: 0,
    type: 'grunt',
    hp: 1,
    maxHp: 1,
    speed: 0,
    radius: 14,
    damage: 0,
    hit: 0,
    dead: false,
    axeHit: 0,
    kx: 0,
    ky: 0,
    ...partial,
  };
}

describe('simulation source', () => {
  it('does not touch browser storage', () => {
    const source = readFileSync(new URL('../../src/gameplay/Simulation.ts', import.meta.url), 'utf8');
    expect(source.includes('localStorage')).toBe(false);
  });
});

describe('createGame', () => {
  it('characters have different starting builds', () => {
    const mage = boot('mage');
    expect(mage.game.hp).toBe(85);
    expect(mage.game.weapons.missile).toBeTruthy();
    const ranger = boot('ranger');
    expect(ranger.game.weapons.dagger).toBeTruthy();
    expect(ranger.game.crit).toBe(0.15);
    const warrior = boot('warrior');
    expect(warrior.game.hp).toBe(135);
    expect(warrior.game.speed).toBe(115);
    expect(warrior.game.crit).toBe(0);
    expect(warrior.game.x).toBe(0);
    expect(warrior.game.y).toBe(0);
  });
});

describe('movement', () => {
  it('accepts keyboard and negative speed', () => {
    const { game, save } = boot();
    game.enemies = [];
    game.spawn = 999;
    const input: StepInput = { keys: { d: true }, joy: { x: 0, y: 0 } };
    step(game, 0.05, input, viewport, save);
    expect(game.x).toBe(5.75);
    game.x = 0;
    game.speed = -100;
    step(game, 0.05, input, viewport, save);
    expect(game.x).toBe(-5);
  });

  it('virtual joystick moves on +x', () => {
    const { game, save } = boot();
    game.enemies = [];
    holdSpawns(game);
    step(game, 0.05, { keys: {}, joy: { x: 1, y: 0 } }, viewport, save);
    expect(game.x).toBeCloseTo(115 * 0.05, 8);
    expect(game.y).toBe(0);
  });
});

describe('kill and recycle', () => {
  it('respawn after recycle resets enemy state', () => {
    const { game, save } = boot();
    game.weapons = {};
    holdSpawns(game);
    for (const enemy of game.enemies) kill(game, enemy, save);
    step(game, 0.05, idle, viewport, save);
    spawnEnemy(game, 'grunt', true, 0);
    expect(game.enemies[0].dead).toBe(false);
    expect(game.enemies[0].hp).toBe(game.enemies[0].maxHp);
  });

  it('recycled enemies do not retain knockback', () => {
    const { game, save } = boot();
    game.weapons = {};
    holdSpawns(game);
    game.enemies[0].kx = 550;
    game.enemies[0].ky = 200;
    kill(game, game.enemies[0], save);
    step(game, 0.05, idle, viewport, save);
    spawnEnemy(game, 'grunt', true, 0);
    const spawned = game.enemies[game.enemies.length - 1];
    expect(spawned.kx).toBe(0);
    expect(spawned.ky).toBe(0);
  });

  it('continuous respawn across repeated clears', () => {
    const { game, save } = boot();
    game.weapons = {};
    game.armor = 1;
    const counts: number[] = [];
    for (let i = 0; i < 12; i++) {
      for (const enemy of game.enemies) kill(game, enemy, save);
      for (let j = 0; j < 40; j++) step(game, 0.05, idle, viewport, save);
      counts.push(game.enemies.filter((enemy) => !enemy.dead).length);
    }
    expect(counts.every((count) => count > 0)).toBe(true);
  });
});

describe('spawn caps', () => {
  it('monster limits by quality and independent elite cap', () => {
    const { game, save } = boot();
    game.weapons = {};
    game.armor = 1;
    save.settings.quality = 'low';
    for (let i = 0; i < 2000; i++) step(game, 0.05, idle, viewport, save);
    const normals = game.enemies.filter((enemy) => enemy.type !== 'elite' && !enemy.dead).length;
    const elites = game.enemies.filter((enemy) => enemy.type === 'elite' && !enemy.dead).length;
    expect(normals).toBeLessThanOrEqual(65);
    expect(elites).toBeLessThanOrEqual(5);
    expect(elites).toBeGreaterThan(0);
  });

  it('elite despawn preserves experience gem', () => {
    const { game, save } = boot();
    game.weapons = {};
    game.enemies = [];
    holdSpawns(game);
    spawnEnemy(game, 'elite', true, 0);
    game.enemies[0].x = game.x + 2300;
    step(game, 0.05, idle, viewport, save);
    expect(game.gems.some((gem) => gem.value === 25)).toBe(true);
  });
});

describe('weapons', () => {
  it('axeCount gains one projectile per level and four on evolution', () => {
    for (let level = 1; level <= 7; level++) {
      expect(axeCount({ level, evolved: false })).toBe(level + 1);
    }
    expect(axeCount({ level: 7, evolved: true })).toBe(12);
  });

  it('all weapon types attack targets', () => {
    const ids: WeaponId[] = ['missile', 'dagger', 'aura', 'chain', 'nova', 'frost'];
    for (const id of ids) {
      const { game, save } = boot();
      game.enemies = [];
      spawnEnemy(game, 'elite', true, 0);
      game.enemies[0].x = game.x + 40;
      game.enemies[0].y = game.y;
      const hp0 = game.enemies[0].hp;
      fire(game, id, { level: 1, evolved: false, timer: 0 }, save);
      if (id === 'aura' || id === 'chain') {
        expect(game.enemies[0].hp, id).toBeLessThan(hp0);
      } else {
        expect(game.bullets.length, id).toBeGreaterThan(0);
      }
      if (id === 'aura') expect(game.enemies[0].hp).toBe(hp0 - 9);
      if (id === 'chain') expect(game.enemies[0].hp).toBe(hp0 - 27);
      if (id === 'dagger') {
        expect(game.bullets[0].damage).toBe(18);
        expect(game.bullets[0].vx).toBe(420);
        expect(game.bullets[0].homing).toBe(false);
      }
      if (id === 'missile') {
        expect(game.bullets[0].damage).toBe(30);
        expect(game.bullets[0].vx).toBe(280);
        expect(game.bullets[0].homing).toBe(true);
      }
      if (id === 'nova') {
        expect(game.bullets).toHaveLength(6);
        expect(game.bullets[0].damage).toBe(18);
      }
      if (id === 'frost') {
        expect(game.bullets[0].damage).toBe(30);
        expect(game.bullets[0].homing).toBe(false);
        expect(game.bullets[0].color).toBe('#b1dff2');
      }
    }
  });
});

describe('damage and death', () => {
  it('hurt grants invincibility frames', () => {
    const { game, save } = boot();
    hurt(game, 10, save);
    const hpAfter = game.hp;
    expect(hpAfter).toBe(125);
    hurt(game, 10, save);
    expect(game.hp).toBe(hpAfter);
    expect(game.inv).toBe(0.65);
  });

  it('armor above 100% never heals or exceeds max HP', () => {
    const { game, save } = boot();
    game.armor = 1.5;
    game.hp = game.maxHp - 5;
    hurt(game, 100, save);
    expect(game.hp).toBe(game.maxHp - 5);
    expect(game.armor).toBe(1.5);
  });

  it('death blocks later kills and healing', () => {
    const { game, save } = boot();
    game.hp = 0;
    die(game, save);
    const before = game.kills;
    kill(game, fakeEnemy(), save);
    damage(game, fakeEnemy(), 100, save);
    expect(game.kills).toBe(before);
    expect(game.dead).toBe(true);
    expect(game.phase).toBe('dead');
  });

  it('negative lifesteal can kill and does not resurrect', () => {
    const { game, save } = boot();
    game.hp = 1;
    game.leech = -2;
    kill(game, game.enemies[0], save);
    game.leech = 100;
    kill(game, game.enemies[1], save);
    expect(game.dead).toBe(true);
    expect(game.hp).toBeLessThanOrEqual(0);
  });

  it('settlement records coins, best and codex without storage', () => {
    const save = initial();
    for (let i = 0; i < 5; i++) {
      const game = createGame('warrior', save);
      game.t = 50 + i;
      game.kills = 20;
      die(game, save);
    }
    expect(save.best).toBe(54);
    expect(save.coins).toBe(35);
    expect(save.seenMonsters).toContain('grunt');
    expect(save.seenWeapons).toContain('axe');
  });
});

describe('pickups', () => {
  it('refresh durations and cannot revive the dead', () => {
    const { game, save } = boot();
    pickup(game, { type: 'magnet' }, save);
    game.magnet = 2;
    pickup(game, { type: 'magnet' }, save);
    pickup(game, { type: 'berserk' }, save);
    pickup(game, { type: 'freeze' }, save);
    expect(game.magnet).toBe(10);
    expect(game.berserk).toBe(10);
    expect(game.freeze).toBe(2);
    game.hp = 0;
    die(game, save);
    const hp = game.hp;
    pickup(game, { type: 'heal' }, save);
    expect(game.hp).toBe(hp);
    expect(game.dead).toBe(true);
  });

  it('bomb kills ordinary enemies and damages elite proportionally', () => {
    const { game, save } = boot();
    game.enemies = [];
    spawnEnemy(game, 'grunt', true, 0);
    spawnEnemy(game, 'elite', true, 1);
    const elite = game.enemies[1];
    pickup(game, { type: 'bomb' }, save);
    expect(game.enemies[0].dead).toBe(true);
    expect(elite.hp).toBeLessThanOrEqual(elite.maxHp * 0.4 + 1e-8);
  });
});

describe('contact and chase', () => {
  it('knocks back nearby enemies and lets the player escape', () => {
    const { game, save } = boot();
    game.weapons = {};
    game.enemies = [];
    holdSpawns(game);
    sealObstacles(game);
    spawnEnemy(game, 'runner', true, 0);
    game.enemies[0].x = 10;
    game.enemies[0].y = 0;
    const input: StepInput = { keys: { a: true }, joy: { x: 0, y: 0 } };
    step(game, 0.05, input, viewport, save);
    const afterHit = game.hp;
    const impulse = game.enemies[0].kx;
    for (let i = 0; i < 30; i++) step(game, 0.05, input, viewport, save);
    expect(impulse).toBeGreaterThan(0);
    expect(game.hp).toBe(afterHit);
    expect(game.enemies[0].x - game.x).toBeGreaterThan(50);
  });

  it('chasing enemy is slower than ordinary player movement', () => {
    const { game, save } = boot();
    game.weapons = {};
    game.enemies = [];
    holdSpawns(game);
    sealObstacles(game);
    spawnEnemy(game, 'runner', true, 0);
    game.enemies[0].x = 300;
    game.enemies[0].y = 0;
    game.enemies[0].speed = 200;
    for (let i = 0; i < 20; i++) step(game, 0.05, idle, viewport, save);
    const traveled = 300 - game.enemies[0].x;
    expect(traveled).toBeLessThanOrEqual(92.01);
    expect(traveled).toBeLessThan(game.speed);
  });
});

describe('experience and upgrades', () => {
  it('experience pickup levels once and is not collected twice', () => {
    const { game, save } = boot();
    game.weapons = {};
    game.enemies = [];
    holdSpawns(game);
    game.xp = 7;
    game.gems = [{ x: game.x, y: game.y, value: 2, life: 50 }];
    step(game, 0.05, idle, viewport, save);
    expect(game.phase).toBe('upgrade');
    expect(game.xp).toBe(1);
    expect(game.level).toBe(2);
    expect(game.next).toBe(20);
    finishUpgrade(game, save);
    step(game, 0.05, idle, viewport, save);
    expect(game.xp).toBe(1);
    expect(game.phase).toBe('playing');
  });

  it('offers three unique options', () => {
    const { game, save } = boot();
    const options = generateUpgradeOptions(game, save);
    expect(options).toHaveLength(3);
    expect(new Set(options.map((choice) => choice.type + ':' + choice.id)).size).toBe(3);
  });

  it('excludes maxed passive and triggers epic pity', () => {
    const { game, save } = boot();
    game.passives.area = 8;
    game.pity = 4;
    const options = generateUpgradeOptions(game, save);
    expect(options.some((choice) => choice.type === 'passive' && choice.id === 'area')).toBe(false);
    expect(options.some((choice) => choice.rarity === '史诗' || choice.rarity === '传说')).toBe(true);
    expect(game.pity).toBe(0);
  });

  it('contract lowers speed and a second contract closes the offer', () => {
    const { game, save } = boot();
    game.phase = 'upgrade';
    applyUpgradeChoice(game, { type: 'contract', id: 'still', rarity: '史诗' }, save);
    expect(game.speed).toBe(115 - 180);
    game.contracts.push('blood');
    const options = generateUpgradeOptions(game, save);
    expect(options.some((choice) => choice.type === 'contract')).toBe(false);
  });

  it('weapon evolution remains evolved', () => {
    const { game, save } = boot();
    game.weapons.axe!.level = 7;
    game.passives.area = 1;
    game.phase = 'upgrade';
    applyUpgradeChoice(game, { type: 'evolve', id: 'axe', rarity: '传说' }, save);
    delete game.passives.area;
    expect(game.weapons.axe!.evolved).toBe(true);
  });

  it('full weapon bar asks for a replacement before swapping', () => {
    const { game, save } = boot();
    game.weapons = {
      axe: { level: 1, evolved: false, timer: 0 },
      missile: { level: 1, evolved: false, timer: 0 },
      dagger: { level: 1, evolved: false, timer: 0 },
      aura: { level: 1, evolved: false, timer: 0 },
      chain: { level: 1, evolved: false, timer: 0 },
      nova: { level: 1, evolved: false, timer: 0 },
    };
    game.phase = 'upgrade';
    const blocked = applyUpgradeChoice(game, { type: 'weapon', id: 'frost', rarity: '普通' }, save);
    expect(blocked).toEqual({ applied: false, needsReplace: true });
    expect(game.weapons.frost).toBeUndefined();
    const applied = applyUpgradeChoice(
      game,
      { type: 'weapon', id: 'frost', rarity: '普通', replace: 'axe' },
      save,
    );
    expect(applied.applied).toBe(true);
    expect(Object.keys(game.weapons)).toHaveLength(6);
    expect(game.weapons.frost?.level).toBe(1);
    expect(game.weapons.axe).toBeUndefined();
  });

  it('rarity scales passive effects and descriptions', () => {
    const cases: [Rarity, number][] = [
      ['普通', 1],
      ['稀有', 1.5],
      ['史诗', 2],
      ['传说', 3],
    ];
    for (const [rarity, m] of cases) {
      const { game, save } = boot();
      game.phase = 'upgrade';
      applyUpgradeChoice(game, { type: 'passive', id: 'damage', rarity }, save);
      expect(game.damage).toBe(1 + 0.25 * m);
      expect(passiveDescription('damage', rarity)).toContain(String(25 * m));
    }
  });
});

describe('rollRarity', () => {
  it('rolls all four tiers', () => {
    const random = vi.spyOn(Math, 'random');
    try {
      for (const [value, expected] of [
        [0.9, '普通'],
        [0.2, '稀有'],
        [0.05, '史诗'],
        [0.005, '传说'],
      ] as const) {
        random.mockReturnValue(value);
        expect(rollRarity(0)).toBe(expected);
      }
    } finally {
      random.mockRestore();
    }
  });

  it('luck increases high rarity probability', () => {
    const random = vi.spyOn(Math, 'random');
    try {
      random.mockReturnValue(0.1);
      expect(rollRarity(0)).toBe('稀有');
      expect(rollRarity(10)).toBe('传说');
      random.mockReturnValue(0.2);
      expect(rollRarity(0)).toBe('稀有');
      expect(rollRarity(10)).toBe('史诗');
    } finally {
      random.mockRestore();
    }
  });

  it('luck raises contract appearance chance', () => {
    const { game, save } = boot();
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.3);
    try {
      save.weaponPool = [];
      save.passivePool = [];
      game.luck = 0;
      const noLuck = generateUpgradeOptions(game, save).filter((choice) => choice.type === 'contract').length;
      game.luck = 2;
      game.contracts = [];
      const withLuck = generateUpgradeOptions(game, save).filter((choice) => choice.type === 'contract').length;
      expect(noLuck).toBe(0);
      expect(withLuck).toBeGreaterThan(0);
    } finally {
      random.mockRestore();
    }
  });

  it('luck raises elite drop chance', () => {
    const { game, save } = boot();
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      game.luck = 0;
      kill(game, fakeEnemy({ type: 'elite' }), save);
      const noLuckDrops = game.drops.length;
      game.luck = 3;
      game.dead = false;
      game.phase = 'playing';
      kill(game, fakeEnemy({ type: 'elite' }), save);
      expect(noLuckDrops).toBe(0);
      expect(game.drops.length).toBe(1);
    } finally {
      random.mockRestore();
    }
  });
});
