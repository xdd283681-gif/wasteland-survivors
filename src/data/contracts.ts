export const contracts = [
  {
    id: 'blood',
    name: '鲜血契约',
    icon: '♜',
    desc: '武器伤害 +120%；每次击杀扣除 1 生命。',
  },
  {
    id: 'still',
    name: '逆行契约',
    icon: '☷',
    desc: '武器伤害 +180%；移动速度减少 180。',
  },
  {
    id: 'fragile',
    name: '玻璃契约',
    icon: '◇',
    desc: '冷却时间减半；生命上限减少 40。',
  },
] as const;

export type ContractId = (typeof contracts)[number]['id'];