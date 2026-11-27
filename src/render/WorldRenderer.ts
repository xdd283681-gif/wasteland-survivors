import * as THREE from 'three';
import { PARTICLE_CAP_BY_QUALITY } from '../core/Config.js';
import type { Quality } from '../core/Config.js';
import type { CharacterId } from '../data/characters.js';
import { maps } from '../data/maps.js';
import type { MapId, MapTheme } from '../data/maps.js';
import type { Enemy, GameState } from '../data/types.js';
import type { BossPhase } from '../data/enemies.js';
import type { SimulationEnemy } from '../gameplay/Simulation.js';
import { WeaponVfx } from '../effects/WeaponVfx.js';
import type { KillBurstEvent } from '../effects/WeaponVfx.js';
import {
  cloneFromTemplate,
  cloneGlb,
  getCharacterTemplate,
  getEnemyTemplate,
  getWeaponTemplate,
  preloadPlaceholderModels,
} from '../engine/AssetManager.js';
import { applyMapTheme } from '../engine/MapTheme.js';
import { hitFlashStrength, syncAnimations } from '../engine/AnimationSystem.js';
import type { AnimActor } from '../engine/AnimationSystem.js';
import { axeCount } from '../gameplay/Simulation.js';

export type { KillBurstEvent };

type EntityMesh = THREE.Mesh;

/** grunt + runner 共用的实例上限（与高画质同屏小怪上限一致） */
const HORDE_CAP = 150;
const MENU_CLEAR = 0x1b3028;
const CHAIN_MAX_VERTS = 128;

/** EVOLUTION_PLAN 色彩（程序网格 PBR，非贴图角色） */
const PALETTE = {
  ember: 0xe77c35,
  cement: 0x77766b,
  military: 0x69775b,
  rust: 0x82543b,
  energy: 0x65b8e8,
  toxin: 0x9dbb54,
} as const;

const ENEMY_COLORS: Record<string, number> = {
  grunt: 0x657b61,
  runner: 0xb56f55,
  elite: 0x806154,
  boss: PALETTE.ember,
};

const CHAR_COLORS: Record<CharacterId, number> = {
  warrior: 0x7d8a70,
  mage: 0x5a708b,
  ranger: 0x657953,
};

/** 占位角色约 1 单位宽，放大到与程序胶囊半径接近，失败时仍用胶囊 */
const PLAYER_GLB_SCALE = 3.5;
const MENU_GLB_SCALE = 3.2;
/** 精英占位约 2.8 高，放大后接近程序圆柱 3.2×1.8 */
const ELITE_GLB_SCALE = 2;

