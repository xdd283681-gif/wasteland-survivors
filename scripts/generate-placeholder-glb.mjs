/**
 * 从 Three.js 程序几何导出占位 GLB（使用 three/addons GLTFExporter；Node 需 FileReader 垫片）。
 *
 * 输出：
 * - public/assets/models/characters/{warrior,mage,ranger}.glb
 * - public/assets/models/enemies/{grunt,runner,elite,boss}.glb
 * - public/assets/models/weapons/axe.glb
 *
 * 角色与 Boss 以脚底贴近 y=0 建模，运行时 clone 后统一缩放。
 */
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReader {
    constructor() {
      this.result = null;
      this.onloadend = null;
    }
    readAsArrayBuffer(blob) {
      void blob.arrayBuffer().then((buffer) => {
        this.result = buffer;
        this.onloadend?.({ target: this });
      });
    }
  };
}

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const modelsRoot = join(repoRoot, 'public', 'assets', 'models');

const PALETTE = {
  warrior: 0x7d8a70,
  mage: 0x5a708b,
  ranger: 0x657953,
  grunt: 0x657b61,
  runner: 0xb56f55,
  elite: 0x806154,
  boss: 0xe77c35,
  rust: 0x82543b,
  energy: 0x65b8e8,
  military: 0x69775b,
};

/** Capsule 总高度的一半，使脚底落在 y=0 */
function capsuleCenterY(radius, length) {
  return (length + radius * 2) / 2;
}

function makeWarrior() {
  const root = new THREE.Group();
  root.name = 'warrior';
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(1, 1.4, 4, 8),
    new THREE.MeshStandardMaterial({ color: PALETTE.warrior, roughness: 0.7 }),
  );
  body.name = 'body';
  body.position.y = capsuleCenterY(1, 1.4);
  const pauldron = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 0.25, 0.5),
    new THREE.MeshStandardMaterial({ color: 0x5a6350, roughness: 0.75 }),
  );
  pauldron.name = 'pauldron';
  pauldron.position.set(0.85, 2.35, 0);
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 1.1, 0.08),
    new THREE.MeshStandardMaterial({ color: PALETTE.rust, metalness: 0.35, roughness: 0.5 }),
  );
  blade.name = 'blade';
  blade.position.set(1.1, 1.8, 0.35);
  root.add(body, pauldron, blade);
  return root;
}

function makeMage() {
  const root = new THREE.Group();
  root.name = 'mage';
  const radius = 0.86;
  const length = 1.65;
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius, length, 4, 8),
    new THREE.MeshStandardMaterial({ color: PALETTE.mage, roughness: 0.55, metalness: 0.08 }),
  );
  body.name = 'body';
  body.position.y = capsuleCenterY(radius, length);
  const brim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.72, 0.08, 12),
    new THREE.MeshStandardMaterial({ color: 0x3d4c63, roughness: 0.6 }),
  );
  brim.name = 'brim';
  brim.position.y = 2.55;
  const staff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.07, 2.35, 6),
    new THREE.MeshStandardMaterial({ color: PALETTE.rust, roughness: 0.72 }),
  );
  staff.name = 'staff';
  staff.position.set(0.78, 1.2, 0.12);
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.32, 0),
    new THREE.MeshStandardMaterial({
      color: PALETTE.energy,
      emissive: PALETTE.energy,
      emissiveIntensity: 0.7,
      roughness: 0.28,
    }),
  );
  crystal.name = 'crystal';
  crystal.position.set(0.78, 2.5, 0.12);
  root.add(body, brim, staff, crystal);
  return root;
}

function makeRanger() {
  const root = new THREE.Group();
  root.name = 'ranger';
  const radius = 0.78;
  const length = 1.5;
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius, length, 4, 8),
    new THREE.MeshStandardMaterial({ color: PALETTE.ranger, roughness: 0.68 }),
  );
  body.name = 'body';
  body.position.y = capsuleCenterY(radius, length);
  const hood = new THREE.Mesh(
    new THREE.ConeGeometry(0.48, 0.72, 8),
    new THREE.MeshStandardMaterial({ color: 0x3f5238, roughness: 0.8 }),
  );
  hood.name = 'hood';
  hood.position.y = 2.45;
  const bow = new THREE.Mesh(
    new THREE.TorusGeometry(0.58, 0.045, 6, 16),
    new THREE.MeshStandardMaterial({ color: PALETTE.military, roughness: 0.6 }),
  );
  bow.name = 'bow';
  bow.position.set(-0.72, 1.45, 0.15);
  const quiver = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.14, 0.85, 6),
    new THREE.MeshStandardMaterial({ color: 0x6a5438, roughness: 0.78 }),
  );
  quiver.name = 'quiver';
  quiver.position.set(0.28, 1.55, -0.42);
  root.add(body, hood, bow, quiver);
  return root;
}

function makeGrunt() {
  const root = new THREE.Group();
  root.name = 'grunt';
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.62, 1.55, 8),
    new THREE.MeshStandardMaterial({ color: PALETTE.grunt, roughness: 0.82 }),
  );
  torso.name = 'torso';
  torso.position.y = 0.88;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.38, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0x4d5f4a, roughness: 0.85 }),
  );
  head.name = 'head';
  head.position.y = 1.82;
  const spike = new THREE.Mesh(
    new THREE.ConeGeometry(0.15, 0.45, 6),
    new THREE.MeshStandardMaterial({ color: 0x3a4538, roughness: 0.9 }),
  );
  spike.name = 'spike';
  spike.position.set(0, 2.15, 0);
  root.add(torso, head, spike);
  return root;
}

