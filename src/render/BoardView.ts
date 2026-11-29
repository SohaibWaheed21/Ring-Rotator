// BoardView: draws one level. Builds ring, pin and bar meshes, then every frame mirrors the
// engine state (ring angles, bar offsets, which pins are still active). Plays the locked shake
// and the departure animations (a ring slides out through its gap, then shatters; a bar shatters).
// It reads the engine and never changes it; Game tells it when to shake or depart.
import type { Scene } from '@babylonjs/core/scene';
import type { Observer } from '@babylonjs/core/Misc/observable';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Move } from '../engine/types';
import { contactAngle, type Engine } from '../engine/Engine';
import { createRingMesh } from './RingMesh';
import { createPinMesh, type Held } from './PinMesh';
import { createBarMesh, createClampMesh } from './BarMesh';
import { createMaterial, createRingMaterial, outline, setGlow, setGrabbed, sharedMaterial } from './Materials';
import { createRingDecor } from './RingDecor';
import { THEME } from './palette';
import { SHATTER_TIME, type Effects } from './Effects';

interface RingView { mesh: Mesh; mat: StandardMaterial; shakeAt: number; }

const SLIDE_TIME = 0.25;  // seconds
const SLIDE_DIST = 0.7;   // fraction of the ring radius
const SHAKE_TIME = 0.35;  // seconds
const SHAKE_ANGLE = 0.06; // radians
const HINT_TIME = 4;      // seconds a hint keeps pulsing (or until the piece is grabbed)

/** Extra display angle for a ring that started shaking `t` seconds ago (decaying wiggle). */
const wobble = (t: number) => (t < SHAKE_TIME ? SHAKE_ANGLE * Math.sin(t * 45) * (1 - t / SHAKE_TIME) : 0);

export class BoardView {
  private readonly rings = new Map<string, RingView>();     // on the board, mirrored every frame
  private readonly departing = new Map<string, RingView>(); // owned by the departure animation
  private readonly pins = new Map<string, TransformNode>();
  private readonly bars = new Map<string, RingView>();      // bars on the board (shakeAt unused)
  private readonly fixtures: Mesh[] = [];                    // clamps: never move
  private readonly observer: Observer<Scene>;
  private hinted?: { id: string; until: number; marker?: Mesh }; // the piece a hint points at

  constructor(private readonly scene: Scene, private readonly engine: Engine, private readonly fx: Effects) {
    for (const def of engine.rings.values()) {
      const mesh = createRingMesh(def.id, def, scene);
      const mat = createRingMaterial(scene, def.color); // own material, so highlighting one ring leaves others alone
      mesh.material = mat;
      outline(mesh);
      const decor = createRingDecor(def, engine.pins.filter((p) => p.owner === def.id).map((p) => p.attach), scene);
      if (decor) {
        decor.parent = mesh; // turns and departs with the ring, disposed with it
        outline(decor, THEME.finish === 'ice' ? 1.1 : undefined); // thin crystals: a fine line, or the outline swallows them
      }
      mesh.position.set(def.cx, def.cy, 0);
      this.rings.set(def.id, { mesh, mat, shakeAt: -Infinity });
    }
    for (const bar of engine.bars.values()) {
      const mesh = createBarMesh(bar, scene);
      const mat = createMaterial(scene, bar.color);
      mesh.material = mat;
      outline(mesh);
      this.bars.set(bar.id, { mesh, mat, shakeAt: -Infinity });
      const clamps = createClampMesh(bar, scene);
      if (clamps) {
        clamps.material = sharedMaterial(scene, 'clamp');
        outline(clamps);
        this.fixtures.push(clamps);
      }
    }
    const collar = sharedMaterial(scene, 'pin');
    for (const p of engine.pins) {
      const owner = engine.rings.get(p.owner)!;
      const ring = engine.rings.get(p.held);
      const bar = engine.bars.get(p.held);
      const held: Held = ring ? { tube: ring.tube, along: contactAngle(p, owner, ring) + Math.PI / 2 } : { tube: bar!.width, along: bar!.axis };
      const node = createPinMesh(p, owner, held, scene, sharedMaterial(scene, owner.color), collar);
      for (const m of node.getChildMeshes()) if (m.name === 'collar') outline(m); // a stub's outline would poke through its owner's tube
      node.parent = this.rings.get(p.owner)!.mesh; // pins ride along with their owner
      this.pins.set(p.id, node);
    }
    this.observer = scene.onBeforeRenderObservable.add(() => this.update());
  }

