// RotationController: turns pointer drags (mouse or touch) into ring rotations.
// It picks the ring under the pointer by 2D distance to the ring's circle (not mesh
// picking), then on every move reports the signed change in angle around that ring's
// centre. Only changes are reported, so a ring never jumps when grabbed.
// It knows nothing about Babylon or the rules; the caller decides what a rotation does.
import { angDelta } from '../engine/angles';
import { TOUCH_SLOP_PX } from '../config';

export interface Grabbable { id: string; cx: number; cy: number; r: number; tube: number; }

export interface View {
  toWorld(clientX: number, clientY: number): [number, number];
  unitsPerPx(): number;
}

export interface RotationHandlers {
  grab(id: string): void;
  rotate(id: string, delta: number): void;
  release(id: string): void;
}

export class RotationController {
  private drag: { pointerId: number; ring: Grabbable; angle: number } | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly view: View,
    private readonly rings: () => Grabbable[],
    private readonly on: RotationHandlers,
  ) {
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.up);
  }

  /** Nearest ring whose tube (plus slop) is under world point (x, y). */
  private pick(x: number, y: number) {
    const slop = TOUCH_SLOP_PX * this.view.unitsPerPx();
    let best: Grabbable | null = null;
    let bestD = Infinity;
    for (const g of this.rings()) {
      const d = Math.abs(Math.hypot(x - g.cx, y - g.cy) - g.r);
      if (d <= g.tube + slop && d < bestD) [best, bestD] = [g, d];
    }
    return best;
  }

  private angleAt(ring: Grabbable, e: PointerEvent) {
    const [x, y] = this.view.toWorld(e.clientX, e.clientY);
    return Math.atan2(y - ring.cy, x - ring.cx);
  }

  private down = (e: PointerEvent) => {
    if (this.drag) return; // one finger at a time
    const ring = this.pick(...this.view.toWorld(e.clientX, e.clientY));
    if (!ring) return;
    this.canvas.setPointerCapture(e.pointerId); // keep receiving moves even outside the canvas
    this.drag = { pointerId: e.pointerId, ring, angle: this.angleAt(ring, e) };
    this.on.grab(ring.id);
  };

  private move = (e: PointerEvent) => {
    const d = this.drag;
    if (d?.pointerId !== e.pointerId) return;
    const angle = this.angleAt(d.ring, e);
    const delta = angDelta(d.angle, angle);
    d.angle = angle;
    if (delta) this.on.rotate(d.ring.id, delta);
  };

  private up = (e: PointerEvent) => {
    if (this.drag?.pointerId !== e.pointerId) return;
    this.on.release(this.drag.ring.id);
    this.drag = null;
  };
}
