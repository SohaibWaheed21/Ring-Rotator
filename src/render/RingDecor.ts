// RingDecor: theme decorations that ride on a ring (docs/ui-plan.md): leafy sprigs in the forest,
// ice crystals in the frost, little pearls on the reef. Built in the ring's local frame (gap at angle 0) and parented to the
// ring by BoardView, so they turn and fly off with it. Purely visual: the engine never sees them.
// Spots are picked from the ring id, so a board looks the same every time it is played.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateDiscVertexData } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { CreateCylinderVertexData } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphereVertexData } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import type { RingDef } from '../engine/types';
import { TAU } from '../engine/angles';
import { THEME } from './palette';
import { sharedMaterial } from './Materials';

const CLEAR = 0.35; // radians kept free around the gap edges and the ring's own pins

/** Decorations for one ring, or null when the theme has none. `pins`: local angles of the ring's own pins. */
export function createRingDecor(def: RingDef, pins: number[], scene: Scene): Mesh | null {
  if (THEME.finish === 'plastic') return null;
  // Raw geometry merged once (one draw call per ring); creating a mesh per leaf and merging was slow.
  const make = THEME.finish === 'wood' ? sprig : THEME.finish === 'pearl' ? pearls : crystals;
  const [first, ...rest] = spots(def, pins).flatMap((a) => make(def, a));
  if (!first) return null;
  if (rest.length) first.merge(rest);
  const mesh = new Mesh(`${def.id}-decor`, scene);
  first.applyToMesh(mesh);
  const mat = sharedMaterial(scene, 'decor');
  if (THEME.finish !== 'wood') mat.emissiveColor = mat.diffuseColor.scale(0.75); // crystals and pearls stay light whichever way they face the light
  mesh.material = mat;
  return mesh;
}

/** Local angles for decorations: spread along the ring, clear of the gap and the pins. */
function spots(def: RingDef, pins: number[]) {
  let seed = [...def.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483647, 17) || 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const start = (def.gapHalf ?? 0) + CLEAR, end = TAU - (def.gapHalf ?? 0) - CLEAR;
  const n = Math.max(2, Math.min(4, Math.round((def.r * (end - start)) / 150)));
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = start + ((i + 0.3 + 0.4 * rnd()) / n) * (end - start);
    const far = (b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) > CLEAR;
    if (pins.every(far)) out.push(a);
  }
  return out;
}

// Decorations grow into the empty middle of the ring: neighbouring rings are only about 20 units away outside.

/** A bushy sprig: three leaves fanned out from the tube's inner edge, lying on top of it. */
function sprig(def: RingDef, a: number): VertexData[] {
  const len = def.tube * 1.25, wide = def.tube * 0.62;
  const bx = (def.r - def.tube * 0.3) * Math.cos(a), by = (def.r - def.tube * 0.3) * Math.sin(a);
  return [-0.65, 0, 0.65].map((off, i) => {
    const t = a + Math.PI + off, l = len * (i === 1 ? 1.2 : 0.95); // pointing inward
    const leaf = CreateDiscVertexData({ radius: 1, tessellation: 14, sideOrientation: Mesh.DOUBLESIDE });
    leaf.transform(Matrix.Scaling(l, wide, 1).multiply(Matrix.RotationZ(t))
      .multiply(Matrix.Translation(bx + l * 0.8 * Math.cos(t), by + l * 0.8 * Math.sin(t), -def.tube * 0.95)));
    return leaf;
  });
}

/** A few small pearls sitting on top of the tube, one a little bigger. */
function pearls(def: RingDef, a: number): VertexData[] {
  return [[-0.11, 0.42], [0, 0.55], [0.11, 0.38]].map(([da, k]) => {
    const at = a + da, d = def.tube * k * 2;
    const p = CreateSphereVertexData({ diameter: d, segments: 8 });
    p.transform(Matrix.Translation(def.r * Math.cos(at), def.r * Math.sin(at), -def.tube * 0.85));
    return p;
  });
}

/** A cluster of sharp ice crystals growing inward from the tube. */
function crystals(def: RingDef, a: number): VertexData[] {
  const base = def.r - def.tube * 0.3;
  return [[-1, 1.4], [0, 2.1], [1, 1.2]].map(([side, k]) => {
    const at = a + side * 0.16;                    // spread along the tube
    const h = def.tube * k, t = at + Math.PI + side * 0.45; // fanned, pointing inward
    const c = CreateCylinderVertexData({ height: h, diameterTop: 0, diameterBottom: def.tube * 1.0, tessellation: 6 });
    c.transform(Matrix.RotationZ(t - Math.PI / 2) // cylinders stand along +y; point them along t
      .multiply(Matrix.Translation(base * Math.cos(at) + (h / 2) * Math.cos(t), base * Math.sin(at) + (h / 2) * Math.sin(t), -def.tube * 0.7)));
    return c;
  });
}
