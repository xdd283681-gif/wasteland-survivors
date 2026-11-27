import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * 运行时 URL。`public/assets/models/**` 对应 `/assets/models/**`。
 * 角色与 Boss 由 `preloadCharactersAndBoss` 按路径预加载；其余占位模型走同一缓存。
 */
export const CHARACTER_MODEL_PATHS = {
  warrior: '/assets/models/characters/warrior.glb',
  mage: '/assets/models/characters/mage.glb',
  ranger: '/assets/models/characters/ranger.glb',
} as const;

export type CharacterModelId = keyof typeof CHARACTER_MODEL_PATHS;

export const ENEMY_MODEL_PATHS = {
  grunt: '/assets/models/enemies/grunt.glb',
  runner: '/assets/models/enemies/runner.glb',
  elite: '/assets/models/enemies/elite.glb',
  boss: '/assets/models/enemies/boss.glb',
} as const;

export type EnemyModelId = keyof typeof ENEMY_MODEL_PATHS;

export const WEAPON_MODEL_PATHS = {
  axe: '/assets/models/weapons/axe.glb',
} as const;

/** 成功加载的场景登记为模板，供 clone 复用。失败不登记。 */
const templateByPath = new Map<string, THREE.Group>();

function cloneSceneGraph(src: THREE.Object3D): THREE.Group {
  const clone = src.clone(true);
  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (Array.isArray(obj.material)) obj.material = obj.material.map((material) => material.clone());
    else obj.material = obj.material.clone();
  });
  return clone as THREE.Group;
}

/**
 * 加载可选 GLB。文件不存在或解析失败时返回 null，调用方继续使用程序几何。
 * 返回值是模板，放进场景前应 `cloneFromTemplate`（几何可共享，材质需各自一份）。
 */
export async function loadGlb(path: string): Promise<THREE.Group | null> {
  try {
    const gltf = await new GLTFLoader().loadAsync(path);
    const scene = gltf.scene ?? null;
    if (!scene) return null;
    if (gltf.animations.length > 0) scene.animations = gltf.animations;
    templateByPath.set(path, scene);
    return scene;
  } catch {
    return null;
  }
}

export function hasGlbTemplate(path: string): boolean {
  return templateByPath.has(path);
}

export function cloneGlb(path: string): THREE.Group | null {
  const template = templateByPath.get(path);
  if (!template) return null;
  return cloneSceneGraph(template);
}

/** 深拷贝模板层级，并复制材质，避免多个实例改到同一份 emissive。 */
export function cloneFromTemplate(src: THREE.Object3D): THREE.Group {
  return cloneSceneGraph(src);
}

export function getCharacterTemplate(id: CharacterModelId): THREE.Group | null {
  return templateByPath.get(CHARACTER_MODEL_PATHS[id]) ?? null;
}

export function getEnemyTemplate(id: EnemyModelId): THREE.Group | null {
  return templateByPath.get(ENEMY_MODEL_PATHS[id]) ?? null;
}

export function getWeaponTemplate(id: keyof typeof WEAPON_MODEL_PATHS): THREE.Group | null {
  return templateByPath.get(WEAPON_MODEL_PATHS[id]) ?? null;
}

/** 按路径预加载三名角色与 Boss。单项失败留空，不抛出。 */
export async function preloadCharactersAndBoss(): Promise<void> {
  await Promise.all([
    loadGlb(CHARACTER_MODEL_PATHS.warrior),
    loadGlb(CHARACTER_MODEL_PATHS.mage),
    loadGlb(CHARACTER_MODEL_PATHS.ranger),
    loadGlb(ENEMY_MODEL_PATHS.boss),
  ]);
}

/** 预加载全部占位 GLB（含角色、敌人、回旋斧）。失败的路径保持无模板。 */
export async function preloadPlaceholderModels(): Promise<void> {
  await Promise.all([
    preloadCharactersAndBoss(),
    loadGlb(ENEMY_MODEL_PATHS.grunt),
    loadGlb(ENEMY_MODEL_PATHS.runner),
    loadGlb(ENEMY_MODEL_PATHS.elite),
    loadGlb(WEAPON_MODEL_PATHS.axe),
  ]);
}
