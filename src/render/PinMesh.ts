// PinMesh: builds one pin as a stub from the owner's tube (in the owner's colour, so players
// can see who holds whom) plus a collar wrapped around what it holds (a ring's tube or a bar): a
// steel ring, or in the ice theme a small block of ice encasing the tube. Built in
// the owner's local frame (gap at angle 0) so BoardView can parent it to the owner's ring
// mesh and it turns with the owner automatically.
import type { Scene } from '@babylonjs/core/scene';
import type { Material } from '@babylonjs/core/Materials/material';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { cloneOf } from './RingMesh';
import { createIceBlock } from './BarMesh';
import { THEME } from './palette';
import type { PinDef, RingDef } from '../engine/types';

/** What the collar wraps: its thickness and its direction (world angle) where the pin meets it. */
export interface Held { tube: number; along: number; }

/** Returns a node holding the stub and collar meshes (two draw calls). */
export function createPinMesh(pin: PinDef, owner: RingDef, held: Held, scene: Scene, stubMat: Material, collarMat: Material) {
  const root = new TransformNode(pin.id, scene);
  const dir = new Vector3(Math.cos(pin.attach), Math.sin(pin.attach), 0);

  // Stub: a short rod along the owner's radius, from its tube out to the held tube.
  if (Math.abs(pin.len) > 1) {
    const stub = cloneOf(scene, `stub:${Math.abs(pin.len)}:${owner.tube}`, 'stub', () =>
      CreateCylinder('stub', { height: Math.abs(pin.len), diameter: owner.tube * 0.7, tessellation: 10 }, scene));
    stub.position = dir.scale(owner.r + pin.len / 2);
    stub.position.z = -owner.tube * 0.6; // lift toward the camera so it lies on top of the tubes
    stub.rotation.z = pin.attach - Math.PI / 2; // cylinders stand along +y; turn to point along dir
    stub.material = stubMat;
    stub.parent = root;
  }

  // Collar: a torus around the held tube or bar, its axis along that direction (converted to owner-local).
  const thickness = held.tube * 0.7;
  const along = held.along - owner.gapAngle;
  const collar = THEME.finish === 'ice'
    ? cloneOf(scene, `ice-collar:${held.tube}`, 'collar', () => // a block of ice round the tube: long side across it
      createIceBlock('collar', held.tube * 2.9, held.tube * 2.1, held.tube * 2.7, scene))
    : cloneOf(scene, `collar:${held.tube}`, 'collar', () =>
      CreateTorus('collar', { diameter: 2 * held.tube + thickness, thickness, tessellation: 16 }, scene));
  collar.position = dir.scale(owner.r + pin.len);
  collar.rotation.z = along - Math.PI / 2; // a torus's axis is +y; turn it to point along the tube
  if (THEME.finish === 'ice') collar.rotation.y = 0.55; // turn the ice block on the tube so its faces catch the light differently
  collar.material = collarMat;
  collar.parent = root;
  return root;
}
