// BoardView: draws one level. Builds ring, pin and bar meshes, then every frame mirrors the
// engine state (ring angles, bar offsets). A pin (stub and clip) is part of its owner ring, as in the
// reference game: it turns with it, stays while it exists, and shatters with it. Plays the locked shake
// and the departure animations (a freed ring or bar slides clear of what held it, rests a beat, then shatters).
// It reads the engine and never changes it; Game tells it when to shake or depart.
// A board can be built hidden ahead of time (the next level, behind the menu or the level-complete
// screen) with its shaders compiled, so showing it later is instant even on slow devices.
import type { Scene } from '@babylonjs/core/scene';
import type { Observer } from '@babylonjs/core/Misc/observable';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Move } from '../engine/types';
import { exitPath } from './exitPath';
import { contactAngle, holdRange, pinEnd, type Engine } from '../engine/Engine';
import { createRingMesh } from './RingMesh';
import { createPinMesh, type Held } from './PinMesh';
import { BAR_LOOK, createBarMesh, createClampMesh } from './BarMesh';
import { createRingMaterial, iceBlockMaterial, outline, setGlow, setGrabbed, sharedMaterial } from './Materials';
import { createRingDecor } from './RingDecor';
import { THEME } from './palette';
import { SHATTER_TIME, type Effects } from './Effects';

interface RingView { mesh: Mesh; mat: StandardMaterial; shakeAt: number; popAt?: number; }

const SLIDE_TIME = 0.3;   // seconds a freed ring takes to slide off its pins
const REST_TIME = 0.15;   // seconds it rests, free, before it shatters
const SWELL_TIME = 0.14;  // then it swells a little (the break's wind-up), so the burst grows out of it instead of popping
const SWELL = 0.1;        // by this share of its size
const SHAKE_TIME = 0.35;  // seconds
const SHAKE_ANGLE = 0.06; // radians
const PIN_SHARDS = 8;      // pieces in a breaking pin's burst
const PIN_SHARD_SIZE = 5;  // world units (a ring's pieces are ~2x the tube, 12)
const HINT_TIME = 4;      // seconds a hint keeps pulsing (or until the piece is grabbed)
const BAR_EXIT = 4.5;     // a released bar slides this many widths further, clear of its clamp, before it breaks
const BAR_EXIT_TIME = 0.3; // seconds
const BAR_PAUSE = 0.18;    // seconds it rests out of the clamp before breaking

/** Extra display angle for a ring that started shaking `t` seconds ago (decaying wiggle). */
const POP_TIME = 0.22;   // seconds a grabbed ring takes to squash and spring back
const POP_SIZE = 0.07;   // how much it swells at the peak (a fraction of its size)
const pop = (t: number) => (t >= 0 && t < POP_TIME ? 1 + POP_SIZE * Math.sin((Math.PI * t) / POP_TIME) : 1);
const wobble = (t: number) => (t < SHAKE_TIME ? SHAKE_ANGLE * Math.sin(t * 45) * (1 - t / SHAKE_TIME) : 0);

export class BoardView {
  private readonly rings = new Map<string, RingView>();     // on the board, mirrored every frame
  private readonly departing = new Map<string, RingView>(); // owned by the departure animation
  private readonly pins = new Map<string, TransformNode>();
  private readonly bars = new Map<string, RingView>();      // bars on the board (shakeAt unused)
  private readonly clamps = new Map<string, Mesh>();         // a bar's clamps: never move; break when it leaves
  private readonly observer: Observer<Scene>;
  private hinted?: { id: string; until: number; marker?: Mesh; sticky: boolean }; // the piece a hint points at

  private hidden: boolean;

