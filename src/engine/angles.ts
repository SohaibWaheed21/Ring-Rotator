// Pure angle helpers (radians, counter-clockwise positive). No DOM, no Babylon.
// Used by the engine (rules) and by input (turning pointer motion into rotation).
export const TAU = Math.PI * 2;

/** Normalise any angle into [0, 2pi). */
export const wrap = (a: number) => ((a % TAU) + TAU) % TAU;

/** Unsigned shortest distance between two angles, 0..pi. */
export const angDist = (a: number, b: number) => {
  const d = Math.abs(wrap(a) - wrap(b));
  return Math.min(d, TAU - d);
};

/** Signed shortest turn from `from` to `to`, in (-pi, pi]. Summing these gives an unwrapped rotation. */
export const angDelta = (from: number, to: number) => {
  const d = wrap(to - from);
  return d > Math.PI ? d - TAU : d;
};
