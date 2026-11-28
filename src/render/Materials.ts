// Materials: the glossy "toy plastic" look (docs/ui-plan.md). A bright colour lit by the one key
// light (so tubes still read as round), a soft highlight, and a dark outline around every board
// piece, like a picture book. Colours come from the active theme (palette.ts).
import '@babylonjs/core/Rendering/outlineRenderer'; // registers mesh.renderOutline
import type { Scene } from '@babylonjs/core/scene';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { PALETTE, THEME } from './palette';

const GLOW = 0.5;          // self-lit share of the colour: keeps the shadow side bright, never muddy
const GLOW_GRABBED = 0.75; // brighter while the player holds the piece
const OUTLINE_WIDTH = 2.6; // world units (a ring tube is 12 thick)

/** Glossy plastic in a palette colour. */
export function createMaterial(scene: Scene, colorKey: string) {
  const m = new StandardMaterial(colorKey, scene);
  m.diffuseColor = Color3.FromHexString(PALETTE[colorKey]);
  m.emissiveColor = m.diffuseColor.scale(GLOW);
  m.specularColor = new Color3(0.45, 0.45, 0.45);
  m.specularPower = 40;
  return m;
}

/** Brighten a material made by createMaterial while its piece is held, or restore it. */
export function setGrabbed(m: StandardMaterial, on: boolean) {
  m.emissiveColor = m.diffuseColor.scale(on ? GLOW_GRABBED : GLOW);
}

/** Draw the theme's outline around a mesh. */
export function outline(m: AbstractMesh) {
  m.renderOutline = true;
  m.outlineColor = Color3.FromHexString(THEME.outline);
  m.outlineWidth = OUTLINE_WIDTH;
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
