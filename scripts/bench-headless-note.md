# Chrome / Edge 实机 FPS 手测（无自动化）

## 准备

```bash
npm run build
npm run preview
```

记下终端输出的本地 URL（通常 `http://localhost:4173/`）。

## 启用 FPS 叠层

在对战界面 URL 末尾加查询参数 `?fps=1`，例如：

`http://localhost:4173/?fps=1`

左上角会显示 **FPS** 与 **敌人 / 子弹 / 粒子 / 宝石** 计数。

## 测量步骤

1. 选择角色并开始一局（建议战士 + 默认画质 **high**）。
2. 站立或绕场移动 **60 秒**，目视记录 FPS 大致区间（叠层每 0.5s 刷新）。
3. 在设置里切换到 **medium** / **low**，各再测 60 秒。
4. 可选：Chrome DevTools → Performance → 录制约 10s，查看 Main / GPU 占用（不需保存 trace 亦可肉眼记 FPS）。

## 记录

将结果填入 [docs/TEST_REPORT.md](../docs/TEST_REPORT.md) 的「性能手测记录」表。

构建体积快照：

```bash
npm run bench:fps
```

逻辑层 900s 墙上时钟（无渲染）：

```bash
npm run bench:sim
```