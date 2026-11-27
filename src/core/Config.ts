export const SAVE_KEY = 'ashlands-v1';

export const QUALITY_LEVELS = ['low', 'medium', 'high'] as const;
export type Quality = (typeof QUALITY_LEVELS)[number];

export const ENEMY_CAP_BY_QUALITY: Record<Quality, number> = {
  low: 65,
  medium: 100,
  high: 150,
};

/** 同屏粒子上限。渲染切片与模拟生成都读这一档。 */
export const PARTICLE_CAP_BY_QUALITY: Record<Quality, number> = {
  low: 20,
  medium: 40,
  high: 80,
};

export const SEEN_MONSTER_IDS = ['grunt', 'runner', 'elite', 'boss'] as const;
export type SeenMonsterId = (typeof SEEN_MONSTER_IDS)[number];