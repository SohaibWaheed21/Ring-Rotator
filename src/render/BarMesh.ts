// BarMesh: builds a slide bar or stop rod (gameplan 6.3b) as a rounded tube along its
// polyline, plus its clamps: pairs of dark plates fixed to the board on either side of the bar.
// The bar mesh moves along its track (BoardView sets its position); the clamps never move.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { BarDef } from '../engine/types';

export function createBarMesh(bar: BarDef, scene: Scene): Mesh {
  const path = bar.points.map(([x, y]) => new Vector3(x, y, 0));
  const parts: Mesh[] = [CreateTube(bar.id, { path, radius: bar.width, tessellation: 12 }, scene)];
  // Round every joint and both ends, so L and U shapes read as one bent piece.
  for (const p of path) {
    const s = CreateSphere(`${bar.id}-j`, { diameter: 2 * bar.width, segments: 8 }, scene);
    s.position.copyFrom(p);
    parts.push(s);
  }
  const mesh = Mesh.MergeMeshes(parts, true)!; // one draw call
  mesh.name = bar.id;
  return mesh;
}

/** Two plates per clamp, either side of the bar, lined up with its track. */
export function createClampMesh(bar: BarDef, scene: Scene): Mesh | null {
  if (!bar.clamps.length) return null;
  const nx = -Math.sin(bar.axis), ny = Math.cos(bar.axis); // across the track
  const plates = bar.clamps.flatMap(([x, y]) => [1, -1].map((side) => {
    const plate = CreateBox(`${bar.id}-clamp`, { width: 3.5 * bar.width, height: 0.9 * bar.width, depth: 1.6 * bar.width }, scene);
    plate.position.set(x + side * nx * 1.6 * bar.width, y + side * ny * 1.6 * bar.width, 0);
    plate.rotation.z = bar.axis;
    return plate;
  }));
  const mesh = Mesh.MergeMeshes(plates, true)!;
  mesh.name = `${bar.id}-clamps`;
  return mesh;
}
