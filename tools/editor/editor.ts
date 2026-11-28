// Dev-only level editor (gameplan 10.5), loaded by editor.html. Draws a level flat with
// Canvas2D (no Babylon). Move rings, turn gaps, add and move pins over a diagram overlay, then
// lint, solve, play-test with the real engine, and export JSON. The game never imports this.
import { Engine, distToBar } from '../../src/engine/Engine';
import { lintLevel } from '../../src/engine/lint';
import { solve } from '../../src/engine/solver';
import { TAU, wrap } from '../../src/engine/angles';
import { GAP_HALF, PIN_HALF_WIDTH } from '../../src/engine/config';
import type { LevelDef, PinDef, RingDef } from '../../src/engine/types';
import { RotationController } from '../../src/input/RotationController';
import { PALETTE } from '../../src/render/palette';

// Our levels plus the private fixtures (dev server only; both load lazily on selection).
const sources = {
  ...import.meta.glob<LevelDef>('/src/levels/*.json', { import: 'default' }),
  ...import.meta.glob<LevelDef>('/fixtures/reference/*.json', { import: 'default' }),
};

const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const ctx = canvas.getContext('2d')!;
const out = $<HTMLPreElement>('out');
const deg = (a: number) => +((a * 180) / Math.PI).toFixed(1);
const rad = (d: number) => (d * Math.PI) / 180;

type Drag =
  | { kind: 'move'; id: string; dx: number; dy: number }
  | { kind: 'gap'; id: string }
  | { kind: 'pinEnd'; id: string }
  | { kind: 'newPin'; owner: string; x: number; y: number }
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number };

let level: LevelDef = { schema: 1, id: 'new', title: 'Untitled', rings: [], pins: [] };
let sel: { kind: 'ring' | 'pin'; id: string } | null = null;
let drag: Drag | null = null;
let play: Engine | null = null;
let img: HTMLImageElement | null = null;
const view = { x: 0, y: 0, zoom: 1 };

const ring = (id: string) => level.rings.find((r) => r.id === id)!;
const pin = (id: string) => level.pins.find((p) => p.id === id)!;
const freeId = (prefix: string, taken: { id: string }[]) => {
  let n = 1;
  while (taken.some((t) => t.id === prefix + n)) n++;
  return prefix + n;
};

// ---- coordinates: world is x right, y up; screen is CSS pixels, y down ----
const W = () => canvas.clientWidth;
const H = () => canvas.clientHeight;
const toScreen = (x: number, y: number): [number, number] => [W() / 2 + (x - view.x) * view.zoom, H() / 2 - (y - view.y) * view.zoom];
function toWorld(clientX: number, clientY: number): [number, number] {
  const r = canvas.getBoundingClientRect();
  return [view.x + (clientX - r.left - W() / 2) / view.zoom, view.y - (clientY - r.top - H() / 2) / view.zoom];
}

/** Current gap angle (play mode reads the engine). */
const gapOf = (r: RingDef) => (play ? play.state.gapAngle[r.id] : r.gapAngle);

/** Pin stub start/end in world space, following the owner's current angle. */
function pinGeom(p: PinDef) {
  const o = ring(p.owner);
  const a = gapOf(o) + p.attach;
  const at = (d: number): [number, number] => [o.cx + d * Math.cos(a), o.cy + d * Math.sin(a)];
  return { start: at(o.r), end: at(o.r + p.len) };
}

function fit() {
  if (!level.rings.length) return Object.assign(view, { x: 0, y: 0, zoom: 1 });
  const xs = level.rings.flatMap((r) => [r.cx - r.r - r.tube, r.cx + r.r + r.tube]);
  const ys = level.rings.flatMap((r) => [r.cy - r.r - r.tube, r.cy + r.r + r.tube]);
  view.x = (Math.min(...xs) + Math.max(...xs)) / 2;
  view.y = (Math.min(...ys) + Math.max(...ys)) / 2;
  view.zoom = 0.85 * Math.min(W() / (Math.max(...xs) - Math.min(...xs)), H() / (Math.max(...ys) - Math.min(...ys)));
}

