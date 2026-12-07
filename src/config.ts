// App-wide constants for rendering and input. Engine rule constants live in
// src/engine/config.ts (added in M2). GAME_TITLE is the single place the name lives.
export const GAME_TITLE = 'Ring Rotator';

/** Max device pixels rendered per CSS pixel. Sharp on hi-dpi screens, cheap on weak GPUs. */
export const DPR_CAP = 1.5;

/** Extra grab distance around a ring's tube, in CSS pixels (fingers are fat). */
export const TOUCH_SLOP_PX = 16;

/** Dev builds open every level in the level select (testing); real builds unlock one by one. */
export const UNLOCK_ALL = import.meta.env.DEV;

/** Dev builds top the hint stock up to this many on load (testing); real builds start with START_HINTS. */
export const DEV_HINTS = import.meta.env.DEV ? 100 : 0;
