// BarMesh: builds a slide bar or stop rod (gameplan 6.3b) as one smooth tube along its polyline,
// with rounded bends and rounded ends, so an L, U or V reads as one bent piece in the same style
// as the rings; plus its clamps: rounded capsules (ice blocks in the ice theme) fixed either side of the bar.
// The bar mesh moves along its track (BoardView sets its position); the clamps never move.
// Drawn a little thicker than the bar's collision width (bar.width) so it matches the ring tubes.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { BarDef } from '../engine/types';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { THEME } from './palette';

import { BAR_LOOK } from '../engine/config';
export { BAR_LOOK }; // drawn radius = bar.width * BAR_LOOK (closer to a ring's tube); the engine owns it (R11)
const BEND_RADIUS = 4;   // bends are rounded over this many bar widths (less on short segments)
const BEND_STEPS = 10;

/** The bar's centre-line with every corner replaced by a smooth curve (quadratic Bezier through the corner). */
function smoothPath(points: [number, number][], round: number): Vector3[] {
  const v = points.map(([x, y]) => new Vector3(x, y, 0));
  const out = [v[0]];
  for (let i = 1; i < v.length - 1; i++) {
    const [a, c, b] = [v[i - 1], v[i], v[i + 1]];
    const d = Math.min(round, Vector3.Distance(a, c) / 2, Vector3.Distance(c, b) / 2);
    const p0 = c.add(a.subtract(c).normalize().scale(d)), p2 = c.add(b.subtract(c).normalize().scale(d));
    for (let k = 0; k <= BEND_STEPS; k++) {
      const t = k / BEND_STEPS;
      out.push(p0.scale((1 - t) ** 2).add(c.scale(2 * (1 - t) * t)).add(p2.scale(t * t)));
    }
  }
  out.push(v[v.length - 1]);
  return out;
}

export function createBarMesh(bar: BarDef, scene: Scene): Mesh {
  const r = bar.width * BAR_LOOK;
  const path = smoothPath(bar.points, BEND_RADIUS * bar.width);
  const parts: Mesh[] = [CreateTube(bar.id, { path, radius: r, tessellation: 16 }, scene)];
  for (const end of [path[0], path[path.length - 1]]) { // rounded ends
    const s = CreateSphere(`${bar.id}-end`, { diameter: 2 * r, segments: 10 }, scene);
    s.position.copyFrom(end);
    parts.push(s);
  }
  const mesh = Mesh.MergeMeshes(parts, true)!; // one draw call
  mesh.name = bar.id;
  return mesh;
}

/**
 * A chunk of ice: a box whose corners are nudged a little at random (the same for a given name), then
 * flat-shaded, so it looks hand-cut and lumpy rather than a perfect cube. Width x, height y, depth z.
 */
export function createIceBlock(name: string, w: number, h: number, d: number, scene: Scene): Mesh {
  const box = CreateBox(name, { width: w, height: h, depth: d, updatable: true }, scene);
  const pos = box.getVerticesData(VertexBuffer.PositionKind)!;
  let seed = [...name].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 2147483647, 7) || 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  const nudge = new Map<string, [number, number, number]>(); // a corner is shared by three faces: move it once
  for (let i = 0; i < pos.length; i += 3) {
    const key = `${Math.sign(pos[i])}${Math.sign(pos[i + 1])}${Math.sign(pos[i + 2])}`;
    if (!nudge.has(key)) nudge.set(key, [rnd() * w * 0.22, rnd() * h * 0.22, rnd() * d * 0.22]);
    const [dx, dy, dz] = nudge.get(key)!;
    pos[i] += dx; pos[i + 1] += dy; pos[i + 2] += dz;
  }
  box.updateVerticesData(VertexBuffer.PositionKind, pos);
  box.convertToFlatShadedMesh(); // each (now bent) face's two triangles shade differently: facets
  return box;
}

/** Two rounded capsules per clamp, either side of the bar, lined up with its track. */
export function createClampMesh(bar: BarDef, scene: Scene): Mesh | null {
  if (!bar.clamps.length) return null;
  const r = bar.width * BAR_LOOK;
  const nx = -Math.sin(bar.axis), ny = Math.cos(bar.axis); // across the track
  const off = r + bar.width * 0.6;                          // just outside the drawn bar
  const plates = bar.clamps.flatMap(([x, y]) => [1, -1].map((side) => {
    const plate = THEME.finish === 'ice'
      ? createIceBlock('ice-clamp', bar.width * 2, bar.width * 4.2, bar.width * 2.8, scene) // a chunk of ice, the same shape for every clamp
      : CreateCapsule(`${bar.id}-clamp`, { height: bar.width * 3.6, radius: bar.width * 0.55, tessellation: 10 }, scene);
    const out = THEME.finish === 'ice' ? off + bar.width * 0.3 : off; // a block is a little wider than a capsule
    plate.position.set(x + side * nx * out, y + side * ny * out, 0);
    plate.rotation.z = bar.axis - Math.PI / 2; // both stand along +y; lay them along the track
    if (THEME.finish === 'ice') plate.rotation.y = 0.55; // show the ice block's facets
    return plate;
  }));
  const mesh = Mesh.MergeMeshes(plates, true)!;
  mesh.name = `${bar.id}-clamps`;
  return mesh;
}
