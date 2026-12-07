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
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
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

/**
 * A closed ring's tube starts and ends at angle 0, but each end slice is tilted by its own neighbouring
 * segment, so the two do not meet and a seam line shows (and the outline catches it). Set both end
 * slices to their average: for a circle that is the exact slice at angle 0.
 */
function weld(ring: Mesh): Mesh {
  const n = TUBE_SEGMENTS + 1, last = ARC_SEGMENTS * n; // vertices per slice; first vertex of the last slice
  for (const kind of [VertexBuffer.PositionKind, VertexBuffer.NormalKind]) {
    const v = ring.getVerticesData(kind)!;
    for (let k = 0; k < n * 3; k++) v[k] = v[last * 3 + k] = (v[k] + v[last * 3 + k]) / 2;
    if (kind === VertexBuffer.NormalKind) for (let k = 0; k < n * 3; k += 3) {
      const len = Math.hypot(v[k], v[k + 1], v[k + 2]);
      for (let j = 0; j < 3; j++) v[k + j] = v[last * 3 + k + j] = v[k + j] / len;
    }
    ring.updateVerticesData(kind, v);
  }
  return ring;
}

function buildRingMesh(name: string, { r, tube, gapHalf }: RingShape, scene: Scene): Mesh {
  const start = gapHalf ?? 0;
  const sweep = TAU - 2 * start;
  const path = Array.from({ length: ARC_SEGMENTS + 1 }, (_, i) => {
    const a = start + (sweep * i) / ARC_SEGMENTS;
    return new Vector3(r * Math.cos(a), r * Math.sin(a), 0);
  });
  const ring = CreateTube(name, { path, radius: tube, tessellation: TUBE_SEGMENTS, updatable: gapHalf === null }, scene);
  if (gapHalf === null) return weld(ring);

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
