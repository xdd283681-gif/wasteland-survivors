// 从 dist/game.js 移植的纯战斗模拟：二维世界坐标，数值与原版一致。
// 不绘制、不碰 DOM、不读写浏览器存储。结算只改内存中的存档对象。

import { ENEMY_CAP_BY_QUALITY, PARTICLE_CAP_BY_QUALITY } from '../core/Config.js';
import { characters } from '../data/characters.js';
import type { CharacterId } from '../data/characters.js';
import { contracts } from '../data/contracts.js';
import type { ContractId } from '../data/contracts.js';
import { passives } from '../data/passives.js';
import type { PassiveId } from '../data/passives.js';
import type {
  ApplyUpgradeResult,
  Bullet,
  DropType,
  Enemy,
  EnemyType,
  GameState,
  Particle,
  Rarity,
  SaveData,
  StepInput,
  UpgradeChoice,
  Viewport,
  WeaponState,
} from '../data/types.js';
import {
  BOSS_MIN_DIFFICULTY,
  BOSS_PHASE2_HP_RATIO,
  BOSS_PHASE2_SPEED_MUL,
  BOSS_PHASE3_AURA_RADIUS,
  BOSS_PHASE3_HP_RATIO,
  BOSS_PHASE3_PULSE_DAMAGE,
  BOSS_PHASE3_PULSE_INTERVAL_S,
  BOSS_SPAWN_AFTER_S,
  enemyDefs,
  type BossPhase,
} from '../data/enemies.js';
import { weapons } from '../data/weapons.js';
import type { WeaponId } from '../data/weapons.js';
import { alloc, clearAllPools, free } from './pools.js';
import type { PoolName } from './pools.js';

/** 运行时 Boss 进化字段（Enemy 池对象上挂载） */
export type SimulationEnemy = Enemy & {
  phase?: BossPhase;
  baseSpeed?: number;
  phasePulse?: number;
};

export type {
  ApplyUpgradeResult,
  Bullet,
  Drop,
  DropType,
  Enemy,
  EnemyType,
  GamePhase,
  GameState,
  Gem,
  Hazard,
  JoyState,
  KeyState,
  Obstacle,
  Particle,
  Rarity,
  SaveData,
  SaveSettings,
  StepInput,
  UpgradeChoice,
  UpgradeKind,
  Viewport,
  WeaponState,
} from '../data/types.js';

const rarityPower: Record<Rarity, number> = {
  普通: 1,
  稀有: 1.5,
  史诗: 2,
  传说: 3,
};

const WEAPON_BASE_COOLDOWN: Record<Exclude<WeaponId, 'axe'>, number> = {
  missile: 1.1,
  dagger: 0.55,
  aura: 0.7,
  chain: 2.3,
  nova: 2,
  frost: 0.8,
};

const DROP_TYPES: DropType[] = ['heal', 'magnet', 'berserk', 'freeze', 'bomb'];

function release(pool: PoolName, item: object): void {
  free(pool, item as Record<string, unknown>);
}

function clean<T extends object>(list: T[], pool: PoolName | null, expired: (item: T) => boolean): void {
  for (let i = list.length - 1; i >= 0; i--) {
    if (expired(list[i])) {
      const item = list.splice(i, 1)[0];
      if (pool) release(pool, item);
    }
  }
}

export function axeCount(weapon: { level: number; evolved: boolean }): number {
  return 2 + (weapon.level - 1) + (weapon.evolved ? 4 : 0);
}

export function rollRarity(luck: number): Rarity {
  const r = Math.random();
  const l = Math.max(0, luck);
  const legend = 0.015 + l * 0.01;
  const epic = 0.08 + l * 0.035;
  const rare = 0.23 + l * 0.05;
  if (r < legend) return '传说';
  if (r < legend + epic) return '史诗';
  if (r < legend + epic + rare) return '稀有';
  return '普通';
}

