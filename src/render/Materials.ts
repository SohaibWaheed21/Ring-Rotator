// Materials: the glossy "toy plastic" look (docs/ui-plan.md). A bright colour lit by the one key
// light (so tubes still read as round), a soft highlight, and a dark outline around every board
// piece, like a picture book. Colours come from the active theme (palette.ts); rings also take
// the theme's finish (painted wood, frosted ice, glossy pearl).
import '@babylonjs/core/Rendering/outlineRenderer'; // registers mesh.renderOutline
import type { Scene } from '@babylonjs/core/scene';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { FresnelParameters } from '@babylonjs/core/Materials/fresnelParameters';
import { PALETTE, THEME } from './palette';

const GLOW = 0.5;          // self-lit share of the colour: keeps the shadow side bright, never muddy
const GRAB_GLOW = 0.25;    // extra self-light while the player holds the piece
const OUTLINE_WIDTH = 2.6; // world units (a ring tube is 12 thick)

/** Glossy plastic in a palette colour. */
export function createMaterial(scene: Scene, colorKey: string) {
  const m = new StandardMaterial(colorKey, scene);
  m.diffuseColor = Color3.FromHexString(PALETTE[colorKey]);
  m.metadata = { glow: GLOW }; // its resting self-light, restored after a grab or a hint pulse
  m.emissiveColor = m.diffuseColor.scale(GLOW);
  m.specularColor = new Color3(0.45, 0.45, 0.45);
  m.specularPower = 40;
  return m;
}

/**
 * A ring's material in the theme's finish. Wood: painted toy wood (grain darkens the paint).
 * Ice: pale and glassy with sharp glints and frost streaks that add light on top.
 */
export function createRingMaterial(scene: Scene, colorKey: string, finish = THEME.finish) {
  const m = createMaterial(scene, colorKey);
  if (finish === 'plastic') return m;
  const tex = finishTexture(scene, finish); // shared by every ring: never dispose it with a ring
  if (finish === 'wood') {
    m.diffuseTexture = tex;
    m.metadata.glow = 0.38; // less self-light, so the grain shows
    m.emissiveColor = m.diffuseColor.scale(0.38);
    m.specularColor = new Color3(0.2, 0.2, 0.2);  // painted wood: soft sheen, not plastic shine
    m.specularPower = 16;
  } else if (finish === 'pearl') {
    m.emissiveTexture = tex; // additive: a soft pastel sheen, like mother-of-pearl
    m.specularColor = Color3.White();
    m.specularPower = 120; // a tight, bright highlight: polished
  } else {
    m.diffuseColor = Color3.Lerp(m.diffuseColor, Color3.White(), 0.3); // frosted: paler
    m.emissiveColor = m.diffuseColor.scale(GLOW);
    m.emissiveTexture = tex; // additive: frost streaks glow white
    m.specularColor = Color3.White();
    m.specularPower = 90; // small, sharp glints like ice
  }
  return m;
}

/**
 * Compile the wood and ice ring shaders in the background (the GPU compiles each new shader once,
 * which took ~0.3-0.6 s on the target laptop), so the first Forest or Ice level appears at once.
 */
export async function prewarmFinishes(scene: Scene, mesh: AbstractMesh) {
  for (const finish of ['wood', 'ice', 'pearl'] as const) {
    const m = createRingMaterial(scene, 'pin', finish); // the colour does not change the shader
    await m.forceCompilationAsync(mesh);
    m.dispose(); // keeps the shared texture and the compiled shader
  }
}

const textures = new WeakMap<Scene, Map<string, DynamicTexture>>();

