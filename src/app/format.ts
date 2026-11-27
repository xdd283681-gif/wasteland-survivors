/** 与 dist/game.js fmt() 一致：秒数格式化为 mm:ss */
export function fmt(t: number): string {
  t = Math.floor(t);
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}