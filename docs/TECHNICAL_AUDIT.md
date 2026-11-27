# 《荒野余烬》Phase 0 技术审计报告

**审计日期：** 2025-11-27  
**审计范围：** 仓库根目录全部可读源码（以 `dist/game.js` 为唯一游戏逻辑源）  
**对照文档：** `docs/EVOLUTION_PLAN.md`（目标架构与迁移原则）  
**测试入口：** `node tests/game.test.cjs`（依赖 Node.js，无 `package.json`）

---

## 1. 现有文件清单与职责

| 路径 | 类型 | 职责 |
|------|------|------|
| `dist/index.html` | 壳页面 | DOM 结构：主菜单 `#home`、战斗 HUD `#hud`、模态层 `#modal`、Canvas `#game`、虚拟摇杆、横屏/小窗阻断层；仅引用 `style.css` 与 `game.js?v=11` |
| `dist/style.css` | 样式 | 暗色 UI、主菜单网格、HUD、升级卡牌稀有度边框、手机竖屏布局、`body.rotate-fallback` 整页旋转适配 |
| `dist/game.js` | **单文件游戏** | 存档、状态机、战斗模拟、`requestAnimationFrame` 主循环、Canvas 2D 绘制、离屏精灵缓存、Web Audio 简易音效/伪 BGM、全量 UI 字符串拼接 |
| `tests/game.test.cjs` | 回归测试 | `vm.runInContext` 注入 DOM/localStorage 桩，对 `dist/game.js` 执行 40+ 条规则断言（无 Vitest/Jest） |
| `docs/EVOLUTION_PLAN.md` | 工程指令 | 3D/TS/Vite 目标结构、逻辑与渲染分离原则、分阶段交付要求 |
| `docs/reference/*.png` | 参考图 | 3D 视觉方向参考（未接入运行时） |
| `使用说明.md` | 用户说明 | 在线/离线入口、操作与存档提示 |
| `荒野余烬-离线版.html` | 离线入口 | 与 dist 类似的单文件/打包游玩入口（本审计未展开其内联差异） |
| `.openai/hosting.json` | 发布配置 | 静态托管元数据 |

**缺失项（相对进化方案）：** 无 `package.json`、`tsconfig.json`、`vite.config.ts`、`src/` 模块化源码目录；游戏逻辑 100% 位于 `dist/game.js`（约 170 行高密度代码，~44KB）。

---

## 2. 存档键 `ashlands-v1` 完整字段与校验规则

**存储位置：** `localStorage`，键名固定为 **`ashlands-v1`**。  
**写入函数：** `persist()` → `JSON.stringify(save)`；损坏时 `alert` 并重置为 `initial()` 后尝试写入。

### 2.1 默认结构（`initial()`）

```javascript
{
  coins: 0,           // number，永久金币
  best: 0,            // number，最长存活时间（秒）
  characters: ['warrior'],  // string[]，已解锁角色 id
  weaponPool: ['axe','missile','dagger','aura'],  // 升级池可出现的武器
  passivePool: [除 leech、crit 外的全部 passive id],
  seenMonsters: [],   // 图鉴已遇见怪物
  seenWeapons: [],    // 图鉴已遇见武器
  settings: {
    quality: 'medium',  // 'low' | 'medium' | 'high'
    joystick: true,
    auto: true,         // 升级 45s 自动选
    sfx: true,
    bgm: false,
    volume: 0.5,        // 音效 0~1
    bgmVolume: 0.3      // BGM 0~1
  }
}
```

### 2.2 校验规则（加载时，任一失败则整档重置）

