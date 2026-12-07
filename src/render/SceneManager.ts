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

export class SceneManager {
  readonly engine: Engine;
  readonly scene: Scene;
  private readonly camera: FreeCamera;
  private cx = 0;         // centre of the area that must always be visible
  private cy = 0;
  private half = 1;       // its half-size (a square, so it fits portrait and landscape)
  private worldPerPx = 1; // world units per CSS pixel, updated on resize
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
    new DirectionalLight('key', new Vector3(0.5, -0.6, 1), this.scene).intensity = 0.7;

    addEventListener('resize', () => this.resize());
  }

  /** Keep a square of half-size `half` (world units) around (cx, cy) visible at any aspect ratio. */
  fit(cx: number, cy: number, half: number) {
    [this.cx, this.cy, this.half] = [cx, cy, half];
    this.camera.position.x = cx; // the camera keeps looking straight down +z
    this.camera.position.y = cy;
    this.resize();
  }

  /** Screen (client) pixel position -> world position on the board plane. */
  toWorld(clientX: number, clientY: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [
      this.cx + (clientX - r.left - r.width / 2) * this.worldPerPx,
      this.cy - (clientY - r.top - r.height / 2) * this.worldPerPx, // screen y points down, world y up
    ];
  }

  /** World position on the board plane -> screen (client) pixel position. */
  toScreen(x: number, y: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [r.left + r.width / 2 + (x - this.cx) / this.worldPerPx, r.top + r.height / 2 - (y - this.cy) / this.worldPerPx];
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
    this.worldPerPx = (2 * this.half) / Math.min(w, h);
    const c = this.camera;
    c.orthoLeft = (-w / 2) * this.worldPerPx;
    c.orthoRight = (w / 2) * this.worldPerPx;
    c.orthoTop = (h / 2) * this.worldPerPx;
    c.orthoBottom = (-h / 2) * this.worldPerPx;
  }
}