export function passiveDescription(id: string, rarity: Rarity): string {
  const m = rarityPower[rarity] || 1;
  const n = (x: number) => Number((x * m).toFixed(2));
  switch (id) {
    case 'damage':
      return '武器伤害 +' + n(25) + '%';
    case 'speed':
      return '移动速度 +' + n(20);
    case 'area':
      return '武器范围 +' + n(20) + '%';
    case 'cool':
      return '武器冷却时间 × ' + Number(Math.pow(0.88, m).toFixed(3));
    case 'pickup':
      return '拾取范围 +' + n(35);
    case 'armor':
      return '护甲 +' + n(12) + '%';
    case 'life':
      return '生命上限 +' + n(25) + '，并回复 ' + n(25) + ' 生命';
    case 'leech':
      return '每次击杀回复 ' + n(1.5) + ' 生命';
    case 'luck':
      return '幸运 +' + n(25) + '%，提高高品质强化和契约出现概率';
    case 'crit':
      return '暴击概率 +' + n(12) + '%';
    default: {
      const known = (passives as Record<string, { desc: string }>)[id];
      return known ? known.desc : '';
    }
  }
}

/** 开局数值只由角色决定。画质、武器池和被动池在 step / 升级时再读 save。 */
export function createGame(selectedCharId: CharacterId, save: SaveData): GameState {
  const c = characters[selectedCharId];
  clearAllPools();
  const game: GameState = {
    t: 0,
    x: 0,
    y: 0,
    hp: c.hp,
    maxHp: c.hp,
    speed: c.speed,
    pickup: c.pickup,
    damage: 1,
    area: 1,
    cool: 1,
    armor: 0,
    luck: 0,
    leech: 0,
    crit: selectedCharId === 'ranger' ? 0.15 : 0,
    inv: 0,
    level: 1,
    xp: 0,
    next: 8,
    kills: 0,
    coins: 0,
    difficulty: 1,
    spawn: 0,
    eliteSpawn: 22,
    hazardSpawn: 17,
    weapons: { [c.weapon]: { level: 1, evolved: false, timer: 0 } },
    passives: {},
    notable: [],
    contracts: [],
    enemies: [],
    bullets: [],
    gems: [],
    drops: [],
    particles: [],
    hazards: [],
    obstacles: new Map(),
    destroyed: new Set(),
    seenMonsters: new Set(),
    seenWeapons: new Set([c.weapon]),
    pity: 0,
    freeze: 0,
    magnet: 0,
    berserk: 0,
    links: new Set(),
    dead: false,
    phase: 'playing',
    mapId: 'urban',
    bossSpawn: BOSS_SPAWN_AFTER_S,
    bossSpawned: false,
  };
  for (let i = 0; i < 7; i++) spawnEnemy(game, 'grunt', true, i);
  game.spawn = 0.2;
  return game;
}

export function spawnEnemy(
  game: GameState,
  type: EnemyType,
  opening = false,
  index = 0,
  viewport: Viewport = { w: 1280, h: 720 },
): Enemy {
  let x: number;
  let y: number;
  if (opening) {
    const a = (index * Math.PI * 2) / 7 + (Math.random() - 0.5) * 0.35;
    const r = 185 + Math.random() * 80;
    x = game.x + Math.cos(a) * r;
    y = game.y + Math.sin(a) * r;
  } else {
    const side = Math.floor(Math.random() * 4);
    const margin = 35;
    if (side < 2) {
      x = game.x + (side === 0 ? -1 : 1) * (viewport.w / 2 + margin);
      y = game.y + (Math.random() - 0.5) * viewport.h;
    } else {
      x = game.x + (Math.random() - 0.5) * viewport.w;
      y = game.y + (side === 2 ? -1 : 1) * (viewport.h / 2 + margin);
    }
  }
  const d = game.difficulty;
  const scale = 1 + Math.log1p(d - 1) * 0.55;
  const def = enemyDefs[type];
  const speedScale = 1 + Math.log1p(d - 1) * (type === 'boss' ? 0.02 : 0.04);
  const enemy = alloc('enemies', {
    x,
    y,
    type,
    hp: def.baseHp * scale,
    maxHp: 0,
    speed: def.baseSpeed * speedScale,
    radius: def.radius,
    damage: def.baseDamage * scale * (0.45 + Math.min(0.55, game.t / 120)),
    hit: 0,
    dead: false,
    axeHit: 0,
    kx: 0,
    ky: 0,
  }) as Enemy;
  enemy.maxHp = enemy.hp;
  if (type === 'boss') {
    const b = enemy as SimulationEnemy;
    b.phase = 1;
    b.baseSpeed = enemy.speed;
    b.phasePulse = 0;
  }
  game.enemies.push(enemy);
  game.seenMonsters.add(type);
  return enemy;
}