| 检查项 | 规则 |
|--------|------|
| 根对象 | `JSON.parse` 成功；结果为非 null 的普通对象（非数组） |
| `characters` | 若存在：必须为字符串数组，且每项 ∈ `warrior`/`mage`/`ranger` |
| `weaponPool` | 若存在：每项 ∈ 七种武器 id |
| `passivePool` | 若存在：每项 ∈ 十种 passive id |
| `seenMonsters` | 若存在：每项 ∈ `grunt`/`runner`/`elite` |
| `seenWeapons` | 若存在：每项 ∈ 七种武器 id |
| `coins` / `best` | 若存在：有限 number 且 `>= 0` |
| `settings` | 若存在：普通对象；`quality` 仅 low/medium/high；`joystick`/`auto`/`sfx`/`bgm` 为 boolean；`volume`/`bgmVolume` 为 0~1 的有限 number |

### 2.3 合并策略

- 有效存档：`save = Object.assign(initial(), data)`，**`settings` 再与默认 `settings` 深合并**（`Object.assign(initial().settings, data.settings||{})`）。
- 部分旧档（仅 `coins` + 部分 `settings`）可保留用户字段并补全默认（测试覆盖）。
- 结构错误（如 `characters: null`）触发重置与 `alert('存档数据损坏，已重置为新存档')`。
- `persist()` 写入失败仅 `toast`，不抛错（配额等）。

### 2.4 局外写入时机

- 死亡结算 `die()`：`save.coins`、`save.best`、`seenMonsters`/`seenWeapons` 合并后 `persist()`。
- 商店购买、设置变更、手动重置存档。

**局内 `game.coins` 与 `save.coins` 分离**；永久金币仅在死亡时累加：`Math.floor(t/10) + Math.floor(kills/8)`。

---

## 3. 全局状态机 `state` 取值与流转

### 3.1 取值

| `state` | 含义 |
|---------|------|
| `home` | 主菜单（初始、`renderHome()`） |
| `playing` | 战斗进行中，`step(dt)` 推进模拟 |
| `paused` | 暂停（系统设置、暂停菜单）；`closeModal()` 恢复 `playing` |
| `upgrade` | 升级选卡；不执行 `step` 中的经验宝石拾取循环早退点之后仍可能已进入 upgrade |
| `dead` | 本局结束，结算模态 |

辅助全局：`modalType`（当前模态标题，用于升级自动选择与 UI）、`blocked`（桌面小窗禁止模拟）、`game`（`null` 或局内对象）。

### 3.2 流转图

```mermaid
stateDiagram-v2
  [*] --> home: 启动 renderHome
  home --> playing: startGame
  playing --> paused: 暂停键 / settings()
  paused --> playing: closeModal（非 dead）
  playing --> upgrade: levelUp → chooseUpgrades
  upgrade --> playing: finishUpgrade
  upgrade --> upgrade: 武器满 6 槽 → 替换武器子模态
  playing --> dead: die() / hurt 致死 / 契约 fragile
  dead --> playing: 再来一局 startGame
  dead --> home: 返回首页 renderHome
  playing --> home: 暂停 → 退出 renderHome
  upgrade --> home: （仅通过 die 等间接；正常无直达）
```

### 3.3 与主循环的交互（`frame`）

- `document.hidden` 或 `blocked`：不 `step`、不 `draw`（时间冻结）。
- `state === 'playing'`：`step(dt)`。
- `state === 'upgrade'` 且 `save.settings.auto` 且 `modalType === '选择一项强化'`：`autoLeft` 倒计时，到期 `applyChoice` 随机一项。
- **任意非 home 状态**下仍会 `draw()`（除非 hidden/blocked）。

---

## 4. `game` 对象完整字段

由 `startGame()` 初始化；运行中由 `step`/`hurt`/`kill` 等增减。

### 4.1 玩家与进度

| 字段 | 初始/说明 |
|------|-----------|
| `t` | 0，存活时间（秒） |
| `x`, `y` | 0，世界坐标（逻辑中心为镜头跟随点） |
| `hp`, `maxHp` | 来自角色 `chars[selected].hp` |
| `speed` | 角色基础 + passive/契约 |
| `pickup` | 拾取半径基础 + passive |
| `level`, `xp`, `next` | 1, 0, 8；升级后 `next = floor(8 + level*5 + level^1.4)` |
| `kills`, `coins` | 局内击杀与可转化永久金币 |
| `difficulty` | 1 + floor(t/30)，每秒在 step 重算 |
| `dead` | false |

