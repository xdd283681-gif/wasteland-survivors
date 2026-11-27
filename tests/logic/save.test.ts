import { describe, expect, it, vi } from 'vitest';
import { SAVE_KEY } from '../../src/core/Config.js';
import {
  SaveManager,
  initial,
  loadSaveFromRaw,
  mergeSave,
  validateSavePayload,
} from '../../src/core/SaveManager.js';

function memoryStorage() {
  let value: string | null = null;
  return {
    getItem: (key: string) => (key === SAVE_KEY ? value : null),
    setItem: (key: string, v: string) => {
      if (key === SAVE_KEY) value = v;
    },
    raw: () => value,
  };
}

describe('initial save', () => {
  it('matches game.js default profile', () => {
    const save = initial();
    expect(save.coins).toBe(0);
    expect(save.best).toBe(0);
    expect(save.characters).toEqual(['warrior']);
    expect(save.weaponPool).toEqual(['axe', 'missile', 'dagger', 'aura']);
    expect(save.passivePool).not.toContain('leech');
    expect(save.passivePool).not.toContain('crit');
    expect(save.settings).toEqual({
      quality: 'medium',
      joystick: true,
      auto: true,
      sfx: true,
      bgm: false,
      volume: 0.5,
      bgmVolume: 0.3,
    });
  });
});

describe('loadSaveFromRaw', () => {
  it('returns fresh save when raw is null', () => {
    const { save, corrupted } = loadSaveFromRaw(null);
    expect(corrupted).toBe(false);
    expect(save.coins).toBe(0);
  });

  it('flags corrupted on malformed JSON', () => {
    const { save, corrupted } = loadSaveFromRaw('{bad');
    expect(corrupted).toBe(true);
    expect(save.coins).toBe(0);
  });

  it('flags corrupted on invalid root shape', () => {
    const { save, corrupted } = loadSaveFromRaw(JSON.stringify(['array']));
    expect(corrupted).toBe(true);
    expect(save.characters).toEqual(['warrior']);
  });

  it('flags corrupted when characters is null', () => {
    const { corrupted } = loadSaveFromRaw(JSON.stringify({ characters: null }));
    expect(corrupted).toBe(true);
  });
});

describe('partial save merge', () => {
  it('fills missing settings from defaults', () => {
    const { save, corrupted } = loadSaveFromRaw(
      JSON.stringify({ coins: 20, settings: { sfx: false } }),
    );
    expect(corrupted).toBe(false);
    expect(save.coins).toBe(20);
    expect(save.settings.auto).toBe(true);
    expect(save.settings.sfx).toBe(false);
    expect(save.settings.volume).toBe(0.5);
  });

  it('mergeSave keeps default settings keys', () => {
    const merged = mergeSave(initial(), { coins: 99, settings: { bgm: true } as never });
    expect(merged.coins).toBe(99);
    expect(merged.settings.bgm).toBe(true);
    expect(merged.settings.joystick).toBe(true);
  });
});

describe('validateSavePayload', () => {
  it('rejects unknown character id', () => {
    expect(() => validateSavePayload({ characters: ['warrior', 'hacker'] })).toThrow(/invalid characters/);
  });

  it('rejects negative coins', () => {
    expect(() => validateSavePayload({ coins: -1 })).toThrow(/invalid coins/);
  });

  it('rejects invalid quality', () => {
    expect(() => validateSavePayload({ settings: { quality: 'ultra' } })).toThrow(/invalid quality/);
  });

  it('rejects out-of-range volume', () => {
    expect(() => validateSavePayload({ settings: { volume: 1.5 } })).toThrow(/invalid volume/);
  });

  it('accepts valid partial payload', () => {
    expect(() =>
      validateSavePayload({
        coins: 10,
        characters: ['warrior'],
        weaponPool: ['axe'],
        settings: { sfx: false, volume: 0.25 },
      }),
    ).not.toThrow();
  });

  it('accepts boss in seenMonsters', () => {
    expect(() =>
      validateSavePayload({
        seenMonsters: ['grunt', 'boss'],
      }),
    ).not.toThrow();
  });
});

describe('SaveManager', () => {
  it('resets and rewrites storage on corrupt load', () => {
    const storage = memoryStorage();
    storage.setItem(SAVE_KEY, '{"characters":null}');
    const onCorrupted = vi.fn();
    const mgr = new SaveManager(storage, { onCorrupted });
    expect(onCorrupted).toHaveBeenCalledTimes(1);
    expect(mgr.save.characters).toEqual(['warrior']);
    expect(JSON.parse(storage.raw()!).characters).toEqual(['warrior']);
  });

  it('persist survives write errors', () => {
    const onPersistError = vi.fn();
    const mgr = new SaveManager(
      {
        getItem: () => null,
        setItem: () => {
          throw new Error('quota');
        },
      },
      { onPersistError },
    );
    mgr.save.coins = 5;
    expect(() => mgr.persist()).not.toThrow();
    expect(onPersistError).toHaveBeenCalled();
  });

  it('round-trips valid save through storage', () => {
    const storage = memoryStorage();
    const a = new SaveManager(storage);
    a.save.coins = 42;
    a.save.best = 120;
    a.persist();
    const b = new SaveManager(storage);
    expect(b.save.coins).toBe(42);
    expect(b.save.best).toBe(120);
    expect(b.save.settings.auto).toBe(true);
  });
});