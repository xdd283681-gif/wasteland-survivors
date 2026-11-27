import * as THREE from 'three';
import type { GameState } from '../data/types.js';

/** 无骨骼片段时的 idle：正弦起伏 + 绕 Y 轴轻摆 */
const BOB_FREQ = 2.45;
const YAW_FREQ = 1.3;
const BOB_AMP = 0.18;
const YAW_AMP = 0.1;
/** `game.moving` 时只加快频率，不加大基础幅度 */
const MOVE_MUL = 2.25;
const PHASE2_AMP = 1.55;
const PHASE3_AMP = 2.15;
const PREVIEW_SPIN = 0.48;
const PREVIEW_BOB = 0.1;
const PREVIEW_BOB_FREQ = 1.55;
const HIT_FLASH = 0xfff4ea;

const flashColor = new THREE.Color(HIT_FLASH);
const dummy = new THREE.Object3D();
const dummyPos = new THREE.Vector3();
const dummyQuat = new THREE.Quaternion();
const dummyScale = new THREE.Vector3();

let clock = 0;

const mixers = new WeakMap<THREE.Object3D, { mixer: THREE.AnimationMixer; action: THREE.AnimationAction; clipName: string }>();

export type AnimActor = {
  /** 程序 bob / 摇摆写入这个节点（同步逻辑每帧会把它的高度设回逻辑值） */
  object: THREE.Object3D;
  /** 骨骼与 AnimationClip 所在根；缺省为 object */
  clipRoot?: THREE.Object3D;
  /** >0 时自发光闪白 */
  hit?: number;
  /** Boss 阶段；2 与 3 加大摆幅 */
  phase?: number;
  /** 缺省时跟随 `game.moving` */
  moving?: boolean;
  seed?: number;
  /** 菜单角色：绕 Y 轴匀速旋转，并带轻微起伏 */
  preview?: boolean;
  /** 额外频率倍率（runner 略快） */
  rate?: number;
};

export type AnimHorde = {
  mesh: THREE.InstancedMesh;
  moving?: boolean;
  rate?: number;
  seed?: number;
};

export type AnimMeshes = {
  actors?: readonly AnimActor[];
  hordes?: readonly AnimHorde[];
};

/** 受击闪烁强度，约 0.58–1，供自发光和实例色共用 */
export function hitFlashStrength(time: number, seed = 0): number {
  const wave = 0.5 + 0.5 * Math.sin(time * 34 + seed);
  return 0.58 + 0.42 * wave;
}

/**
 * 渲染层动画。没有骨骼动画片段时，用正弦起伏和绕 Y 轴轻摆做占位 idle。
 * `game.moving` 提高频率；`hit > 0` 闪自发光；Boss phase 2/3 加大摆幅。
 * 菜单预览角色匀速绕 Y 轴旋转。不读取外部动画文件。
 */
export function syncAnimations(game: GameState | null, dt: number, meshes: AnimMeshes): void {
  const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  clock += stepDt;
  const gameMoving = game?.moving === true;

  for (const actor of meshes.actors ?? []) {
    stepActor(actor, clock, stepDt, gameMoving);
  }
  for (const horde of meshes.hordes ?? []) {
    stepHorde(horde, clock, gameMoving);
  }
}

function phaseAmp(phase: number | undefined): number {
  if (phase === 3) return PHASE3_AMP;
  if (phase === 2) return PHASE2_AMP;
  return 1;
}

function samplePose(
  time: number,
  moving: boolean,
  phase: number | undefined,
  seed: number,
  rate: number,
): { dy: number; yaw: number } {
  const freq = rate * (moving ? MOVE_MUL : 1);
  const amp = phaseAmp(phase);
  return {
    dy: Math.sin(time * BOB_FREQ * freq + seed) * BOB_AMP * amp,
    yaw: Math.sin(time * YAW_FREQ * freq + seed * 1.63) * YAW_AMP * amp,
  };
}

function baseY(object: THREE.Object3D): number {
  const stored = object.userData.animBaseY;
  if (typeof stored === 'number') return stored;
  object.userData.animBaseY = object.position.y;
  return object.position.y;
}

function baseYaw(object: THREE.Object3D): number {
  const stored = object.userData.animBaseYaw;
  if (typeof stored === 'number') return stored;
  object.userData.animBaseYaw = object.rotation.y;
  return object.rotation.y;
}

