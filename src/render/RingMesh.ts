// RingMesh: builds one ring as a tube swept along an arc, with rounded end caps.
// The gap is centred on local angle 0, so setting mesh.rotation.z = gapAngle puts
// the gap at that world angle (with this camera, +z rotation is counter-clockwise on screen).
// Each distinct shape is built once per scene and cloned (clones share the geometry): building tubes
// is slow and most rings on a board have the same shape.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TAU } from '../engine/angles';

export interface RingShape {
  r: number;              // radius of the tube centre-line
  tube: number;           // tube radius
  gapHalf: number | null; // half-width of the gap (radians); null = closed ring
}

const ARC_SEGMENTS = 64;  // points along the arc
const TUBE_SEGMENTS = 16; // sides around the tube

const templates = new WeakMap<Scene, Map<string, Mesh>>();

/** A copy of a mesh built once per scene and key; copies share its geometry. */
export function cloneOf(scene: Scene, key: string, name: string, build: () => Mesh): Mesh {
  let byKey = templates.get(scene);
  if (!byKey) templates.set(scene, (byKey = new Map()));
  let t = byKey.get(key);
  if (!t) {
    t = build();
    t.setEnabled(false); // the template itself is never drawn
    byKey.set(key, t);
  }
  const m = t.clone(name)!;
  m.setEnabled(true);
  return m;
}

export function createRingMesh(name: string, shape: RingShape, scene: Scene): Mesh {
  return cloneOf(scene, `ring:${shape.r}:${shape.tube}:${shape.gapHalf}`, name, () => buildRingMesh(name, shape, scene));
}

function buildRingMesh(name: string, { r, tube, gapHalf }: RingShape, scene: Scene): Mesh {
  const start = gapHalf ?? 0;
  const sweep = TAU - 2 * start;
  const path = Array.from({ length: ARC_SEGMENTS + 1 }, (_, i) => {
    const a = start + (sweep * i) / ARC_SEGMENTS;
    return new Vector3(r * Math.cos(a), r * Math.sin(a), 0);
  });
  const ring = CreateTube(name, { path, radius: tube, tessellation: TUBE_SEGMENTS }, scene);
  if (gapHalf === null) return ring;

  // Round off the two open ends with spheres, merged into the tube so the ring stays one draw call.
  const caps = [path[0], path[ARC_SEGMENTS]].map((p) => {
    const cap = CreateSphere(`${name}-cap`, { diameter: 2 * tube, segments: 8 }, scene);
    cap.position.copyFrom(p);
    return cap;
  });
  const merged = Mesh.MergeMeshes([ring, ...caps], true)!;
  merged.name = name;
  return merged;
}