export function syncBossEvolution(enemy: Enemy): void {
  if (enemy.type !== 'boss' || enemy.dead) return;
  const b = enemy as SimulationEnemy;
  if (b.baseSpeed === undefined) b.baseSpeed = enemy.speed;
  const ratio = enemy.hp / Math.max(1, enemy.maxHp);
  let phase: BossPhase = 1;
  if (ratio <= BOSS_PHASE3_HP_RATIO) phase = 3;
  else if (ratio <= BOSS_PHASE2_HP_RATIO) phase = 2;
  b.phase = phase;
  enemy.speed = b.baseSpeed * (phase >= 2 ? BOSS_PHASE2_SPEED_MUL : 1);
  if (b.phasePulse === undefined) b.phasePulse = 0;
}

function tickBossPhasePulse(game: GameState, enemy: Enemy, dist: number, dt: number, save: SaveData): void {
  const b = enemy as SimulationEnemy;
  if (b.phase !== 3) return;
  b.phasePulse = (b.phasePulse ?? 0) + dt;
  if (b.phasePulse < BOSS_PHASE3_PULSE_INTERVAL_S) return;
  b.phasePulse = 0;
  if (dist <= BOSS_PHASE3_AURA_RADIUS) hurt(game, BOSS_PHASE3_PULSE_DAMAGE, save);
}

function spawnParticle(game: GameState, save: SaveData, x: number, y: number, color: string, n = 5): void {
  const limit = save.settings.quality === 'low' ? 2 : save.settings.quality === 'high' ? 9 : 5;
  const cap = PARTICLE_CAP_BY_QUALITY[save.settings.quality];
  for (let i = 0; i < Math.min(n, limit); i++) {
    const a = Math.random() * 6.28;
    const v = 30 + Math.random() * 90;
    const life = 0.25 + Math.random() * 0.35;
    if (game.particles.length >= cap) continue;
    game.particles.push(
      alloc('particles', {
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life,
        color,
      }) as Particle,
    );
  }
}

export function die(game: GameState, save: SaveData): void {
  if (game.dead) return;
  game.dead = true;
  game.phase = 'dead';
  game.coins += Math.floor(game.t / 10) + Math.floor(game.kills / 8);
  save.coins += game.coins;
  save.best = Math.max(save.best, game.t);
  for (const id of game.seenMonsters) {
    if (!save.seenMonsters.includes(id)) save.seenMonsters.push(id);
  }
  for (const id of game.seenWeapons) {
    if (!save.seenWeapons.includes(id)) save.seenWeapons.push(id);
  }
}

export function kill(game: GameState, enemy: Enemy, save: SaveData): void {
  if (game.dead || enemy.dead) return;
  enemy.dead = true;
  game.kills += 1;
  const def = enemyDefs[enemy.type];
  game.gems.push({
    x: enemy.x,
    y: enemy.y,
    value: def.gemValue,
    life: 75,
  });
  const dropChance =
    enemy.type === 'elite' || enemy.type === 'boss'
      ? def.eliteDropChance + Math.max(0, game.luck) * 0.08
      : 0.018;
  if (Math.random() < dropChance) {
    game.drops.push({
      x: enemy.x,
      y: enemy.y,
      type: DROP_TYPES[Math.floor(Math.random() * DROP_TYPES.length)],
      life: 35,
    });
  }
  if (def.coinKill > 0) game.coins += def.coinKill;
  else if (Math.random() < def.coinChance) game.coins += 1;
  spawnParticle(game, save, enemy.x, enemy.y, def.particleColor, enemy.type === 'boss' ? 12 : 7);
  if (game.leech !== 0 && !game.dead) {
    game.hp = Math.min(game.maxHp, game.hp + game.leech);
    if (game.hp <= 0) {
      die(game, save);
      return;
    }
  }
  // game.js 把 Math.random() 写在 sound() 实参里，击杀未中断时一定会消耗一次随机数。
  void (180 + Math.random() * 100);
}

export function damage(game: GameState, enemy: Enemy, amount: number, save: SaveData): void {
  if (game.dead || enemy.dead) return;
  const crit = Math.random() < game.crit;
  enemy.hp -= amount * game.damage * (game.berserk > 0 ? 1.6 : 1) * (crit ? 2 : 1);
  enemy.hit = 0.08;
  if (enemy.type === 'boss') syncBossEvolution(enemy);
  if (enemy.hp <= 0) kill(game, enemy, save);
}

