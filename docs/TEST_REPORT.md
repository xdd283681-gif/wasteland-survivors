# 测试报告 — Wasteland Survivors

**日期：** 2026-11-27（本机复跑 `npm run test:all`）  
**命令：** `npm run test:all`（`test:logic` + `test:legacy`）

## 汇总

| 套件 | 框架 / 入口 | 用例数 | 结果 |
|------|-------------|--------|------|
| Logic | Vitest `tests/logic/*.test.ts` | **53** | 通过 |
| Legacy | Node `tests/game.test.cjs`（对齐 `public/legacy/game.js`） | **49** | 通过 |
| **合计** | | **102** | 通过 |

**最近复跑：** Vitest v2.1.9（51/51，约 2.7s）+ Legacy 49/49；15 分钟压力模拟约 14.2s（`tests/game.test.cjs`）。

**验收对照：** [ACCEPTANCE_CHECKLIST.md](./ACCEPTANCE_CHECKLIST.md)（EVOLUTION_PLAN PART 11–12）

## Logic 明细（51）

| 文件 | 数量 | 覆盖要点 |
|------|------|----------|
| `save.test.ts` | 16 | `initial`、损坏档、`mergeSave`、`SaveManager` |
| `boss.test.ts` | 4 | Boss 战流程边界 |
| `combat.test.ts` | 31 | 刷怪上限、武器/被动、拾取、契约、移动等 |

## Legacy 明细（49）

单文件 `tests/game.test.cjs`：存档、商店、战斗循环、升级、稀有度、触控/全屏、15 分钟压力模拟等（与 2D 离线版行为契约一致）。

## 构建验证

发布前建议：

```bash
npm run build
npm run test:all
```

3D 占位资产生成（可选）：

```bash
npm run assets:gen
```

## 性能手测记录

| 日期 | 类型 | 环境 | 画质 | 指标 | 结果 | 备注 |
|------|------|------|------|------|------|------|
| 2026-11-27 | sim 900s | Node v24.21.0 / win32 | medium（存档默认） | 墙上时钟 ms、峰值敌人/宝石 | **1631 ms**，peak E **60** / G **521** | `npm run bench:sim`；模拟 **900s** |
| | fps 实机 | 设备型号 / 浏览器 | high / med / low | 60s 平均 FPS | | `?fps=1` 叠层；见 `scripts/bench-headless-note.md` |
| | 构建体积 | `npm run bench:fps` | — | dist 合计 gzip | | |

手测命令：

```bash
npm run bench:sim    # 纯 Simulation 900s，无 Three
npm run bench:fps    # dist 体积 + 手测指引
```