### 4.2 战斗属性乘区

| 字段 | 初始 | 作用 |
|------|------|------|
| `damage` | 1 | 武器伤害乘数（含契约、passive） |
| `area` | 1 | 范围乘数 |
| `cool` | 1 | 冷却乘数（越小越快） |
| `armor` | 0 | 减伤比例，伤害 `* (1-armor)`，可超过 1 时不回血（测试限定） |
| `luck` | 0 | 稀有度、契约概率、精英掉落 |
| `leech` | 0 | 击杀回复 HP；可为负 |
| `crit` | ranger 0.15 else 0 | 暴击率，暴击 ×2 伤害 |
| `inv` | 0 | 受伤后无敌帧（约 0.65s） |

### 4.3 刷新计时器

| 字段 | 初始 | 用途 |
|------|------|------|
| `spawn` | 0.2（开局后改） | 普通怪刷怪间隔倒计时 |
| `eliteSpawn` | 22 | 精英刷怪 |
| `hazardSpawn` | 17 | 地面毒/火圈 |
| `reinforce` | （step 内首次） | 近场 grunt 补强，间隔 1.5s |

### 4.4 构筑

| 字段 | 类型 | 说明 |
|------|------|------|
| `weapons` | `Record<id,{level,evolved,timer}>` | 最多 6 把；`timer` 为非斧武器的 CD 剩余 |
| `passives` | `Record<id,叠层层数>` | 每层上限见 `passives[id].max`（8） |
| `contracts` | `string[]` | 最多 2 个契约 id |
| `notable` | `string[]` | 史诗/传说 passive 描述记录（结算展示） |
| `pity` | 0 | 连续未出史诗/传说则 +1，≥4 强制高品质 |

### 4.5 实体容器

| 字段 | 元素结构要点 |
|------|----------------|
| `enemies[]` | 池化对象：`x,y,type,hp,maxHp,speed,radius,damage,hit,dead,axeHit,kx,ky` |
| `bullets[]` | `x,y,vx,vy,life,damage,r,homing,color` |
| `gems[]` | 经验：`x,y,value,life`（elite 死亡 25，否则 1） |
| `drops[]` | `x,y,type,life`，type ∈ heal/magnet/berserk/freeze/bomb |
| `particles[]` | 池化：`x,y,vx,vy,life,color` |
| `hazards[]` | `x,y,life,phase,type`（poison/fire） |
| `obstacles` | `Map<key,{key,x,y,r,hp}>`  procedurally |
| `destroyed` | `Set<key>` 已摧毁障碍格 |

### 4.6 增益状态（秒）

`freeze`, `magnet`, `berserk`；buff 拾取可刷新 duration（magnet/berserk=10，freeze=2）。

### 4.7 图鉴（局内 Set）

`seenMonsters`, `seenWeapons`（死亡合并到 `save`）。

### 4.8 运行时附加（非 startGame 显式赋值）

| 字段 | 来源 |
|------|------|
| `moving`, `facing` | `step` 移动时 |
| `musicBeat` | `musicBeat(g)` 防重复触发 |
| `links` | `new Set()` **当前源码未使用**（死字段，迁移时可删或预留） |

---

## 5. 七种武器：数值、冷却、进化配对

数据表 `weapons`（静态）+ 运行时 `game.weapons[id]`。

### 5.1 静态元数据