export function nearest(game: GameState, x: number, y: number, range = 1e9): Enemy | null {
  let best: Enemy | null = null;
  let dist = range * range;
  for (const enemy of game.enemies) {
    const d = (enemy.x - x) ** 2 + (enemy.y - y) ** 2;
    if (!enemy.dead && d < dist) {
      dist = d;
      best = enemy;
    }
  }
  return best;
}

export function hurt(game: GameState, amount: number, save: SaveData): boolean {
  if (game.dead || game.inv > 0) return false;
  const dealt = Math.max(0, amount * (1 - game.armor));
  game.hp -= dealt;
  game.inv = 0.65;
  if (game.hp <= 0) {
    die(game, save);
    return true;
  }
  return true;
}

export function repelNearby(game: GameState): void {
  if (game.dead) return;
  for (const enemy of game.enemies) {
    if (enemy.dead) continue;
    let x = enemy.x - game.x;
    let y = enemy.y - game.y;
    let d = Math.hypot(x, y);
    if (d < 90) {
      if (d < 0.01) {
        const a = Math.random() * Math.PI * 2;
        x = Math.cos(a);
        y = Math.sin(a);
        d = 1;
      }
      enemy.kx = (x / d) * 550;
      enemy.ky = (y / d) * 550;
    }
  }
}

export function fire(game: GameState, id: WeaponId, weapon: WeaponState, save: SaveData): void {
  const lv = weapon.level;
  const power = 1 + (lv - 1) * 0.22 + (weapon.evolved ? 1.2 : 0);
  if (id === 'axe') return;
  if (id === 'aura') {
    for (const enemy of game.enemies) {
      if (Math.hypot(enemy.x - game.x, enemy.y - game.y) < (90 + lv * 5) * game.area) {
        damage(game, enemy, 9 * power, save);
      }
    }
    spawnParticle(game, save, game.x, game.y, '#8dc47d', 3);
  } else if (id === 'chain') {
    const targets = game.enemies
      .filter((enemy) => !enemy.dead && Math.hypot(enemy.x - game.x, enemy.y - game.y) < 280 * game.area)
      .sort(
        (a, b) =>
          Math.hypot(a.x - game.x, a.y - game.y) - Math.hypot(b.x - game.x, b.y - game.y),
      )
      .slice(0, 3 + Math.floor(lv / 2) + (weapon.evolved ? 3 : 0));
    for (const enemy of targets) {
      damage(game, enemy, 27 * power, save);
      if (game.particles.length >= PARTICLE_CAP_BY_QUALITY[save.settings.quality]) continue;
      game.particles.push(
        alloc('particles', {
          x: enemy.x,
          y: enemy.y,
          vx: 0,
          vy: 0,
          life: 0.18,
          color: '#b9e9ff',
        }) as Particle,
      );
    }
  } else if (id === 'nova') {
    const count = 6 + Math.floor(lv / 2) + (weapon.evolved ? 4 : 0);
    for (let i = 0; i < count; i++) {
      const a = (i * 6.283) / count + game.t;
      game.bullets.push(
        alloc('bullets', {
          x: game.x,
          y: game.y,
          vx: Math.cos(a) * 230,
          vy: Math.sin(a) * 230,
          life: 1.5,
          damage: 18 * power,
          r: 6,
          homing: false,
          color: '#f1a46c',
        }) as Bullet,
      );
    }
  } else {
    const target = nearest(game, game.x, game.y, 600);
    if (!target) return;
    const a = Math.atan2(target.y - game.y, target.x - game.x);
    const count = weapon.evolved ? 3 : 1;
    for (let i = 0; i < count; i++) {
      const angle = a + (i - (count - 1) / 2) * 0.18;
      const speed = id === 'dagger' ? 420 : 280;
      game.bullets.push(
        alloc('bullets', {
          x: game.x,
          y: game.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 2,
          damage: (id === 'dagger' ? 18 : 30) * power,
          r: id === 'dagger' ? 4 : 7,
          homing: id === 'missile',
          color: id === 'dagger' ? '#ecdfba' : '#b1dff2',
        }) as Bullet,
      );
    }
  }
}

