// Tunable rule constants and policies (gameplan 6.5). Each lives here and nowhere else.
// Status notes refer to the experiments in docs/conformance-report.md.

/**
 * Default half-width of a ring's gap, measured at the tube centre-line (about 52 degrees).
 * Measured on reference boards 2 to 5; probe P2 confirmed one gap can cover two pins 90 deg apart.
 */
export const GAP_HALF = 0.91;

/** Default angular half-width a pin blocks on the held ring. Used when authoring levels. */
export const PIN_HALF_WIDTH = 0.12;

/** Owner rotation (radians) after which its pins swing off and detach for good (R5). */
export const DETACH_ANGLE = 0.15;

/**
 * Who may rotate (R4). 'ownedPinsClear' is confirmed by follow-ups F1/F2: a ring whose shackle
 * is still engaged cannot turn, because the stub collides with the held ring's tube; it can
 * pass only through that ring's gap. The other policy stays for experiments.
 * - ownedPinsClear: every active pin the ring owns must be clear.
 * - atMostOneOwnedPinEngaged: a ring may drag at most one engaged pin along.
 */
export type RotationPolicy = 'ownedPinsClear' | 'atMostOneOwnedPinEngaged';
export const ROTATION_POLICY: RotationPolicy = 'ownedPinsClear';

/** Free 1:1 rotation, no snapping: confirmed by E2. Read by input. */
export type RotationMode = 'free' | 'snapped';
export const ROTATION_MODE: RotationMode = 'free';