// ---- drawing ----
function draw() {
  const dpr = devicePixelRatio;
  if (canvas.width !== W() * dpr || canvas.height !== H() * dpr) [canvas.width, canvas.height] = [W() * dpr, H() * dpr];
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0e1a1f';
  ctx.fillRect(0, 0, W(), H());
  const z = view.zoom;

  if (img) {
    const s = +$('imgScale').value * z;
    const [sx, sy] = toScreen(+$('imgX').value, +$('imgY').value);
    ctx.globalAlpha = +$('imgAlpha').value;
    ctx.drawImage(img, sx - (img.width * s) / 2, sy - (img.height * s) / 2, img.width * s, img.height * s);
    ctx.globalAlpha = 1;
  }

  const shown = level.rings.filter((r) => !play || play.state.present.has(r.id));
  ctx.lineCap = 'round';
  for (const r of shown) {
    const [sx, sy] = toScreen(r.cx, r.cy);
    const g = gapOf(r);
    const h = r.gapHalf ?? 0;
    ctx.beginPath();
    ctx.arc(sx, sy, r.r * z, -(g + h), -(g + TAU - h), true); // canvas angles run clockwise; negate
    ctx.strokeStyle = PALETTE[r.color] ?? '#888';
    ctx.lineWidth = 2 * r.tube * z;
    ctx.stroke();
    if (sel?.kind === 'ring' && sel.id === r.id) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (!play && r.gapHalf !== null) dot(r.cx + r.r * Math.cos(g), r.cy + r.r * Math.sin(g), '#fff');
    }
    ctx.fillStyle = '#fff';
    ctx.font = '14px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(r.id, sx, sy + 5);
  }

  // Bars (and stop rods): thick lines along their track, clamps as dark plates; play mode slides them.
  for (const b of level.bars ?? []) {
    if (play && !play.state.present.has(b.id)) continue;
    const o = play ? play.state.offset[b.id] : 0;
    const pts = b.points.map(([x, y]): [number, number] => [x + o * Math.cos(b.axis), y + o * Math.sin(b.axis)]);
    ctx.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) line(pts[i - 1], pts[i], PALETTE[b.color] ?? '#888', 2 * b.width * z);
    const nx = -Math.sin(b.axis), ny = Math.cos(b.axis), ax = Math.cos(b.axis), ay = Math.sin(b.axis), w = b.width;
    ctx.lineCap = 'butt';
    for (const [x, y] of b.clamps) for (const s of [1, -1]) {
      const cx = x + s * nx * 1.6 * w, cy = y + s * ny * 1.6 * w;
      line([cx - ax * 1.8 * w, cy - ay * 1.8 * w], [cx + ax * 1.8 * w, cy + ay * 1.8 * w], PALETTE.clamp, 0.9 * w * z);
    }
  }

  for (const p of level.pins) {
    if (play && !play.isActive(p)) continue;
    const { start, end } = pinGeom(p);
    const bar = level.bars?.find((b) => b.id === p.held);
    const held = bar ? null : ring(p.held);
    // The crossbar lies across what the pin holds: across a ring's tube, or across a bar.
    const [ux, uy] = held ? [end[0] - held.cx, end[1] - held.cy] : [-Math.sin(bar!.axis), Math.cos(bar!.axis)];
    const ul = Math.hypot(ux, uy) || 1;
    const k = (held ? held.tube : bar!.width) + 4;
    ctx.lineCap = 'butt';
    line(start, end, PALETTE[ring(p.owner).color], ring(p.owner).tube * 0.8 * z);
    line([end[0] - (ux / ul) * k, end[1] - (uy / ul) * k], [end[0] + (ux / ul) * k, end[1] + (uy / ul) * k], '#fff', 3); // crossbar over the held tube
    if (!play) dot(end[0], end[1], sel?.kind === 'pin' && sel.id === p.id ? '#ff0' : '#fff8');
  }

  if (drag?.kind === 'newPin') line(ringCentre(drag.owner), [drag.x, drag.y], '#ff0', 2);
  if (play) {
    ctx.fillStyle = '#8fb';
    ctx.font = '600 14px system-ui';
    ctx.textAlign = 'left';
    ctx.fillText(play.isComplete() ? 'PLAY: cleared!' : 'PLAY: drag rings', 12, 22);
  }
  requestAnimationFrame(draw);
}

