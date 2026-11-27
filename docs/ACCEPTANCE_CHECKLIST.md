# 验收清单 — EVOLUTION_PLAN PART 11–12

**对照基准：** [EVOLUTION_PLAN.md](./EVOLUTION_PLAN.md)（§PART 11 性能与质量、§PART 12 最终交付）  
**代码快照日期：** 2026-11-27  
**自动化测试：** `npm run test:all` → Logic **51** + Legacy **49** = **100** 通过（见 [TEST_REPORT.md](./TEST_REPORT.md)）

**状态图例：** `通过` = 有代码/测试证据且与方案一致；`部分完成` = 可运行但未达「正式/真实」标准；`未验证` = 需人工实机或浏览器验收；`未完成` = 明显缺失。

---

## PART 11 — 性能目标（PC）

| 项 | 状态 | 证据路径 | 备注 |
|----|------|----------|------|
| 目标 60 FPS（PC） | 未验证 | `src/app/GameApp.ts`（`requestAnimationFrame` 主循环）、`src/render/WorldRenderer.ts` | 无 FPS 基准脚本或 CI 性能门；同屏敌人/粒子有画质分级上限（`src/core/Config.ts`） |
| 稳定摄像机 | 部分完成 | `src/render/WorldRenderer.ts`（`PerspectiveCamera`、平滑 `lookAt`） | 俯视跟随已实现；未做大幅震屏/切镜专项测试 |
| 流畅移动 | 通过 | `src/gameplay/Simulation.ts`、`tests/logic/combat.test.ts`、`tests/game.test.cjs` | 键盘/负向速度/摇杆有回归测试 |
| 大量敌人同时存在 | 部分完成 | `src/core/Config.ts`（`ENEMY_CAP_BY_QUALITY` 65/100/150）、`src/render/WorldRenderer.ts`（InstancedMesh 尸潮） | Legacy 15 分钟压测峰值约 60 敌（`tests/game.test.cjs`）；非 3D 专属 FPS 压测 |
| 完整战斗特效 | 部分完成 | `src/render/WorldRenderer.ts`（武器几何/链式闪电/毒环等）、`src/gameplay/Simulation.ts`（`spawnParticle`） | 主要为程序几何与粒子片；非管线级 VFX/后处理 |

## PART 11 — 性能目标（手机）

| 项 | 状态 | 证据路径 | 备注 |
|----|------|----------|------|
| 30–60 FPS（手机） | 未验证 | `src/app/GameApp.ts`（`pointer:coarse`、竖屏 `rotate-fallback`） | 需真机 Chrome/Safari 实测 |
| 稳定触控 | 通过 | `src/app/GameApp.ts`（`#joystick` Pointer Events）、`tests/game.test.cjs` | 虚拟摇杆与方向映射有 legacy 测试 |
| 无明显发热/卡顿 | 未验证 | — | 无温控/长时实机记录 |
| 自动降低远景模型精度（LOD） | 未完成 | — | 未见 LOD / 距离降模；仅 `quality` 影响像素比与粒子上限 |
| 合理限制粒子 | 通过 | `src/core/Config.ts`、`src/gameplay/Simulation.ts`、`src/render/WorldRenderer.ts` | 低/中/高：20/40/80 粒子帽 |
| 合理限制阴影 | 部分完成 | `src/render/WorldRenderer.ts`（`WebGLRenderer`，未启用 shadow map） | 方案要求「限制阴影」；当前基本无动态阴影，属保守实现而非分级阴影 |

## PART 11 — 质量标准（不得出现）