/** The pattern of a finish, drawn once per scene: u goes around the tube, v along it. */
function finishTexture(scene: Scene, finish: 'wood' | 'ice' | 'pearl') {
  let byFinish = textures.get(scene);
  if (!byFinish) textures.set(scene, (byFinish = new Map()));
  let tex = byFinish.get(finish);
  if (tex) return tex;
  const W = 64, H = 256;
  tex = new DynamicTexture(`finish-${finish}`, { width: W, height: H }, scene, true);
  const g = tex.getContext() as CanvasRenderingContext2D;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); // fixed pattern every time
  if (finish === 'wood') {
    // Grain lines along the tube (constant u, gently wavy), a few darker, plus two knots.
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 16; i++) {
      const x0 = rnd() * W, amp = 0.5 + rnd() * 1.5, k = 1 + Math.floor(rnd() * 2);
      g.strokeStyle = `rgba(60, 35, 10, ${0.1 + rnd() * 0.18})`;
      g.lineWidth = 1.5 + rnd() * 2.5;
      g.beginPath();
      for (let y = 0; y <= H; y += 8) g.lineTo(x0 + amp * Math.sin((2 * Math.PI * k * y) / H), y); // periodic: tiles along v
      g.stroke();
    }
    for (const [x, y] of [[20, 70], [44, 190]]) {
      g.strokeStyle = 'rgba(60, 35, 10, 0.35)';
      g.lineWidth = 1.5;
      for (const s of [3, 6, 9]) { g.beginPath(); g.ellipse(x, y, s * 0.6, s * 1.6, 0, 0, 2 * Math.PI); g.stroke(); }
    }
  } else if (finish === 'pearl') {
    // Nacre: black (adds nothing) with soft streaks of pale pink, mint and lilac light along the tube, like mother-of-pearl.
    g.fillStyle = '#000000';
    g.fillRect(0, 0, W, H);
    const tints = ['255, 190, 220', '180, 255, 230', '210, 190, 255'];
    for (let i = 0; i < 6; i++) { // lengthwise, gently wavy streaks (across the tube they read as candy stripes)
      g.strokeStyle = `rgba(${tints[i % 3]}, ${0.1 + rnd() * 0.08})`;
      g.lineWidth = 3 + rnd() * 5;
      const x0 = rnd() * W, amp = 2 + rnd() * 4, k = 1 + Math.floor(rnd() * 2);
      g.beginPath();
      for (let y = 0; y <= H; y += 8) g.lineTo(x0 + amp * Math.sin((2 * Math.PI * k * y) / H), y); // periodic: tiles along v
      g.stroke();
    }
  } else {
    // Frost: black (adds nothing) with thin white streaks and sparkles (added as light).
    g.fillStyle = '#000000';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    g.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const x = rnd() * W, y = rnd() * H, len = 6 + rnd() * 16, a = rnd() * Math.PI;
      g.lineWidth = 0.8 + rnd() * 1.4;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + len * Math.cos(a), y + len * Math.sin(a));
      g.stroke();
    }
    g.fillStyle = 'rgba(255, 255, 255, 0.9)';
    for (let i = 0; i < 26; i++) { g.beginPath(); g.arc(rnd() * W, rnd() * H, 0.6 + rnd() * 1.4, 0, 2 * Math.PI); g.fill(); }
  }
  tex.update();
  tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.vScale = 4; // v runs along the tube: about one repeat per 100 units on a standard ring
  // shortcut: one repeat count for all rings, so the pattern is stretched on the big nest ring; per-ring textures if it shows
  byFinish.set(finish, tex);
  return tex;
}

/** Self-light of a material made by createMaterial: its resting glow plus `extra` (0 restores it). */
export function setGlow(m: StandardMaterial, extra: number) {
  m.emissiveColor = m.diffuseColor.scale(m.metadata.glow + extra);
}

/** Brighten a piece while it is held, or restore it. */
export const setGrabbed = (m: StandardMaterial, on: boolean) => setGlow(m, on ? GRAB_GLOW : 0);

/** Draw the theme's outline around a mesh (`width` in world units). */
export function outline(m: AbstractMesh, width = OUTLINE_WIDTH) {
  m.renderOutline = true;
  m.outlineColor = Color3.FromHexString(THEME.outline);
  m.outlineWidth = width;
}

const iceBlocks = new WeakMap<Scene, StandardMaterial>();

/**
 * The ice theme's shackles (pin collars, bar clamps): clear blue ice with white cracks inside
 * (the frost texture, added as light) and bright glassy edges (Fresnel: faces seen side-on light up),
 * after a reference photo of an ice block. Self-lit, not lit by the scene's light: blocks face every
 * way round their rings, and lit ones came out in shadow on one side. One shared material per scene.
 */
export function iceBlockMaterial(scene: Scene) {
  let m = iceBlocks.get(scene);
  if (m) return m;
  m = new StandardMaterial('ice-block', scene);
  const base = Color3.FromHexString(PALETTE.pin);
  m.disableLighting = true;          // the same shading whichever way a block faces
  m.diffuseColor = base;
  m.emissiveColor = Color3.White(); // the Fresnel colours set the self-light
  const f = new FresnelParameters();
  f.leftColor = new Color3(0.78, 0.93, 1); // edges seen side-on: bright, glassy
  f.rightColor = base;                     // faces toward the camera: the clear ice blue
  f.bias = 0.05;
  f.power = 2.5;                           // a soft glassy rim on every block
  m.emissiveFresnelParameters = f;
  m.emissiveTexture = finishTexture(scene, 'ice'); // white cracks and bubbles
  m.metadata = { glow: 1 };
  iceBlocks.set(scene, m);
  return m;
}

const shared = new WeakMap<Scene, Map<string, StandardMaterial>>();

/** One material per colour, shared by everything that never changes its look (pins, clamps). */
export function sharedMaterial(scene: Scene, colorKey: string) {
  let byKey = shared.get(scene);
  if (!byKey) shared.set(scene, (byKey = new Map()));
  const key = PALETTE[colorKey]; // by actual colour, so a theme change gets fresh materials
  let m = byKey.get(key);
  if (!m) byKey.set(key, (m = createMaterial(scene, colorKey)));
  return m;
}