| id | 名称 | 进化名 | 配对 passive (`pair`) | 解锁 |
|----|------|--------|----------------------|------|
| `axe` | 回旋斧 | 星陨风暴 | `area` | 默认池 |
| `missile` | 追踪飞弹 | 彗星群 | `cool` | 默认池 |
| `dagger` | 短匕首 | 千刃 | `crit` | 默认池 |
| `aura` | 毒光环 | 瘟疫之环 | `area` | 默认池 |
| `chain` | 雷电链 | 天罚 | `luck` | 商店 70 币 |
| `nova` | 余烬新星 | 日冕 | `damage` | 商店 90 币 |
| `frost` | 霜刃 | 永冬 | `speed` | 商店 110 币 |

### 5.2 进化条件

- 武器 **等级 ≥ 7** 且 **未进化**；
- 局内已拥有对应 **`game.passives[weapons[id].pair] >= 1`**；
- 升级池出现 `{type:'evolve', rarity:'传说'}`；选择后 `evolved=true`（等级保持）。

### 5.3 威力公式（共用）

`power = 1 + (level-1)*0.22 + (evolved ? 1.2 : 0)`

非斧武器冷却：`timer = max(0.04, base[id] * game.cool * (berserk>0 ? 0.5 : 1))`

| id | base 冷却（秒） | 攻击机制 |
|----|-----------------|----------|
| `missile` | 1.1 | 最近敌人，速度 280，伤害 30×power，半径 7，**homing**；进化 3 发扇形 |
| `dagger` | 0.55 | 速度 420，伤害 18×power，半径 4；进化 3 发 |
| `aura` | 0.7 | 半径 `(90+level*5)*area` 内所有敌人 **9×power**（每 tick） |
| `chain` | 2.3 | 280×area 内排序取 `3+floor(level/2)+(evolved?3:0)` 个目标，各 **27×power** |
| `nova` | 2.0 | `6+floor(level/2)+(evolved?4:0)` 个方向火球，速度 230，伤害 18×power，寿命 1.5s |
| `frost` | 0.8 | 同导弹弹道参数（280/30/r7），无 homing；进化 3 发 |
| `axe` | **无 base** | 见下 |

### 5.4 回旋斧（逻辑在 `step`，非 `fire`）

- 数量：`axeCount = 2 + (level-1) + (evolved ? 4 : 0)` → 1 级 2 把，7 级未进化 8，进化后 +4（7 级进化共 12，与测试一致）。
- 轨道半径 `(58+level*4)*area`，角速度 `g.t*2.3`。
- 伤害：`28*(1+level*0.22)*(evolved?2:1)`，同一敌人 **0.35s** 内不重复（`axeHit`）。
- 可削减障碍 `hp` 并摧毁。

### 5.5 武器槽

- 开局 1 把；升级获得新武器时若已有 **6 把**，进入替换 UI 或 `#skipWeapon` 放弃。
- HUD / 结算 / 图鉴用 `weapons` 静态表展示。

---

## 6. 三种敌人与刷新规则

### 6.1 基础属性（`spawnEnemy`）

`scale = 1 + ln(difficulty-1)*0.55`（difficulty≥1）  
伤害公用：`damage * scale * (0.45 + min(0.55, t/120))`

| type | HP | speed | radius | 基础 damage |
|------|-----|--------|--------|-------------|
| `grunt` | 32×scale | 58×(1+ln(d-1)*0.04) | 14 | 12×scale×… |
| `runner` | 18×scale | 108×… | 10 | 9×scale×… |
| `elite` | 190×scale | 48×… | 25 | 24×scale×… |

追逐速度 capped：`min(e.speed, max(45, |player.speed|*0.8))`；接触伤害调用 `hurt` + `repelNearby` 击退。

### 6.2 出场位置

- **开局：** 7 只 grunt 环形 `r∈[185,265]`。
- **常规定时 `spawn`：** 屏外四边随机；类型 `runner` 概率 `min(0.4, t/500)` 否则 `grunt`；间隔 `0.2/(1+ln(difficulty-1)*0.12)`。
- **补强 `reinforce`：** 玩家 320 内非精英活怪 <4 时，最多补至 8 只附近 grunt，冷却 1.5s。
- **精英 `eliteSpawn`：** 独立 cap **5**；间隔 `max(14, 35 - ln(difficulty)*4)`。
- **上限（非精英）** 由 `save.settings.quality`：`low 65 / medium 100 / high 150`。