  constructor(private readonly scene: Scene, private readonly engine: Engine, private readonly fx: Effects, hidden = false) {
    this.hidden = hidden;
    for (const def of engine.rings.values()) {
      const mesh = createRingMesh(def.id, def, scene);
      const mat = createRingMaterial(scene, def.color); // own material, so highlighting one ring leaves others alone
      mesh.material = mat;
      outline(mesh);
      const decor = createRingDecor(def, engine.pins.filter((p) => p.owner === def.id).map((p) => p.attach), scene);
      if (decor) {
        decor.parent = mesh; // turns and departs with the ring, disposed with it
        outline(decor, THEME.finish === 'ice' || THEME.finish === 'pearl' ? 1.1 : undefined); // thin crystals, small pearls: a fine line, or the outline swallows them
      }
      mesh.position.set(def.cx, def.cy, 0);
      this.rings.set(def.id, { mesh, mat, shakeAt: -Infinity });
    }
    for (const bar of engine.bars.values()) {
      const mesh = createBarMesh(bar, scene);
      const mat = createRingMaterial(scene, bar.color); // the theme's ring finish (frost, wood grain), so bars match the rings
      mesh.material = mat;
      outline(mesh);
      this.bars.set(bar.id, { mesh, mat, shakeAt: -Infinity });
      const clamps = createClampMesh(bar, scene);
      if (clamps) {
        clamps.material = THEME.finish === 'ice' ? iceBlockMaterial(scene) : sharedMaterial(scene, 'clamp');
        outline(clamps);
        this.clamps.set(bar.id, clamps);
      }
    }
    const collar = THEME.finish === 'ice' ? iceBlockMaterial(scene) : sharedMaterial(scene, 'pin');
    for (const p of engine.pins) {
      const owner = engine.rings.get(p.owner)!;
      const ring = engine.rings.get(p.held);
      const bar = engine.bars.get(p.held);
      const held: Held = ring ? { tube: ring.tube, along: contactAngle(p, owner, ring) + Math.PI / 2 } : { tube: bar!.width * BAR_LOOK, along: segmentAngle(bar!.points, pinEnd(p, owner)) }; // collar fits the drawn bar
      const node = createPinMesh(p, owner, held, scene, sharedMaterial(scene, owner.color), collar);
      for (const m of node.getChildMeshes()) if (m.name === 'collar') outline(m); // a stub's outline would poke through its owner's tube
      node.parent = this.rings.get(p.owner)!.mesh; // pins ride along with their owner
      this.pins.set(p.id, node);
    }
    this.observer = scene.onBeforeRenderObservable.add(() => this.update());
    if (hidden) for (const m of this.meshes()) m.setEnabled(false);
  }

  private meshes() {
    return [...[...this.rings.values(), ...this.bars.values()].map((r) => r.mesh), ...this.clamps.values()];
  }

  /** Compile this board's shaders now (call on a hidden board, so showing it later costs nothing). */
  async compile() {
    await Promise.all([...this.rings.values(), ...this.bars.values()].map((r) => r.mat.forceCompilationAsync(r.mesh)));
  }

  /** Reveal a board built hidden. */
  show() {
    this.hidden = false;
    for (const m of this.meshes()) m.setEnabled(true);
  }

  /** A ring mesh of this board (to compile other shaders against the same geometry layout). */
  anyRingMesh() {
    return this.rings.values().next().value?.mesh;
  }

  /** Something on the board is moving by itself (a ring flying off, a shake, a hint pulse). */
  get busy() {
    const now = performance.now() / 1000;
    return this.departing.size > 0 || !!this.hinted || [...this.rings.values(), ...this.bars.values()].some((r) => now - r.shakeAt < SHAKE_TIME + 0.1 || now - (r.popAt ?? -Infinity) < POP_TIME + 0.05);
  }

  highlight(id: string, on: boolean) {
    if (on && this.hinted?.id === id && !this.hinted.sticky) this.endHint(); // the player took the hint
    const r = this.rings.get(id) ?? this.bars.get(id) ?? this.departing.get(id); // a bar sliding out is still let go of
    if (r) setGrabbed(r.mat, on);
    if (r && on) r.popAt = performance.now() / 1000; // a little springy swell under the finger
  }

  /**
   * Point at a move: the piece pulses and, for a ring, a marker shows where its gap should go.
   * `sticky` (the tutorial): it stays until the piece leaves, also while the player turns it.
   */
  hint(move: Move, sticky = false) {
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
    this.hinted = { id, until: sticky ? Infinity : performance.now() / 1000 + HINT_TIME, marker, sticky };
  }

