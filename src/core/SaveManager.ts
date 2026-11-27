import { characterIds, characters } from '../data/characters.js';
import { passiveIds, passives } from '../data/passives.js';
import type { PassiveId } from '../data/passives.js';
import type { SaveData, SaveSettings } from '../data/types.js';
import { weaponIds, weapons } from '../data/weapons.js';
import { QUALITY_LEVELS, SAVE_KEY, SEEN_MONSTER_IDS } from './Config.js';

export type StorageAdapter = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type SaveManagerHooks = {
  onCorrupted?: () => void;
  onPersistError?: (error: unknown) => void;
};

const SAVE_LIST_KEYS = [
  'characters',
  'weaponPool',
  'passivePool',
  'seenMonsters',
  'seenWeapons',
] as const;

const SAVE_NUMBER_KEYS = ['coins', 'best'] as const;

const BOOLEAN_SETTING_KEYS = ['joystick', 'auto', 'sfx', 'bgm'] as const;
const VOLUME_SETTING_KEYS = ['volume', 'bgmVolume'] as const;

function saveListAllowlists(): Record<(typeof SAVE_LIST_KEYS)[number], readonly string[]> {
  return {
    characters: characterIds,
    weaponPool: weaponIds,
    passivePool: passiveIds,
    seenMonsters: [...SEEN_MONSTER_IDS],
    seenWeapons: weaponIds,
  };
}

export function initial(): SaveData {
  return {
    coins: 0,
    best: 0,
    characters: ['warrior'],
    weaponPool: ['axe', 'missile', 'dagger', 'aura'],
    passivePool: passiveIds.filter((x) => !['leech', 'crit'].includes(x)) as PassiveId[],
    seenMonsters: [],
    seenWeapons: [],
    settings: {
      quality: 'medium',
      joystick: true,
      auto: true,
      sfx: true,
      bgm: false,
      volume: 0.5,
      bgmVolume: 0.3,
    },
  };
}

/** 与 dist/game.js 第 11–18 行一致的存档字段校验 */
export function validateSavePayload(data: unknown): asserts data is Partial<SaveData> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('invalid save');
  }

  const record = data as Record<string, unknown>;
  const lists = saveListAllowlists();

  for (const [key, allowed] of Object.entries(lists) as [keyof typeof lists, readonly string[]][]) {
    const value = record[key];
    if (value !== undefined) {
      if (!Array.isArray(value) || !value.every((x) => typeof x === 'string' && allowed.includes(x))) {
        throw new Error(`invalid ${key}`);
      }
    }
  }

  for (const key of SAVE_NUMBER_KEYS) {
    const value = record[key];
    if (value !== undefined) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        throw new Error(`invalid ${key}`);
      }
    }
  }

  if (record.settings !== undefined) {
    const st = record.settings;
    if (!st || typeof st !== 'object' || Array.isArray(st)) {
      throw new Error('invalid settings');
    }
    const settings = st as Record<string, unknown>;
    if (settings.quality !== undefined && !QUALITY_LEVELS.includes(settings.quality as (typeof QUALITY_LEVELS)[number])) {
      throw new Error('invalid quality');
    }
    for (const key of BOOLEAN_SETTING_KEYS) {
      if (settings[key] !== undefined && typeof settings[key] !== 'boolean') {
        throw new Error('invalid setting');
      }
    }
    for (const key of VOLUME_SETTING_KEYS) {
      const v = settings[key];
      if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1)) {
        throw new Error('invalid volume');
      }
    }
  }
}

export function mergeSave(base: SaveData, partial: Partial<SaveData>): SaveData {
  const merged = Object.assign({}, base, partial) as SaveData;
  merged.settings = Object.assign({}, initial().settings, partial.settings ?? {}) as SaveSettings;
  return merged;
}

export function loadSaveFromRaw(raw: string | null): { save: SaveData; corrupted: boolean } {
  const base = initial();
  if (!raw) {
    return { save: base, corrupted: false };
  }

  try {
    const data: unknown = JSON.parse(raw);
    validateSavePayload(data);
    return { save: mergeSave(base, data), corrupted: false };
  } catch {
    return { save: base, corrupted: true };
  }
}

export class SaveManager {
  save: SaveData;

  constructor(
    private readonly storage: StorageAdapter,
    private readonly hooks: SaveManagerHooks = {},
  ) {
    this.save = this.load();
  }

  load(): SaveData {
    let raw: string | null = null;
    try {
      raw = this.storage.getItem(SAVE_KEY);
    } catch {
      raw = null;
    }

    try {
      if (!raw) {
        this.save = initial();
        return this.save;
      }

      const data: unknown = JSON.parse(raw);
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('invalid save');
      }

      validateSavePayload(data);
      const base = initial();
      this.save = mergeSave(base, data as Partial<SaveData>);
      return this.save;
    } catch {
      this.save = initial();
      try {
        this.storage.setItem(SAVE_KEY, JSON.stringify(this.save));
      } catch {
        /* 与 game.js 一致：写入失败时静默 */
      }
      this.hooks.onCorrupted?.();
      return this.save;
    }
  }

  persist(): void {
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.save));
    } catch (e) {
      this.hooks.onPersistError?.(e);
    }
  }

  resetToInitial(): void {
    this.save = initial();
    this.persist();
  }
}

// 供校验逻辑单测引用，确保数据表与 game.js 同源
export const saveCatalog = { characters, weapons, passives, characterIds, weaponIds, passiveIds };