| 项 | 状态 | 证据路径 | 备注 |
|----|------|----------|------|
| 模型丢失 | 部分完成 | `src/engine/AssetManager.ts`（`loadGlb` 失败回退）、`docs/ASSET_MANIFEST.md` | GLB 缺失时回退程序几何；非「真实模型」交付 |
| 粉色材质 | 未验证 | `src/render/WorldRenderer.ts`（`MeshStandardMaterial`） | 需浏览器目视与 WebGL 控制台 |
| 黑屏 | 未验证 | `index.html`、`src/main.ts` | 构建/首屏需手测 |
| 无限加载 | 部分完成 | `src/render/WorldRenderer.ts`（`loadOptionalModels` 异步，不阻塞 `init`） | 无全屏 loading 门；GLB 慢载时可能短暂默认几何 |
| 玩家穿模 | 未验证 | `src/gameplay/Simulation.ts`（障碍物推开，`obstacles`） | 2D 逻辑碰撞投射到 3D；穿模需 3D 视觉验收 |
| 敌人卡在障碍物内 | 未验证 | 同上 | 逻辑有障碍圆碰撞；无导航网格 |
| 武器不造成伤害 | 通过 | `tests/logic/combat.test.ts`、`tests/game.test.cjs`（全武器类型攻击等） | |
| 升级后属性无变化 | 通过 | `tests/game.test.cjs`（升级、稀有度、被动、进化等） | |
| 死亡后无法重新开始 | 通过 | `src/app/GameApp.ts`（`#again`、`renderHome`）、`tests/game.test.cjs` | |
| 存档丢失 | 通过 | `src/core/SaveManager.ts`、`tests/logic/save.test.ts`、`docs/SAVE_MIGRATION.md` | 键 `ashlands-v1`，与 2D 兼容 |
| 手机无法操作 | 部分完成 | `src/app/GameApp.ts`、`tests/game.test.cjs`（全屏/旋转 fallback） | 模拟器与真机仍有差异，建议复测 |
| 关键功能须实际测试（非仅 TS 编译） | 部分完成 | `package.json`（`build` 含 `tsc`）、`npm run test:all` | 自动化 100 项偏逻辑契约；3D 渲染/UI 手测不足 |

---

## PART 12 — 游戏内容

| 项 | 状态 | 证据路径 | 备注 |
|----|------|----------|------|
| 完整 3D 游戏 | 部分完成 | `index.html`、`src/render/WorldRenderer.ts`、`src/app/GameApp.ts` | 可玩 3D 主流程；资产多为 TEMP/占位 |
| 三个角色 | 通过 | `src/data/characters.ts` | warrior / mage / ranger |
| 正式敌人模型 | 通过(占位) | `public/assets/models/enemies/*.glb`、`docs/ASSET_MANIFEST.md` | 四类敌人均有占位 GLB；仍非美术终版 |
| Boss 模型 | 部分完成 | `public/assets/models/enemies/boss.glb`、`src/data/enemies.ts` | 占位 GLB + 模板网格，非美术终版 |
| 七种武器 | 通过 | `src/data/weapons.ts`（7 种）、`tests/game.test.cjs` | axe / missile / dagger / aura / chain / nova / frost |
| 完整升级与进化 | 通过 | `src/gameplay/Simulation.ts`、`src/app/GameApp.ts` | 武器/被动/契约/进化 UI 与逻辑齐全 |
| 至少一张完整地图 | 部分完成 | `src/data/maps.ts`（urban）、`src/engine/MapTheme.ts`、`src/render/WorldRenderer.ts` | 程序化瓦片地面 + 雾/光主题；非手工关卡场景资产 |
| 三张地图后续扩展结构 | 通过 | `src/data/maps.ts`（urban/industrial/toxic）、`src/app/GameApp.ts`（按时间/难度切图） | 运行时切换主题与 `mapId` |
| 完整 HUD | 通过 | `index.html`、`src/styles/global.css`、`src/app/GameApp.ts`（`updateHUD`） | 生命、计时、武器、经验、小地图等 |
| 主菜单 | 通过 | `index.html`（`#home`）、`src/render/WorldRenderer.ts`（`setMenuMode`） | 3D 背景 orbit + DOM 首页 |
| 商店 | 通过 | `src/app/GameApp.ts`（`shop`、`SHOP_ITEMS`） | |
| 图鉴 | 通过 | `src/app/GameApp.ts`（`codex`、`CODEX_MONSTERS`） | |
| 设置 | 通过 | `src/app/GameApp.ts`（`settings`：画质/摇杆/音效/音量/重置存档） | |
| 存档 | 通过 | `src/core/SaveManager.ts`、`src/data/types.ts` | localStorage `ashlands-v1` |

## PART 12 — 技术内容