function hasSkeleton(root: THREE.Object3D): boolean {
  const cached = root.userData.animSkinned;
  if (typeof cached === 'boolean') return cached;
  let found = false;
  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh || obj instanceof THREE.Bone) found = true;
  });
  root.userData.animSkinned = found;
  return found;
}

function collectClips(root: THREE.Object3D): THREE.AnimationClip[] {
  if (root.animations.length > 0) return root.animations;
  let found: THREE.AnimationClip[] = [];
  root.traverse((obj) => {
    if (found.length === 0 && obj !== root && obj.animations.length > 0) found = obj.animations;
  });
  return found;
}

function chooseClip(clips: THREE.AnimationClip[], moving: boolean): THREE.AnimationClip {
  const keys = moving ? ['run', 'walk', 'move', 'idle'] : ['idle', 'walk', 'run'];
  for (const key of keys) {
    const hit = clips.find((clip) => clip.name.toLowerCase().includes(key));
    if (hit) return hit;
  }
  return clips[0]!;
}

/** 有骨骼且带片段时播放 Mixer；返回 true 表示已接管，不再做程序摆动 */
function playClips(root: THREE.Object3D, dt: number, moving: boolean): boolean {
  if (!hasSkeleton(root)) return false;
  const clips = collectClips(root);
  if (clips.length === 0) return false;
  const clip = chooseClip(clips, moving);
  let entry = mixers.get(root);
  if (!entry) {
    const mixer = new THREE.AnimationMixer(root);
    const action = mixer.clipAction(clip);
    action.play();
    entry = { mixer, action, clipName: clip.name };
    mixers.set(root, entry);
  } else if (entry.clipName !== clip.name) {
    entry.action.stop();
    const next = entry.mixer.clipAction(clip);
    next.reset().play();
    entry.action = next;
    entry.clipName = clip.name;
  }
  entry.action.timeScale = moving ? MOVE_MUL : 1;
  entry.mixer.update(dt);
  return true;
}

function applyProcedural(
  object: THREE.Object3D,
  time: number,
  moving: boolean,
  phase: number | undefined,
  seed: number,
  rate: number,
): void {
  const pose = samplePose(time, moving, phase, seed, rate);
  object.position.y = baseY(object) + pose.dy;
  object.rotation.y = baseYaw(object) + pose.yaw;
}

function applyPreview(object: THREE.Object3D, time: number, seed: number): void {
  object.position.y = baseY(object) + Math.sin(time * PREVIEW_BOB_FREQ + seed) * PREVIEW_BOB;
  object.rotation.y = time * PREVIEW_SPIN;
}

function flashEmissive(root: THREE.Object3D, time: number, seed: number): void {
  const strength = hitFlashStrength(time, seed);
  root.traverse((child) => {
    if (child instanceof THREE.InstancedMesh || !(child instanceof THREE.Mesh)) return;
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      material.emissive.copy(flashColor);
      material.emissiveIntensity = 0.45 + strength * 1.15;
    }
  });
}

function stepActor(actor: AnimActor, time: number, dt: number, gameMoving: boolean): void {
  const object = actor.object;
  const clipRoot = actor.clipRoot ?? object;
  const seed = actor.seed ?? 0;
  const moving = actor.moving ?? gameMoving;
  const rate = actor.rate ?? 1;

  if (actor.preview) {
    playClips(clipRoot, dt, false);
    applyPreview(object, time, seed);
    return;
  }

  if (!playClips(clipRoot, dt, moving)) {
    applyProcedural(object, time, moving, actor.phase, seed, rate);
  }
  if ((actor.hit ?? 0) > 0) flashEmissive(clipRoot, time, seed);
}

function stepHorde(horde: AnimHorde, time: number, gameMoving: boolean): void {
  const mesh = horde.mesh;
  const bases = mesh.userData.animBaseY;
  if (!(bases instanceof Float32Array)) return;
  const moving = horde.moving ?? gameMoving;
  const rate = horde.rate ?? 1;
  const seed0 = horde.seed ?? 0;
  const count = mesh.count;
  for (let i = 0; i < count; i++) {
    mesh.getMatrixAt(i, dummy.matrix);
    dummy.matrix.decompose(dummyPos, dummyQuat, dummyScale);
    const pose = samplePose(time, moving, undefined, seed0 + i * 0.73, rate);
    const base = bases[i] ?? dummyPos.y;
    dummy.position.set(dummyPos.x, base + pose.dy, dummyPos.z);
    dummy.rotation.set(0, pose.yaw, 0);
    dummy.scale.copy(dummyScale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  if (count > 0) mesh.instanceMatrix.needsUpdate = true;
}