function makeRunner() {
  const root = new THREE.Group();
  root.name = 'runner';
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.46, 1.45, 7),
    new THREE.MeshStandardMaterial({ color: PALETTE.runner, roughness: 0.78 }),
  );
  torso.name = 'torso';
  torso.position.y = 1.02;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0x8d5340, roughness: 0.8 }),
  );
  head.name = 'head';
  head.position.y = 1.9;
  const beak = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.46, 5),
    new THREE.MeshStandardMaterial({ color: 0x6a3a2e, roughness: 0.75 }),
  );
  beak.name = 'beak';
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 1.82, 0.36);
  root.add(torso, head, beak);
  return root;
}

function makeElite() {
  const root = new THREE.Group();
  root.name = 'elite';
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.9, 1.75, 8),
    new THREE.MeshStandardMaterial({
      color: PALETTE.elite,
      roughness: 0.7,
      emissive: 0x2a1812,
      emissiveIntensity: 0.28,
    }),
  );
  torso.name = 'torso';
  torso.position.y = 1.15;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0x5c463c, roughness: 0.8 }),
  );
  head.name = 'head';
  head.position.y = 2.22;
  const horn = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.55, 5),
    new THREE.MeshStandardMaterial({ color: PALETTE.rust, roughness: 0.6 }),
  );
  horn.name = 'horn';
  horn.position.y = 2.68;
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x3e3330, metalness: 0.22, roughness: 0.68 });
  const pauldronL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.55), plateMat);
  pauldronL.name = 'pauldron-l';
  pauldronL.position.set(-0.82, 1.72, 0);
  const pauldronR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.55), plateMat);
  pauldronR.name = 'pauldron-r';
  pauldronR.position.set(0.82, 1.72, 0);
  root.add(torso, head, horn, pauldronL, pauldronR);
  return root;
}

function makeBoss() {
  const root = new THREE.Group();
  root.name = 'boss';
  const radius = 1.15;
  const length = 2.1;
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius, length, 4, 8),
    new THREE.MeshStandardMaterial({
      color: PALETTE.boss,
      roughness: 0.55,
      emissive: 0x662200,
      emissiveIntensity: 0.4,
    }),
  );
  body.name = 'body';
  body.position.y = capsuleCenterY(radius, length);
  const crown = new THREE.Mesh(
    new THREE.TorusGeometry(1.45, 0.22, 8, 20),
    new THREE.MeshStandardMaterial({ color: PALETTE.rust, metalness: 0.25, roughness: 0.6 }),
  );
  crown.name = 'crown';
  crown.rotation.x = Math.PI / 2;
  crown.position.y = 3.15;
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.55, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfff0d0,
      emissive: 0xe77c35,
      emissiveIntensity: 0.65,
      roughness: 0.35,
    }),
  );
  core.name = 'core';
  core.position.set(0, 2.85, 0.9);
  root.add(body, crown, core);
  return root;
}

function makeAxe() {
  const root = new THREE.Group();
  root.name = 'axe';
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.08, 1.25, 8),
    new THREE.MeshStandardMaterial({ color: 0x4a3428, roughness: 0.8 }),
  );
  handle.name = 'handle';
  handle.position.y = 0.62;
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 0.38, 0.1),
    new THREE.MeshStandardMaterial({
      color: PALETTE.boss,
      emissive: 0x442200,
      emissiveIntensity: 0.35,
      metalness: 0.35,
      roughness: 0.45,
    }),
  );
  head.name = 'head';
  head.position.set(0.16, 1.22, 0);
  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.48, 0.05),
    new THREE.MeshStandardMaterial({ color: 0xf0d2b0, metalness: 0.55, roughness: 0.32 }),
  );
  edge.name = 'edge';
  edge.position.set(0.52, 1.22, 0);
  root.add(handle, head, edge);
  return root;
}

function exportGlb(scene, outPath) {
  mkdirSync(dirname(outPath), { recursive: true });
  const exporter = new GLTFExporter();
  return new Promise((resolve, reject) => {
    exporter.parse(
      scene,
      (result) => {
        const bytes =
          result instanceof ArrayBuffer
            ? Buffer.from(result)
            : Buffer.from(JSON.stringify(result));
        writeFileSync(outPath, bytes);
        resolve();
      },
      (err) => reject(err),
      { binary: true },
    );
  });
}

const targets = [
  [makeWarrior(), join(modelsRoot, 'characters', 'warrior.glb')],
  [makeMage(), join(modelsRoot, 'characters', 'mage.glb')],
  [makeRanger(), join(modelsRoot, 'characters', 'ranger.glb')],
  [makeGrunt(), join(modelsRoot, 'enemies', 'grunt.glb')],
  [makeRunner(), join(modelsRoot, 'enemies', 'runner.glb')],
  [makeElite(), join(modelsRoot, 'enemies', 'elite.glb')],
  [makeBoss(), join(modelsRoot, 'enemies', 'boss.glb')],
  [makeAxe(), join(modelsRoot, 'weapons', 'axe.glb')],
];

for (const [scene, outPath] of targets) {
  await exportGlb(scene, outPath);
  const rel = outPath.replace(repoRoot + '\\', '').replace(repoRoot + '/', '');
  console.log(`wrote ${rel}`);
}
