// PinMesh: builds one pin as a stub from the owner's tube plus a collar wrapped around
// the held ring's tube. Built in the owner's local frame (gap at angle 0) so BoardView
// can parent it to the owner's ring mesh and it turns with the owner automatically.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { contactAngle } from '../engine/Engine';
import type { PinDef, RingDef } from '../engine/types';

export function createPinMesh(pin: PinDef, owner: RingDef, held: RingDef, scene: Scene): Mesh {
  const dir = new Vector3(Math.cos(pin.attach), Math.sin(pin.attach), 0);
  const parts: Mesh[] = [];

  // Stub: a short rod along the owner's radius, from its tube out to the held tube.
  if (Math.abs(pin.len) > 1) {
    const stub = CreateCylinder('stub', { height: Math.abs(pin.len), diameter: owner.tube * 0.7, tessellation: 10 }, scene);
    stub.position = dir.scale(owner.r + pin.len / 2);
    stub.position.z = -owner.tube * 0.6; // lift toward the camera so it lies on top of the tubes
    stub.rotation.z = pin.attach - Math.PI / 2; // cylinders stand along +y; turn to point along dir
    parts.push(stub);
  }

  // Collar: a torus around the held tube. Its axis follows the held tube's direction there,
  // which is perpendicular to the line from the held ring's centre (converted to owner-local).
  const thickness = held.tube * 0.7;
  const along = contactAngle(pin, owner, held) + Math.PI / 2 - owner.gapAngle;
  const collar = CreateTorus('collar', { diameter: 2 * held.tube + thickness, thickness, tessellation: 16 }, scene);
  collar.position = dir.scale(owner.r + pin.len);
  collar.rotation.z = along - Math.PI / 2; // a torus's axis is +y; turn it to point along the tube
  parts.push(collar);

  const mesh = Mesh.MergeMeshes(parts, true)!; // one draw call per pin
  mesh.name = pin.id;
  return mesh;
}