### 6.3 脱战与掉落

- 距离玩家超过阈值（精英 2200，其他 `max(850, hypot(w/2,h/2)+120)`）→ 标记死亡；**精英脱战仍掉落 value=25 经验宝石**。
- 击杀：经验宝石 + 概率掉落 + 10% 局内金币；精英掉落率 `0.32 + luck*0.08`。

### 6.4 障碍与 AI

- 障碍与玩家/敌人圆碰撞分离（非 NavMesh）。
- 击退 `kx/ky` 每帧衰减；池回收敌人在 `kill` 后 `clean` 释放。

---

## 7. 升级 / 契约 / 稀有度算法要点

### 7.1 升级触发

拾取宝石 `g.xp += value`，`xp >= next` → `levelUp()`：扣 xp、level++、重算 next、`chooseUpgrades()`。

### 7.2 候选池 `chooseUpgrades`

1. **武器：** `save.weaponPool` 中，未持有或 level<7 → `{type:'weapon'}`；满级且有配对 passive → `{type:'evolve'}`。
2. **被动：** `save.passivePool`，层数 < max → `{type:'passive', rarity: rollRarity(luck)}`。
3. **契约：** `contracts.length < 2`，未持有，概率 `0.25 + luck*0.05` → 史诗契约。
4. **保底（pity≥4）：** 强制从史诗/传说候选抽一项升稀有度，或被动池，或 `{heal, 史诗}`；否则从池随机抽满 **3 项不重复**（type:id），不足用 `{heal}` 填充。
5. **pity 计数：** 本轮 options 含史诗/传说 → pity=0，否则 pity++。

### 7.3 `rollRarity(luck)` 阈值（`r=Math.random()`）

- 传说：`r < 0.015 + luck*0.01`
- 史诗：`r < 传说界 + 0.08 + luck*0.035`
- 稀有：`r < 史诗界 + 0.23 + luck*0.05`
- 否则普通

`rarityPower`：普通 1 / 稀有 1.5 / 史诗 2 / 传说 3 → 乘到 passive 数值（`cool` 为 `0.88^m` 叠乘）。

### 7.4 契约（最多 2 个）

| id | 效果 |
|----|------|
| `blood` | damage +1.2（+120%）；leech -1（击杀扣血） |
| `still` | damage +1.8；speed -180 |
| `fragile` | cool ×0.5；maxHp -40；hp  clamp；hp≤0 立即 `die()` |

### 7.5 `applyChoice` 摘要

- weapon：升级 level 或新建；满 6 替换流程。
- evolve：`evolved=true`。
- passive：层数+1 + switch 改 `game.*`。
- contract：推入 `contracts` 并应用上表。
- heal：+35 或史诗 +70 HP。

`finishUpgrade` → `state='playing'`，若仍 `xp>=next` 链式 `levelUp()`。

---

## 8. Canvas 2D 渲染与逻辑耦合点（3D 分离清单）

**原则（对齐 EVOLUTION_PLAN）：** 逻辑坐标保持 **二维 `(x,y)`**；3D 层映射 `Three.X←x, Three.Z←y`。

### 8.1 应下沉为「纯逻辑」、与渲染解耦的模块

| 耦合点 | 当前位置 | 分离建议 |
|--------|----------|----------|
| 世界模拟 | `step`, `hurt`, `kill`, `damage`, `fire`, `spawnEnemy`, `obstacles` | `src/gameplay/*`，无 `ctx`/`canvas` |
| 碰撞/距离 | 全文件 `Math.hypot` 圆碰撞 | `CombatSystem` / `Collision` |
| 掉落与经济 | `pickup`, `gems`, `drops` | `LootSystem` |
| 升级 RNG | `chooseUpgrades`, `rollRarity`, `applyChoice` | `UpgradeSystem` + `src/data/*` |
| 存档 | `initial`, 加载校验, `persist` | `SaveManager` |
| 状态机 | `state`, `startGame`, `die`, `renderHome` 中逻辑部分 | `GameState` / `GameManager` |

