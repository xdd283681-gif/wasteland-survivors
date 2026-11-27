export const passives = {
  damage: { name: '锋芒', desc: '武器伤害 +25%', icon: '⚔', max: 8 },
  speed: { name: '疾行', desc: '移动速度 +15%', icon: '➶', max: 8 },
  area: { name: '广域', desc: '武器范围 +20%', icon: '◎', max: 8 },
  cool: { name: '迅捷', desc: '武器冷却缩短 12%', icon: '⌛', max: 8 },
  pickup: { name: '引力', desc: '拾取范围 +35', icon: '◌', max: 8 },
  armor: { name: '坚甲', desc: '护甲 +12%', icon: '⬡', max: 8 },
  life: { name: '生命之种', desc: '生命上限 +25，并回复 25 生命', icon: '♥', max: 8 },
  leech: { name: '嗜血', desc: '每次击杀回复 1.5 生命', icon: '♠', max: 8 },
  luck: { name: '幸运', desc: '幸运 +25%，提高史诗强化出现概率', icon: '✧', max: 8 },
  crit: { name: '弱点洞悉', desc: '暴击概率 +12%', icon: '✷', max: 8 },
} as const;

export type PassiveId = keyof typeof passives;
export const passiveIds = Object.keys(passives) as PassiveId[];