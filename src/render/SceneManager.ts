// SceneManager: owns the Babylon engine, the scene, the orthographic camera, the
// key light and the render loop. Other render modules add meshes to `scene`.
// The loop draws only when something changed (invalidate) or is moving (whileBusy): a puzzle sits
// still most of the time, and redrawing an unchanged board costs GPU time and battery for nothing.
// Input asks it to turn pointer (screen) coordinates into world coordinates.
//
// World space = engine space: x right, y up, in level units. The board lies flat
// on z = 0 and the camera looks straight at it from -z.
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { DPR_CAP } from '../config';

/** Screen space (CSS px) the board must stay clear of, per side. */
export interface Insets { top: number; right: number; bottom: number; left: number; }

const TURN_GAIN = 1.15; // turn the view when that shows the board at least this much bigger

export class SceneManager {
  readonly engine: Engine;
  readonly scene: Scene;
  private readonly camera: FreeCamera;
  private cx = 0;         // camera centre (world)
  private cy = 0;
  private area = { cx: 0, cy: 0, halfW: 1, halfH: 1 }; // the area that must always be visible (world)
  private insets: () => Insets = () => ({ top: 0, right: 0, bottom: 0, left: 0 }); // screen space it must stay clear of (CSS px)
  private worldPerPx = 1; // world units per CSS pixel, updated on resize
  private turned = false;  // view turned a quarter (screen up = world +x): a wide board on a tall phone shows much bigger
  private readonly light: DirectionalLight;
  private dirty = 2;      // frames still to draw because something changed
  private busy: () => boolean = () => false;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true, { stencil: false });
    this.engine.setHardwareScalingLevel(1 / Math.min(devicePixelRatio, DPR_CAP));

    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0, 0, 0, 0); // transparent: the theme's CSS backdrop shows through
    this.scene.detachControl(); // we handle pointers ourselves; skip Babylon's per-move picking

    // Orthographic camera: no perspective, so a ring looks the same anywhere on screen
    // and screen distance maps linearly to world distance (which keeps picking simple).
    this.camera = new FreeCamera('camera', new Vector3(0, 0, -500), this.scene);
    this.camera.setTarget(Vector3.Zero());
    this.camera.mode = Camera.ORTHOGRAPHIC_CAMERA;

    // One key light from the upper left, in front of the board: shades the tubes round and
    // gives each piece a soft highlight. The rest of the colour is self-lit (Materials.ts).
    this.light = new DirectionalLight('key', new Vector3(0.5, -0.6, 1), this.scene);
    this.light.intensity = 0.7;

    addEventListener('resize', () => this.resize());
  }

  /**
   * Keep the box (cx, cy) ± (halfW, halfH) in world units as large as it fits in the screen left over
   * after `insets` (the top bar, a frame), on any screen shape: phone, tablet, portrait or landscape.
   */
  fit(cx: number, cy: number, halfW: number, halfH: number, insets: () => Insets) {
    this.area = { cx, cy, halfW, halfH };
    this.insets = insets;
    this.resize();
  }

  /** Screen (client) pixel position -> world position on the board plane. */
  toWorld(clientX: number, clientY: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const [dx, dy] = this.screenToWorld(clientX - r.left - r.width / 2, r.top + r.height / 2 - clientY); // screen y points down, world y up
    return [this.cx + dx, this.cy + dy];
  }

  /** World position on the board plane -> screen (client) pixel position. */
  toScreen(x: number, y: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const [dx, dy] = [(x - this.cx) / this.worldPerPx, (y - this.cy) / this.worldPerPx];
    const [sx, sy] = this.turned ? [-dy, dx] : [dx, dy];
    return [r.left + r.width / 2 + sx, r.top + r.height / 2 - sy];
  }

  /** A screen offset (CSS px, x right, y up) as a world offset. */
  private screenToWorld(sx: number, sy: number): [number, number] {
    const k = this.worldPerPx;
    return this.turned ? [sy * k, -sx * k] : [sx * k, sy * k];
  }

  unitsPerPx() {
    return this.worldPerPx;
  }

  /** Something on the board changed: draw the next `frames` frames. */
  invalidate(frames = 2) {
    this.dirty = Math.max(this.dirty, frames);
  }

  /** Keep drawing every frame while `check` says something is moving (animations, effects). */
  whileBusy(check: () => boolean) {
    this.busy = check;
  }

  start() {
    this.engine.runRenderLoop(() => {
      if (this.dirty <= 0 && !this.busy()) return;
      this.dirty--;
      this.scene.render();
      // Something drawn this frame may still be compiling (shaders compile in the background, and a
      // revealed board switches its pins on during the frame): keep drawing until all of it is ready.
      if (!this.scene.isReady(false)) this.dirty = Math.max(this.dirty, 1);
    });
  }

  private resize() {
    this.engine.resize();
    this.invalidate();
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const { top, right, bottom, left } = this.insets(), a = this.area;
    const [aw, ah] = [Math.max(1, w - left - right), Math.max(1, h - top - bottom)];
    const flat = Math.max((2 * a.halfW) / aw, (2 * a.halfH) / ah), side = Math.max((2 * a.halfH) / aw, (2 * a.halfW) / ah);
    this.turned = side < flat / TURN_GAIN; // turn only when the board grows clearly bigger
    this.worldPerPx = this.turned ? side : flat;
    // Centre the box in the space left over, not on the screen (the top bar takes room only at the top).
    const [ox, oy] = this.screenToWorld((left - right) / 2, (bottom - top) / 2);
    [this.cx, this.cy] = [a.cx - ox, a.cy - oy];
    const c = this.camera;
    c.position.x = this.cx; // the camera keeps looking straight down +z
    c.position.y = this.cy;
    c.rotation.z = this.turned ? -Math.PI / 2 : 0; // rolls the picture so screen up shows world +x (matches toWorld)
    if (this.turned) this.light.direction.set(-0.6, -0.5, 1); // still lit from the screen's upper left
    else this.light.direction.set(0.5, -0.6, 1);
    c.orthoLeft = (-w / 2) * this.worldPerPx;
    c.orthoRight = (w / 2) * this.worldPerPx;
    c.orthoTop = (h / 2) * this.worldPerPx;
    c.orthoBottom = (-h / 2) * this.worldPerPx;
  }
}
