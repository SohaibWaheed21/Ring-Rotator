// Themes (docs/ui-plan.md): one per ten levels. A theme sets the backdrop, the UI colours, the
// outline colour, and the colour behind every palette key that level files use (c1..c5, pin,
// clamp, rod). Kept free of Babylon so the dev editor can draw with the same colours.
import { BUSHES, CORAL, ICE_BLOCKS, type Frame } from '../ui/frames';

export interface Theme {
  name: string;
  backdrop: string; // CSS background behind the board (the canvas is transparent)
  frame?: Frame;    // decorated screen edges (src/ui/frames.ts), swaying in the breeze
  text: string;     // HUD text
  accent: string;   // highlights: completed levels, focus
  panel: string;    // button and panel fill
  line: string;     // button and panel border
  outline: string;  // outline around every board piece
  finish: 'plastic' | 'wood' | 'ice' | 'pearl'; // ring surface and decorations (Materials.ts, RingDecor.ts)
  colors: Record<string, string>;
}

const mixHex = (a: string, b: string, k: number) => '#' + [1, 3, 5].map((i) =>
  Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

/** Sunny Sky's day, as [top, horizon] colours: soft morning, bright noon, warm sunset. */
const DAY = [['#c3e4ff', '#ffe2c4'], ['#9fd8ff', '#d4f4e4'], ['#8f95f0', '#ffc49a']] as const;

/**
 * Chapter 1 runs through one day (levels 1 to 10 = t from 0 to 1): the sky colours and the sun, which
 * climbs from the left, is highest at noon and sets on the right, warming as it goes. CSS values for Hud.
 */
export function skyAt(t: number) {
  const k = Math.min(1, Math.max(0, t)) * 2, [a, b] = k <= 1 ? [DAY[0], DAY[1]] : [DAY[1], DAY[2]], f = k <= 1 ? k : k - 1;
  return {
    backdrop: `radial-gradient(circle, #ffffff66 2.5px, transparent 3px) 0 0 / 32px 32px, linear-gradient(${mixHex(a[0], b[0], f)}, ${mixHex(a[1], b[1], f)})`,
    sunX: `${12 + 76 * t}%`,
    sunY: `${14 + 18 * (2 * t - 1) ** 2}%`,
    sun: mixHex('#ffd23f', '#ff8f3c', Math.max(0, 2 * t - 1)),
  };
}

/** Chapter 1 (levels 1-10): our own look. Bright toy colours on a soft sky with polka dots. */
const BRAND: Theme = {
  name: 'Sunny Sky', // shown to players; "Brand" in the plan
  backdrop: skyAt(0.5).backdrop, // noon; each level sets its own time of day (Game)
  text: '#23264a', accent: '#ff4f8b', panel: '#ffffff', line: '#23264a', outline: '#23264a', finish: 'plastic',
  colors: {
    c1: '#ff8a1f', // tangerine
    c2: '#2fc56a', // grass green
    c3: '#ff4f8b', // bubblegum pink
    c4: '#4a6cff', // royal blue
    c5: '#ffc928', // sunshine yellow
    pin: '#ffffff', // pin collars
    clamp: '#23264a', // bar clamps
    rod: '#9aa6c4', // stop rods and bars without a colour of their own
  },
};

/** A tiling SVG pattern as a CSS background layer (inline, so no image files to load). */
const tile = (size: number, svg: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>${svg}</svg>`)}") 0 0 / ${size}px ${size}px`;

/** Chapter 2 (levels 11-20): leafy greens with drifting leaves; painted wooden rings with leafy sprigs. */
const FOREST: Theme = {
  name: 'Whispering Woods',
  frame: BUSHES,
  backdrop: `${tile(96, `<g fill='#3f8f4a' fill-opacity='.22'>
    <path d='M14 30c7-12 21-12 28 0c-7 12-21 12-28 0z' transform='rotate(-30 28 30)'/>
    <path d='M58 74c6-10 18-10 24 0c-6 10-18 10-24 0z' transform='rotate(40 70 74)'/>
    <path d='M70 18c4-7 12-7 16 0c-4 7-12 7-16 0z' transform='rotate(-70 78 18)'/></g>`)}, linear-gradient(#dff5c9, #a9dc9c)`,
  text: '#1f3a24', accent: '#ff7a2f', panel: '#fffdf4', line: '#1f3a24', outline: '#1f3a24', finish: 'wood',
  colors: {
    c1: '#ff7a2f', // fox orange
    c2: '#e63950', // wild berry
    c3: '#8b5cf6', // violet bloom
    c4: '#2f8cff', // bluebird
    c5: '#ffd23f', // sunflower
    pin: '#fff7e3', // cream collars
    clamp: '#3b2a1e', // dark wood
    rod: '#9a7350', // wooden rods
    decor: '#3fa34d', // leaves on the rings
    wood: '#b07a4a', // bare wood inside the paint (shatter chunks)
  },
};

/** Chapter 3 (levels 21-30): frosty blues with snowflakes; glassy frosted rings with ice crystals. */
const ICE: Theme = {
  name: 'Frosty Peaks',
  frame: ICE_BLOCKS,
  backdrop: `${tile(110, `<g stroke='#ffffff' stroke-opacity='.6' stroke-width='2' stroke-linecap='round' fill='none'>
    <path d='M30 16v28M17.9 23l24.2 14M17.9 37l24.2-14'/>
    <path d='M82 66v20M73.3 71l17.4 10M73.3 81l17.4-10'/></g>
    <g fill='#ffffff' fill-opacity='.55'><circle cx='78' cy='22' r='2.5'/><circle cx='24' cy='86' r='2'/><circle cx='54' cy='52' r='1.6'/></g>`)}, linear-gradient(#eef8ff, #c4d8ff)`,
  text: '#1d2b55', accent: '#3a7bff', panel: '#ffffff', line: '#1d2b55', outline: '#1d2b55', finish: 'ice',
  colors: {
    c1: '#ff5d8f', // rosy pink
    c2: '#3a7bff', // glacier blue
    c3: '#7b4dff', // aurora violet
    c4: '#00b39f', // icy teal
    c5: '#ff9f1c', // warm mitten orange
    pin: '#4aa6df', // ice blocks (collars, clamps): clear ice blue
    clamp: '#4aa6df', // ice-block clamps
    rod: '#9db4d6', // frosted steel
    decor: '#8fd0f5', // ice crystals on the rings
    ice: '#e6f6ff', // clear ice (shatter chunks)
  },
};

/**
 * Chapter 4 (levels 31-40): under the sea, the first dark theme. Deep teal water with light rays and
 * bubbles, glossy pearly rings with little pearls, a seabed frame of coral and seaweed. Dark panels
 * with light text and borders (text sits on the dark water too).
 */
const REEF: Theme = {
  name: 'Coral Reef',
  frame: CORAL,
  backdrop: `${tile(120, `<g fill='none' stroke='#bff6ff' stroke-opacity='.35' stroke-width='2'>
    <circle cx='24' cy='30' r='6'/><circle cx='34' cy='14' r='3.5'/><circle cx='88' cy='78' r='5'/><circle cx='96' cy='62' r='2.5'/></g>`)},
    linear-gradient(100deg, transparent 30%, #ffffff10 38%, transparent 46%, transparent 58%, #ffffff0c 64%, transparent 70%),
    radial-gradient(ellipse at 50% -10%, #2fa7b8, #0e5a6e 45%, #08364a)`,
  text: '#f2fdff', accent: '#ff7a59', panel: '#0d4a5a', line: '#e8fbff', outline: '#021b22', finish: 'pearl',
  colors: {
    c1: '#ff6f61', // coral
    c2: '#2ed3a0', // sea green
    c3: '#b38cff', // pearl violet
    c4: '#3ec7ff', // lagoon blue
    c5: '#ffd23f', // sunny fish yellow
    pin: '#fff6ee', // pearl collars
    clamp: '#062a33', // dark rock
    rod: '#86aab6', // weathered driftwood grey
    decor: '#fff1e6', // little pearls on the rings
    pearl: '#f6f0ff', // pearl beads (shatter)
  },
};

/** One entry per chapter of ten levels, in order; add new themes here. */
export const THEMES: Theme[] = [BRAND, FOREST, ICE, REEF];

/** Levels per chapter; each chapter has one theme. */
export const CHAPTER = 10;

/** The theme of a level (0-based index); themes repeat past the end of the table. */
export const themeFor = (levelIndex: number) => THEMES[Math.floor(levelIndex / CHAPTER) % THEMES.length];

/** The active theme and its colours by palette key. Changed with useTheme. */
export let THEME: Theme = BRAND;
export let PALETTE: Record<string, string> = BRAND.colors;

export function useTheme(theme: Theme) {
  THEME = theme;
  PALETTE = theme.colors;
}
