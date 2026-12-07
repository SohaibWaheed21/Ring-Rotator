// Tunable rule constants and policies (gameplan 6.5). Each lives here and nowhere else.
// Status notes refer to the experiments in docs/conformance-report.md.

/**
 * Default half-width of a ring's gap, measured at the tube centre-line (about 52 degrees).
 * Measured on reference boards 2 to 5; probe P2 confirmed one gap can cover two pins 90 deg apart.
 */
export const GAP_HALF = 0.91;

/** Default angular half-width a pin blocks on the held ring. Used when authoring levels. */
export const PIN_HALF_WIDTH = 0.12;

/**
 * Pin slack (R4/R5), as a fraction of the held ring's tube thickness: how far a pin's tip may drift
 * off the tube it straddles. An owner with engaged pins can therefore nudge a few degrees (about 6
 * on our boards), sliding its pins about 9 degrees along the rings they hold; a clear pin whose tip
 * leaves the tube (out through the gap) detaches. Confirmed by experiment G1; the size is a guess.
 */
export const PIN_SLACK = 0.15;

/**
 * A bar is drawn this many times thicker than its collision width with rings (bar.width), so it
 * reads like a ring tube. Two bars touch when their drawn bodies meet (R11), never sinking into each
 * other on screen. The renderer draws with the same factor.
 */
export const BAR_LOOK = 1.4;

/** Free 1:1 rotation, no snapping: confirmed by E2. Read by input. */
export type RotationMode = 'free' | 'snapped';
export const ROTATION_MODE: RotationMode = 'free';
