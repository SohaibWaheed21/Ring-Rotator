// Themes (docs/ui-plan.md): one per ten levels. A theme sets the backdrop, the UI colours, the
// outline colour, and the colour behind every palette key that level files use (c1..c5, pin,
// clamp, rod). Kept free of Babylon so the dev editor can draw with the same colours.

export interface Theme {
  name: string;
  backdrop: string; // CSS background behind the board (the canvas is transparent)
  text: string;     // HUD text
  accent: string;   // highlights: completed levels, focus
  panel: string;    // button and panel fill
  line: string;     // button and panel border
  outline: string;  // outline around every board piece
  colors: Record<string, string>;
}

/** Chapter 1 (levels 1-10): our own look. Bright toy colours on a soft sky with polka dots. */
const BRAND: Theme = {
  name: 'Sunny Sky', // shown to players; "Brand" in the plan
  backdrop: 'radial-gradient(circle, #ffffff66 2.5px, transparent 3px) 0 0 / 32px 32px, linear-gradient(#9fd8ff, #d4f4e4)',
  text: '#23264a', accent: '#ff4f8b', panel: '#ffffff', line: '#23264a', outline: '#23264a',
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

/** One entry per chapter of ten levels; Forest, Ice and more get added here. */
export const THEMES: Theme[] = [BRAND];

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