const ringCentre = (id: string): [number, number] => [ring(id).cx, ring(id).cy];
function line(a: [number, number], b: [number, number], color: string, width: number) {
  ctx.beginPath();
  ctx.moveTo(...toScreen(...a));
  ctx.lineTo(...toScreen(...b));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}
function dot(x: number, y: number, color: string) {
  ctx.beginPath();
  ctx.arc(...toScreen(x, y), 5, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
}

// ---- hit tests (world units) ----
const near = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by) < 8 / view.zoom;
function ringAt(x: number, y: number) {
  const hits = level.rings.map((r) => ({ r, d: Math.abs(Math.hypot(x - r.cx, y - r.cy) - r.r) })).filter((h) => h.d < h.r.tube + 4 / view.zoom);
  return hits.sort((a, b) => a.d - b.d)[0]?.r;
}

/** Where the ray from the owner's centre through (x, y) meets the held ring's centre-line (near side). */
function snapToHeld(owner: RingDef, held: RingDef, x: number, y: number): [number, number] {
  const a = Math.atan2(y - owner.cy, x - owner.cx);
  const ux = Math.cos(a), uy = Math.sin(a), qx = held.cx - owner.cx, qy = held.cy - owner.cy;
  const b = ux * qx + uy * qy, disc = b * b - (qx * qx + qy * qy - held.r * held.r);
  if (disc < 0) return [x, y];
  const t = b - Math.sqrt(disc);
  return [owner.cx + t * ux, owner.cy + t * uy];
}

function setPinEnd(p: PinDef, x: number, y: number) {
  const o = ring(p.owner);
  p.attach = wrap(Math.atan2(y - o.cy, x - o.cx) - o.gapAngle);
  p.len = Math.hypot(x - o.cx, y - o.cy) - o.r;
}