  highlight(id: string, on: boolean) {
    if (on && this.hinted?.id === id) this.endHint(); // the player took the hint
    const r = this.rings.get(id) ?? this.bars.get(id);
    if (r) setGrabbed(r.mat, on);
  }

  /** Point at a move: the piece pulses and, for a ring, a marker shows where its gap should go. */
  hint(move: Move) {
    this.endHint();
    const id = 'bar' in move ? move.bar : move.ring;
    let marker: Mesh | undefined;
    if (!('bar' in move)) {
      const def = this.engine.rings.get(id)!;
      marker = CreateTorus('hint', { diameter: def.tube * 4.6, thickness: def.tube * 0.7, tessellation: 28 }, this.scene);
      marker.rotation.x = Math.PI / 2; // a torus lies flat in xz; stand it up to face the camera
      marker.position.set(def.cx + def.r * Math.cos(move.gapAngle), def.cy + def.r * Math.sin(move.gapAngle), -def.tube * 1.2);
      const mat = new StandardMaterial('hint', this.scene);
      mat.disableLighting = true;
      mat.emissiveColor = Color3.FromHexString(THEME.accent);
      marker.material = mat;
      outline(marker);
    }
    this.hinted = { id, until: performance.now() / 1000 + HINT_TIME, marker };
  }

  private endHint() {
    const h = this.hinted;
    if (!h) return;
    this.hinted = undefined;
    h.marker?.material?.dispose();
    h.marker?.dispose();
    const r = this.rings.get(h.id) ?? this.bars.get(h.id);
    if (r) setGlow(r.mat, 0);
  }

  /** Wiggle a ring that refused to turn (ignored if it is already wiggling). */
  shake(id: string) {
    const r = this.rings.get(id);
    const now = performance.now() / 1000;
    if (r && now - r.shakeAt > SHAKE_TIME * 0.8) r.shakeAt = now;
  }

  /** Slide the ring out through its gap, then shatter it (a bar just shatters). Resolves when the effect has finished. */
  async depart(id: string) {
    if (this.hinted?.id === id) this.endHint();
    const bar = this.bars.get(id);
    if (bar) return this.shatterBar(id, bar);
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
    this.endHint();
    this.scene.onBeforeRenderObservable.remove(this.observer);
    this.fx.clear();
    for (const [id, r] of [...this.rings, ...this.departing]) this.disposeRing(id, r);
    for (const [id, b] of this.bars) this.disposeBar(id, b);
    for (const m of this.fixtures) m.dispose();
  }

  private async shatterBar(id: string, b: RingView) {
    const def = this.engine.bars.get(id)!;
    const { x, y } = b.mesh.position;
    this.fx.shatterAlong(def.color, def.points.map(([px, py]) => [px + x, py + y]), def.width);
    this.disposeBar(id, b);
    await this.fx.animate(SHATTER_TIME);
  }

  private disposeBar(id: string, b: RingView) {
    this.bars.delete(id);
    for (const p of this.engine.pins) if (p.held === id) this.pins.get(p.id)?.setEnabled(false);
    b.mesh.dispose();
    b.mat.dispose();
  }

  private disposeRing(id: string, r: RingView) {
    this.rings.delete(id);
    this.departing.delete(id);
    for (const p of this.engine.pins) if (p.owner === id) this.pins.delete(p.id);
    r.mesh.dispose(); // also disposes its child pins and decorations
    r.mat.dispose(); // keeps textures: the finish texture is shared
  }

  private update() {
    const now = performance.now() / 1000;
    for (const [id, r] of this.rings) r.mesh.rotation.z = this.engine.state.gapAngle[id] + wobble(now - r.shakeAt);
    for (const [id, b] of this.bars) {
      const o = this.engine.state.offset[id], a = this.engine.bars.get(id)!.axis;
      b.mesh.position.set(o * Math.cos(a), o * Math.sin(a), 0);
    }
    for (const p of this.engine.pins) this.pins.get(p.id)?.setEnabled(this.engine.isActive(p));
    const h = this.hinted;
    if (h && now > h.until) this.endHint();
    else if (h) {
      const k = 0.5 + 0.5 * Math.sin(now * 9); // pulse
      const r = this.rings.get(h.id) ?? this.bars.get(h.id);
      if (r) setGlow(r.mat, 0.35 * k);
      h.marker?.scaling.setAll(0.85 + 0.25 * k);
    }
  }
}