### 8.2 应保留在渲染/UI 层

| 耦合点 | 当前位置 | 3D 目标 |
|--------|----------|---------|
| 主循环绘制 | `draw()`, `frame()` 中的 `draw()` | `Renderer3D` 订阅 game 快照或实体列表 |
| 镜头 | `draw` 中 `translate(w/2-px,h/2-py)` | `CameraController` 跟随 `(game.x, game.y)` |
| 精灵 | `sprites`, `spriteCanvas`, `drawSprite` | GLB + `AssetManager` |
| 地形格 | `draw` 中 checker 草地 | 模块化地面/装饰网格 |
| 特效圆/粒子 | `circle`, `particles` 绘制 | `ParticleManager` / 着色器 |
| DOM HUD | `updateHUD`, `modal`, `innerHTML` | `src/ui/*`（可保留 DOM 或 Canvas/WebGL UI） |
| 输入 | `keys`, `joy`, `resize` 旋转映射 | `controls/*` → 仅写 `game` 意图 |

### 8.3 高风险重复/双份逻辑（迁移时必须单一数据源）

1. **回旋斧：** 伤害判定在 `step` 轨道计算；**绘制**在 `draw` 再次用相同公式算 `a,r,x,y` — 3D 应共享「斧头世界位置列表」或由逻辑层发事件。
2. **`obstacles()`：** 同时服务碰撞与「可见障碍」；删除/摧毁在 step，绘制遍历 `game.obstacles`。
3. **`axe` 在 `fire()` 内 early return：** 武器开火入口不统一，索引时易漏。
4. **`renderHome`：** 调用 `sprites[id].toDataURL()` 生成角色缩略图 — 与战斗精灵同源，换 3D 后需预览渲染或静态图。
5. **音频：** `sound`/`musicBeat` 与 `save.settings` 耦在全局，宜抽 `AudioService`。

### 8.4 性能相关（现状）

- 对象池：`pools.enemies/bullets/particles` + `alloc`/`free`。
- 粒子数量受 `quality` 限制。
- Canvas DPR cap 2；无 InstancedMesh 概念。

---

## 9. 测试 Harness 依赖的全局符号列表

测试通过 `vm.runInContext(source, box)` 加载脚本后，在 box 上下文中直接读写下列标识符（**无 export**）。

### 9.1 核心状态

`save`, `selected`, `state`, `game`, `modalType`, `options`, `autoLeft`, `last`, `keys`, `joy`, `blocked`, `w`, `h`

### 9.2 可调用函数（被测试 `run('...')` 或补丁调用）

`initial`（间接）, `persist`, `startGame`, `step`, `frame`, `renderHome`, `shop`, `chooseUpgrades`, `applyChoice`, `finishUpgrade`, `levelUp`, `hurt`, `die`, `kill`, `damage`, `spawnEnemy`, `pickup`, `fire`, `rollRarity`, `passiveDescription`, `axeCount`, `obstacles`（可被赋值为空函数）, `toast`（存在但未断言）

### 9.3 静态数据表

`chars`, `weapons`, `passives`, `contracts`

### 9.4 DOM / 环境桩（harness 注入，非 game.js 定义）

`document`, `localStorage`, `matchMedia`, `innerWidth`, `innerHeight`, `devicePixelRatio`, `performance`, `requestAnimationFrame`, `alert`, `confirm`, `console`

### 9.5 测试专用 hack

- `globalThis.counts`, `globalThis.maxEnemies`, `globalThis.hpAfter`, `globalThis.t1`, `globalThis.noLuck` 等 — 仅测试侧使用。
- 覆盖 `Math.random`、`localStorage.setItem` 抛错等。

