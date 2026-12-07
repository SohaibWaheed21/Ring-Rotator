// Frames: the decorated screen edges of a theme (docs/ui-plan.md): bushes around the forest, ice
// blocks around the frost. One small SVG tile per edge, drawn here in the toy style (bold
// outlines) and repeated along that edge (ui.css .frame), so nothing is downloaded and it fills any
// screen; the edges sway in the breeze (Breeze.ts). Shapes are given as (along the edge, depth into the screen).

type Point = (along: number, depth: number) => [number, number];
type Shape = (p: Point) => string;
type Side = 'top' | 'bottom' | 'left' | 'right';

const LEN = 160;   // tile length along the edge
const DEPTH = 100; // tile depth into the screen (drawn at the frame thickness, --fs)

const circle = (a: number, d: number, r: number, fill: string, line: string): Shape => (p) => {
  const [x, y] = p(a, d);
  return `<circle cx='${x}' cy='${y}' r='${r}' fill='${fill}' stroke='${line}' stroke-width='3'/>`;
};

const box = (a: number, d: number, len: number, dep: number, fill: string, line: string): Shape => (p) => {
  const [x1, y1] = p(a, d), [x2, y2] = p(a + len, d + dep);
  return `<rect x='${Math.min(x1, x2)}' y='${Math.min(y1, y2)}' width='${Math.abs(x2 - x1)}' height='${Math.abs(y2 - y1)}' rx='8' fill='${fill}' stroke='${line}' stroke-width='3'/>`;
};

const shine = (a: number, d: number, len: number): Shape => (p) => {
  const [x1, y1] = p(a, d), [x2, y2] = p(a + len, d);
  return `<line x1='${x1}' y1='${y1}' x2='${x2}' y2='${y2}' stroke='#fff' stroke-width='3.5' stroke-linecap='round' stroke-opacity='.85'/>`;
};

/** One edge's tile as a CSS url(): every shape is drawn three times (shifted a tile left and right) so tiles join seamlessly. */
function tile(shapes: ((shift: number) => Shape)[], side: Side) {
  const vertical = side === 'left' || side === 'right';
  const D = DEPTH;
  const at: Record<Side, Point> = {
    top: (a, d) => [a, d],
    bottom: (a, d) => [a, D - d],
    left: (a, d) => [d, a],
    right: (a, d) => [D - d, a],
  };
  const body = [-LEN, 0, LEN].flatMap((s) => shapes.map((f) => f(s)(at[side]))).join('');
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${vertical ? D : LEN}' height='${vertical ? LEN : D}'>${body}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** One image (CSS url) per edge. */
export type Frame = Record<Side, string>;

function frame(shapes: ((shift: number) => Shape)[]): Frame {
  return { top: tile(shapes, 'top'), bottom: tile(shapes, 'bottom'), left: tile(shapes, 'left'), right: tile(shapes, 'right') };
}

/** All four edges as one CSS background (layers sized by --fs), for still screens such as the menu. */
export const frameLayers = (f: Frame) => [
  `${f.top} left top / auto var(--fs) repeat-x`,
  `${f.bottom} left bottom / auto var(--fs) repeat-x`,
  `${f.left} left top / var(--fs) auto repeat-y`,
  `${f.right} right top / var(--fs) auto repeat-y`,
].join(', ');

const LEAF_LINE = '#1f3a24';

/** Whispering Woods: a hedge of round bushes in two rows, dotted with berries and little flowers. */
export const BUSHES = frame([
  (s) => box(s - 10, -10, LEN + 20, 42, '#2e7d3a', LEAF_LINE),
  ...([[12, 44, 30], [62, 50, 33], [116, 44, 30]] as const).map(([a, d, r]) => (s: number) => circle(s + a, d, r, '#2f8f43', LEAF_LINE)),
  ...([[36, 30, 28], [90, 32, 30], [142, 30, 27]] as const).map(([a, d, r]) => (s: number) => circle(s + a, d, r, '#4cb35a', LEAF_LINE)),
  ...([[30, 42, 9], [84, 46, 10], [138, 42, 8]] as const).map(([a, d, r]) => (s: number) => (p: Point) => { // soft highlights, no outline
    const [x, y] = p(s + a, d);
    return `<circle cx='${x}' cy='${y}' r='${r}' fill='#7fd27a'/>`;
  }),
  ...([[54, 24], [104, 56], [8, 30]] as const).map(([a, d]) => (s: number) => circle(s + a, d, 5, '#e63950', LEAF_LINE)),
  ...([[124, 28], [70, 70]] as const).map(([a, d]) => (s: number) => circle(s + a, d, 5, '#ffd23f', LEAF_LINE)),
]);

const REEF_LINE = '#021b22';

/** A seaweed frond: a tall rounded blade standing up from the sand. */
const frond = (a: number, h: number, fill: string): Shape => (p) => {
  const [x1, y1] = p(a, 0), [x2, y2] = p(a + 12, h);
  return `<rect x='${Math.min(x1, x2)}' y='${Math.min(y1, y2)}' width='${Math.abs(x2 - x1)}' height='${Math.abs(y2 - y1)}' rx='6' fill='${fill}' stroke='${REEF_LINE}' stroke-width='3'/>`;
};

/** Coral Reef: a seabed of sand with coral clusters, swaying seaweed and a few pearls. */
export const CORAL = frame([
  (s) => box(s - 10, -10, LEN + 20, 40, '#e8c98a', REEF_LINE),
  ...([[6, 74, '#2ea37a'], [70, 86, '#3cc28f'], [128, 64, '#2ea37a']] as const).map(([a, h, fill]) => (s: number) => frond(s + a, h, fill)),
  ...([[36, 38, 15, '#ff6f61'], [50, 54, 12, '#ff6f61'], [30, 62, 9, '#ff9a8b'], [100, 40, 16, '#ff9ec4'], [112, 58, 11, '#ff9ec4']] as const)
    .map(([a, d, r, fill]) => (s: number) => circle(s + a, d, r, fill, REEF_LINE)),
  ...([[86, 26], [148, 30]] as const).map(([a, d]) => (s: number) => circle(s + a, d, 6, '#fff6ee', REEF_LINE)),
  ...([[34, 34, 8], [98, 36, 9]] as const).map(([a, d, len]) => (s: number) => shine(s + a, d, len)),
]);

const ICE_LINE = '#1d2b55';

/** Frosty Peaks: a wall of stacked, rounded ice blocks with white glints. */
export const ICE_BLOCKS = frame([
  (s) => box(s - 10, -10, LEN + 20, 40, '#9fd6f3', ICE_LINE),
  ...([[4, 20, 46, 40, '#d4f1ff'], [54, 12, 40, 54, '#bde6ff'], [98, 22, 58, 38, '#d4f1ff'], [28, 54, 34, 28, '#e9f8ff'], [112, 56, 30, 26, '#bde6ff']] as const)
    .map(([a, d, len, dep, fill]) => (s: number) => box(s + a, d, len, dep, fill, ICE_LINE)),
  ...([[10, 30, 14], [60, 22, 12], [106, 32, 18], [34, 62, 10]] as const).map(([a, d, len]) => (s: number) => shine(s + a, d, len)),
]);