| 项 | 状态 | 证据路径 | 备注 |
|----|------|----------|------|
| 模块化源代码 | 通过 | `src/`（`app/`、`core/`、`data/`、`engine/`、`gameplay/`、`render/`） | |
| GLB 模型 | 通过(占位) | `public/assets/models/`、`scripts/generate-placeholder-glb.mjs`、`src/engine/AssetManager.ts` | 八件占位（3 角色 + 4 敌人 + axe）；菜单/玩家 clone 展示 |
| 材质 | 通过 | `src/render/WorldRenderer.ts`（`MeshStandardMaterial`、实例色） | PBR 程序色，非贴图资产库 |
| 动画 | 未完成 | `src/render/WorldRenderer.ts` | 无 `AnimationMixer`/骨骼动画；角色为静态/简单旋转 |
| 粒子特效 | 部分完成 | `src/gameplay/Simulation.ts`、`src/render/WorldRenderer.ts` | 逻辑粒子 + 简单网格片 |
| 音效 | 通过 | `src/app/audio.ts` | Web Audio 程序化音效与 BGM 开关 |
| 测试文件 | 通过 | `tests/logic/*.test.ts`、`tests/game.test.cjs`、`vitest.config.ts` | 合计 100 用例 |
| 构建配置 | 通过 | `package.json`、`vite.config.ts`、`tsconfig.json` | `npm run build` 类型检查 + 打包 |

## PART 12 — 文档

| 项 | 状态 | 证据路径 | 备注 |
|----|------|----------|------|
| TECHNICAL_AUDIT.md | 通过 | `docs/TECHNICAL_AUDIT.md` | |
| ASSET_MANIFEST.md | 通过 | `docs/ASSET_MANIFEST.md` | 标明 TEMP 状态 |
| SAVE_MIGRATION.md | 通过 | `docs/SAVE_MIGRATION.md` | |
| DEVELOPMENT_LOG.md | 通过 | `docs/DEVELOPMENT_LOG.md` | |
| TEST_REPORT.md | 通过 | `docs/TEST_REPORT.md` | |
| README.md | 通过 | `README.md` | |

---

## 汇总

| 类别 | 通过 | 部分完成 | 未验证 | 未完成 |
|------|------|----------|--------|--------|
| PART 11（共 23 项） | 5 | 9 | 8 | 1 |
| PART 12 游戏（14 项） | 11 | 3 | 0 | 0 |
| PART 12 技术（8 项） | 6 | 1 | 0 | 1 |
| PART 12 文档（6 项） | 6 | 0 | 0 | 0 |

**PART 11–12 整体：** 逻辑/UI/存档/测试骨架已对齐方案；**正式 3D 资产、角色动画、LOD、PC/手机 FPS 与视觉类缺陷** 仍未达到 EVOLUTION_PLAN 终态描述。

---

## 未完成 / 未验证项 — 建议下一步

1. **实机性能验收（P0）**  
   - PC：Chrome 性能面板记录 5/15 分钟，高画质下敌人顶格（150）时的 FPS。  
   - 手机：低/中画质 + 摇杆，记录 FPS 与发热；补充结果写入 `docs/TEST_REPORT.md` 或本表「备注」。

2. **正式资产替换（P0）**  
   - 按 `docs/ASSET_MANIFEST.md` 补齐 runner/elite、mage/ranger GLB 与贴图；更新 manifest 状态列。  
   - 扩展 `scripts/generate-placeholder-glb.mjs` 或导入授权模型。

3. **角色/敌人动画（P1）**  
   - 在 `WorldRenderer` 或独立 `AnimationSystem` 接入 `AnimationMixer`（idle/run/attack/death）。

4. **手机 LOD / 画质策略（P1）**  
   - 距离或画质档降低 InstancedMesh 细节或远裁；与现有 `ENEMY_CAP_BY_QUALITY` 联动文档化。

5. **3D 专属手测清单（P1）**  
   - 黑屏/粉材质/穿模/卡怪：固定路由（`npm run dev` → 开局 → 切 industrial/toxic → Boss）截图归档。

6. **持续回归**  
   - 每阶段执行 `npm run build && npm run test:all`；逻辑变更时保持 **100** 用例全绿。

---

*本文档仅记录验收状态，不修改 `src/` 实现。*