export type MapId = 'urban' | 'industrial' | 'toxic';

export type MapFog = {
  color: number;
  near: number;
  far: number;
};

export type MapLight = {
  ambient: number;
  ambientIntensity: number;
  sun: number;
  sunIntensity: number;
  sunX: number;
  sunY: number;
  sunZ: number;
};

export type MapPalette = {
  ember: number;
  cement: number;
  military: number;
  rust: number;
  energy: number;
  toxin: number;
  clear: number;
};

export type MapTheme = {
  id: MapId;
  name: string;
  fog: MapFog;
  light: MapLight;
  ground: number;
  palette: MapPalette;
  /** 0–1，环境装饰道具生成密度 */
  propDensity: number;
};

export const maps: Record<MapId, MapTheme> = {
  urban: {
    id: 'urban',
    name: '废弃城区',
    fog: { color: 0x2a3530, near: 45, far: 230 },
    light: {
      ambient: 0x8aa89a,
      ambientIntensity: 0.48,
      sun: 0xfff0d0,
      sunIntensity: 1.05,
      sunX: 12,
      sunY: 24,
      sunZ: 10,
    },
    ground: 0x5a6358,
    palette: {
      ember: 0xe77c35,
      cement: 0x77766b,
      military: 0x69775b,
      rust: 0x82543b,
      energy: 0x65b8e8,
      toxin: 0x9dbb54,
      clear: 0x1b3028,
    },
    propDensity: 0.42,
  },
  industrial: {
    id: 'industrial',
    name: '工业废土',
    fog: { color: 0x24282c, near: 35, far: 200 },
    light: {
      ambient: 0x6a7378,
      ambientIntensity: 0.4,
      sun: 0xc8d0d8,
      sunIntensity: 0.85,
      sunX: -8,
      sunY: 20,
      sunZ: 14,
    },
    ground: 0x4a4f52,
    palette: {
      ember: 0xc96a2e,
      cement: 0x6e6d68,
      military: 0x55604f,
      rust: 0x9a5c3a,
      energy: 0x4a9fd4,
      toxin: 0x7a9550,
      clear: 0x171a19,
    },
    propDensity: 0.55,
  },
  toxic: {
    id: 'toxic',
    name: '污染禁区',
    fog: { color: 0x1e2e22, near: 30, far: 170 },
    light: {
      ambient: 0x5a8068,
      ambientIntensity: 0.38,
      sun: 0xa8d4a0,
      sunIntensity: 0.72,
      sunX: 6,
      sunY: 18,
      sunZ: -8,
    },
    ground: 0x3f5242,
    palette: {
      ember: 0xd46a35,
      cement: 0x6a7060,
      military: 0x4f6b4a,
      rust: 0x6a4a38,
      energy: 0x55b0c8,
      toxin: 0x9dbb54,
      clear: 0x142018,
    },
    propDensity: 0.48,
  },
};

export const mapIds = Object.keys(maps) as MapId[];

export function getMap(id: MapId = 'urban'): MapTheme {
  return maps[id] ?? maps.urban;
}