export function obstacles(game: GameState): void {
  const cx = Math.floor(game.x / 400);
  const cy = Math.floor(game.y / 400);
  for (let x = cx - 3; x <= cx + 3; x++) {
    for (let y = cy - 3; y <= cy + 3; y++) {
      const key = x + ',' + y;
      if (!game.obstacles.has(key) && !game.destroyed.has(key)) {
        const seed = Math.abs(Math.sin(x * 127.1 + y * 311.7) * 43758.5453) % 1;
        if (seed > 0.55) {
          game.obstacles.set(key, {
            key,
            x: x * 400 + 100 + seed * 190,
            y: y * 400 + 100 + (seed * 137) % 190,
            r: 21 + seed * 10,
            hp: 80,
          });
        }
      }
    }
  }
  for (const [key, obstacle] of game.obstacles) {
    if (Math.abs(obstacle.x - game.x) > 1800 || Math.abs(obstacle.y - game.y) > 1800) {
      game.obstacles.delete(key);
    }
  }
}

export function pickup(game: GameState, drop: { type: DropType }, save: SaveData): void {
  if (game.dead) return;
  switch (drop.type) {
    case 'heal':
      game.hp = Math.min(game.maxHp, game.hp + 45);
      break;
    case 'magnet':
      game.magnet = 10;
      break;
    case 'berserk':
      game.berserk = 10;
      break;
    case 'freeze':
      game.freeze = 2;
      break;
    case 'bomb':
      for (const enemy of game.enemies) {
        if (enemy.type === 'elite' || enemy.type === 'boss')
          damage(game, enemy, (enemy.maxHp * 0.6) / Math.max(0.01, game.damage), save);
        else kill(game, enemy, save);
      }
      break;
    default:
      break;
  }
}

export function generateUpgradeOptions(game: GameState, save: SaveData): UpgradeChoice[] {
  if (game.dead) return [];
  game.phase = 'upgrade';
  let pool: UpgradeChoice[] = [];
  for (const id of save.weaponPool) {
    const item = game.weapons[id];
    if (!item || item.level < 7) pool.push({ type: 'weapon', id, rarity: '普通' });
    else if (!item.evolved && game.passives[weapons[id].pair]) pool.push({ type: 'evolve', id, rarity: '传说' });
  }
  for (const id of save.passivePool) {
    if ((game.passives[id] || 0) < passives[id].max) {
      pool.push({ type: 'passive', id, rarity: rollRarity(game.luck) });
    }
  }
  if (game.contracts.length < 2) {
    for (const contract of contracts) {
      if (!game.contracts.includes(contract.id) && Math.random() < 0.25 + game.luck * 0.05) {
        pool.push({ type: 'contract', id: contract.id, rarity: '史诗' });
      }
    }
  }
  let options: UpgradeChoice[];
  if (game.pity >= 4) {
    let candidates = pool.filter((choice) => choice.rarity === '史诗' || choice.rarity === '传说');
    if (!candidates.length) candidates = pool.filter((choice) => choice.type === 'passive');
    if (candidates.length) {
      const picked = candidates[Math.floor(Math.random() * candidates.length)];
      if (picked.rarity !== '传说') picked.rarity = '史诗';
      options = [picked];
      pool = pool.filter((choice) => choice !== picked);
    } else options = [{ type: 'heal', id: 'heal', rarity: '史诗' }];
  } else options = [];
  while (options.length < 3 && pool.length) {
    const i = Math.floor(Math.random() * pool.length);
    options.push(pool.splice(i, 1)[0]);
  }
  while (options.length < 3) options.push({ type: 'heal', id: 'heal', rarity: '普通' });
  game.pity = options.some((choice) => choice.rarity === '史诗' || choice.rarity === '传说') ? 0 : game.pity + 1;
  game.autoLeft = 45;
  game.upgradeOptions = options;
  return options;
}

function applyPassiveStats(game: GameState, id: PassiveId, rarity: Rarity): void {
  const m = rarityPower[rarity] || 1;
  if (rarity === '史诗' || rarity === '传说') {
    game.notable.push(rarity + ' · ' + passives[id].name + '（' + passiveDescription(id, rarity) + '）');
  }
  switch (id) {
    case 'damage':
      game.damage += 0.25 * m;
      break;
    case 'speed':
      game.speed += 20 * m;
      break;
    case 'area':
      game.area += 0.2 * m;
      break;
    case 'cool':
      game.cool *= Math.pow(0.88, m);
      break;
    case 'pickup':
      game.pickup += 35 * m;
      break;
    case 'armor':
      game.armor += 0.12 * m;
      break;
    case 'life':
      game.maxHp += 25 * m;
      game.hp += 25 * m;
      break;
    case 'leech':
      game.leech += 1.5 * m;
      break;
    case 'luck':
      game.luck += 0.25 * m;
      break;
    case 'crit':
      game.crit += 0.12 * m;
      break;
    default:
      break;
  }
}

