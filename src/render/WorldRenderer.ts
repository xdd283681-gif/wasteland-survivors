import * as THREE from 'three';
import type { CharacterId } from '../data/characters.js';
import type { Quality } from '../core/Config.js';
import type { GameState } from '../data/types.js';
import { axeCount } from '../gameplay/Simulation.js';

type EntityMesh = THREE.Mesh;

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
};

const CHAR_COLORS: Record<CharacterId, number> = {
  warrior: 0x7d8a70,
  mage: 0x5a708b,
  ranger: 0x657953,
};

export class WorldRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly worldRoot = new THREE.Group();
  private readonly menuRoot = new THREE.Group();
  private readonly ground: THREE.Mesh;
  private readonly menuOrbit = new THREE.Group();
  private menuMode = true;
  private menuAngle = 0;
  private lookX = 0;
  private lookY = 0;
  private selectedChar: CharacterId = 'warrior';

  private readonly playerMesh: EntityMesh;
  private readonly enemyMeshes = new Map<number, EntityMesh>();
  private readonly gemMeshes = new Map<number, EntityMesh>();
  private readonly bulletMeshes = new Map<number, EntityMesh>();
  private readonly hazardMeshes = new Map<number, EntityMesh>();
  private readonly obstacleMeshes = new Map<string, EntityMesh>();
  private readonly dropMeshes = new Map<number, EntityMesh>();
  private readonly particleMeshes = new Map<number, EntityMesh>();
  private readonly tileMeshes = new Map<string, EntityMesh>();
  private readonly propMeshes = new Map<string, EntityMesh>();
  private readonly axeGroup = new THREE.Group();
  private readonly axeBlades: THREE.Mesh[] = [];
  private auraRing: THREE.Mesh | null = null;
  private lastAuraScale = 0;
  private lastTileOrigin = '';

  private enemyGeom: THREE.CylinderGeometry;
  private gemGeom: THREE.OctahedronGeometry;
  private bulletGeom: THREE.SphereGeometry;
  private hazardGeom: THREE.RingGeometry;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x1b3028);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b3028);
    this.scene.fog = new THREE.Fog(0x1b3028, 40, 220);

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
    this.camera.position.set(0, 28, 22);

    const ambient = new THREE.AmbientLight(0x8aa89a, 0.45);
    const sun = new THREE.DirectionalLight(0xfff0d0, 1.05);
    sun.position.set(12, 24, 10);
    this.scene.add(ambient, sun);

    const groundMat = new THREE.MeshStandardMaterial({ color: 0x2a4a3a, roughness: 0.95 });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.02;
    this.worldRoot.add(this.ground);

    this.playerMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(3.5, 5, 4, 8),
      new THREE.MeshStandardMaterial({ color: CHAR_COLORS.warrior, roughness: 0.7 }),
    );
    this.playerMesh.position.y = 3.5;
    this.worldRoot.add(this.playerMesh);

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
      this.axeBlades.push(blade);
      this.axeGroup.add(blade);
    }

    this.scatterMenuProps();

    this.enemyGeom = new THREE.CylinderGeometry(1, 1.2, 3.2, 8);
    this.gemGeom = new THREE.OctahedronGeometry(1.2, 0);
    this.bulletGeom = new THREE.SphereGeometry(0.55, 6, 6);
    this.hazardGeom = new THREE.RingGeometry(2.5, 5, 24);

    this.scene.add(this.worldRoot, this.menuRoot);
    this.buildMenuScene();
    this.setMenuMode(true);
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
    const centerpiece = new THREE.Mesh(
      new THREE.TorusKnotGeometry(3.5, 0.8, 100, 12),
      new THREE.MeshStandardMaterial({ color: PALETTE.ember, metalness: 0.15, roughness: 0.72, emissive: 0x331500 }),
    );
    centerpiece.position.y = 4;
    this.menuOrbit.add(centerpiece);
    this.menuRoot.add(this.menuOrbit);
  }

  setMenuMode(enabled: boolean): void {
    this.menuMode = enabled;
    this.worldRoot.visible = !enabled;
    this.menuRoot.visible = enabled;
    if (enabled) this.clearDynamicMeshes();
  }

  setQuality(quality: Quality): void {
    this.renderer.setPixelRatio(quality === 'low' ? 1 : Math.min(window.devicePixelRatio, 2));
  }

  resize(w: number, h: number, dpr = Math.min(devicePixelRatio || 1, 2)): void {
    if (w <= 0 || h <= 0) return;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  sync(game: GameState | null, selectedChar: CharacterId): void {
    this.selectedChar = selectedChar;
    if (!game) return;

    const playerMat = this.playerMesh.material as THREE.MeshStandardMaterial;
    playerMat.color.setHex(CHAR_COLORS[selectedChar]);
    this.playerMesh.position.set(game.x, 3.5, game.y);
    this.playerMesh.visible = !(game.inv > 0 && Math.floor(game.inv * 12) % 2 === 1);

    this.updateGroundTiles(game.x, game.y);
    this.updateScatterProps(game.x, game.y);
    this.syncRotatingAxes(game);
    this.syncAuraRing(game);

    this.syncCollection(
      game.enemies,
      this.enemyMeshes,
      (enemy, mesh) => {
        mesh.position.set(enemy.x, enemy.type === 'elite' ? 4.5 : 3, enemy.y);
        const scale = enemy.type === 'elite' ? 1.8 : enemy.type === 'runner' ? 0.85 : 1;
        mesh.scale.setScalar(scale);
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.color.setHex(ENEMY_COLORS[enemy.type] ?? 0x888888);
        mat.emissive.setScalar(enemy.hit > 0 ? 0.35 : 0);
      },
      () =>
        new THREE.Mesh(
          this.enemyGeom,
          new THREE.MeshStandardMaterial({ color: 0x657b61, roughness: 0.8 }),
        ),
      (enemy) => enemy.dead,
    );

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

    this.syncCollection(
      game.bullets,
      this.bulletMeshes,
      (bullet, mesh) => {
        mesh.position.set(bullet.x, 2.2, bullet.y);
      },
      () =>
        new THREE.Mesh(
          this.bulletGeom,
          new THREE.MeshStandardMaterial({ color: 0xb1dff2, emissive: 0x224455 }),
        ),
      (bullet) => bullet.life <= 0,
    );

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

    const particleCap = 40;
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
        const color = seed > 0.5 ? 0x2b4335 : 0x283f32;
        const tile = new THREE.Mesh(
          new THREE.PlaneGeometry(size - 1, size - 1),
          new THREE.MeshStandardMaterial({ color, roughness: 0.96 }),
        );
        tile.rotation.x = -Math.PI / 2;
        tile.position.set(tx * size + size / 2, 0.01, ty * size + size / 2);
        this.worldRoot.add(tile);
        this.tileMeshes.set(key, tile);
        if (seed > 0.72) {
          const bush = new THREE.Mesh(
            new THREE.ConeGeometry(1.2 + seed * 2, 2 + seed, 5),
            new THREE.MeshStandardMaterial({ color: PALETTE.military, roughness: 0.85 }),
          );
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

  private updateScatterProps(px: number, py: number): void {
    for (let i = 0; i < 6; i++) {
      const gx = Math.floor((px + (i - 3) * 120) / 400);
      const gy = Math.floor((py + (i % 2) * 200) / 400);
      const key = `p${gx},${gy}`;
      if (this.propMeshes.has(key)) continue;
      const seed = Math.abs(Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453) % 1;
      if (seed < 0.62) continue;
      const wreck = new THREE.Mesh(
        new THREE.BoxGeometry(3 + seed, 1.2, 1.6),
        new THREE.MeshStandardMaterial({ color: PALETTE.rust, roughness: 0.9 }),
      );
      wreck.position.set(gx * 400 + 100 + seed * 190, 0.65, gy * 400 + 100 + (seed * 137) % 190);
      wreck.rotation.y = seed * Math.PI;
      this.propMeshes.set(key, wreck);
      this.worldRoot.add(wreck);
    }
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
      blade.position.set(Math.cos(a) * radius, 1.5, Math.sin(a) * radius);
      blade.rotation.y = a + game.t * 3;
      const mat = blade.material as THREE.MeshStandardMaterial;
      mat.emissive.setHex(weapon.evolved ? 0x663300 : 0x221100);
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

  private clearDynamicMeshes(): void {
    for (const pool of [this.enemyMeshes, this.gemMeshes, this.bulletMeshes, this.hazardMeshes, this.dropMeshes, this.particleMeshes]) {
      for (const mesh of pool.values()) this.worldRoot.remove(mesh);
      pool.clear();
    }
    for (const mesh of this.obstacleMeshes.values()) this.worldRoot.remove(mesh);
    this.obstacleMeshes.clear();
  }

  render(dt: number, menuTime: number): void {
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
    this.renderer.dispose();
    this.enemyGeom.dispose();
    this.gemGeom.dispose();
    this.bulletGeom.dispose();
    this.hazardGeom.dispose();
  }
}