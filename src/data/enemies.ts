import type { EnemyType } from './types.js';

export type EnemyDef = {
  baseHp: number;
  baseSpeed: number;
  radius: number;
  baseDamage: number;
  gemValue: number;
  eliteDropChance: number;
  coinKill: number;
  coinChance: number;
  particleColor: string;
};

/** 基础数值；开局 spawn 再按 difficulty 对数缩放 HP / 伤害 */
export const enemyDefs: Record<EnemyType, EnemyDef> = {
  grunt: {
    baseHp: 32,
    baseSpeed: 58,
    radius: 14,
    baseDamage: 12,
    gemValue: 1,
    eliteDropChance: 0,
    coinKill: 0,
    coinChance: 0.1,
    particleColor: '#a5ce83',
  },
  runner: {
    baseHp: 18,
    baseSpeed: 108,
    radius: 10,
    baseDamage: 9,
    gemValue: 1,
    eliteDropChance: 0,
    coinKill: 0,
    coinChance: 0.1,
    particleColor: '#a5ce83',
  },
  elite: {
    baseHp: 190,
    baseSpeed: 48,
    radius: 25,
    baseDamage: 24,
    gemValue: 25,
    eliteDropChance: 0.32,
    coinKill: 0,
    coinChance: 0.1,
    particleColor: '#e4b573',
  },
  boss: {
    baseHp: 800,
    baseSpeed: 38,
    radius: 40,
    baseDamage: 42,
    gemValue: 120,
    eliteDropChance: 0.55,
    coinKill: 30,
    coinChance: 1,
    particleColor: '#e77c35',
  },
};

/** 首次 Boss 出现前的对局时长（秒） */
export const BOSS_SPAWN_AFTER_S = 180;

/** Boss 刷新要求的最小 difficulty（与 step 内 floor(t/30)+1 一致） */
export const BOSS_MIN_DIFFICULTY = 6;

/** Boss 进化阶段（仅 type===boss 时使用） */
export type BossPhase = 1 | 2 | 3;

/** HP 比例低于该值进入二阶段 */
export const BOSS_PHASE2_HP_RATIO = 0.6;
/** HP 比例低于该值进入三阶段 */
export const BOSS_PHASE3_HP_RATIO = 0.3;
/** 二阶段移速相对出生时提升 */
export const BOSS_PHASE2_SPEED_MUL = 1.15;
/** 三阶段光环脉冲伤害与间隔 */
export const BOSS_PHASE3_PULSE_DAMAGE = 8;
export const BOSS_PHASE3_PULSE_INTERVAL_S = 2;
/** 三阶段脉冲生效半径（相对 Boss 圆心，含 body radius） */
export const BOSS_PHASE3_AURA_RADIUS = 96;