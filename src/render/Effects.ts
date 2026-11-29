// Effects: short visual effects driven by the render loop. Tweens (timed animations with
// easing, used for the departure slide) and shatter shards. No physics engine.
// Shards use thin instances: one mesh per colour and shape draws every live shard of that kind
// in a single draw call; each shard is just a matrix in a buffer we rewrite per frame.
// Shards follow the theme's finish: plastic shards, wooden splinters with leaf bits, ice chunks.
import '@babylonjs/core/Meshes/thinInstanceMesh'; // adds thin instance support to Mesh
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { createMaterial, outline } from './Materials';
import { PALETTE, THEME, type Theme } from './palette';
import { TAU } from '../engine/angles';

interface Tween { elapsed: number; dur: number; step(k: number): void; done(): void; }
interface Shard {
  pos: Vector3; vel: Vector3; axis: Vector3;
  angle: number; spin: number; life: number; ttl: number; size: number;
  shape: Vector3; // per-shard proportions (splinters are long, ice chunks lumpy)
}
interface ShardSet { mesh: Mesh; buf: Float32Array; list: Shard[]; }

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
};
const GRAVITY = 700;       // world units / s^2, pulls shards down the screen
export const SHATTER_TIME = 1.0;
const SHARD_OUTLINE = 0.1; // outline width in shard units (shards are scaled ~20x), the toy look's dark edge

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

  /** Burst a bar into shards along its centre-line points (world). */
  shatterAlong(color: string, points: [number, number][], width: number) {
    this.burst(color, width, () => {
      const [x, y] = points[Math.floor(Math.random() * points.length)];
      const a = Math.random() * TAU;
      return [x, y, Math.cos(a), Math.sin(a)];
    });
  }

  /** Spawn shards; `place()` gives each one a start point and an outward direction. */
  private burst(color: string, size: number, place: () => [x: number, y: number, dx: number, dy: number]) {
    const pieces = PIECES[THEME.finish];
    for (let i = 0; i < SHARDS_PER_RING; i++) {
      let pick = Math.random(), piece = pieces[0];
      for (const p of pieces) if ((pick -= p.share) < 0) { piece = p; break; }
      const set = this.shardSet(piece.key ?? color);
      if (set.list.length >= MAX_SHARDS) continue;
      const [x, y, dx, dy] = place();
      const out = 160 + Math.random() * 240;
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
      const mesh = finish === 'wood'
        ? CreateBox(`shards-${key}`, { size: 1 }, this.scene)
        : CreatePolyhedron(`shards-${key}`, { type: finish === 'ice' ? 1 : 0, size: 1 }, this.scene); // octahedron chunks / tetrahedron
      const mat = createMaterial(this.scene, color);
      mat.emissiveColor = mat.diffuseColor.scale(finish === 'ice' ? 0.9 : 0.8); // tiny flat shards catch little light; let them glow
      if (finish === 'ice') mat.specularPower = 90; // glassy glints (no alpha: it blends oddly with the transparent canvas)
      if (finish === 'wood') mat.specularPower = 16;
      mesh.material = mat;
      mesh.alwaysSelectAsActiveMesh = true; // shards fly anywhere; skip bounding-box culling
      outline(mesh, SHARD_OUTLINE);
      const buf = new Float32Array(MAX_SHARDS * 16);
      mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
      mesh.setEnabled(false);
      set = { mesh, buf, list: [] };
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
        s.vel.y -= GRAVITY * dt;
        s.pos.addInPlace(S.copyFrom(s.vel).scaleInPlace(dt));
        s.angle += s.spin * dt;
      }
      list.forEach((s, i) => {
        const k = s.life / s.ttl;
        const size = s.size * (1 - k ** 4); // full size most of the way, then shrink away
        Matrix.ComposeToRef(S.copyFrom(s.shape).scaleInPlace(size), Quaternion.RotationAxisToRef(s.axis, s.angle, Q), s.pos, M);
        M.copyToArray(buf, i * 16);
      });
      mesh.thinInstanceCount = list.length;
      if (list.length) mesh.thinInstanceBufferUpdated('matrix');
      mesh.setEnabled(list.length > 0);
    }
  }
}