**迁移注意：** 模块化后须保留 **同名的测试注入面**（或显式 `export` 到 `globalThis` 的 test entry），否则 `game.test.cjs` 需改为 import Vitest 套件。

---

## 10. 迁移清单（模块 → 目标 `src` 路径）与风险点

对照 `EVOLUTION_PLAN.md` §7.2 建议结构，自 `dist/game.js` 切分映射如下。

| 现状（game.js 区域/符号） | 目标路径 | 优先级 |
|---------------------------|----------|--------|
| `initial` + 存档校验 + `persist` | `src/core/SaveManager.ts` | P0 |
| `state` / `startGame` / `die` / `frame` 调度 | `src/core/GameManager.ts`, `GameState.ts` | P0 |
| `weapons`/`passives`/`chars`/`contracts` 常量 | `src/data/weapons.ts`, `characters.ts`, `upgrades.ts` | P0 |
| `step` 及子过程 | `src/gameplay/PlayerController.ts`, `EnemyManager.ts`, `WeaponSystem.ts`, `WaveManager.ts`, `LootSystem.ts`, `UpgradeSystem.ts` | P0 |
| `spawnEnemy` + AI 循环 | `src/entities/Enemy.ts` + `EnemyManager` | P0 |
| `draw`/`sprites`/`resize` | `src/engine/Renderer3D.ts`, `AssetManager.ts`, `CameraController.ts` | P1 |
| `modal`/`renderHome`/`shop`/`codex`/`settings` | `src/ui/*.ts` | P1 |
| `keys`/`joy`/`requestLandscapeDisplay` | `src/controls/*` | P1 |
| `sound`/`musicBeat` | 可选 `src/core/Audio` 或 effects | P2 |
| `tests/game.test.cjs` | `tests/save.test.ts`, `weapon.test.ts`, `game-flow.test.ts` 等 | P0 回归 |

### 10.1 风险点

| 风险 | 说明 | 缓解 |
|------|------|------|
| **单文件隐式全局** | 任何拆分易漏改共享可变状态 | 先抽 data + SaveManager，再抽 `step` 纯函数；每步跑 `game.test.cjs` |
| **存档兼容** | 键名与校验必须不变 | `SAVE_MIGRATION.md` + 版本字段可选；禁止清 localStorage |
| **斧/绘制双实现** | 3D 易出现「有动画无伤害」 | 单一 `WeaponRuntime` 输出 hitbox |
| **池化对象** | TS 类型与重置字段 | 明确 `resetEnemy(e)` 工厂 |
| **无包管理** | CI/依赖未定义 | Phase 1 补 `package.json` + Vitest，保留 CJS 测试至绿灯 |
| **`links` 未使用** | 死状态 | 审计记录，避免 3D 误实现 |
| **quality 影响 cap** | 与玩法难度绑画质 | 3D 需分离「画质」与「同屏敌上限」配置 |
| **rotate-fallback** | CSS 与 joy 坐标变换 | 移动端需单独 E2E |
| **精英脱战给经验** | 非常规设计 | 测试已锁定，勿改 |
| **契约 fragile 致死** | 升级 UI 中途死亡 | 状态机需处理 upgrade→dead |

### 10.2 Phase 0 结论

- **已有功能完整度：** 三角色、七武器、十种被动、三契约、三怪+精英 cap、商店/图鉴/设置、本地存档、Canvas 全流程可玩。
- **代码形态：** 不利于 3D 并行开发；**必须先逻辑/渲染分离** 再引入 Three.js。
- **测试：** 无 `package.json`，但 `game.test.cjs` 覆盖存档、经济、升级、武器、移动、性能边界等，可作为迁移黄金标准。

---

*本报告仅描述当前仓库真实行为；数值以 `dist/game.js` 为准，与 EVOLUTION_PLAN  marketing 文案冲突时以源码为准。*