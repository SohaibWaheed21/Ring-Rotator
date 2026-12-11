// Effects: short visual effects driven by the render loop. Tweens (timed animations with
// easing, used for the departure slide) and shatter shards. No physics engine.
// Shards use thin instances: one mesh per colour and shape draws every live shard of that kind
// in a single draw call; each shard is just a matrix in a buffer we rewrite per frame.
// Shards follow the theme's finish: plastic shards, wooden splinters with leaf bits, ice chunks, pearl beads.
import '@babylonjs/core/Meshes/thinInstanceMesh'; // adds thin instance support to Mesh
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { createMaterial } from './Materials';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { PALETTE, THEME, type Theme } from './palette';
import { TAU } from '../engine/angles';

interface Tween { elapsed: number; dur: number; step(k: number): void; done(): void; }
interface Shard {
  pos: Vector3; vel: Vector3; axis: Vector3;
  angle: number; spin: number; life: number; ttl: number; size: number;
  shape: Vector3; // per-shard proportions (splinters are long, ice chunks lumpy)
}
interface ShardSet { mesh: Mesh; hull: Mesh; buf: Float32Array; list: Shard[]; }

const MAX_SHARDS = 128;    // per colour and shape
const SHARDS_PER_RING = 30;

/**
 * What a ring breaks into, per finish: which colours (a palette key, or null for the ring's own),
 * how often each, and the proportions of each piece.
 */
type Piece = { key: string | null; share: number; shape: () => [number, number, number] };
const r = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const PIECES: Record<Theme['finish'], Piece[]> = {
  plastic: [{ key: null, share: 1, shape: () => [r(0.9, 1.5), r(0.9, 1.5), r(0.3, 0.5)] }], // flat broken-plastic plates
  wood: [
    { key: 'wood', share: 0.5, shape: () => [r(1.4, 2.6), r(0.55, 0.9), r(0.5, 0.8)] }, // bare wood chunks and splinters
    { key: null, share: 0.35, shape: () => [r(1.0, 1.8), r(0.7, 1.0), r(0.6, 0.9)] },    // painted chunks
    { key: 'decor', share: 0.15, shape: () => [1.1, 0.6, 0.08] },                         // leaf bits
  ],
  ice: [
    { key: 'ice', share: 0.55, shape: () => [r(0.6, 1.6), r(0.6, 1.6), r(0.6, 1.6)] }, // clear chunks
    { key: null, share: 0.45, shape: () => [r(0.5, 1.4), r(0.5, 1.4), r(0.5, 1.4)] },  // tinted chunks
  ],
  pearl: [
    { key: null, share: 0.6, shape: () => [r(0.9, 1.5), r(0.9, 1.5), r(0.4, 0.6)] },   // glossy shell plates
    { key: 'pearl', share: 0.4, shape: () => { const k = r(0.5, 0.9); return [k, k, k]; } }, // round pearl beads
  ],
};
const GRAVITY = 700;       // world units / s^2, pulls shards down the screen
const DRAG = 2.4;          // air resistance per second: shards burst out fast and ease off, instead of flying at one speed
export const SHATTER_TIME = 1.0;
const SHARD_HULL = 0.18;   // the dark edge: each shard drawn again this much bigger, inside out (an "inverted hull"),
                           // much cheaper than the outline renderer, which dropped frames with many thin-instanced shards

// Scratch objects reused every frame, so the render loop allocates nothing.
const S = new Vector3();
const Q = new Quaternion();
const M = new Matrix();

export class Effects {
  private tweens: Tween[] = [];
  private sets = new Map<string, ShardSet>();

  constructor(private readonly scene: Scene) {
    scene.onBeforeRenderObservable.add(() => this.update(Math.min(scene.getEngine().getDeltaTime() / 1000, 0.05)));
  }

  /** Something is animating (a tween or live shards): the scene must keep drawing. */
  get busy() {
    return this.tweens.length > 0 || [...this.sets.values()].some((s) => s.list.length > 0);
  }

  /** Run step(k) each frame with k going 0 -> 1 over `dur` seconds; resolves when finished. */
  animate(dur: number, step: (k: number) => void = () => {}) {
    return new Promise<void>((done) => this.tweens.push({ elapsed: 0, dur, step, done }));
  }

