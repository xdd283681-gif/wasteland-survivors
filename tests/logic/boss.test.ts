import { describe, expect, it, vi } from 'vitest';
import { initial } from '../../src/core/SaveManager.js';
import { BOSS_PHASE2_SPEED_MUL, BOSS_PHASE3_PULSE_DAMAGE, BOSS_SPAWN_AFTER_S, enemyDefs } from '../../src/data/enemies.js';
import {
  createGame,
  kill,
  spawnEnemy,
  step,
  syncBossEvolution,
  type SimulationEnemy,
} from '../../src/gameplay/Simulation.js';
import type { GameState, StepInput, Viewport } from '../../src/gameplay/Simulation.js';

const viewport: Viewport = { w: 1280, h: 720 };
const idle: StepInput = { keys: {}, joy: { x: 0, y: 0 } };

function holdSpawns(game: GameState) {
  game.spawn = 99;
  game.reinforce = 99;
  game.eliteSpawn = 99;
  game.hazardSpawn = 99;
}

describe('boss spawn and stats', () => {
  it('spawnEnemy builds boss with ~800 HP scale and radius 40', () => {
    const save = initial();
    const game = createGame('warrior', save);
    holdSpawns(game);
    game.enemies = [];
    const boss = spawnEnemy(game, 'boss', true, 0);
    expect(boss.type).toBe('boss');
    expect(boss.radius).toBe(40);
    expect(boss.hp).toBeCloseTo(enemyDefs.boss.baseHp, 4);
    expect(boss.hp).toBeGreaterThanOrEqual(750);
  });

  it('spawns exactly one boss after timer and difficulty threshold', () => {
    const save = initial();
    const game = createGame('warrior', save);
    holdSpawns(game);
    expect(game.bossSpawn).toBe(BOSS_SPAWN_AFTER_S);
    expect(game.bossSpawned).toBe(false);

    for (let i = 0; i < Math.ceil(BOSS_SPAWN_AFTER_S / 0.05) + 2; i++) {
      step(game, 0.05, idle, viewport, save);
    }

    const bosses = game.enemies.filter((e) => e.type === 'boss' && !e.dead);
    expect(bosses).toHaveLength(1);
    expect(game.bossSpawned).toBe(true);

    const before = game.enemies.length;
    for (let i = 0; i < 40; i++) step(game, 0.05, idle, viewport, save);
    const bossesAfter = game.enemies.filter((e) => e.type === 'boss' && !e.dead);
    expect(bossesAfter).toHaveLength(1);
    expect(bossesAfter[0]).toBe(bosses[0]);
    expect(game.enemies.length).toBeGreaterThanOrEqual(before);
  });
});

describe('boss combat rewards', () => {
  it('kill boss drops large gem and bonus coins', () => {
    const save = initial();
    const game = createGame('warrior', save);
    holdSpawns(game);
    game.enemies = [];
    const boss = spawnEnemy(game, 'boss', true, 0);
    game.coins = 0;
    game.gems = [];
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    try {
      kill(game, boss, save);
    } finally {
      random.mockRestore();
    }
    expect(game.gems.some((g) => g.value === enemyDefs.boss.gemValue)).toBe(true);
    expect(game.coins).toBe(enemyDefs.boss.coinKill);
  });

  it('boss does not count toward elite five cap', () => {
    const save = initial();
    const game = createGame('warrior', save);
    holdSpawns(game);
    game.enemies = [];
    for (let i = 0; i < 5; i++) spawnEnemy(game, 'elite', true, i);
    spawnEnemy(game, 'boss', true, 5);
    game.eliteSpawn = 0;
    step(game, 0.05, idle, viewport, save);
    const elites = game.enemies.filter((e) => e.type === 'elite' && !e.dead).length;
    expect(elites).toBe(5);
    expect(game.enemies.some((e) => e.type === 'boss' && !e.dead)).toBe(true);
  });
});

describe('boss evolution phases', () => {
  it('enters phase 2 below 60% HP and gains +15% move speed', () => {
    const save = initial();
    const game = createGame('warrior', save);
    holdSpawns(game);
    game.enemies = [];
    const boss = spawnEnemy(game, 'boss', true, 0) as SimulationEnemy;
    const base = boss.baseSpeed!;
    expect(boss.phase).toBe(1);
    expect(boss.speed).toBeCloseTo(base, 4);

    boss.hp = boss.maxHp * 0.55;
    syncBossEvolution(boss);

    expect(boss.phase).toBe(2);
    expect(boss.speed).toBeCloseTo(base * BOSS_PHASE2_SPEED_MUL, 4);

    boss.hp = boss.maxHp * 0.25;
    syncBossEvolution(boss);
    expect(boss.phase).toBe(3);
  });

  it('phase 3 pulses 8 damage every 2s while player is in aura radius', () => {
    const save = initial();
    const game = createGame('warrior', save);
    holdSpawns(game);
    game.enemies = [];
    game.x = 0;
    game.y = 0;
    game.armor = 0;
    game.inv = 0;
    const boss = spawnEnemy(game, 'boss', true, 0) as SimulationEnemy;
    boss.x = 60;
    boss.y = 0;
    boss.hp = boss.maxHp * 0.2;
    syncBossEvolution(boss);
    boss.phasePulse = 0;
    game.freeze = 60;
    game.hp = 200;

    const hp0 = game.hp;
    for (let i = 0; i < Math.ceil(2 / 0.05) + 2; i++) {
      step(game, 0.05, idle, viewport, save);
    }
    expect((boss.phase ?? 1) >= 3).toBe(true);
    expect(game.hp).toBeCloseTo(hp0 - BOSS_PHASE3_PULSE_DAMAGE, 4);
  });
});