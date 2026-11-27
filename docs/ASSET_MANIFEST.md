# ASSET_MANIFEST — 3D Evolution 临时资产

> 占位 GLB：`npm run assets:gen` 生成 8 个模型；预加载见 `src/engine/AssetManager.ts`。未命中或加载失败时回退 **程序网格（TEMP）**。

| 类别 | ID | 几何体 | 材质 | 状态 |
|------|-----|--------|------|------|
| 玩家 | warrior/mage/ranger | Capsule + 颜色区分（可选 GLB clone） | MeshStandard PBR | PLACEHOLDER-GLB / TEMP 回退 |
| 敌人 | grunt/runner | InstancedMesh ≤150（Cylinder 或 GLB 几何） | PBR instanceColor | PLACEHOLDER-GLB / TEMP 回退 |
| 敌人 | elite | 独立 Mesh（可选 GLB clone） | PBR + emissive 受击 | PLACEHOLDER-GLB / TEMP 回退 |
| 敌人 | boss | 大胶囊 + 肩部 Torus（可选 GLB clone） | 余烬橙 emissive | PLACEHOLDER-GLB / TEMP 回退 |
| 障碍物 | obstacle | Sphere 缩放 | 水泥灰 | TEMP |
| 经验 | gem | Octahedron | 绿/金 emissive | TEMP |
| 弹道 | bullet | Sphere | 能量蓝 | TEMP |
| 掉落 | drop | Tetrahedron | 余烬黄 | TEMP |
| 危险区 | hazard | Ring | 毒/火半透明 | TEMP |
| 武器 | axe 刀刃 | Box×12，成功则 clone `axe.glb` | 余烬橙 #E77C35 | PLACEHOLDER-GLB / TEMP 回退 |
| 武器 | aura | Ring | 毒素绿 | TEMP |
| 武器 | chain 闪电 | Line + BufferGeometry 动态顶点 | 能量蓝 | TEMP |
| 环境 | tile | Plane 80×80 | 程序色块 seed | TEMP |
| 环境 | bush | Cone | 军事绿 | TEMP |
| 环境 | car/crate/barrier | Box 组合 | 锈蚀棕/水泥灰 | TEMP |
| 菜单 | menuOrbit | Dodecahedron/Sphere/TorusKnot | 废土色 | TEMP |

| 占位 GLB 路径 | 用途 | 状态 |
|---------------|------|------|
| `public/assets/models/characters/warrior.glb` | 战士（菜单/玩家） | PLACEHOLDER-GLB |
| `public/assets/models/characters/mage.glb` | 法师（菜单/玩家） | PLACEHOLDER-GLB |
| `public/assets/models/characters/ranger.glb` | 游侠（菜单/玩家） | PLACEHOLDER-GLB |
| `public/assets/models/enemies/grunt.glb` | 尸潮 InstancedMesh 几何 | PLACEHOLDER-GLB |
| `public/assets/models/enemies/runner.glb` | 跑者 InstancedMesh 几何 | PLACEHOLDER-GLB |
| `public/assets/models/enemies/elite.glb` | 精英独立实例 | PLACEHOLDER-GLB |
| `public/assets/models/enemies/boss.glb` | Boss 模板网格 | PLACEHOLDER-GLB |
| `public/assets/models/weapons/axe.glb` | 回旋斧 clone（失败回退 Box） | PLACEHOLDER-GLB |

`preloadCharactersAndBoss` 按路径预加载 warrior / mage / ranger / boss；`preloadPlaceholderModels` 再补上 grunt、runner、elite、axe。`cloneFromTemplate` / `cloneGlb` 复制层级与材质。失败或未登记模板时回退程序几何：玩家与菜单为胶囊（锚点 y=3.5），Boss 为大胶囊 + 肩环。角色 GLB 脚底在 y=0，玩家 clone 缩放 3.5，菜单 3.2。grunt/runner 的 InstancedMesh **仍使用 instanceColor** 区分类型与受击闪白，最多 150 个；boss/elite 为独立克隆网格。