export function finishUpgrade(game: GameState, save: SaveData): void {
  game.phase = 'playing';
  if (game.xp >= game.next) levelUp(game, save);
}

export function levelUp(game: GameState, save: SaveData): void {
  game.xp -= game.next;
  game.level += 1;
  game.next = Math.floor(8 + game.level * 5 + Math.pow(game.level, 1.4));
  generateUpgradeOptions(game, save);
}

export function applyUpgradeChoice(game: GameState, choice: UpgradeChoice, save: SaveData): ApplyUpgradeResult {
  if (game.phase !== 'upgrade') return { applied: false, needsReplace: false };
  if (choice.type === 'weapon' && !game.weapons[choice.id as WeaponId] && Object.keys(game.weapons).length >= 6) {
    if (!choice.replace || !game.weapons[choice.replace]) return { applied: false, needsReplace: true };
    delete game.weapons[choice.replace];
    game.weapons[choice.id as WeaponId] = { level: 1, evolved: false, timer: 0 };
    game.seenWeapons.add(choice.id as WeaponId);
    finishUpgrade(game, save);
    return { applied: true, needsReplace: false };
  }
  if (choice.type === 'weapon') {
    const id = choice.id as WeaponId;
    const owned = game.weapons[id];
    if (owned) owned.level += 1;
    else game.weapons[id] = { level: 1, evolved: false, timer: 0 };
    game.seenWeapons.add(id);
  } else if (choice.type === 'evolve') {
    const owned = game.weapons[choice.id as WeaponId];
    if (owned) owned.evolved = true;
  } else if (choice.type === 'passive') {
    const id = choice.id as PassiveId;
    game.passives[id] = (game.passives[id] || 0) + 1;
    applyPassiveStats(game, id, choice.rarity);
  } else if (choice.type === 'contract') {
    const id = choice.id as ContractId;
    game.contracts.push(id);
    if (id === 'blood') {
      game.damage += 1.2;
      game.leech -= 1;
    }
    if (id === 'still') {
      game.damage += 1.8;
      game.speed -= 180;
    }
    if (id === 'fragile') {
      game.cool *= 0.5;
      game.maxHp -= 40;
      game.hp = Math.min(game.hp, game.maxHp);
      if (game.hp <= 0) {
        die(game, save);
        return { applied: true, needsReplace: false };
      }
    }
  } else {
    game.hp = Math.min(game.maxHp, game.hp + (choice.rarity === '史诗' ? 70 : 35));
  }
  finishUpgrade(game, save);
  return { applied: true, needsReplace: false };
}

