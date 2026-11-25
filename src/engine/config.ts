// Tunable rule constants and policies (gameplan 6.5). All are unverified (?) until
// tuned against the real game, so each lives here and nowhere else.

/** Default half-width of a ring's gap (about 50 degrees). Used when authoring levels. */
export const GAP_HALF = 0.87;

/** Default angular half-width a pin blocks on the held ring. Used when authoring levels. */
export const PIN_HALF_WIDTH = 0.12;

/** Owner rotation (radians) after which its pins swing off and detach for good (R5). */
export const DETACH_ANGLE = 0.15;

/**
 * Who may rotate (R4), pending experiment E1.
 * - ownedPinsClear: every active pin the ring owns must be clear.
 * - atMostOneOwnedPinEngaged: a ring may drag at most one engaged pin along.
 */
export type RotationPolicy = 'ownedPinsClear' | 'atMostOneOwnedPinEngaged';
export const ROTATION_POLICY: RotationPolicy = 'ownedPinsClear';

/** Free 1:1 rotation or snapping on release (?), pending experiment E2. Read by input. */
export type RotationMode = 'free' | 'snapped';
export const ROTATION_MODE: RotationMode = 'free';
