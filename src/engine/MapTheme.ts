import * as THREE from 'three';
import { maps } from '../data/maps.js';
import type { MapId, MapTheme } from '../data/maps.js';

/** 按 maps.ts 的主题改场景雾、背景、地面和主光。 */
export function applyMapTheme(
  scene: THREE.Scene,
  mapId: MapId,
  catalog: Record<MapId, MapTheme> = maps,
): void {
  const theme = catalog[mapId] ?? catalog.urban;
  scene.background = new THREE.Color(theme.fog.color);
  if (scene.fog instanceof THREE.Fog) {
    scene.fog.color.setHex(theme.fog.color);
    scene.fog.near = theme.fog.near;
    scene.fog.far = theme.fog.far;
  } else {
    scene.fog = new THREE.Fog(theme.fog.color, theme.fog.near, theme.fog.far);
  }

  scene.traverse((obj) => {
    if (obj.name === 'ground' && obj instanceof THREE.Mesh) {
      const material = obj.material;
      if (!Array.isArray(material) && material instanceof THREE.MeshStandardMaterial) {
        material.color.setHex(theme.ground);
      }
    } else if (obj.name === 'ambient' && obj instanceof THREE.AmbientLight) {
      obj.color.setHex(theme.light.ambient);
      obj.intensity = theme.light.ambientIntensity;
    } else if (obj.name === 'sun' && obj instanceof THREE.DirectionalLight) {
      obj.color.setHex(theme.light.sun);
      obj.intensity = theme.light.sunIntensity;
      obj.position.set(theme.light.sunX, theme.light.sunY, theme.light.sunZ);
    }
  });
}
