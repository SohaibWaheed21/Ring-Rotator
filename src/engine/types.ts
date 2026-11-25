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
  held: string;            // ring whose tube the pin straddles
  attach: number;          // angle on the owner, relative to its gap centre (0 = at the gap)
  len: number;             // stub length from the owner's tube outward (negative = inward)
  halfWidth: number;       // angular half-width the pin blocks on the held ring (radians)
}

export interface LevelDef {
  schema: 1;
  id: string;
  title?: string;
  rings: RingDef[];
  pins: PinDef[];
  meta?: { difficulty?: number; solution?: { ring: string; gapAngle: number }[] };
}

export interface State {
  gapAngle: Record<string, number>; // current world gap angle per ring
  present: Set<string>;             // rings still on the board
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