export function step(game: GameState, dt: number, input: StepInput, viewport: Viewport, save: SaveData): void {
  // 与 game.js 的 step 一致：升级态仍会推进战斗，只在经验结算后提前返回。
  // 暂停发生在外层循环，不写在 step 里。
  game.t += dt;
  game.difficulty = 1 + Math.floor(game.t / 30);
  game.inv = Math.max(0, game.inv - dt);
  game.freeze = Math.max(0, game.freeze - dt);
  game.magnet = Math.max(0, game.magnet - dt);
  game.berserk = Math.max(0, game.berserk - dt);

  const keys = input.keys;
  let dx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + input.joy.x;
  let dy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0) + input.joy.y;
  const mag = Math.hypot(dx, dy);
  if (mag > 1) {
    dx /= mag;
    dy /= mag;
  }
  game.moving = mag > 0.05;
  if (Math.abs(dx) > 0.05) game.facing = dx;
  let nx = game.x + dx * game.speed * dt;
  let ny = game.y + dy * game.speed * dt;
  obstacles(game);
  for (const obstacle of game.obstacles.values()) {
    if (Math.hypot(nx - obstacle.x, ny - obstacle.y) < obstacle.r + 12) {
      nx = game.x;
      ny = game.y;
      break;
    }
  }
  game.x = nx;
  game.y = ny;

  game.spawn -= dt;
  let normal = game.enemies.filter(
    (enemy) => enemy.type !== 'elite' && enemy.type !== 'boss' && !enemy.dead,
  ).length;
  const elite = game.enemies.filter((enemy) => enemy.type === 'elite' && !enemy.dead).length;
  const cap = ENEMY_CAP_BY_QUALITY[save.settings.quality];
  game.reinforce = Math.max(0, (game.reinforce || 0) - dt);
  if (game.reinforce <= 0) {
    const nearby = game.enemies.filter(
      (enemy) =>
        !enemy.dead &&
        enemy.type !== 'elite' &&
        enemy.type !== 'boss' &&
        Math.hypot(enemy.x - game.x, enemy.y - game.y) < 320,
    ).length;
    if (nearby < 4) {
      const count = Math.min(8 - nearby, cap - normal);
      for (let i = 0; i < count; i++) spawnEnemy(game, 'grunt', true, i, viewport);
      normal += count;
      game.reinforce = 1.5;
    }
  }
  if (game.spawn <= 0) {
    if (normal < cap) {
      spawnEnemy(
        game,
        Math.random() < Math.min(0.4, game.t / 500) ? 'runner' : 'grunt',
        false,
        0,
        viewport,
      );
    }
    game.spawn = 0.2 / (1 + Math.log1p(game.difficulty - 1) * 0.12);
  }
  game.eliteSpawn -= dt;
  if (game.eliteSpawn <= 0) {
    if (elite < 5) spawnEnemy(game, 'elite', false, 0, viewport);
    game.eliteSpawn = Math.max(14, 35 - Math.log1p(game.difficulty) * 4);
  }
  if (!game.bossSpawned) {
    game.bossSpawn = Math.max(0, (game.bossSpawn ?? BOSS_SPAWN_AFTER_S) - dt);
    if (game.bossSpawn <= 0 && game.difficulty >= BOSS_MIN_DIFFICULTY) {
      spawnEnemy(game, 'boss', false, 0, viewport);
      game.bossSpawned = true;
    }
  }
  game.hazardSpawn -= dt;
  if (game.hazardSpawn <= 0) {
    const a = Math.random() * 6.28;
    const r = 120 + Math.random() * 220;
    game.hazards.push({
      x: game.x + Math.cos(a) * r,
      y: game.y + Math.sin(a) * r,
      life: 12,
      phase: 0,
      type: Math.random() < 0.5 ? 'poison' : 'fire',
    });
    game.hazardSpawn = 14;
  }

  for (const [id, weapon] of Object.entries(game.weapons) as [WeaponId, WeaponState][]) {
    if (id === 'axe') {
      weapon.timer += dt;
      const count = axeCount(weapon);
      for (let i = 0; i < count; i++) {
        const a = game.t * 2.3 + (i * 6.28) / count;
        const r = (58 + weapon.level * 4) * game.area;
        const ax = game.x + Math.cos(a) * r;
        const ay = game.y + Math.sin(a) * r;
        for (const enemy of game.enemies) {
          if (
            !enemy.dead &&
            Math.hypot(enemy.x - ax, enemy.y - ay) < enemy.radius + 12 &&
            (!enemy.axeHit || game.t - enemy.axeHit > 0.35)
          ) {
            enemy.axeHit = game.t;
            damage(game, enemy, 28 * (1 + weapon.level * 0.22) * (weapon.evolved ? 2 : 1), save);
          }
        }
        for (const [key, obstacle] of game.obstacles) {
          if (Math.hypot(obstacle.x - ax, obstacle.y - ay) < obstacle.r + 12) {
            obstacle.hp -= dt * 28;
            if (obstacle.hp <= 0) {
              game.obstacles.delete(key);
              game.destroyed.add(key);
              spawnParticle(game, save, obstacle.x, obstacle.y, '#b8ad8d', 7);
            }
          }
        }
      }
    } else {
      weapon.timer -= dt;
      if (weapon.timer <= 0) {
        fire(game, id, weapon, save);
        const base = WEAPON_BASE_COOLDOWN[id];
        weapon.timer = Math.max(0.04, base * game.cool * (game.berserk > 0 ? 0.5 : 1));
      }
    }
  }
  if (game.dead) return;

  const despawnRange = Math.max(850, Math.hypot(viewport.w / 2, viewport.h / 2) + 120);
  for (const enemy of game.enemies) {
    if (enemy.dead) continue;
    enemy.hit = Math.max(0, enemy.hit - dt);
    const x = game.x - enemy.x;
    const y = game.y - enemy.y;
    const dist = Math.hypot(x, y) || 1;
    if (enemy.type === 'boss') {
      syncBossEvolution(enemy);
      tickBossPhasePulse(game, enemy, dist, dt, save);
      if (game.dead) return;
    }
    if (game.freeze <= 0) {
      let vx = x / dist;
      let vy = y / dist;
      for (const obstacle of game.obstacles.values()) {
        if (Math.hypot(enemy.x - obstacle.x, enemy.y - obstacle.y) < obstacle.r + enemy.radius + 14) {
          const ox = enemy.x - obstacle.x;
          const oy = enemy.y - obstacle.y;
          const side = ox * vy - oy * vx > 0 ? 1 : -1;
          vx += (-oy / (obstacle.r + 1)) * side;
          vy += (ox / (obstacle.r + 1)) * side;
          const m = Math.hypot(vx, vy) || 1;
          vx /= m;
          vy /= m;
          break;
        }
      }
      const chaseSpeed = Math.min(enemy.speed, Math.max(45, Math.abs(game.speed) * 0.8));
      enemy.x += (vx * chaseSpeed + (enemy.kx || 0)) * dt;
      enemy.y += (vy * chaseSpeed + (enemy.ky || 0)) * dt;
      const drag = Math.max(0, 1 - 5 * dt);
      enemy.kx = (enemy.kx || 0) * drag;
      enemy.ky = (enemy.ky || 0) * drag;
    }
    if (dist < enemy.radius + 12 && hurt(game, enemy.damage, save)) repelNearby(game);
    if (dist > (enemy.type === 'elite' || enemy.type === 'boss' ? 2200 : despawnRange)) {
      if (enemy.type === 'elite' || enemy.type === 'boss') {
        game.gems.push({ x: enemy.x, y: enemy.y, value: enemyDefs[enemy.type].gemValue, life: 75 });
      }
      enemy.dead = true;
    }
    if (game.dead) return;
  }

  for (const bullet of game.bullets) {
    bullet.life -= dt;
    if (bullet.homing) {
      const enemy = nearest(game, bullet.x, bullet.y, 400);
      if (enemy) {
        const a = Math.atan2(enemy.y - bullet.y, enemy.x - bullet.x);
        const v = Math.hypot(bullet.vx, bullet.vy);
        bullet.vx = bullet.vx * 0.92 + Math.cos(a) * v * 0.08;
        bullet.vy = bullet.vy * 0.92 + Math.sin(a) * v * 0.08;
      }
    }
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    for (const enemy of game.enemies) {
      if (!enemy.dead && Math.hypot(enemy.x - bullet.x, enemy.y - bullet.y) < enemy.radius + bullet.r) {
        damage(game, enemy, bullet.damage, save);
        bullet.life = 0;
        break;
      }
    }
  }

  for (const gem of game.gems) {
    if (gem.life <= 0) continue;
    gem.life -= dt;
    const dist = Math.hypot(game.x - gem.x, game.y - gem.y);
    if (dist < (game.magnet > 0 ? 1000 : game.pickup)) {
      const speed = 260 + Math.max(0, 150 - dist) * 3;
      gem.x += ((game.x - gem.x) / (dist || 1)) * speed * dt;
      gem.y += ((game.y - gem.y) / (dist || 1)) * speed * dt;
      if (dist < 18) {
        gem.life = 0;
        game.xp += gem.value;
        if (game.xp >= game.next) {
          levelUp(game, save);
          break;
        }
      }
    }
  }
  if (game.phase !== 'playing') return;

  for (const drop of game.drops) {
    drop.life -= dt;
    if (Math.hypot(game.x - drop.x, game.y - drop.y) < 22) {
      drop.life = 0;
      pickup(game, drop, save);
    }
  }
  for (const hazard of game.hazards) {
    hazard.life -= dt;
    hazard.phase += dt;
    if (Math.hypot(game.x - hazard.x, game.y - hazard.y) < 42 && hazard.phase > 0.7) {
      hazard.phase = 0;
      hurt(game, 7 * (1 + Math.log1p(game.difficulty) * 0.2), save);
      if (game.dead) return;
    }
  }
  for (const particle of game.particles) {
    particle.life -= dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
  }
  clean(game.enemies, 'enemies', (enemy) => enemy.dead);
  clean(game.bullets, 'bullets', (bullet) => bullet.life <= 0);
  clean(game.particles, 'particles', (particle) => particle.life <= 0);
  clean(game.gems, null, (gem) => gem.life <= 0);
  clean(game.drops, null, (drop) => drop.life <= 0);
  clean(game.hazards, null, (hazard) => hazard.life <= 0);
}
