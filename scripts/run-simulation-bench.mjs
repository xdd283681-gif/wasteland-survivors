/**
 * 纯 Simulation 墙上时钟基准：模拟 900s 游戏时间（18001 × 0.05s），不加载 Three。
 */
import { register } from 'node:module';
import { performance } from 'node:perf_hooks';
register('./register-ts.mjs', import.meta.url);

const { applyUpgradeChoice, createGame, finishUpgrade, step } = await import(
  '../src/gameplay/Simulation.ts'
);
const { initial } = await import('../src/core/SaveManager.ts');

const DT = 0.05;
const STEPS = 18001;
const viewport = { w: 1280, h: 720 };
const input = { keys: {}, joy: { x: 0, y: 0 } };

function autoUpgrade(game, save) {
  if (game.phase !== 'upgrade' || !game.upgradeOptions?.length) return;
  for (const choice of game.upgradeOptions) {
    const res = applyUpgradeChoice(game, choice, save);
    if (res.applied) {
      finishUpgrade(game, save);
      return;
    }
    if (!res.needsReplace) continue;
    const replace = Object.keys(game.weapons)[0];
    if (replace) {
      const withReplace = { ...choice, replace };
      if (applyUpgradeChoice(game, withReplace, save).applied) {
        finishUpgrade(game, save);
        return;
      }
    }
  }
  finishUpgrade(game, save);
}

const save = initial();
const game = createGame('warrior', save);
game.armor = 1;
game.damage = 8;
game.pickup = 0;
game.weapons.aura = { level: 7, evolved: true, timer: 0 };

let peakEnemies = 0;
let peakGems = 0;
const wallStart = performance.now();

for (let i = 0; i < STEPS; i++) {
  if (game.dead) break;
  autoUpgrade(game, save);
  step(game, DT, input, viewport, save);
  peakEnemies = Math.max(peakEnemies, game.enemies.length);
  peakGems = Math.max(peakGems, game.gems.length);
}

const wallMs = performance.now() - wallStart;
const simT = Math.floor(game.t);

const result = {
  simulatedSeconds: simT,
  wallMs: Math.round(wallMs),
  steps: STEPS,
  dt: DT,
  peakEnemies,
  peakGems,
  dead: game.dead,
  quality: save.settings.quality,
  node: process.version,
};

console.log(JSON.stringify(result, null, 2));
console.log(
  `\nSimulated ${simT}s in ${wallMs.toFixed(1)}ms; peak enemies ${peakEnemies}, gems ${peakGems}`,
);

if (simT < 900) {
  console.error('\nWARN: simulated time below 900s — check early death or step count.');
  process.exitCode = 1;
}