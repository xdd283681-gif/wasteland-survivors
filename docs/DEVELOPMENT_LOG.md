# DEVELOPMENT_LOG — 3D Evolution

## 2025-11-27

### Phase 0

- 完成 `docs/TECHNICAL_AUDIT.md`（并行 Agent）。

### Phase 1

- 引入 Vite + TypeScript + Three.js；`public/legacy/game.js` 保留 2D 回退。
- 抽出 `src/data/*`、`src/core/SaveManager.ts`、`src/gameplay/pools.ts`。

### Phase 2–4

- `src/gameplay/Simulation.ts`：二维逻辑与 `dist/game.js` 对齐；Vitest 46 项通过。
- `src/app/GameApp.ts`：DOM UI 与主循环接线。
- `src/render/WorldRenderer.ts`：3D 场景、相机 ~45°、瓦片地面、回旋斧/毒环、环境道具。

### 待办（Phase 5+）

- GLB 角色与 Boss、InstancedMesh 尸潮优化、多地图分区、音效资源文件。