  /** Burst a ring (centre, radius, tube, gap) into shards of its colour, flying outward. */
  shatter(color: string, cx: number, cy: number, r: number, tube: number, gapAngle: number, gapHalf: number | null) {
    const from = gapAngle + (gapHalf ?? 0);
    const span = TAU - 2 * (gapHalf ?? 0);
    this.burst(color, tube, () => {
      const a = from + Math.random() * span;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a), Math.cos(a), Math.sin(a)];
    });
  }

  /** A small burst at one point (a freed pin breaking). */
  shatterAt(color: string, x: number, y: number, size: number, count: number) {
    this.burst(color, size, () => { const a = Math.random() * TAU; return [x, y, Math.cos(a), Math.sin(a)]; }, count);
  }

  /** Burst a bar into shards spread along its centre-line (world points). */
  shatterAlong(color: string, points: [number, number][], width: number) {
    this.burst(color, width, () => {
      const i = 1 + Math.floor(Math.random() * (points.length - 1)), t = Math.random(); // a random spot on a random segment
      const [[ax, ay], [bx, by]] = [points[i - 1], points[i]], x = ax + t * (bx - ax), y = ay + t * (by - ay);
      const a = Math.random() * TAU;
      return [x, y, Math.cos(a), Math.sin(a)];
    });
  }

  /** Spawn shards; `place()` gives each one a start point and an outward direction. */
  private burst(color: string, size: number, place: () => [x: number, y: number, dx: number, dy: number], count = SHARDS_PER_RING) {
    const pieces = PIECES[THEME.finish];
    for (let i = 0; i < count; i++) {
      let pick = Math.random(), piece = pieces[0];
      for (const p of pieces) if ((pick -= p.share) < 0) { piece = p; break; }
      const set = this.shardSet(piece.key ?? color);
      if (set.list.length >= MAX_SHARDS) continue;
      const [x, y, dx, dy] = place();
      const out = 220 + Math.random() * 220;
      set.list.push({
        pos: new Vector3(x, y, 0),
        vel: new Vector3(out * dx + (Math.random() - 0.5) * 120, out * dy + 80, -100 * Math.random()),
        axis: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        angle: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 12, // big pieces tumble slower
        life: 0,
        ttl: 0.65 + Math.random() * (SHATTER_TIME - 0.65),
        size: size * (1.2 + Math.random() * 1.1),
        shape: new Vector3(...piece.shape()),
      });
    }
  }

  /**
   * Compile the shard shaders for these ring colours now (one invisible piece each, gone after a
   * frame), so the level's first break does not stall while the GPU compiles them.
   */
  warm(colors: string[]) {
    for (const c of new Set(colors)) for (const piece of PIECES[THEME.finish]) {
      this.shardSet(piece.key ?? c).list.push({
        pos: new Vector3(0, 0, 1e4), vel: Vector3.Zero(), axis: new Vector3(0, 0, 1), // far behind the board
        angle: 0, spin: 0, life: 0, ttl: 0.01, size: 1, shape: new Vector3(1, 1, 1),
      });
    }
  }

  /** Drop every running effect (used on restart). Pending animate() promises never resolve. */
  clear() {
    this.tweens = [];
    for (const set of this.sets.values()) set.list.length = 0;
  }

  private shardSet(color: string) {
    const finish = THEME.finish;
    const key = `${finish}:${PALETTE[color]}`; // by actual colour and shape, so a theme change gets fresh shards
    let set = this.sets.get(key);
    if (!set) {
      const shape = (name: string, size: number) => finish === 'wood'
        ? CreateBox(name, { size }, this.scene)
        : CreatePolyhedron(name, { type: finish === 'ice' || finish === 'pearl' ? 1 : 0, size }, this.scene); // octahedron chunks and beads / tetrahedron
      const mesh = shape(`shards-${key}`, 1);
      const hull = shape(`shards-${key}-hull`, 1 + SHARD_HULL);
      const edge = new StandardMaterial(`shards-${key}-edge`, this.scene);
      edge.disableLighting = true;
      edge.emissiveColor = Color3.FromHexString(THEME.outline);
      edge.cullBackFaces = false; // show only its back faces: a dark rim around the shard in front of it
      hull.material = edge;
      hull.alwaysSelectAsActiveMesh = true;
      const mat = createMaterial(this.scene, color);
      mat.emissiveColor = mat.diffuseColor.scale(finish === 'ice' ? 0.9 : 0.8); // tiny flat shards catch little light; let them glow
      if (finish === 'ice' || finish === 'pearl') mat.specularPower = 90; // glassy glints (no alpha: it blends oddly with the transparent canvas)
      if (finish === 'wood') mat.specularPower = 16;
      mesh.material = mat;
      mesh.alwaysSelectAsActiveMesh = true; // shards fly anywhere; skip bounding-box culling
      const buf = new Float32Array(MAX_SHARDS * 16);
      for (const m of [mesh, hull]) {
        m.thinInstanceSetBuffer('matrix', buf, 16, false);
        m.setEnabled(false);
      }
      set = { mesh, hull, buf, list: [] };
      this.sets.set(key, set);
    }
    return set;
  }

  private update(dt: number) {
    for (const t of [...this.tweens]) {
      t.elapsed += dt;
      const k = Math.min(1, t.elapsed / t.dur);
      t.step(k);
      if (k === 1) {
        this.tweens.splice(this.tweens.indexOf(t), 1);
        t.done();
      }
    }

    for (const set of this.sets.values()) {
      const { list, buf, mesh } = set;
      for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i];
        s.life += dt;
        if (s.life >= s.ttl) {
          list[i] = list[list.length - 1]; // swap-remove: order does not matter
          list.pop();
          continue;
        }
        s.vel.scaleInPlace(Math.max(0, 1 - DRAG * dt));
        s.vel.y -= GRAVITY * dt;
        s.pos.addInPlace(S.copyFrom(s.vel).scaleInPlace(dt));
        s.angle += s.spin * dt;
      }
      list.forEach((s, i) => {
        const k = s.life / s.ttl;
        const f = Math.min(1, Math.max(0, (k - 0.45) / 0.55)), size = s.size * (1 - f * f * (3 - 2 * f)); // full size, then a smooth shrink over the last half
        Matrix.ComposeToRef(S.copyFrom(s.shape).scaleInPlace(size), Quaternion.RotationAxisToRef(s.axis, s.angle, Q), s.pos, M);
        M.copyToArray(buf, i * 16);
      });
      for (const m of [mesh, set.hull]) {
        m.thinInstanceCount = list.length;
        if (list.length) m.thinInstanceBufferUpdated('matrix');
        m.setEnabled(list.length > 0);
      }
    }
  }
}
