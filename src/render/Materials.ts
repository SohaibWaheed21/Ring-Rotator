// Materials: the metallic ring material and the tiny procedural environment it reflects.
// A metal shows mostly what it reflects, so PBR metals need an environment texture.
// We generate a 32x32-per-face cube map in code (a soft studio: dark floor, dim sky,
// two light panels), so there is no asset file to download and no licence question.
import '@babylonjs/core/Engines/Extensions/engine.rawTexture'; // registers raw cube texture upload
import type { Scene } from '@babylonjs/core/scene';
import { Constants } from '@babylonjs/core/Engines/constants';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { PBRMetallicRoughnessMaterial } from '@babylonjs/core/Materials/PBR/pbrMetallicRoughnessMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';

/** Placeholder palette (the final identity is chosen in M7). Level files use the keys. */
export const PALETTE: Record<string, string> = {
  c1: '#e8a33d', // brass
  c2: '#3fb8af', // teal
  c3: '#e2674a', // coral
  c4: '#9b7bd8', // violet
  c5: '#7fbf4d', // lime
  pin: '#e4ebf0', // bright steel, for pins
};

const ENV_SIZE = 32;
type Vec = [number, number, number];

const norm = ([x, y, z]: Vec): Vec => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Light panels: direction, angular size (as a cosine; closer to 1 = smaller), brightness.
const PANELS: [Vec, number, number][] = [
  [norm([-0.5, 0.6, -0.6]), 0.9, 1.0],  // key panel: upper left, behind the viewer
  [norm([0.7, -0.3, -0.4]), 0.95, 0.5], // weaker rim panel: lower right
  [norm([0, 0.2, -1]), 0.5, 0.3],       // broad soft fill from the viewer's side (lights the tube front)
];

/** Environment brightness (0..1) seen in world direction d. */
function radiance(d: Vec) {
  const sky = 0.1 + 0.3 * Math.max(0, Math.min(1, (d[1] + 0.3) / 1.3)); // dark floor -> dim sky
  const panels = PANELS.reduce((s, [p, size, k]) => s + k * Math.max(0, (dot(d, p) - size) / (1 - size)), 0);
  return Math.min(1, sky + panels);
}

// Direction through texel (u, v in -1..1) for each cube face, in WebGL order +X -X +Y -Y +Z -Z.
const FACES: ((u: number, v: number) => Vec)[] = [
  (u, v) => [1, -v, -u],
  (u, v) => [-1, -v, u],
  (u, v) => [u, 1, v],
  (u, v) => [u, -1, -v],
  (u, v) => [u, -v, 1],
  (u, v) => [-u, -v, -1],
];

/** Build the studio cube map and make it the scene's default environment. */
export function createEnvironment(scene: Scene) {
  const faces = FACES.map((dir) => {
    const data = new Uint8Array(ENV_SIZE * ENV_SIZE * 4);
    for (let t = 0; t < ENV_SIZE; t++) {
      for (let s = 0; s < ENV_SIZE; s++) {
        const u = ((s + 0.5) / ENV_SIZE) * 2 - 1;
        const v = ((t + 0.5) / ENV_SIZE) * 2 - 1;
        const c = radiance(norm(dir(u, v))) * 255;
        data.set([c, c, Math.min(255, c * 1.05), 255], (t * ENV_SIZE + s) * 4); // slightly cool light
      }
    }
    return data;
  });
  scene.environmentTexture = new RawCubeTexture(
    scene, faces, ENV_SIZE, Constants.TEXTUREFORMAT_RGBA, Constants.TEXTURETYPE_UNSIGNED_BYTE,
    true,  // mipmaps: rougher metal samples blurrier mip levels
    false, // invertY
  );
}

/** Glossy metal in a palette colour. metallic 1 = pure metal; roughness = how blurry reflections are. */
export function createMetal(scene: Scene, colorKey: string) {
  const m = new PBRMetallicRoughnessMaterial(colorKey, scene);
  m.baseColor = Color3.FromHexString(PALETTE[colorKey]);
  m.metallic = 1;
  m.roughness = 0.3;
  return m;
}

const shared = new WeakMap<Scene, Map<string, PBRMetallicRoughnessMaterial>>();

/** One material per colour, shared by everything that never changes its look (pins, shards). */
export function sharedMetal(scene: Scene, colorKey: string) {
  let byKey = shared.get(scene);
  if (!byKey) shared.set(scene, (byKey = new Map()));
  let m = byKey.get(colorKey);
  if (!m) byKey.set(colorKey, (m = createMetal(scene, colorKey)));
  return m;
}
