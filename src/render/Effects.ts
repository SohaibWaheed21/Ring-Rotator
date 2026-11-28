// Effects: short visual effects driven by the render loop. Tweens (timed animations with
// easing, used for the departure slide) and shatter shards. No physics engine.
// Shards use thin instances: one mesh per colour draws every live shard of that colour
// in a single draw call; each shard is just a matrix in a buffer we rewrite per frame.
import '@babylonjs/core/Meshes/thinInstanceMesh'; // adds thin instance support to Mesh
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { createMaterial } from './Materials';
import { PALETTE } from './palette';
import { TAU } from '../engine/angles';

interface Tween { elapsed: number; dur: number; step(k: number): void; done(): void; }
interface Shard {
  pos: Vector3; vel: Vector3; axis: Vector3;
  angle: number; spin: number; life: number; ttl: number; size: number;
}
interface ShardSet { mesh: Mesh; buf: Float32Array; list: Shard[]; }

const MAX_SHARDS = 96;     // per colour
const SHARDS_PER_RING = 18;
const GRAVITY = 600;       // world units / s^2, pulls shards down the screen
export const SHATTER_TIME = 0.6;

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
    const set = this.shardSet(color);
    for (let i = 0; i < SHARDS_PER_RING && set.list.length < MAX_SHARDS; i++) {
      const [x, y, dx, dy] = place();
      const out = 120 + Math.random() * 200;
      set.list.push({
        pos: new Vector3(x, y, 0),
        vel: new Vector3(out * dx + (Math.random() - 0.5) * 120, out * dy + 80, -100 * Math.random()),
        axis: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        angle: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 20,
        life: 0,
        ttl: 0.4 + Math.random() * (SHATTER_TIME - 0.4),
        size: size * (0.9 + Math.random() * 0.8),
      });
    }
  }

  /** Drop every running effect (used on restart). Pending animate() promises never resolve. */
  clear() {
    this.tweens = [];
    for (const set of this.sets.values()) set.list.length = 0;
  }

  private shardSet(color: string) {
    const key = PALETTE[color]; // by actual colour, so a theme change gets fresh shards
    let set = this.sets.get(key);
    if (!set) {
      const mesh = CreatePolyhedron(`shards-${color}`, { type: 0, size: 1 }, this.scene); // tetrahedron
      const mat = createMaterial(this.scene, color);
      mat.emissiveColor = mat.diffuseColor.scale(0.8); // tiny flat shards catch little light; let them glow
      mesh.material = mat;
      mesh.alwaysSelectAsActiveMesh = true; // shards fly anywhere; skip bounding-box culling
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
        const size = s.size * (1 - k * k); // shrink away
        Matrix.ComposeToRef(S.setAll(size), Quaternion.RotationAxisToRef(s.axis, s.angle, Q), s.pos, M);
        M.copyToArray(buf, i * 16);
      });
      mesh.thinInstanceCount = list.length;
      if (list.length) mesh.thinInstanceBufferUpdated('matrix');
      mesh.setEnabled(list.length > 0);
    }
  }
}
