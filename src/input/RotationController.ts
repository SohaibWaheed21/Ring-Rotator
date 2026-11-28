// RotationController: turns pointer drags (mouse or touch) into ring rotations and bar slides.
// It picks the ring or bar under the pointer by 2D distance (not mesh picking). For a ring it
// reports the signed change in angle around the ring's centre; for a bar, how far the pointer
// moved along the bar's track. Only changes are reported, so nothing jumps when grabbed.
// It knows nothing about Babylon or the rules; the caller decides what a move does.
import { angDelta } from '../engine/angles';
import { TOUCH_SLOP_PX } from '../config';

export interface Grabbable { id: string; cx: number; cy: number; r: number; tube: number; }

/** A bar the player can drag: its distance from a world point, its track direction and half thickness. */
export interface BarGrab { id: string; axis: number; width: number; distance(x: number, y: number): number; }

export interface View {
  toWorld(clientX: number, clientY: number): [number, number];
  unitsPerPx(): number;
}

export interface RotationHandlers {
  grab(id: string): void;
  rotate(id: string, delta: number): void;
  slide?(id: string, delta: number): void;
  release(id: string): void;
}

type Drag =
  | { pointerId: number; kind: 'ring'; ring: Grabbable; angle: number }
  | { pointerId: number; kind: 'bar'; bar: BarGrab; at: number };

export class RotationController {
  private drag: Drag | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly view: View,
    private readonly rings: () => Grabbable[],
    private readonly on: RotationHandlers,
    private readonly bars: () => BarGrab[] = () => [],
  ) {
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.up);
  }

  /** Nearest ring tube or bar (plus slop) under world point (x, y). */
  private pick(x: number, y: number): { ring?: Grabbable; bar?: BarGrab } | null {
    const slop = TOUCH_SLOP_PX * this.view.unitsPerPx();
    let best: { ring?: Grabbable; bar?: BarGrab } | null = null;
    let bestD = Infinity;
    for (const ring of this.rings()) {
      const d = Math.abs(Math.hypot(x - ring.cx, y - ring.cy) - ring.r) - ring.tube;
      if (d <= slop && d < bestD) [best, bestD] = [{ ring }, d];
    }
    for (const bar of this.bars()) {
      const d = bar.distance(x, y) - bar.width;
      if (d <= slop && d < bestD) [best, bestD] = [{ bar }, d];
    }
    return best;
  }

  private angleAt(ring: Grabbable, e: PointerEvent) {
    const [x, y] = this.view.toWorld(e.clientX, e.clientY);
    return Math.atan2(y - ring.cy, x - ring.cx);
  }

  /** Pointer position measured along a bar's track. */
  private alongAt(bar: BarGrab, e: PointerEvent) {
    const [x, y] = this.view.toWorld(e.clientX, e.clientY);
    return x * Math.cos(bar.axis) + y * Math.sin(bar.axis);
  }

  private down = (e: PointerEvent) => {
    if (this.drag) return; // one finger at a time
    const hit = this.pick(...this.view.toWorld(e.clientX, e.clientY));
    if (!hit) return;
    this.canvas.setPointerCapture(e.pointerId); // keep receiving moves even outside the canvas
    if (hit.ring) this.drag = { pointerId: e.pointerId, kind: 'ring', ring: hit.ring, angle: this.angleAt(hit.ring, e) };
    else this.drag = { pointerId: e.pointerId, kind: 'bar', bar: hit.bar!, at: this.alongAt(hit.bar!, e) };
    this.on.grab(hit.ring?.id ?? hit.bar!.id);
  };

  private move = (e: PointerEvent) => {
    const d = this.drag;
    if (d?.pointerId !== e.pointerId) return;
    if (d.kind === 'ring') {
      const angle = this.angleAt(d.ring, e);
      const delta = angDelta(d.angle, angle);
      d.angle = angle;
      if (delta) this.on.rotate(d.ring.id, delta);
    } else {
      const at = this.alongAt(d.bar, e);
      const delta = at - d.at;
      d.at = at;
      if (delta) this.on.slide?.(d.bar.id, delta);
    }
  };

  private up = (e: PointerEvent) => {
    const d = this.drag;
    if (d?.pointerId !== e.pointerId) return;
    this.on.release(d.kind === 'ring' ? d.ring.id : d.bar.id);
    this.drag = null;
  };
}