// ---- editing input (ignored in play mode; RotationController handles play) ----
canvas.addEventListener('pointerdown', (e) => {
  if (play) return;
  const [x, y] = toWorld(e.clientX, e.clientY);
  canvas.setPointerCapture(e.pointerId);
  const pinHit = level.pins.find((p) => near(...pinGeom(p).end, x, y));
  const s = sel?.kind === 'ring' ? ring(sel.id) : null;
  if (pinHit) {
    select('pin', pinHit.id);
    drag = { kind: 'pinEnd', id: pinHit.id };
  } else if (s && s.gapHalf !== null && near(s.cx + s.r * Math.cos(s.gapAngle), s.cy + s.r * Math.sin(s.gapAngle), x, y)) {
    drag = { kind: 'gap', id: s.id };
  } else {
    const r = ringAt(x, y);
    if (r && e.shiftKey) drag = { kind: 'newPin', owner: r.id, x, y };
    else if (r) {
      select('ring', r.id);
      drag = { kind: 'move', id: r.id, dx: x - r.cx, dy: y - r.cy };
    } else {
      select(null);
      drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
    }
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const [x, y] = toWorld(e.clientX, e.clientY);
  if (drag.kind === 'move') Object.assign(ring(drag.id), { cx: x - drag.dx, cy: y - drag.dy });
  if (drag.kind === 'pinEnd') setPinEnd(pin(drag.id), x, y);
  if (drag.kind === 'newPin') Object.assign(drag, { x, y });
  if (drag.kind === 'pan') Object.assign(view, { x: drag.vx - (e.clientX - drag.sx) / view.zoom, y: drag.vy + (e.clientY - drag.sy) / view.zoom });
  if (drag.kind === 'gap') {
    const r = ring(drag.id);
    const g = wrap(Math.atan2(y - r.cy, x - r.cx));
    for (const p of level.pins) if (p.owner === r.id) p.attach = wrap(p.attach - (g - r.gapAngle)); // owned pins stay put
    r.gapAngle = g;
  }
  if (drag.kind !== 'pan' && drag.kind !== 'newPin') showProps();
});

canvas.addEventListener('pointerup', (e) => {
  if (drag?.kind === 'newPin') {
    const [x, y] = toWorld(e.clientX, e.clientY);
    const held = ringAt(x, y);
    if (held && held.id !== drag.owner) {
      const p: PinDef = { id: freeId('p', level.pins), owner: drag.owner, held: held.id, attach: 0, len: 0, halfWidth: PIN_HALF_WIDTH };
      setPinEnd(p, ...snapToHeld(ring(drag.owner), held, x, y));
      level.pins.push(p);
      select('pin', p.id);
    }
  }
  drag = null;
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  view.zoom *= Math.exp(-e.deltaY * 0.001);
}, { passive: false });

addEventListener('keydown', (e) => {
  if (e.key !== 'Delete' || !sel || play || (e.target as HTMLElement).tagName === 'INPUT') return;
  if (sel.kind === 'ring') {
    const id = sel.id;
    level.rings = level.rings.filter((r) => r.id !== id);
    level.pins = level.pins.filter((p) => p.owner !== id && p.held !== id);
  } else {
    const id = sel.id;
    level.pins = level.pins.filter((p) => p.id !== id);
  }
  select(null);
});

// Play mode: the same RotationController the game uses, driving a real Engine.
new RotationController(canvas, { toWorld, unitsPerPx: () => 1 / view.zoom },
  () => (play ? [...play.state.present].filter((id) => play!.rings.has(id)).map(ring) : []), {
    grab: (id) => play?.rings.has(id) && select('ring', id),
    rotate: (id, d) => play?.rotateBy(id, d),
    slide: (id, d) => play?.slideBy(id, d),
    release: () => {},
  },
  () => (play ? play.presentBars().map((id) => {
    const b = play!.bars.get(id)!;
    return { id, axis: b.axis, width: b.width, distance: (x: number, y: number) => distToBar(b, play!.state.offset[id], x, y) };
  }) : []));

// ---- side panel ----
function select(kind: 'ring' | 'pin' | null, id = '') {
  sel = kind ? { kind, id } : null;
  showProps();
}

function showProps() {
  const box = $<HTMLFieldSetElement>('props');
  if (document.activeElement && box.contains(document.activeElement)) return; // don't fight typing
  const field = (label: string, key: string, value: string | number, type = 'number') =>
    `<label>${label}</label><input data-k="${key}" type="${type}" value="${value}" step="any" />`;
  const pick = (label: string, key: string, value: string, options: string[]) =>
    `<label>${label}</label><select data-k="${key}">${options.map((o) => `<option${o === value ? ' selected' : ''}>${o}</option>`).join('')}</select>`;
  if (sel?.kind === 'ring') {
    const r = ring(sel.id);
    box.innerHTML = '<legend>Ring</legend>' + field('id', 'id', r.id, 'text') + field('cx', 'cx', +r.cx.toFixed(1)) +
      field('cy', 'cy', +r.cy.toFixed(1)) + field('r', 'r', r.r) + field('tube', 'tube', r.tube) +
      field('gap half (deg, 0 = closed)', 'gapHalf', r.gapHalf === null ? 0 : deg(r.gapHalf)) +
      field('gap angle (deg)', 'gapAngle', deg(r.gapAngle)) + pick('colour', 'color', r.color, Object.keys(PALETTE));
  } else if (sel?.kind === 'pin') {
    const p = pin(sel.id);
    const ids = level.rings.map((r) => r.id);
    box.innerHTML = '<legend>Pin</legend>' + field('id', 'id', p.id, 'text') + pick('owner', 'owner', p.owner, ids) +
      pick('held', 'held', p.held, ids) + field('attach (deg)', 'attach', deg(p.attach)) + field('len', 'len', +p.len.toFixed(1)) +
      field('half width (deg)', 'halfWidth', deg(p.halfWidth));
  } else box.innerHTML = '<legend>Selection</legend><span class="full help">Nothing selected</span>';
}

$('props').addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  const k = el.dataset.k!;
  const num = +el.value;
  if (sel?.kind === 'ring') {
    const r = ring(sel.id);
    if (k === 'id') {
      for (const p of level.pins) [p.owner, p.held] = [p.owner === r.id ? el.value : p.owner, p.held === r.id ? el.value : p.held];
      sel.id = r.id = el.value;
    } else if (k === 'gapHalf') r.gapHalf = num > 0 ? rad(num) : null;
    else if (k === 'gapAngle') r.gapAngle = wrap(rad(num));
    else if (k === 'color') r.color = el.value;
    else Object.assign(r, { [k]: num });
  } else if (sel?.kind === 'pin') {
    const p = pin(sel.id);
    if (k === 'id') sel.id = p.id = el.value;
    else if (k === 'owner' || k === 'held') p[k] = el.value;
    else if (k === 'attach' || k === 'halfWidth') p[k] = rad(num);
    else p.len = num;
  }
});

