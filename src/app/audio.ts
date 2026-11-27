import type { GameState, SaveData } from '../data/types.js';

let audio: AudioContext | null = null;

export function ensureAudio(): AudioContext | null {
  if (!audio) {
    try {
      const Ctor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) audio = new Ctor();
    } catch {
      audio = null;
    }
  }
  if (audio?.state === 'suspended') {
    void audio.resume();
  }
  return audio;
}

export function bindAudioOnFirstPointer(): void {
  document.addEventListener(
    'pointerdown',
    () => {
      ensureAudio();
    },
    { once: true },
  );
}

/** 与 dist/game.js sound() 一致 */
export function sound(freq = 440, duration = 0.07, type: OscillatorType = 'sine', save?: SaveData): void {
  if (!save?.settings.sfx) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  try {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.045 * save.settings.volume, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + duration);
  } catch {
    /* 静默 */
  }
}

/** 与 dist/game.js musicBeat() 一致 */
export function musicBeat(game: GameState, save: SaveData): void {
  if (!save.settings.bgm) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const beat = Math.floor(game.t * 2);
  const g = game as GameState & { musicBeat?: number };
  if (beat === g.musicBeat) return;
  g.musicBeat = beat;
  try {
    const notes = [110, 164.81, 146.83, 130.81, 110, 164.81, 196, 146.83];
    const o = ctx.createOscillator();
    const v = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = notes[beat % notes.length];
    v.gain.setValueAtTime(0.025 * save.settings.bgmVolume, ctx.currentTime);
    v.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    o.connect(v);
    v.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.4);
  } catch {
    /* 静默 */
  }
}