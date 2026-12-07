// Engine data types (gameplan 6.2). Pure data: level files, runtime state, move results.
// Shared by the engine, tools, renderer and game; nothing here imports anything.

export interface RingDef {
  id: string;
  cx: number; cy: number;  // centre
  r: number;               // radius of the tube centre-line
  tube: number;            // tube radius (thickness)
  gapHalf: number | null;  // half-width of the gap in radians; null = closed ring
  gapAngle: number;        // initial world angle of the gap centre
  color: string;           // palette key, not a raw colour
}

export interface PinDef {
  id: string;
  owner: string;           // ring that carries the stub
  held: string;            // ring (or bar) that the pin straddles
  attach: number;          // angle on the owner, relative to its gap centre (0 = at the gap)
  len: number;             // stub length from the owner's tube outward (negative = inward)
  halfWidth: number;       // angular half-width the pin blocks on the held ring (radians)
}

/**
 * A slide bar or stop rod (gameplan 6.3b): a rigid piece that slides along a straight track,
 * held on it by fixed clamps. Pulled clear of every clamp, it is free and shatters.
 */
export interface BarDef {
  id: string;
  points: [number, number][]; // centre-line polyline at the start (2 points = a straight rod)
  width: number;              // half thickness
  axis: number;               // track direction (radians); the piece slides either way along it
  clamps: [number, number][]; // fixed guide positions (each must lie on the piece at the start)
  color: string;              // palette key
}

/**
 * One step of a solution: turn a ring until its gap faces `gapAngle`, or slide a bar to `offset`.
 * `turn` (signed radians) is set only when the ring must go the long way round (R10: a free shackle blocks the short way).
 */
export type Move = { ring: string; gapAngle: number; turn?: number } | { bar: string; offset: number };

export interface LevelDef {
  schema: 1;
  id: string;
  title?: string;
  rings: RingDef[];
  pins: PinDef[];
  bars?: BarDef[];
  meta?: { difficulty?: number; solution?: Move[] };
}

export interface State {
  gapAngle: Record<string, number>; // current world gap angle per ring
  offset: Record<string, number>;   // how far each bar has slid along its track
  present: Set<string>;             // rings and bars still on the board
  detached: Set<string>;            // pin ids that no longer clasp anything
}

export type EngineEvent =
  | { type: 'locked'; id: string }
  | { type: 'departed'; id: string }
  | { type: 'levelComplete' };

export interface MoveResult {
  ok: boolean;
  reason?: 'gone' | 'locked';
  events: EngineEvent[];
}
