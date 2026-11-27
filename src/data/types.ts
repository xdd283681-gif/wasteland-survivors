import type { CharacterId } from './characters.js';
import type { MapId } from './maps.js';
import type { ContractId } from './contracts.js';
import type { PassiveId } from './passives.js';
import type { WeaponId } from './weapons.js';
import type { Quality } from '../core/Config.js';

export type SaveSettings = {
  quality: Quality;
  joystick: boolean;
  auto: boolean;
  sfx: boolean;
  bgm: boolean;
  volume: number;
  bgmVolume: number;
};

export type SaveData = {
  coins: number;
  best: number;
  characters: CharacterId[];
  weaponPool: WeaponId[];
  passivePool: PassiveId[];
  seenMonsters: string[];
  seenWeapons: WeaponId[];
  settings: SaveSettings;
};

export type WeaponState = {
  level: number;
  evolved: boolean;
  timer: number;
};

export type EnemyType = 'grunt' | 'runner' | 'elite' | 'boss';

export type Rarity = '普通' | '稀有' | '史诗' | '传说';

export type GamePhase = 'home' | 'playing' | 'upgrade' | 'paused' | 'dead';

export type DropType = 'heal' | 'magnet' | 'berserk' | 'freeze' | 'bomb';

export type UpgradeKind = 'weapon' | 'evolve' | 'passive' | 'contract' | 'heal';

/** 与 dist/game.js chooseUpgrades 产出的选项同形 */
export type UpgradeChoice = {
  type: UpgradeKind;
  id: string;
  rarity: Rarity;
  /** 武器栏已满时，指定被替换的武器；缺省则不落地这次武器奖励 */
  replace?: WeaponId;
};

export type Enemy = {
  x: number;
  y: number;
  type: EnemyType;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  damage: number;
  hit: number;
  dead: boolean;
  axeHit: number;
  kx: number;
  ky: number;
};

export type Bullet = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  damage: number;
  r: number;
  homing: boolean;
  color: string;
};

export type Gem = {
  x: number;
  y: number;
  value: number;
  life: number;
};

export type Drop = {
  x: number;
  y: number;
  type: DropType;
  life: number;
};

export type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
};

export type Hazard = {
  x: number;
  y: number;
  life: number;
  phase: number;
  type: 'poison' | 'fire';
};

export type Obstacle = {
  key: string;
  x: number;
  y: number;
  r: number;
  hp: number;
};

export type KeyState = Partial<Record<string, boolean>>;

export type JoyState = {
  x: number;
  y: number;
};

export type StepInput = {
  keys: KeyState;
  joy: JoyState;
};

export type Viewport = {
  w: number;
  h: number;
};

export type ApplyUpgradeResult = {
  applied: boolean;
  needsReplace: boolean;
};

export type GameState = {
  t: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  pickup: number;
  damage: number;
  area: number;
  cool: number;
  armor: number;
  luck: number;
  leech: number;
  crit: number;
  inv: number;
  level: number;
  xp: number;
  next: number;
  kills: number;
  coins: number;
  difficulty: number;
  spawn: number;
  eliteSpawn: number;
  hazardSpawn: number;
  weapons: Partial<Record<WeaponId, WeaponState>>;
  passives: Partial<Record<PassiveId, number>>;
  notable: string[];
  contracts: ContractId[];
  enemies: Enemy[];
  bullets: Bullet[];
  gems: Gem[];
  drops: Drop[];
  particles: Particle[];
  hazards: Hazard[];
  obstacles: Map<string, Obstacle>;
  destroyed: Set<string>;
  seenMonsters: Set<string>;
  seenWeapons: Set<WeaponId>;
  pity: number;
  freeze: number;
  magnet: number;
  berserk: number;
  links: Set<unknown>;
  dead: boolean;
  /** 玩法阶段。原版放在全局 state，这里收进对局以便纯函数推进 */
  phase: GamePhase;
  /** 原版未在开局写入，首次 step 按 0 处理 */
  reinforce?: number;
  moving?: boolean;
  facing?: number;
  /** chooseUpgrades 写入的自动选择倒计时（秒） */
  autoLeft?: number;
  /** 最近一次升级选项（供 UI 展示） */
  upgradeOptions?: UpgradeChoice[];
  /** 当前对局地图主题 */
  mapId?: MapId;
  /** 距首次 Boss 出现的剩余秒数 */
  bossSpawn?: number;
  /** 本局是否已刷新过 Boss */
  bossSpawned?: boolean;
};