export class WorldRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly worldRoot = new THREE.Group();
  private readonly menuRoot = new THREE.Group();
  private readonly ground: THREE.Mesh;
  private readonly menuOrbit = new THREE.Group();
  private menuMode = true;
  private animGame: GameState | null = null;
  private menuAngle = 0;
  private lookX = 0;
  private lookY = 0;
  private selectedChar: CharacterId = 'warrior';
  private quality: Quality;
  private disposed = false;
  private mapId: MapId = 'urban';
  private mapTheme: MapTheme = maps.urban;

  private readonly playerAnchor = new THREE.Group();
  private playerVisual: THREE.Object3D;
  private lastPlayerChar: CharacterId | null = null;
  private readonly gruntMesh: THREE.InstancedMesh;
  private readonly runnerMesh: THREE.InstancedMesh;
  private readonly hordeDummy = new THREE.Object3D();
  private readonly hordeColor = new THREE.Color();
  private readonly flashColor = new THREE.Color(0xfff4ea);
  private readonly elitePool: THREE.Object3D[] = [];
  private readonly bossPool: THREE.Object3D[] = [];
  private eliteTemplate: THREE.Object3D | null = null;
  private bossTemplate: THREE.Object3D | null = null;
  private axesUseGlb = false;
  private readonly optionalModelsReady: Promise<void>;
  private previewCharId: CharacterId | null = null;
  private previewUsesGlb = false;
  private readonly gemMeshes = new Map<number, EntityMesh>();
  private readonly hazardMeshes = new Map<number, EntityMesh>();
  private readonly weaponVfx: WeaponVfx;
  private readonly obstacleMeshes = new Map<string, EntityMesh>();
  private readonly dropMeshes = new Map<number, EntityMesh>();
  private readonly particleMeshes = new Map<number, EntityMesh>();
  private readonly tileMeshes = new Map<string, EntityMesh>();
  private readonly propMeshes = new Map<string, EntityMesh>();
  private readonly axeGroup = new THREE.Group();
  private readonly axeBlades: THREE.Object3D[] = [];
  private auraRing: THREE.Mesh | null = null;
  private lastAuraScale = 0;
  private lastTileOrigin = '';

  private enemyGeom: THREE.CylinderGeometry;
  private gemGeom: THREE.OctahedronGeometry;
  private hazardGeom: THREE.RingGeometry;

  private readonly chainPositions = new Float32Array(CHAIN_MAX_VERTS * 3);
  private readonly chainGeom = new THREE.BufferGeometry();
  private readonly chainLine: THREE.Line;
  private readonly chainTargets: Enemy[] = [];

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(MENU_CLEAR);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(MENU_CLEAR);
    this.scene.fog = new THREE.Fog(MENU_CLEAR, 40, 220);

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
    this.camera.position.set(0, 28, 22);

    const ambient = new THREE.AmbientLight(0x8aa89a, 0.45);
    ambient.name = 'ambient';
    const sun = new THREE.DirectionalLight(0xfff0d0, 1.05);
    sun.name = 'sun';
    sun.position.set(12, 24, 10);
    this.scene.add(ambient, sun);

    const groundMat = new THREE.MeshStandardMaterial({ color: 0x2a4a3a, roughness: 0.95 });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), groundMat);
    this.ground.name = 'ground';
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.02;
    this.worldRoot.add(this.ground);

    this.playerAnchor.name = 'player';
    this.playerVisual = this.createProceduralPlayerMesh('warrior');
    this.playerAnchor.add(this.playerVisual);
    this.worldRoot.add(this.playerAnchor);

    this.axeGroup.position.y = 1.8;
    this.worldRoot.add(this.axeGroup);
    for (let i = 0; i < 12; i++) {
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 0.15, 1.4),
        new THREE.MeshStandardMaterial({
          color: PALETTE.ember,
          emissive: 0x442200,
          metalness: 0.35,
          roughness: 0.55,
        }),
      );
      blade.name = 'axe-blade';
      blade.userData.disposeGeom = true;
      this.axeBlades.push(blade);
      this.axeGroup.add(blade);
    }

    this.scatterMenuProps();

    this.enemyGeom = new THREE.CylinderGeometry(1, 1.2, 3.2, 8);
    this.gemGeom = new THREE.OctahedronGeometry(1.2, 0);
    this.hazardGeom = new THREE.RingGeometry(2.5, 5, 24);
    this.weaponVfx = new WeaponVfx(this.worldRoot, quality);

    this.gruntMesh = this.makeHorde(ENEMY_COLORS.grunt);
    this.runnerMesh = this.makeHorde(ENEMY_COLORS.runner);

    const chainAttr = new THREE.BufferAttribute(this.chainPositions, 3);
    chainAttr.setUsage(THREE.DynamicDrawUsage);
    this.chainGeom.setAttribute('position', chainAttr);
    this.chainGeom.setDrawRange(0, 0);
    this.chainLine = new THREE.Line(
      this.chainGeom,
      new THREE.LineBasicMaterial({ color: 0xb9e9ff, transparent: true, opacity: 0.92 }),
    );
    this.chainLine.frustumCulled = false;
    this.chainLine.visible = false;
    this.worldRoot.add(this.chainLine);

    this.optionalModelsReady = this.loadOptionalModels();
    this.scene.add(this.worldRoot, this.menuRoot);
    this.buildMenuScene();
    this.setMenuMode(true);
  }

  whenOptionalModelsLoaded(): Promise<void> {
    return this.optionalModelsReady;
  }

  private makeHorde(tint: number): THREE.InstancedMesh {
    const geom = new THREE.CylinderGeometry(1, 1.2, 3.2, 8);
    geom.userData.disposeGeom = true;
    const mesh = new THREE.InstancedMesh(
      geom,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
      HORDE_CAP,
    );
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(HORDE_CAP * 3), 3);
    mesh.userData.animBaseY = new Float32Array(HORDE_CAP);
    const color = new THREE.Color(tint);
    for (let i = 0; i < HORDE_CAP; i++) mesh.setColorAt(i, color);
    this.worldRoot.add(mesh);
    return mesh;
  }

  /** 预加载占位 GLB；失败则保留程序几何 */
  private async loadOptionalModels(): Promise<void> {
    await preloadPlaceholderModels();
    if (this.disposed) return;

    const grunt = getEnemyTemplate('grunt');
    if (grunt) this.swapHordeGeometry(this.gruntMesh, grunt);

    const runner = getEnemyTemplate('runner');
    if (runner) this.swapHordeGeometry(this.runnerMesh, runner);

    const elite = getEnemyTemplate('elite');
    if (elite) this.adoptTemplate('elite', elite);

    const boss = getEnemyTemplate('boss');
    if (boss) this.adoptTemplate('boss', boss);

    const axe = getWeaponTemplate('axe');
    if (axe) this.adoptAxes(axe);

    this.applyPlayerVisual(this.selectedChar);
    this.setPreviewCharacter(this.selectedChar);
  }

  private createProceduralPlayerMesh(id: CharacterId): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(3.5, 5, 4, 8),
      new THREE.MeshStandardMaterial({ color: CHAR_COLORS[id], roughness: 0.7 }),
    );
    mesh.userData.procedural = true;
    mesh.userData.disposeGeom = true;
    return mesh;
  }

  private applyPlayerVisual(id: CharacterId): void {
    const template = getCharacterTemplate(id);
    const next = template ? cloneFromTemplate(template) : this.createProceduralPlayerMesh(id);
    if (template) {
      next.scale.setScalar(PLAYER_GLB_SCALE);
      next.userData.procedural = false;
    }
    this.replacePlayerVisual(next);
    this.lastPlayerChar = id;
  }

  private replacePlayerVisual(next: THREE.Object3D): void {
    this.playerAnchor.remove(this.playerVisual);
    this.disposePlayerSubtree(this.playerVisual);
    this.playerVisual = next;
    this.playerAnchor.add(this.playerVisual);
  }

  private disposePlayerSubtree(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) material.dispose();
      if (child.userData.disposeGeom === true) child.geometry.dispose();
    });
  }

  private swapHordeGeometry(target: THREE.InstancedMesh, root: THREE.Object3D): void {
    let geometry: THREE.BufferGeometry | null = null;
    root.traverse((child) => {
      if (!geometry && child instanceof THREE.Mesh) geometry = child.geometry;
    });
    if (!geometry) {
      this.releaseUnused(root);
      return;
    }
    const previous = target.geometry;
    target.geometry = geometry;
    if (previous !== geometry && previous.userData.disposeGeom === true) previous.dispose();
    root.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) material.dispose();
      if (child.geometry !== geometry) child.geometry.dispose();
    });
  }

  private adoptTemplate(kind: 'elite' | 'boss', root: THREE.Object3D): void {
    if (kind === 'elite') {
      this.eliteTemplate = root;
      this.dropPool(this.elitePool);
    } else {
      this.bossTemplate = root;
      this.dropPool(this.bossPool);
    }
  }

  /** 回旋斧占位：12 份 clone 替换程序 Box，几何与模板共享 */
  private adoptAxes(template: THREE.Object3D): void {
    for (const blade of this.axeBlades) {
      blade.parent?.remove(blade);
      this.disposePlayerSubtree(blade);
    }
    this.axeBlades.length = 0;
    for (let i = 0; i < 12; i++) {
      const axe = cloneFromTemplate(template);
      this.axeGroup.add(axe);
      this.axeBlades.push(axe);
    }
    this.axesUseGlb = true;
  }

  private releaseUnused(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.geometry.dispose();
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const material of materials) material.dispose();
    });
  }

  /** TEMP 模块化废土道具（Box 组合车、路障、集装箱） */
  private scatterMenuProps(): void {
    const rustMat = new THREE.MeshStandardMaterial({ color: PALETTE.rust, roughness: 0.88, metalness: 0.2 });
    const cementMat = new THREE.MeshStandardMaterial({ color: PALETTE.cement, roughness: 0.92 });
    const car = new THREE.Group();
    car.add(new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.2, 2), rustMat));
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.1, 1.8), cementMat);
    cabin.position.set(-0.8, 1.05, 0);
    car.add(cabin);
    car.position.set(-12, 0.8, 8);
    car.rotation.y = 0.6;
    this.worldRoot.add(car);

    const barrier = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 2.6, 6), cementMat);
    barrier.position.set(14, 1.3, -6);
    this.worldRoot.add(barrier);

    const crate = new THREE.Mesh(new THREE.BoxGeometry(3.5, 3.2, 3.5), rustMat);
    crate.position.set(-18, 1.6, -10);
    crate.rotation.y = 0.2;
    this.worldRoot.add(crate);
  }

  private buildMenuScene(): void {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x677462, roughness: 0.9 });
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x4a6b52, roughness: 0.85 });
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const r = 18 + (i % 5) * 4;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4 + (i % 3) * 0.35, 0), rockMat);
      rock.position.set(Math.cos(angle) * r, 1.2, Math.sin(angle) * r);
      rock.rotation.y = angle;
      this.menuOrbit.add(rock);
      if (i % 2 === 0) {
        const bush = new THREE.Mesh(new THREE.SphereGeometry(1.8, 8, 8), bushMat);
        bush.position.set(Math.cos(angle + 0.4) * (r + 2), 1.1, Math.sin(angle + 0.4) * (r + 2));
        this.menuOrbit.add(bush);
      }
    }
    this.menuPreview = new THREE.Group();
    this.menuPreview.position.y = 0;
    this.menuOrbit.add(this.menuPreview);
    this.setPreviewCharacter(this.selectedChar);
    this.menuRoot.add(this.menuOrbit);
  }

  private menuPreview: THREE.Group | null = null;

  private createMenuPlate(): THREE.Mesh {
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.6, 0.35, 24),
      new THREE.MeshStandardMaterial({
        color: 0x2a2e2c,
        emissive: PALETTE.ember,
        emissiveIntensity: 0.35,
        roughness: 0.5,
        metalness: 0.28,
      }),
    );
    plate.position.y = 0.2;
    plate.userData.disposeGeom = true;
    return plate;
  }

  /** 主菜单 orbit 中心展示所选角色。无骨骼时由 AnimationSystem 做 idle 旋转。 */
  setPreviewCharacter(id: CharacterId): void {
    const wantGlb = getCharacterTemplate(id) != null;
    if (this.previewCharId === id && this.previewUsesGlb === wantGlb) return;

    this.selectedChar = id;
    const root = this.menuPreview;
    if (!root) return;
    while (root.children.length > 0) {
      const child = root.children[0]!;
      root.remove(child);
      child.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (obj.userData.disposeGeom === true) obj.geometry.dispose();
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const material of materials) material.dispose();
      });
    }
    const glb = wantGlb ? cloneGlb(`/assets/models/characters/${id}.glb`) : null;
    if (glb) {
      glb.scale.setScalar(MENU_GLB_SCALE);
      glb.position.y = 0.38;
      root.add(glb, this.createMenuPlate());
      this.previewCharId = id;
      this.previewUsesGlb = true;
      return;
    }
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(3.2, 5.2, 5, 10),
      new THREE.MeshStandardMaterial({
        color: CHAR_COLORS[id],
        roughness: 0.62,
        metalness: 0.12,
        emissive: PALETTE.ember,
        emissiveIntensity: 0.22,
      }),
    );
    body.position.y = 4.2;
    body.userData.disposeGeom = true;
    group.add(body);
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.6, 0.35, 24),
      new THREE.MeshStandardMaterial({
        color: 0x2a2e2c,
        emissive: PALETTE.ember,
        emissiveIntensity: 0.35,
        roughness: 0.5,
        metalness: 0.28,
      }),
    );
    plate.position.y = 0.2;
    plate.userData.disposeGeom = true;
    group.add(plate);
    const accent =
      id === 'warrior'
        ? new THREE.Mesh(
            new THREE.BoxGeometry(0.5, 2.8, 0.2),
            new THREE.MeshStandardMaterial({ color: PALETTE.ember, emissive: PALETTE.ember, emissiveIntensity: 0.5 }),
          )
        : id === 'mage'
          ? new THREE.Mesh(
              new THREE.OctahedronGeometry(0.9, 0),
              new THREE.MeshStandardMaterial({ color: PALETTE.energy, emissive: PALETTE.energy, emissiveIntensity: 0.55 }),
            )
          : new THREE.Mesh(
              new THREE.ConeGeometry(0.45, 2.2, 4),
              new THREE.MeshStandardMaterial({ color: PALETTE.military, emissive: 0x334422, emissiveIntensity: 0.3 }),
            );
    accent.position.set(id === 'warrior' ? 1.8 : 0, 5.2, id === 'warrior' ? 0.6 : 1.2);
    if (id === 'ranger') accent.rotation.z = Math.PI / 2;
    accent.userData.disposeGeom = true;
    group.add(accent);
    root.add(group);
    this.previewCharId = id;
    this.previewUsesGlb = false;
  }

  setMenuMode(enabled: boolean): void {
    this.menuMode = enabled;
    this.worldRoot.visible = !enabled;
    this.menuRoot.visible = enabled;
    if (enabled) {
      this.animGame = null;
      this.clearDynamicMeshes();
      this.scene.background = new THREE.Color(MENU_CLEAR);
      this.scene.fog = new THREE.Fog(MENU_CLEAR, 40, 220);
    }
  }

  setMap(mapId: MapId): void {
    this.mapId = maps[mapId] ? mapId : 'urban';
    this.mapTheme = maps[this.mapId];
    applyMapTheme(this.scene, this.mapId, maps);
    this.recolorEnvironment();
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.weaponVfx.setQuality(quality);
    this.renderer.setPixelRatio(quality === 'low' ? 1 : Math.min(window.devicePixelRatio, 2));
  }

  resize(w: number, h: number, dpr = Math.min(devicePixelRatio || 1, 2)): void {
    if (w <= 0 || h <= 0) return;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  sync(game: GameState | null, selectedChar: CharacterId, killBursts: KillBurstEvent[] = []): void {
    this.selectedChar = selectedChar;
    if (!game) {
      this.animGame = null;
      return;
    }
    this.animGame = game;

    if (this.lastPlayerChar !== selectedChar) this.applyPlayerVisual(selectedChar);
    else if (
      this.playerVisual.userData.procedural === true &&
      this.playerVisual instanceof THREE.Mesh &&
      this.playerVisual.material instanceof THREE.MeshStandardMaterial
    ) {
      this.playerVisual.material.color.setHex(CHAR_COLORS[selectedChar]);
    }
    const proceduralPlayer = this.playerVisual.userData.procedural === true;
    this.playerAnchor.position.set(game.x, proceduralPlayer ? 3.5 : 0, game.y);
    this.tagAnimRoot(this.playerAnchor, 0);
    this.playerVisual.visible = !(game.inv > 0 && Math.floor(game.inv * 12) % 2 === 1);

    this.updateGroundTiles(game.x, game.y);
    this.updateScatterProps(game.x, game.y);
    this.syncRotatingAxes(game);
    this.syncAuraRing(game);
    this.syncHorde(game.enemies, game.t);
    this.syncSpecial(game.enemies, 'elite', this.elitePool);
    this.syncSpecial(game.enemies, 'boss', this.bossPool);
    this.syncChainLightning(game);

    this.syncCollection(
      game.gems,
      this.gemMeshes,
      (gem, mesh) => {
        mesh.position.set(gem.x, 1.6, gem.y);
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.color.setHex(gem.value > 1 ? 0xf0cf75 : 0x89d4b3);
      },
      () =>
        new THREE.Mesh(
          this.gemGeom,
          new THREE.MeshStandardMaterial({ color: 0x89d4b3, emissive: 0x224433, roughness: 0.4 }),
        ),
      (gem) => gem.life <= 0,
    );

    this.weaponVfx.sync(game, killBursts);

    this.syncCollection(
      game.hazards,
      this.hazardMeshes,
      (hazard, mesh) => {
        mesh.position.set(hazard.x, 0.15, hazard.y);
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.color.setHex(hazard.type === 'poison' ? 0x8ba949 : 0xd0784b);
        mat.opacity = 0.45;
      },
      () => {
        const mat = new THREE.MeshStandardMaterial({
          color: 0x8ba949,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(this.hazardGeom, mat);
        mesh.rotation.x = -Math.PI / 2;
        return mesh;
      },
      (hazard) => hazard.life <= 0,
    );

    this.syncCollection(
      game.drops,
      this.dropMeshes,
      (drop, mesh) => {
        mesh.position.set(drop.x, 1.8, drop.y);
        mesh.rotation.y += 0.05;
      },
      () =>
        new THREE.Mesh(
          new THREE.TetrahedronGeometry(1.1, 0),
          new THREE.MeshStandardMaterial({ color: 0xe9d88b, emissive: 0x443300, roughness: 0.45 }),
        ),
      (drop) => drop.life <= 0,
    );

    const particleCap = PARTICLE_CAP_BY_QUALITY[this.quality];
    this.syncCollection(
      game.particles.slice(0, particleCap),
      this.particleMeshes,
      (p, mesh) => {
        mesh.position.set(p.x, 1.2 + p.life * 4, p.y);
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.color.setStyle(p.color);
        mesh.scale.setScalar(Math.max(0.15, p.life * 0.8));
      },
      () =>
        new THREE.Mesh(
          new THREE.SphereGeometry(0.35, 4, 4),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
        ),
      (p) => p.life <= 0,
    );

    const obstacleKeys = new Set<string>();
    for (const [key, obstacle] of game.obstacles) {
      obstacleKeys.add(key);
      let mesh = this.obstacleMeshes.get(key);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(1, 10, 10),
          new THREE.MeshStandardMaterial({ color: 0x677462, roughness: 0.9 }),
        );
        this.worldRoot.add(mesh);
        this.obstacleMeshes.set(key, mesh);
      }
      mesh.position.set(obstacle.x, obstacle.r * 0.6, obstacle.y);
      mesh.scale.setScalar(obstacle.r * 0.55);
    }
    for (const [key, mesh] of this.obstacleMeshes) {
      if (!obstacleKeys.has(key)) {
        this.worldRoot.remove(mesh);
        this.obstacleMeshes.delete(key);
      }
    }

    this.lookX = game.x;
    this.lookY = game.y;
  }

  private syncHorde(enemies: Enemy[], time: number): void {
    let gruntCount = 0;
    let runnerCount = 0;
    let used = 0;
    for (const enemy of enemies) {
      if (enemy.dead || used >= HORDE_CAP) continue;
      if (enemy.type === 'grunt') {
        this.placeInstance(this.gruntMesh, gruntCount, enemy, 3, 1, ENEMY_COLORS.grunt, time);
        gruntCount += 1;
        used += 1;
      } else if (enemy.type === 'runner') {
        this.placeInstance(this.runnerMesh, runnerCount, enemy, 3, 0.85, ENEMY_COLORS.runner, time);
        runnerCount += 1;
        used += 1;
      }
    }
    this.gruntMesh.count = gruntCount;
    this.runnerMesh.count = runnerCount;
    this.gruntMesh.instanceMatrix.needsUpdate = true;
    this.runnerMesh.instanceMatrix.needsUpdate = true;
    if (this.gruntMesh.instanceColor) this.gruntMesh.instanceColor.needsUpdate = true;
    if (this.runnerMesh.instanceColor) this.runnerMesh.instanceColor.needsUpdate = true;
  }

  private placeInstance(
    mesh: THREE.InstancedMesh,
    index: number,
    enemy: Enemy,
    y: number,
    scale: number,
    color: number,
    time: number,
  ): void {
    this.hordeDummy.position.set(enemy.x, y, enemy.y);
    this.hordeDummy.rotation.set(0, 0, 0);
    this.hordeDummy.scale.setScalar(scale);
    this.hordeDummy.updateMatrix();
    mesh.setMatrixAt(index, this.hordeDummy.matrix);
    const bases = mesh.userData.animBaseY;
    if (bases instanceof Float32Array) bases[index] = y;
    this.hordeColor.setHex(color);
    if (enemy.hit > 0) this.hordeColor.lerp(this.flashColor, hitFlashStrength(time, index));
    mesh.setColorAt(index, this.hordeColor);
  }

  private syncSpecial(enemies: Enemy[], type: 'elite' | 'boss', pool: THREE.Object3D[]): void {
    let n = 0;
    for (const enemy of enemies) {
      if (enemy.dead || enemy.type !== type) continue;
      let mesh = pool[n];
      if (!mesh) {
        mesh = type === 'boss' ? this.createBossMesh() : this.createEliteMesh();
        mesh.userData.kind = type;
        this.worldRoot.add(mesh);
        pool[n] = mesh;
      }
      mesh.visible = true;
      if (type === 'boss') {
        mesh.position.set(enemy.x, 0, enemy.y);
        const phase = ((enemy as SimulationEnemy).phase ?? 1) as BossPhase;
        mesh.scale.setScalar(phase === 3 ? 1.68 : phase === 2 ? 1.58 : 1.5);
        this.tagAnimRoot(mesh, enemy.hit, phase);
        this.applyBossPhaseVisual(mesh, phase, enemy.hit > 0);
      } else {
        const procedural = mesh.userData.procedural === true;
        mesh.position.set(enemy.x, procedural ? 4.5 : 0, enemy.y);
        mesh.scale.setScalar(procedural ? 1.8 : ELITE_GLB_SCALE);
        this.tagAnimRoot(mesh, enemy.hit);
        if (procedural && mesh instanceof THREE.Mesh && mesh.material instanceof THREE.MeshStandardMaterial) {
          mesh.material.color.setHex(ENEMY_COLORS.elite);
        }
      }
      this.applyHit(mesh, enemy.hit > 0, type);
      n += 1;
    }
    for (let i = n; i < pool.length; i++) pool[i].visible = false;
  }

  private createEliteMesh(): THREE.Object3D {
    if (this.eliteTemplate) {
      const mesh = cloneFromTemplate(this.eliteTemplate);
      mesh.scale.setScalar(ELITE_GLB_SCALE);
      mesh.userData.procedural = false;
      return mesh;
    }
    const mesh = new THREE.Mesh(
      this.enemyGeom,
      new THREE.MeshStandardMaterial({ color: ENEMY_COLORS.elite, roughness: 0.8 }),
    );
    mesh.userData.procedural = true;
    return mesh;
  }

  /** 程序 Boss：大胶囊身体 + 肩部圆环，余烬橙自发光 */
  private createBossMesh(): THREE.Object3D {
    if (this.bossTemplate) {
      const mesh = cloneFromTemplate(this.bossTemplate);
      mesh.userData.procedural = false;
      return mesh;
    }
    const group = new THREE.Group();
    group.userData.procedural = true;
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(2.4, 5.5, 6, 12),
      new THREE.MeshStandardMaterial({
        color: PALETTE.ember,
        emissive: PALETTE.ember,
        emissiveIntensity: 0.5,
        roughness: 0.46,
        metalness: 0.22,
      }),
    );
    body.name = 'boss-body';
    body.position.y = 5.15;
    body.userData.disposeGeom = true;
    const shoulder = new THREE.Mesh(
      new THREE.TorusGeometry(3.15, 0.46, 8, 18),
      new THREE.MeshStandardMaterial({
        color: PALETTE.ember,
        emissive: PALETTE.ember,
        emissiveIntensity: 0.85,
        roughness: 0.32,
        metalness: 0.4,
      }),
    );
    shoulder.name = 'boss-shoulder';
    shoulder.rotation.x = Math.PI / 2;
    shoulder.position.y = 6.7;
    shoulder.userData.disposeGeom = true;
    group.add(body, shoulder);
    return group;
  }

  private applyBossPhaseVisual(obj: THREE.Object3D, phase: BossPhase, hit: boolean): void {
    const procedural = obj.userData.procedural === true;
    const pulse = phase === 3 ? 1.15 : phase === 2 ? 0.72 : 0.5;
    obj.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial)) return;
      if (!procedural) return;
      const mat = child.material;
      mat.emissive.setHex(PALETTE.ember);
      const shoulder = child.name === 'boss-shoulder';
      const base = shoulder ? 0.85 : pulse;
      mat.emissiveIntensity = hit ? 1.35 : phase === 3 ? base + 0.35 : base;
      if (phase === 3 && !hit) {
        mat.color.setHex(0xff8f45);
      } else {
        mat.color.setHex(PALETTE.ember);
      }
    });
  }

  private applyHit(obj: THREE.Object3D, hit: boolean, kind: 'elite' | 'boss'): void {
    const procedural = obj.userData.procedural === true;
    obj.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial)) return;
      const mat = child.material;
      if (kind === 'boss' && procedural) {
        mat.emissive.setHex(PALETTE.ember);
        mat.emissiveIntensity = hit ? 1.2 : child.name === 'boss-shoulder' ? 0.85 : 0.5;
        return;
      }
      if (mat.userData.baseIntensity === undefined) mat.userData.baseIntensity = mat.emissiveIntensity;
      if (typeof mat.userData.baseEmHex !== 'number') mat.userData.baseEmHex = mat.emissive.getHex();
      const base = Number(mat.userData.baseIntensity);
      mat.emissiveIntensity = hit ? Math.max(0.45, base + 0.4) : base;
      if (kind === 'elite' && procedural) mat.emissive.setHex(hit ? 0xccb5a4 : 0x000000);
      else if (!hit) mat.emissive.setHex(Number(mat.userData.baseEmHex));
    });
  }

  /** chain 武器：按射程把敌人串成折线闪电，每帧改 BufferGeometry */
  private syncChainLightning(game: GameState): void {
    const weapon = game.weapons.chain;
    if (!weapon) {
      this.chainGeom.setDrawRange(0, 0);
      this.chainLine.visible = false;
      return;
    }
    const range = 280 * game.area;
    const maxTargets = 3 + Math.floor(weapon.level / 2) + (weapon.evolved ? 3 : 0);
    const targets = this.chainTargets;
    targets.length = 0;
    const rangeSq = range * range;
    for (const enemy of game.enemies) {
      if (enemy.dead) continue;
      const dx = enemy.x - game.x;
      const dy = enemy.y - game.y;
      if (dx * dx + dy * dy < rangeSq) targets.push(enemy);
    }
    targets.sort((a, b) => {
      const da = (a.x - game.x) ** 2 + (a.y - game.y) ** 2;
      const db = (b.x - game.x) ** 2 + (b.y - game.y) ** 2;
      return da - db;
    });
    if (targets.length > maxTargets) targets.length = maxTargets;
    if (targets.length < 2) {
      this.chainGeom.setDrawRange(0, 0);
      this.chainLine.visible = false;
      return;
    }

    const steps = 4;
    let count = 0;
    for (let i = 0; i < targets.length - 1 && count < CHAIN_MAX_VERTS; i++) {
      const a = targets[i];
      const b = targets[i + 1];
      const dx = b.x - a.x;
      const dz = b.y - a.y;
      const len = Math.hypot(dx, dz) || 1;
      const px = -dz / len;
      const pz = dx / len;
      for (let s = 0; s <= steps && count < CHAIN_MAX_VERTS; s++) {
        const t = s / steps;
        let x = a.x + dx * t;
        let z = a.y + dz * t;
        let y = 2.6;
        if (s !== 0 && s !== steps) {
          const jag = Math.sin(game.t * 48 + i * 3.1 + s * 1.7) * Math.min(2.2, len * 0.18);
          x += px * jag;
          z += pz * jag;
          y += Math.cos(game.t * 36 + s * 2) * 0.45;
        }
        const o = count * 3;
        this.chainPositions[o] = x;
        this.chainPositions[o + 1] = y;
        this.chainPositions[o + 2] = z;
        count += 1;
      }
    }
    const attr = this.chainGeom.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
    this.chainGeom.setDrawRange(0, count);
    this.chainLine.visible = count >= 2;
  }

  private updateGroundTiles(px: number, py: number): void {
    const size = 80;
    const originKey = `${Math.floor(px / (size * 4))},${Math.floor(py / (size * 4))}`;
    if (originKey === this.lastTileOrigin) return;
    this.lastTileOrigin = originKey;
    const cx = Math.floor(px / size);
    const cy = Math.floor(py / size);
    const needed = new Set<string>();
    for (let tx = cx - 14; tx <= cx + 14; tx++) {
      for (let ty = cy - 10; ty <= cy + 10; ty++) {
        const key = `${tx},${ty}`;
        needed.add(key);
        if (this.tileMeshes.has(key)) continue;
        const seed = Math.abs(Math.sin(tx * 127.1 + ty * 311.7) * 43758.5) % 1;
        const tile = new THREE.Mesh(
          new THREE.PlaneGeometry(size - 1, size - 1),
          new THREE.MeshStandardMaterial({ color: this.tileColor(tx, ty), roughness: 0.96 }),
        );
        tile.rotation.x = -Math.PI / 2;
        tile.position.set(tx * size + size / 2, 0.01, ty * size + size / 2);
        this.worldRoot.add(tile);
        this.tileMeshes.set(key, tile);
        if (seed > 0.72) {
          const bush = new THREE.Mesh(
            new THREE.ConeGeometry(1.2 + seed * 2, 2 + seed, 5),
            new THREE.MeshStandardMaterial({ color: this.mapTheme.palette.military, roughness: 0.85 }),
          );
          bush.userData.role = 'bush';
          bush.position.set(tile.position.x + (seed - 0.5) * 30, 1, tile.position.z + (seed * 0.7 - 0.3) * 30);
          const pk = `b${key}`;
          this.propMeshes.set(pk, bush);
          this.worldRoot.add(bush);
        }
      }
    }
    for (const [key, mesh] of this.tileMeshes) {
      if (!needed.has(key)) {
        this.worldRoot.remove(mesh);
        this.tileMeshes.delete(key);
        const pk = `b${key}`;
        const bush = this.propMeshes.get(pk);
        if (bush) {
          this.worldRoot.remove(bush);
          this.propMeshes.delete(pk);
        }
      }
    }
  }

  private tileColor(tx: number, ty: number): number {
    const seed = Math.abs(Math.sin(tx * 127.1 + ty * 311.7) * 43758.5) % 1;
    return seed > 0.5 ? this.mapTheme.ground : this.mapTheme.palette.cement;
  }

  private recolorEnvironment(): void {
    for (const [key, mesh] of this.tileMeshes) {
      const [sx, sy] = key.split(',');
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(this.tileColor(Number(sx), Number(sy)));
    }
    for (const mesh of this.propMeshes.values()) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mesh.userData.role === 'bush') mat.color.setHex(this.mapTheme.palette.military);
      else if (mesh.userData.role === 'wreck') mat.color.setHex(this.mapTheme.palette.rust);
    }
  }

  private updateScatterProps(px: number, py: number): void {
    for (let i = 0; i < 6; i++) {
      const gx = Math.floor((px + (i - 3) * 120) / 400);
      const gy = Math.floor((py + (i % 2) * 200) / 400);
      const key = `p${gx},${gy}`;
      if (this.propMeshes.has(key)) continue;
      const seed = Math.abs(Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453) % 1;
      if (seed < 1 - this.mapTheme.propDensity) continue;
      const wreck = new THREE.Mesh(
        new THREE.BoxGeometry(3 + seed, 1.2, 1.6),
        new THREE.MeshStandardMaterial({ color: this.mapTheme.palette.rust, roughness: 0.9 }),
      );
      wreck.userData.role = 'wreck';
      wreck.position.set(gx * 400 + 100 + seed * 190, 0.65, gy * 400 + 100 + (seed * 137) % 190);
      wreck.rotation.y = seed * Math.PI;
      this.propMeshes.set(key, wreck);
      this.worldRoot.add(wreck);
    }
  }

  private tintAxe(blade: THREE.Object3D, evolved: boolean): void {
    const hex = evolved ? 0x663300 : 0x221100;
    if (blade instanceof THREE.Mesh && blade.material instanceof THREE.MeshStandardMaterial) {
      blade.material.emissive.setHex(hex);
      return;
    }
    blade.traverse((child) => {
      if (child.name !== 'head') return;
      if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial)) return;
      child.material.emissive.setHex(hex);
    });
  }

  private syncRotatingAxes(game: GameState): void {
    const weapon = game.weapons.axe;
    if (!weapon) {
      this.axeGroup.visible = false;
      return;
    }
    this.axeGroup.visible = true;
    this.axeGroup.position.set(game.x, 0, game.y);
    const count = axeCount(weapon);
    const radius = (58 + weapon.level * 4) * game.area * 0.045;
    for (let i = 0; i < this.axeBlades.length; i++) {
      const blade = this.axeBlades[i];
      const active = i < count;
      blade.visible = active;
      if (!active) continue;
      const a = game.t * 2.3 + (i * Math.PI * 2) / count;
      blade.position.set(Math.cos(a) * radius, this.axesUseGlb ? 1.05 : 1.5, Math.sin(a) * radius);
      blade.rotation.y = a + game.t * 3;
      this.tintAxe(blade, weapon.evolved);
    }
  }

  private syncAuraRing(game: GameState): void {
    const aura = game.weapons.aura;
    if (!aura) {
      if (this.auraRing) this.auraRing.visible = false;
      return;
    }
    const r = (90 + aura.level * 5) * game.area * 0.045;
    if (!this.auraRing) {
      const mat = new THREE.MeshStandardMaterial({
        color: PALETTE.toxin,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      });
      this.auraRing = new THREE.Mesh(new THREE.RingGeometry(3.5, 4, 48), mat);
      this.auraRing.rotation.x = -Math.PI / 2;
      this.worldRoot.add(this.auraRing);
      this.lastAuraScale = 0;
    }
    this.auraRing.visible = true;
    this.auraRing.position.set(game.x, 0.12, game.y);
    if (Math.abs(r - this.lastAuraScale) > 0.05) {
      this.auraRing.scale.set(r / 4, r / 4, 1);
      this.lastAuraScale = r;
    }
  }

  private syncCollection<T extends object>(
    items: T[],
    pool: Map<number, EntityMesh>,
    update: (item: T, mesh: EntityMesh) => void,
    create: () => EntityMesh,
    expired: (item: T) => boolean,
  ): void {
    const alive = new Set<number>();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (expired(item)) continue;
      alive.add(i);
      let mesh = pool.get(i);
      if (!mesh) {
        mesh = create();
        this.worldRoot.add(mesh);
        pool.set(i, mesh);
      }
      update(item, mesh);
    }
    for (const [i, mesh] of pool) {
      if (!alive.has(i)) {
        this.worldRoot.remove(mesh);
        pool.delete(i);
      }
    }
  }

  private dropPool(pool: THREE.Object3D[]): void {
    for (const mesh of pool) this.disposeVisual(mesh);
    pool.length = 0;
  }

  private disposeVisual(obj: THREE.Object3D): void {
    this.worldRoot.remove(obj);
    obj.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) material.dispose();
      if (child.userData.disposeGeom === true) child.geometry.dispose();
    });
  }

  private clearDynamicMeshes(): void {
    this.weaponVfx.clear();
    for (const pool of [this.gemMeshes, this.hazardMeshes, this.dropMeshes, this.particleMeshes]) {
      for (const mesh of pool.values()) this.worldRoot.remove(mesh);
      pool.clear();
    }
    for (const mesh of this.obstacleMeshes.values()) this.worldRoot.remove(mesh);
    this.obstacleMeshes.clear();
    this.dropPool(this.elitePool);
    this.dropPool(this.bossPool);
    this.gruntMesh.count = 0;
    this.runnerMesh.count = 0;
    this.chainGeom.setDrawRange(0, 0);
    this.chainLine.visible = false;
  }

  /** 逻辑高度，供程序 bob 在同步写回坐标之后叠加，避免逐帧累加 */
  private tagAnimRoot(mesh: THREE.Object3D, hit: number, phase?: number): void {
    mesh.userData.animBaseY = mesh.position.y;
    mesh.userData.animHit = hit;
    if (phase !== undefined) mesh.userData.animPhase = phase;
    if (typeof mesh.userData.animBaseYaw !== 'number') mesh.userData.animBaseYaw = mesh.rotation.y;
  }

  private applyAnimations(dt: number): void {
    if (this.menuMode) {
      const actors: AnimActor[] = [];
      if (this.menuPreview) {
        actors.push({
          object: this.menuPreview,
          clipRoot: this.menuPreview.children[0] ?? this.menuPreview,
          preview: true,
          seed: 0.35,
        });
      }
      syncAnimations(null, dt, { actors });
      return;
    }

    const actors: AnimActor[] = [
      {
        object: this.playerAnchor,
        clipRoot: this.playerVisual,
        moving: this.animGame?.moving === true,
        seed: 0.2,
      },
    ];
    for (let i = 0; i < this.elitePool.length; i++) {
      const mesh = this.elitePool[i]!;
      if (!mesh.visible) continue;
      const hit = mesh.userData.animHit;
      actors.push({
        object: mesh,
        hit: typeof hit === 'number' ? hit : 0,
        seed: 1.1 + i * 0.83,
      });
    }
    for (let i = 0; i < this.bossPool.length; i++) {
      const mesh = this.bossPool[i]!;
      if (!mesh.visible) continue;
      const hit = mesh.userData.animHit;
      const phase = mesh.userData.animPhase;
      actors.push({
        object: mesh,
        hit: typeof hit === 'number' ? hit : 0,
        phase: phase === 1 || phase === 2 || phase === 3 ? phase : 1,
        seed: 4.2 + i * 1.17,
      });
    }
    syncAnimations(this.animGame, dt, {
      actors,
      hordes: [
        { mesh: this.gruntMesh, seed: 0.4 },
        { mesh: this.runnerMesh, rate: 1.35, seed: 2.6 },
      ],
    });
  }

  render(dt: number, menuTime: number): void {
    if (!this.menuMode) this.weaponVfx.update(dt);
    this.applyAnimations(dt);
    if (this.menuMode) {
      this.menuAngle += dt * 0.12;
      this.menuOrbit.rotation.y = this.menuAngle;
      const pan = Math.sin(menuTime / 13000) * 80;
      this.camera.position.set(pan, 20, 26);
      this.camera.lookAt(pan * 0.2, 0, 0);
    } else {
      const dist = 32;
      const angle = Math.PI / 4;
      this.camera.position.set(
        this.lookX + Math.cos(angle) * dist * 0.6,
        dist,
        this.lookY + Math.sin(angle) * dist * 0.85,
      );
      this.camera.lookAt(this.lookX, 2, this.lookY);
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposed = true;
    this.clearDynamicMeshes();
    this.renderer.dispose();
    this.enemyGeom.dispose();
    this.gruntMesh.geometry.dispose();
    this.runnerMesh.geometry.dispose();
    (this.gruntMesh.material as THREE.Material).dispose();
    (this.runnerMesh.material as THREE.Material).dispose();
    this.gruntMesh.dispose();
    this.runnerMesh.dispose();
    this.chainGeom.dispose();
    (this.chainLine.material as THREE.Material).dispose();
    this.weaponVfx.dispose();
    this.gemGeom.dispose();
    this.hazardGeom.dispose();
  }
}
