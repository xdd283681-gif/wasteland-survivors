# DEVELOPMENT_LOG — 3D Evolution

## 2025-11-27

### Phase 0

- 完成 `docs/TECHNICAL_AUDIT.md`（并行 Agent）。

### Phase 1

- 引入 Vite + TypeScript + Three.js；`public/legacy/game.js` 保留 2D 回退。
- 抽出 `src/data/*`、`src/core/SaveManager.ts`、`src/gameplay/pools.ts`。

### Phase 2–4

- `src/gameplay/Simulation.ts`：二维逻辑与 `dist/game.js` 对齐；Vitest 逻辑测试 51 项 + legacy 49 项。
- `src/app/GameApp.ts`：DOM UI 与主循环接线。
- `src/render/WorldRenderer.ts`：3D 场景、相机 ~45°、瓦片地面、回旋斧/毒环、环境道具。

### Phase 5 — 占位 GLB 管线

- [x] `scripts/generate-placeholder-glb.mjs` + `npm run assets:gen`
- [x] 入库 `public/assets/models/characters/warrior.glb`、`enemies/grunt.glb`、`enemies/boss.glb`
- [x] `WorldRenderer` 敌人 GLB 路径切到 `enemies/` 子目录
- [x] runner / elite 占位 GLB（`assets:gen` 八件套）

### Phase 6 — 工程与契约文档

- [x] `docs/SAVE_MIGRATION.md`（`ashlands-v1` 无 version 与 3D 兼容）
- [x] `docs/TEST_REPORT.md`（51 + 49，2025-11-27）
- [x] README 中英混排（dev / build / test / assets:gen / legacy / 3D）
- [x] Vite `manualChunks` 拆分 `three`

### Phase 7 — 性能与发布

- [x] 八件占位 GLB + `AssetManager` 预加载 / `cloneGlb`
- [x] 菜单 `setPreviewCharacter`（GLB clone，无则胶囊）+ `GameApp.renderHome` 异步等 `loadOptionalModels`
- [ ] 程序占位动画（`AnimationSystem`：无骨骼 GLB 的 bob/sway/受击闪）
- [x] 性能脚本：`npm run bench:sim` / `bench:fps` + `docs/TEST_REPORT.md`「性能手测记录」
- [ ] InstancedMesh 尸潮与 GLB 几何替换稳定性（大规模压力）
- [ ] 多地图分区资源与 BGM 文件
- [ ] 存档 `version` 字段（仅在破坏性变更时，见 SAVE_MIGRATION）