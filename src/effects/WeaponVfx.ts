import * as THREE from 'three';
import type { Quality } from '../core/Config.js';
import type { Bullet, GameState } from '../data/types.js';

export type KillBurstEvent = {
  x: number;
  y: number;
  kind: 'elite' | 'boss';
};

const BURST_LIFE = 0.4;

/** 同屏 3D 特效粒子（与 Simulation 粒子池独立） */
const VFX_BURST_CAP: Record<Quality, number> = {
  low: 2,
  medium: 4,
  high: 6,
};

const BURST_POINTS: Record<Quality, { elite: number; boss: number }> = {
  low: { elite: 14, boss: 22 },
  medium: { elite: 24, boss: 36 },
  high: { elite: 40, boss: 58 },
};

const BULLET_KIND = {
  nova: { emissive: 0xff6622, intensity: 1.35, metalness: 0.15 },
  missile: { emissive: 0x3d8ab8, intensity: 0.95, metalness: 0.35 },
  dagger: { emissive: 0x6a5a32, intensity: 0.75, metalness: 0.42 },
  frost: { emissive: 0x7ad4ff, intensity: 1.05, metalness: 0.28 },
  default: { emissive: 0x334455, intensity: 0.6, metalness: 0.2 },
} as const;

type BulletKind = keyof typeof BULLET_KIND;

type BulletVisual = {
  group: THREE.Group;
  core: THREE.Mesh;
  trail: THREE.Mesh;
  kind: BulletKind;
};

type BurstFx = {
  points: THREE.Points;
  velocities: Float32Array;
  age: number;
  count: number;
};

function classifyBullet(bullet: Bullet): BulletKind {
  if (bullet.color === '#f1a46c') return 'nova';
  if (bullet.homing) return 'missile';
  if (bullet.r <= 4.5) return 'dagger';
  if (!bullet.homing && bullet.r >= 6.5) return 'frost';
  return 'default';
}

function parseHexColor(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16);
}

export class WeaponVfx {
  private readonly root = new THREE.Group();
  private quality: Quality;
  private readonly bullets = new Map<number, BulletVisual>();
  private readonly bursts: BurstFx[] = [];
  private berserkRing: THREE.Mesh | null = null;
  private berserkPhase = 0;

  private readonly coreGeom = new THREE.SphereGeometry(0.55, 10, 10);
  private readonly trailGeom = new THREE.SphereGeometry(0.35, 6, 6);

  constructor(parent: THREE.Object3D, quality: Quality) {
    this.quality = quality;
    parent.add(this.root);
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
  }

  clear(): void {
    for (const visual of this.bullets.values()) this.disposeBulletVisual(visual);
    this.bullets.clear();
    for (const burst of this.bursts) this.disposeBurst(burst);
    this.bursts.length = 0;
    if (this.berserkRing) {
      this.root.remove(this.berserkRing);
      this.berserkRing.geometry.dispose();
      (this.berserkRing.material as THREE.Material).dispose();
      this.berserkRing = null;
    }
  }

  spawnKillBursts(events: KillBurstEvent[]): void {
    const cap = VFX_BURST_CAP[this.quality];
    let active = this.bursts.length;
    for (const ev of events) {
      if (active >= cap) break;
      const spec = BURST_POINTS[this.quality][ev.kind];
      this.bursts.push(this.createBurst(ev.x, ev.y, spec, ev.kind === 'boss'));
      active += 1;
    }
  }

  sync(game: GameState, killBursts: KillBurstEvent[] = []): void {
    if (killBursts.length) this.spawnKillBursts(killBursts);
    this.syncBullets(game.bullets);
    this.syncBerserkRing(game);
  }

  update(dt: number): void {
    this.berserkPhase += dt;
    if (this.berserkRing?.visible) {
      const pulse = 0.92 + Math.sin(this.berserkPhase * 9) * 0.12;
      this.berserkRing.scale.set(pulse, pulse, 1);
      const mat = this.berserkRing.material as THREE.MeshStandardMaterial;
      mat.opacity = 0.28 + Math.sin(this.berserkPhase * 7) * 0.14;
      mat.emissiveIntensity = 0.55 + Math.sin(this.berserkPhase * 11) * 0.35;
    }
    this.tickBursts(dt);
  }

  dispose(): void {
    this.clear();
    this.coreGeom.dispose();
    this.trailGeom.dispose();
    this.root.removeFromParent();
  }

