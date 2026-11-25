// Entry point. M1 prototype: one metallic open ring you can drag to rotate.
// Wires SceneManager (Babylon), RingMesh/Materials (looks) and RotationController (input).
// From M3 this glue moves to game/Game.ts and the angle lives in the engine state.
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { GAME_TITLE } from './config';
import { SceneManager } from './render/SceneManager';
import { createEnvironment, createMetal } from './render/Materials';
import { createRingMesh } from './render/RingMesh';
import { RotationController } from './input/RotationController';

document.title = GAME_TITLE;
const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const view = new SceneManager(canvas);
createEnvironment(view.scene);

const ring = { id: 'a', cx: 0, cy: 0, r: 110, tube: 14, gapHalf: 0.87, gapAngle: Math.PI / 2, color: 'c1' };
const mesh = createRingMesh(ring.id, ring, view.scene);
const metal = createMetal(view.scene, ring.color);
mesh.material = metal;
mesh.position.set(ring.cx, ring.cy, 0);
mesh.rotation.z = ring.gapAngle;

const glow = metal.baseColor.scale(0.15); // highlight while dragging
new RotationController(canvas, view, () => [ring], {
  grab: () => (metal.emissiveColor = glow),
  rotate: (_, delta) => (mesh.rotation.z += delta),
  release: () => (metal.emissiveColor = Color3.Black()),
});

view.fit(160);
view.start();

if (import.meta.env.DEV) {
  // Dev-only FPS readout (removed from production builds).
  const fps = document.body.appendChild(document.createElement('div'));
  fps.style.cssText = 'position:fixed;top:8px;left:8px;color:#8fb;font:12px monospace';
  setInterval(() => (fps.textContent = `${view.engine.getFps().toFixed(0)} fps`), 500);
}
