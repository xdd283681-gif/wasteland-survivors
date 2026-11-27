export type PoolName = 'enemies' | 'bullets' | 'particles';

const pools: Record<PoolName, Record<string, unknown>[]> = {
  enemies: [],
  bullets: [],
  particles: [],
};

export function alloc<T extends Record<string, unknown>>(pool: PoolName, data: T): T {
  const bucket = pools[pool];
  const o = (bucket.pop() as T | undefined) ?? ({} as T);
  Object.assign(o, data);
  return o;
}

export function free(pool: PoolName, o: Record<string, unknown>): void {
  pools[pool].push(o);
}

export function clearPool(pool: PoolName): void {
  pools[pool].length = 0;
}

export function clearAllPools(): void {
  for (const key of Object.keys(pools) as PoolName[]) {
    pools[key].length = 0;
  }
}

export function poolSize(pool: PoolName): number {
  return pools[pool].length;
}