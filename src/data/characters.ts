import type { WeaponId } from './weapons.js';

export const characters = {
  warrior: {
    name: '战士',
    icon: '⚔',
    sub: '坚韧 · 初始武器：回旋斧',
    hp: 135,
    speed: 115,
    pickup: 90,
    weapon: 'axe' as WeaponId,
  },
  mage: {
    name: '法师',
    icon: '✦',
    sub: '广域拾取 · 初始武器：追踪飞弹',
    hp: 85,
    speed: 125,
    pickup: 155,
    weapon: 'missile' as WeaponId,
  },
  ranger: {
    name: '游侠',
    icon: '➶',
    sub: '迅捷暴击 · 初始武器：短匕首',
    hp: 100,
    speed: 145,
    pickup: 100,
    weapon: 'dagger' as WeaponId,
  },
} as const;

export type CharacterId = keyof typeof characters;
export const characterIds = Object.keys(characters) as CharacterId[];