  private createBurst(x: number, y: number, count: number, boss: boolean): BurstFx {
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const base = boss ? new THREE.Color(0xe77c35) : new THREE.Color(0xe4b573);
    const accent = boss ? new THREE.Color(0xfff0c8) : new THREE.Color(0xffe4b0);
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      positions[i3] = x;
      positions[i3 + 1] = 2.4 + Math.random() * 1.2;
      positions[i3 + 2] = y;
      const angle = Math.random() * Math.PI * 2;
      const speed = 6 + Math.random() * (boss ? 16 : 11);
      velocities[i3] = Math.cos(angle) * speed;
      velocities[i3 + 1] = 2 + Math.random() * 6;
      velocities[i3 + 2] = Math.sin(angle) * speed;
      const c = Math.random() > 0.35 ? base : accent;
      colors[i3] = c.r;
      colors[i3 + 1] = c.g;
      colors[i3 + 2] = c.b;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: boss ? 0.65 : 0.48,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geom, mat);
    this.root.add(points);
    return { points, velocities, age: 0, count };
  }

  private tickBursts(dt: number): void {
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const burst = this.bursts[i]!;
      burst.age += dt;
      const t = burst.age / BURST_LIFE;
      if (t >= 1) {
        this.disposeBurst(burst);
        this.bursts.splice(i, 1);
        continue;
      }
      const posAttr = burst.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let p = 0; p < burst.count; p++) {
        const i3 = p * 3;
        arr[i3] += burst.velocities[i3]! * dt;
        arr[i3 + 1] += burst.velocities[i3 + 1]! * dt;
        arr[i3 + 2] += burst.velocities[i3 + 2]! * dt;
        burst.velocities[i3 + 1]! -= 12 * dt;
      }
      posAttr.needsUpdate = true;
      const mat = burst.points.material as THREE.PointsMaterial;
      mat.opacity = (1 - t) * 0.95;
      mat.size = (burst.count > 30 ? 0.62 : 0.48) * (1 - t * 0.45);
    }
  }

  private disposeBurst(burst: BurstFx): void {
    this.root.remove(burst.points);
    burst.points.geometry.dispose();
    (burst.points.material as THREE.Material).dispose();
  }

  private syncBullets(items: Bullet[]): void {
    const alive = new Set<number>();
    for (let i = 0; i < items.length; i++) {
      const bullet = items[i]!;
      if (bullet.life <= 0) continue;
      alive.add(i);
      const kind = classifyBullet(bullet);
      let visual = this.bullets.get(i);
      if (!visual) {
        visual = this.createBulletVisual(kind);
        this.bullets.set(i, visual);
        this.root.add(visual.group);
      } else if (visual.kind !== kind) {
        this.root.remove(visual.group);
        this.disposeBulletVisual(visual);
        visual = this.createBulletVisual(kind);
        this.bullets.set(i, visual);
        this.root.add(visual.group);
      }
      this.placeBullet(visual, bullet, kind);
    }
    for (const [index, visual] of this.bullets) {
      if (!alive.has(index)) {
        this.root.remove(visual.group);
        this.disposeBulletVisual(visual);
        this.bullets.delete(index);
      }
    }
  }

  private createBulletVisual(kind: BulletKind): BulletVisual {
    const palette = BULLET_KIND[kind];
    const coreMat = new THREE.MeshStandardMaterial({
      color: kind === 'nova' ? 0xf1a46c : 0xffffff,
      emissive: palette.emissive,
      emissiveIntensity: palette.intensity,
      metalness: palette.metalness,
      roughness: 0.38,
    });
    const core = new THREE.Mesh(this.coreGeom, coreMat);
    const trailMat = new THREE.MeshStandardMaterial({
      color: palette.emissive,
      emissive: palette.emissive,
      emissiveIntensity: palette.intensity * 0.65,
      transparent: true,
      opacity: kind === 'nova' ? 0.75 : 0.55,
      roughness: 0.5,
    });
    const trail = new THREE.Mesh(this.trailGeom, trailMat);
    trail.visible = kind === 'nova' || kind === 'missile' || kind === 'frost';
    const group = new THREE.Group();
    group.add(core, trail);
    return { group, core, trail, kind };
  }

  private placeBullet(visual: BulletVisual, bullet: Bullet, kind: BulletKind): void {
    const speed = Math.hypot(bullet.vx, bullet.vy) || 1;
    const dirX = bullet.vx / speed;
    const dirZ = bullet.vy / speed;
    const height = kind === 'nova' ? 2.6 : kind === 'dagger' ? 2.0 : 2.25;
    visual.group.position.set(bullet.x, height, bullet.y);

    const scale = (bullet.r / 6) * (kind === 'nova' ? 1.35 : 1);
    visual.core.scale.setScalar(scale);
    if (kind !== 'nova') {
      const hex = parseHexColor(bullet.color);
      const coreMat = visual.core.material as THREE.MeshStandardMaterial;
      coreMat.color.setHex(hex);
    }

    const trailLen = kind === 'nova' ? 2.2 + bullet.life * 0.8 : 0.9 + speed / 420;
    visual.trail.scale.set(0.45 * scale, 0.45 * scale, trailLen);
    visual.trail.position.set(-dirX * trailLen * 0.55, 0, -dirZ * trailLen * 0.55);
    visual.group.rotation.y = Math.atan2(dirX, dirZ);

    if (kind === 'nova') {
      const mat = visual.core.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 1.1 + bullet.life * 0.35;
    }
  }

  private disposeBulletVisual(visual: BulletVisual): void {
    visual.group.remove(visual.core, visual.trail);
    (visual.core.material as THREE.Material).dispose();
    (visual.trail.material as THREE.Material).dispose();
  }

  private syncBerserkRing(game: GameState): void {
    if (game.berserk <= 0) {
      if (this.berserkRing) this.berserkRing.visible = false;
      return;
    }
    if (!this.berserkRing) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xe77c35,
        emissive: 0xe77c35,
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
      });
      this.berserkRing = new THREE.Mesh(new THREE.RingGeometry(4.2, 5.2, 56), mat);
      this.berserkRing.rotation.x = -Math.PI / 2;
      this.root.add(this.berserkRing);
    }
    this.berserkRing.visible = true;
    this.berserkRing.position.set(game.x, 0.18, game.y);
    const grow = 1 + (10 - game.berserk) * 0.025;
    this.berserkRing.scale.set(grow, grow, 1);
  }
}