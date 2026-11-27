export const SAVE_KEY = 'ashlands-v1';

export const QUALITY_LEVELS = ['low', 'medium', 'high'] as const;
export type Quality = (typeof QUALITY_LEVELS)[number];

export const ENEMY_CAP_BY_QUALITY: Record<Quality, number> = {
  low: 65,
  medium: 100,
  high: 150,
};

export const SEEN_MONSTER_IDS = ['grunt', 'runner', 'elite'] as const;
export type SeenMonsterId = (typeof SEEN_MONSTER_IDS)[number];