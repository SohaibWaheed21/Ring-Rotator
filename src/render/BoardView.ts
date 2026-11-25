// BoardView: draws one level. Builds ring and pin meshes, then every frame mirrors the
// engine state (ring angles, which pins are still active). Plays the locked shake and
// the departure animation (slide out through the gap, then shatter).
// It reads the engine and never changes it; Game tells it when to shake or depart.
import type { Scene } from '@babylonjs/core/scene';
import type { Observer } from '@babylonjs/core/Misc/observable';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { PBRMetallicRoughnessMaterial } from '@babylonjs/core/Materials/PBR/pbrMetallicRoughnessMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Engine } from '../engine/Engine';
import { createRingMesh } from './RingMesh';
import { createPinMesh } from './PinMesh';
import { createMetal, sharedMetal } from './Materials';
import { SHATTER_TIME, type Effects } from './Effects';

interface RingView { mesh: Mesh; mat: PBRMetallicRoughnessMaterial; shakeAt: number; }

const SLIDE_TIME = 0.25;  // seconds
const SLIDE_DIST = 0.7;   // fraction of the ring radius
const SHAKE_TIME = 0.35;  // seconds
const SHAKE_ANGLE = 0.06; // radians

/** Extra display angle for a ring that started shaking `t` seconds ago (decaying wiggle). */
const wobble = (t: number) => (t < SHAKE_TIME ? SHAKE_ANGLE * Math.sin(t * 45) * (1 - t / SHAKE_TIME) : 0);

export class BoardView {
  private readonly rings = new Map<string, RingView>();     // on the board, mirrored every frame
  private readonly departing = new Map<string, RingView>(); // owned by the departure animation
  private readonly pins = new Map<string, TransformNode>();
  private readonly observer: Observer<Scene>;

  constructor(private readonly scene: Scene, private readonly engine: Engine, private readonly fx: Effects) {
    for (const def of engine.rings.values()) {
      const mesh = createRingMesh(def.id, def, scene);
      const mat = createMetal(scene, def.color); // own material, so highlighting one ring leaves others alone
      mesh.material = mat;
      mesh.position.set(def.cx, def.cy, 0);
      this.rings.set(def.id, { mesh, mat, shakeAt: -Infinity });
    }
    const steel = sharedMetal(scene, 'pin');
    for (const p of engine.pins) {
      const owner = engine.rings.get(p.owner)!;
      const node = createPinMesh(p, owner, engine.rings.get(p.held)!, scene, sharedMetal(scene, owner.color), steel);
      node.parent = this.rings.get(p.owner)!.mesh; // pins ride along with their owner
      this.pins.set(p.id, node);
    }
    this.observer = scene.onBeforeRenderObservable.add(() => this.update());
  }

  highlight(id: string, on: boolean) {
    const r = this.rings.get(id);
    if (r) r.mat.emissiveColor = on ? r.mat.baseColor.scale(0.15) : Color3.Black();
  }

  /** Wiggle a ring that refused to turn (ignored if it is already wiggling). */
  shake(id: string) {
    const r = this.rings.get(id);
    const now = performance.now() / 1000;
    if (r && now - r.shakeAt > SHAKE_TIME * 0.8) r.shakeAt = now;
  }

  /** Slide the ring out through its gap, then shatter it. Resolves when the effect has finished. */
  async depart(id: string) {
    const r = this.rings.get(id);
    if (!r) return;
    this.rings.delete(id);
    this.departing.set(id, r);
    this.highlight(id, false);
    const def = this.engine.rings.get(id)!;
    const gap = this.engine.state.gapAngle[id];
    const { x, y } = r.mesh.position;
    const dist = def.r * SLIDE_DIST;
    await this.fx.animate(SLIDE_TIME, (k) => {
      const e = k * k; // ease-in: starts slow, flies off
      r.mesh.position.set(x + Math.cos(gap) * dist * e, y + Math.sin(gap) * dist * e, 0);
    });
    if (r.mesh.isDisposed()) return; // board was restarted mid-animation
    this.fx.shatter(def.color, r.mesh.position.x, r.mesh.position.y, def.r, def.tube, gap, def.gapHalf);
    this.disposeRing(id, r);
    await this.fx.animate(SHATTER_TIME);
  }

  dispose() {
    this.scene.onBeforeRenderObservable.remove(this.observer);
    this.fx.clear();
    for (const [id, r] of [...this.rings, ...this.departing]) this.disposeRing(id, r);
  }

  private disposeRing(id: string, r: RingView) {
    this.rings.delete(id);
    this.departing.delete(id);
    for (const p of this.engine.pins) if (p.owner === id) this.pins.delete(p.id);
    r.mesh.dispose(); // also disposes its child pins
    r.mat.dispose();
  }

  private update() {
    const now = performance.now() / 1000;
    for (const [id, r] of this.rings) r.mesh.rotation.z = this.engine.state.gapAngle[id] + wobble(now - r.shakeAt);
    for (const p of this.engine.pins) this.pins.get(p.id)?.setEnabled(this.engine.isActive(p));
  }
}
