# ASSET_MANIFEST — 3D Evolution 临时资产

> 正式 GLB 尚未入库。当前为 **Three.js 程序网格（TEMP）**，满足「真 3D、非截图冒充」要求。

| 类别 | ID | 几何体 | 材质 | 状态 |
|------|-----|--------|------|------|
| 玩家 | warrior/mage/ranger | Capsule + 颜色区分 | MeshStandard PBR | TEMP |
| 敌人 | grunt/runner/elite | Cylinder 缩放 | PBR + emissive 受击 | TEMP |
| 障碍物 | obstacle | Sphere 缩放 | 水泥灰 | TEMP |
| 经验 | gem | Octahedron | 绿/金 emissive | TEMP |
| 弹道 | bullet | Sphere | 能量蓝 | TEMP |
| 掉落 | drop | Tetrahedron | 余烬黄 | TEMP |
| 危险区 | hazard | Ring | 毒/火半透明 | TEMP |
| 武器 | axe 刀刃 | Box×12 | 余烬橙 #E77C35 | TEMP |
| 武器 | aura | Ring | 毒素绿 | TEMP |
| 环境 | tile | Plane 80×80 | 程序色块 seed | TEMP |
| 环境 | bush | Cone | 军事绿 | TEMP |
| 环境 | car/crate/barrier | Box 组合 | 锈蚀棕/水泥灰 | TEMP |
| 菜单 | menuOrbit | Dodecahedron/Sphere/TorusKnot | 废土色 | TEMP |

替换路径：`public/assets/models/**/*.glb`（Blender 导出后由 `AssetLoader` 加载）。