function setLevel(l: LevelDef) {
  level = l;
  play = null;
  $('play').classList.remove('on');
  select(null);
  fit();
}

/** Level as tidy JSON (numbers rounded; extra fields such as a fixture's walkthrough are kept). */
const exportJson = () => JSON.stringify(level, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v), 2);

$<HTMLSelectElement>('levels').innerHTML = '<option value="">Load...</option>' +
  Object.keys(sources).map((k) => `<option value="${k}">${k.replace(/^\//, '')}</option>`).join('');
$('levels').onchange = async (e) => {
  const key = (e.target as HTMLSelectElement).value;
  if (key) setLevel(structuredClone(await sources[key]()));
};
$('new').onclick = () => setLevel({ schema: 1, id: 'new', title: 'Untitled', rings: [], pins: [] });
$('addRing').onclick = () => {
  const r: RingDef = { id: freeId('', level.rings), cx: view.x, cy: view.y, r: 100, tube: 14, gapHalf: GAP_HALF, gapAngle: Math.PI / 2, color: 'c1' };
  level.rings.push(r);
  select('ring', r.id);
};
$('play').onclick = () => {
  const errors = lintLevel(level).errors.filter((m) => !m.includes('solver'));
  if (!play && errors.length) return void (out.textContent = 'Fix lint errors before playing:\n' + errors.join('\n'));
  play = play ? null : new Engine(level);
  $('play').classList.toggle('on', !!play);
};
$('lint').onclick = () => {
  const { errors, warnings } = lintLevel(level);
  out.textContent = [...errors.map((m) => 'ERROR ' + m), ...warnings.map((m) => 'warn  ' + m)].join('\n') || 'Lint: all clear';
};
$('solve').onclick = () => {
  const { solution, explored } = solve(level, 200_000, { slack: 0 }); // fast search; the moves also work with pin sliding
  out.textContent = solution
    ? `Solved in ${solution.length} moves (${explored} states):\n` + solution.map((m, i) => `${i + 1}. ` + ('bar' in m ? `slide bar ${m.bar} to ${m.offset.toFixed(0)}` : `ring ${m.ring} gap to ${deg(m.gapAngle)} deg`)).join('\n')
    : `No solution found (${explored} states)`;
};
$('export').onclick = () => ($<HTMLTextAreaElement>('json').value = exportJson());
$('download').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([exportJson()], { type: 'application/json' }));
  a.download = `${level.id}.json`;
  a.click();
};
$('import').onclick = () => {
  try {
    setLevel(JSON.parse($<HTMLTextAreaElement>('json').value));
  } catch (err) {
    out.textContent = 'Import failed: ' + (err as Error).message;
  }
};
$('img').onchange = (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const im = new Image();
  im.onload = () => (img = im);
  im.src = URL.createObjectURL(file);
};

draw();