  /** Take the hint marker and glow away. */
  endHint() {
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

  /**
   * A freed ring backs away from the pins that held it (they slip out through its gap), rests a
   * beat, then shatters; `onBreak` fires at that moment (for the sound, and with where a ring broke for
   * screen effects). Resolves when the effect ends. `inPlace`: a bombed ring breaks at once, where it is.
   */
  async depart(id: string, onBreak: (at?: { x: number; y: number; r: number }) => void = () => {}, inPlace = false) {
    if (this.hinted?.id === id) this.endHint();
    const bar = this.bars.get(id);
    if (bar) return this.shatterBar(id, bar, onBreak);
    const r = this.rings.get(id);
    if (!r) return;
    this.rings.delete(id);
    this.departing.set(id, r);
    this.highlight(id, false);
    r.mesh.scaling.setAll(1); // in case it leaves mid-swell
    const def = this.engine.rings.get(id)!;
    const gap = this.engine.state.gapAngle[id];
    const { x, y } = r.mesh.position;
    const [ux, uy, dist] = exitPath(def, this.engine);
    if (dist && !inPlace) {
      await this.fx.animate(SLIDE_TIME, (k) => {
        const e = 1 - (1 - k) ** 2; // ease-out: pulled off, then settles
        r.mesh.position.set(x + ux * dist * e, y + uy * dist * e, 0);
      });
    }
    if (!inPlace) {
      await this.fx.animate(REST_TIME);
      if (!r.mesh.isDisposed()) await this.fx.animate(SWELL_TIME, (k) => r.mesh.scaling.setAll(1 + SWELL * Math.sin((k * Math.PI) / 2)));
    }
    if (r.mesh.isDisposed()) return; // board was restarted mid-animation
    onBreak({ x: r.mesh.position.x, y: r.mesh.position.y, r: def.r });
    this.fx.shatter(def.color, r.mesh.position.x, r.mesh.position.y, def.r * r.mesh.scaling.x, def.tube, gap, def.gapHalf);
    for (const p of this.engine.pins) { // its own shackles (stub and clip are part of it) shatter with it
      const clip = p.owner === id && this.pins.get(p.id)?.getChildMeshes().find((m) => m.name === 'collar');
      if (!clip) continue;
      const at = clip.computeWorldMatrix(true).getTranslation();
      this.fx.shatterAt('pin', at.x, at.y, PIN_SHARD_SIZE, PIN_SHARDS);
    }
    this.disposeRing(id, r);
    await this.fx.animate(SHATTER_TIME);
  }

  /** `clearFx` false for a hidden board: the effects belong to the board on screen. */
  dispose(clearFx = true) {
    this.endHint();
    this.scene.onBeforeRenderObservable.remove(this.observer);
    if (clearFx) this.fx.clear();
    for (const [id, r] of [...this.rings, ...this.departing]) this.disposeRing(id, r);
    for (const [id, b] of this.bars) this.disposeBar(id, b);
    for (const m of this.clamps.values()) m.dispose();
  }

  /**
   * A bar pulled out of its clamp: the engine lets go as its end passes the clamp's centre, still
   * inside the plates, so it slides on (easing out) until clear, rests a moment, then breaks.
   * A bar left over when the level ends just breaks where it is.
   */
  private async shatterBar(id: string, b: RingView, onBreak: () => void) {
    const def = this.engine.bars.get(id)!;
    this.bars.delete(id);
    this.departing.set(id, b); // the slide below owns it now; update() stops mirroring the engine
    const [lo, hi] = holdRange(def);
    const o = this.engine.state.offset[id];
    const dir = o > hi ? 1 : o < lo ? -1 : 0;
    if (dir) {
      const { x, y } = b.mesh.position, dist = BAR_EXIT * def.width * dir;
      await this.fx.animate(BAR_EXIT_TIME, (k) => {
        const e = 1 - (1 - k) ** 2; // ease-out: still moving from the pull, then settles
        b.mesh.position.set(x + Math.cos(def.axis) * dist * e, y + Math.sin(def.axis) * dist * e, 0);
      });
      await this.fx.animate(BAR_PAUSE);
      if (b.mesh.isDisposed()) return; // board was restarted mid-animation
    }
    const { x, y } = b.mesh.position;
    onBreak();
    this.fx.shatterAlong(def.color, def.points.map(([px, py]) => [px + x, py + y]), def.width);
    this.disposeBar(id, b);
    const clamps = this.clamps.get(id); // its clamps hold nothing now: they break with it
    if (clamps) {
      for (const [cx, cy] of def.clamps) this.fx.shatterAt('clamp', cx, cy, PIN_SHARD_SIZE, PIN_SHARDS);
      clamps.dispose();
      this.clamps.delete(id);
    }
    await this.fx.animate(SHATTER_TIME);
  }

  private disposeBar(id: string, b: RingView) {
    this.bars.delete(id);
    this.departing.delete(id);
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
    if (this.hidden) return;
    const now = performance.now() / 1000;
    for (const [id, r] of this.rings) {
      r.mesh.rotation.z = this.engine.state.gapAngle[id] + wobble(now - r.shakeAt);
      r.mesh.scaling.setAll(pop(now - (r.popAt ?? -Infinity)));
    }
    for (const [id, b] of this.bars) {
      const o = this.engine.state.offset[id], a = this.engine.bars.get(id)!.axis;
      b.mesh.position.set(o * Math.cos(a), o * Math.sin(a), 0);
    }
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

/** Direction of the bar segment nearest to (x, y): a collar on a bent bar lines up with the part it grips. */
function segmentAngle(points: [number, number][], [x, y]: [number, number]) {
  let best = 0, bestD = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
    if (d < bestD) [best, bestD] = [Math.atan2(dy, dx), d];
  }
  return best;
}
