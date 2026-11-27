export const weapons = {
  axe: {
    name: '回旋斧',
    icon: '✳',
    desc: '利斧环绕自身，切开靠近的敌人。',
    pair: 'area',
    evo: '星陨风暴',
  },
  missile: {
    name: '追踪飞弹',
    icon: '✦',
    desc: '自动追踪最近的敌人。',
    pair: 'cool',
    evo: '彗星群',
  },
  dagger: {
    name: '短匕首',
    icon: '➤',
    desc: '快速射向最近的敌人。',
    pair: 'crit',
    evo: '千刃',
  },
  aura: {
    name: '毒光环',
    icon: '◉',
    desc: '对附近敌人持续造成伤害。',
    pair: 'area',
    evo: '瘟疫之环',
  },
  chain: {
    name: '雷电链',
    icon: 'ϟ',
    desc: '闪电在附近敌人间跳跃。',
    pair: 'luck',
    evo: '天罚',
  },
  nova: {
    name: '余烬新星',
    icon: '✺',
    desc: '定期向四周发射火球。',
    pair: 'damage',
    evo: '日冕',
  },
  frost: {
    name: '霜刃',
    icon: '❄',
    desc: '向最近的敌人发射寒冰弹。',
    pair: 'speed',
    evo: '永冬',
  },
} as const;

export type WeaponId = keyof typeof weapons;
export const weaponIds = Object.keys(weapons) as WeaponId[];