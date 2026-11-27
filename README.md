# 荒野余烬 · Wasteland Survivors

Phase 1：Vite + TypeScript + Three.js 工程骨架（3D 引导层；完整玩法尚未接入）。

## 开发

```bash
npm install
npm run dev
```

## 构建

```bash
npm run build
```

产物输出到 `dist/`（`emptyOutDir: false`，保留既有 legacy 静态资源）。

## Legacy 2D 回退

旧版 2D 逻辑副本位于 `public/legacy/game.js`（源文件仍为根目录 `dist/game.js`）。
可用本地静态服务打开 `dist/index.html` 并加载 `game.js` 体验原版；Vite 开发入口为根目录 `index.html`。