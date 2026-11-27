# 荒野余烬 · Wasteland Survivors

Vite + TypeScript + Three.js 的 **3D 生存演化** 工程；核心玩法逻辑与 `public/legacy/game.js`（2D 离线版）对齐，`localStorage` 键仍为 `ashlands-v1`。

## 开发 · dev

```bash
npm install
npm run dev
```

浏览器打开 Vite 提示的本地地址；根目录 `index.html` 为 3D 入口。

## 构建 · build

```bash
npm run build
```

类型检查（`tsc --noEmit`）+ Vite 打包；产物在 `dist/`（`emptyOutDir: false`，保留既有 legacy 静态资源）。Three 单独拆包（`vite.config` `manualChunks`），减轻首屏 chunk 体积警告。

## 测试 · test

```bash
npm run test:logic    # Vitest，tests/logic，51 项
npm run test:legacy   # Node，对齐 game.js，49 项
npm run test:all      # 以上全部
```

明细见 [docs/TEST_REPORT.md](docs/TEST_REPORT.md)。

## 占位 3D 资产 · assets:gen

从程序几何导出占位 GLB（warrior / grunt / boss）：

```bash
npm run assets:gen
```

输出：

- `public/assets/models/characters/warrior.glb`
- `public/assets/models/enemies/grunt.glb`
- `public/assets/models/enemies/boss.glb`

运行时 `loadGlb` 失败则回退程序网格，见 [docs/ASSET_MANIFEST.md](docs/ASSET_MANIFEST.md)。

## Legacy 2D 回退

旧版逻辑副本：`public/legacy/game.js`（与根目录 `dist/game.js` 同源）。  
可用静态服务打开 `dist/index.html` 加载 legacy 脚本体验 2D；存档与 3D 共用，迁移说明见 [docs/SAVE_MIGRATION.md](docs/SAVE_MIGRATION.md)。

## 文档

- [DEVELOPMENT_LOG.md](docs/DEVELOPMENT_LOG.md) — 阶段进度  
- [TECHNICAL_AUDIT.md](docs/TECHNICAL_AUDIT.md) — 审计与存档字段  
- [EVOLUTION_PLAN.md](docs/EVOLUTION_PLAN.md) — 3D 演化方案