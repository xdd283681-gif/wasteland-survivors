# 存档迁移 — `ashlands-v1` 与 3D 版

## 现状

| 项 | 说明 |
|----|------|
| **localStorage 键** | `ashlands-v1`（`src/core/Config.ts`，与 `public/legacy/game.js` 一致） |
| **载荷形态** | 扁平 JSON，**无** `version` / `schema` 字段 |
| **写入方** | 2D legacy、`SaveManager.persist()`（3D 入口）均 `JSON.stringify(save)` 全量覆盖 |
| **读取方** | `validateSavePayload` + `mergeSave(base, partial)`：缺省字段回填 `initial()` 默认值 |

3D 重构**未**更换存储键，也未引入版本号；玩家在 2D 与 3D 间切换时读写同一份进度（武器池、角色解锁、设置等）。

## 字段兼容

3D 版沿用 legacy 字段集（见 `docs/TECHNICAL_AUDIT.md` §2）：

- 数值：`coins`、`best`
- 列表：`characters`、`weaponPool`、`passivePool`、`seenMonsters`、`seenWeapons`（白名单校验）
- 设置：`settings.quality | joystick | auto | sfx | bgm | volume | bgmVolume`

**3D 专有数据**（当前无）：渲染画质已用 `settings.quality`；地图、相机等不进存档。

损坏或非法 JSON → 重置为 `initial()` 并写回（与 legacy 行为一致）。

## 未来迁移策略（建议）

在需要**破坏性**字段变更时再引入版本，避免现在给无版本 legacy 存档强加 `version: 1`：

1. **检测**：`load` 时若根对象无 `version`，视为 **legacy / v0**（即当前 `ashlands-v1` 形态）。
2. **迁移函数**：`migrateV0ToV1(raw): SaveData`，只做增量映射，不丢 `coins` / 解锁列表。
3. **持久化**：迁移成功后写入 `version: 1`（可选新键 `ashlands-v2`，或同键升级并一次性备份旧串到 `ashlands-v1-backup`）。
4. **回滚**：保留一个版本的只读 backup 键，便于支持工单恢复。

短期（Phase 5–7）：**保持无 version**，依赖 `mergeSave` 向前兼容新增可选字段（新字段仅出现在 `initial()` 与校验白名单中时再扩展）。

## 3D 与 Legacy 并行

| 场景 | 行为 |
|------|------|
| 仅 3D | 正常读写 `ashlands-v1` |
| 仅 Legacy | 同上 |
| 交替打开 | 共享进度；3D 不写入 legacy 不认识的键 |
| 清空站点数据 | 两端均新档 |

测试锚点：`tests/logic/save.test.ts`（Vitest）+ `tests/game.test.cjs` 前段存档用例。