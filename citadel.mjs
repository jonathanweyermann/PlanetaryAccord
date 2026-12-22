import { pointSegmentDistance } from './navigation.mjs';

export const CITADEL_WIDTH = 56;
export const CITADEL_DEPTH = 48;
export const CITADEL_FLOOR = 1.4;
export const CITADEL_WALK = 3.84;
export const CITADEL_PARAPET = 4.5;
export const CITADEL_WALL_RADIUS = 0.94;
export const CITADEL_TOWER_PAD = 1.67;
export const CITADEL_RAMP_END = 30;
export const CITADEL_SHIELD_OFFSET = 1.36;
export const CITADEL_SHIELD_WALL_TOP = 5.15;
export const CITADEL_SHIELD_BASE = -1.8;
export const CITADEL_SHIELD_FLASH = 0.72;
const GATE_HALF = 2.75;
const WALL_X = 26.35;
const WALL_Z = 22.23;
const CORNER = 4.6;
const FOUNDATION_CORNER = 5.4;
export const CITADEL_GRADING_MARGIN = 4;

export function citadelOutline(x, z, cut) {
  return [[-x+cut,z],[x-cut,z],[x,z-cut],[x,-z+cut],
    [x-cut,-z],[-x+cut,-z],[-x,-z+cut],[-x,z-cut]].map(([x, z]) => ({ x, z }));
}

export function citadelWalkOutline(offset = 0) {
  return citadelOutline(WALL_X + offset, WALL_Z + offset, CORNER + (2 - Math.SQRT2) * offset);
}

export function citadelEdges(points) {
  return points.map((a, index) => ({ a, b: points[(index + 1) % points.length], index }));
}

export function citadelLayout(center) {
  const at = (point) => ({ x: point.x + center.x, z: point.z + center.z });
  const walk = citadelWalkOutline().map(at);
  const border = citadelEdges(walk);
  const shieldEdges = citadelEdges(citadelWalkOutline(CITADEL_SHIELD_OFFSET).map(at));
  const [front, ...sides] = border;
  const gate = { a: at({ x: -GATE_HALF, z: WALL_Z }), b: at({ x: GATE_HALF, z: WALL_Z }) };
  const rampEnd = at({ x: 0, z: CITADEL_RAMP_END });
  const ramp = { a: at({ x: 0, z: WALL_Z }), b: rampEnd, radius: GATE_HALF, kind: 'citadelRamp' };
  const split = [{ a: front.a, b: gate.a }, { a: gate.b, b: front.b }];
  const walls = [...split, ...sides].map((edge) => ({ ...edge, radius: CITADEL_WALL_RADIUS, kind: 'citadelWall' }));
  const stairs = [-1, 1].map((side) => ({
    foot: at({ x: side * (WALL_X - 5.25), z: side * 10.5 }),
    top: at({ x: side * WALL_X, z: side * 10.5 }),
    edge: side > 0 ? 2 : 6,
  }));
  const stairShapes = stairs.map(({ foot, top }) => ({
    a: { x: foot.x + Math.sign(top.x - foot.x) * 1.15, z: foot.z }, b: top, radius: 0.68, kind: 'citadelStair',
  }));
  return { center: { x: center.x, z: center.z }, walk, border, shieldEdges, gate, ramp, walls, stairs, stairShapes,
    occupied: [...walls, ...stairShapes, ramp] };
}

export function citadelsOverlap(first, second) {
  const dx = Math.abs(first.x - second.x);
  const dz = Math.abs(first.z - second.z);
  if (dx < CITADEL_WIDTH && dz < CITADEL_DEPTH && dx + dz < CITADEL_WIDTH + CITADEL_DEPTH - 2 * FOUNDATION_CORNER) return true;
  if (dx >= CITADEL_WIDTH / 2 + GATE_HALF) return false;
  // Each approach must stay out of its neighbour's foundation as well.
  return dz < CITADEL_RAMP_END + CITADEL_DEPTH / 2;
}

export function citadelGroundDepth(x, z, { center }) {
  const dx = Math.abs(x - center.x);
  const dz = z - center.z;
  const halfWidth = CITADEL_WIDTH / 2;
  const halfDepth = CITADEL_DEPTH / 2;
  const foundation = Math.min(halfWidth - dx, halfDepth - Math.abs(dz),
    (halfWidth + halfDepth - FOUNDATION_CORNER - dx - Math.abs(dz)) / Math.SQRT2);
  const approach = Math.min(GATE_HALF - dx, dz - WALL_Z, CITADEL_RAMP_END - dz);
  return Math.max(foundation, approach);
}

export function gradedCitadelHeight(naturalHeight, x, z, earthworks) {
  let nearest;
  let depth = -CITADEL_GRADING_MARGIN;
  for (let i = earthworks.length - 1; i >= 0; i--) {
    const work = earthworks[i];
    const overlap = citadelGroundDepth(x, z, work.citadel);
    if (overlap <= depth) continue;
    nearest = work;
    depth = overlap;
    if (depth >= 0) break;
  }
  if (!nearest) return naturalHeight;
  const { baseHeight, rampHeight, citadel: { ramp: { a, b } } } = nearest;
  const rampProgress = Math.min(1, Math.max(0, (z - a.z) / (b.z - a.z)));
  const flat = baseHeight - 0.06;
  const target = Math.abs(x - a.x) <= GATE_HALF + CITADEL_GRADING_MARGIN ? flat + (rampHeight - flat) * rampProgress : flat;
  const blend = Math.min(1, 1 + depth / CITADEL_GRADING_MARGIN);
  return naturalHeight + (target - naturalHeight) * blend * blend * (3 - 2 * blend);
}

export function citadelRidgeCuts(ridge, { center, ramp }) {
  const move = ({ x, z }) => ({ x: x + center.x, z: z + center.z });
  const pad = ridge.radius + CITADEL_GRADING_MARGIN;
  const foundations = citadelOutline(CITADEL_WIDTH / 2, CITADEL_DEPTH / 2, FOUNDATION_CORNER).map(move);
  const entrance = [{ x: center.x - GATE_HALF, z: ramp.b.z }, { x: center.x + GATE_HALF, z: ramp.b.z },
    { x: center.x + GATE_HALF, z: ramp.a.z }, { x: center.x - GATE_HALF, z: ramp.a.z }];
  const cuts = [];
  for (const polygon of [foundations, entrance]) {
    let first = 0;
    let last = 1;
    for (const { a, b } of citadelEdges(polygon)) {
      const dx = b.x - a.x, dz = b.z - a.z;
      const side = (point) => dx * (point.z - a.z) - dz * (point.x - a.x) - pad * Math.hypot(dx, dz);
      const start = side(ridge.a), end = side(ridge.b);
      if (start > 0 && end > 0) { first = 1; last = 0; break; }
      if (start > 0) first = Math.max(first, start / (start - end));
      if (end > 0) last = Math.min(last, start / (start - end));
    }
    if (first < last) cuts.push([first, last]);
  }
  return cuts.sort(([a], [b]) => a - b);
}

export function inCitadelCourt({ x, z }, { center }, padding = 0) {
  const dx = Math.abs(x - center.x);
  const dz = Math.abs(z - center.z);
  return dx <= WALL_X - padding && dz <= WALL_Z - padding && dx + dz <= WALL_X + WALL_Z - CORNER - padding * Math.SQRT2;
}

export function citadelShieldEntry(from, to, layout) {
  const padding = -CITADEL_SHIELD_OFFSET;
  if (!inCitadelCourt(to, layout, padding) || inCitadelCourt(from, layout, padding)) return null;
  let fraction = 0;
  // The footprint is convex. Entry occurs at the last crossed outer half-plane.
  for (const { a, b } of layout.shieldEdges) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const side = (point) => dx * (point.z - a.z) - dz * (point.x - a.x);
    const outside = side(from);
    if (outside > 0) fraction = Math.max(fraction, outside / (outside - side(to)));
  }
  return { x: from.x + (to.x - from.x) * fraction, z: from.z + (to.z - from.z) * fraction, fraction };
}

export function citadelFoundationHeight(world, { center }) {
  const samples = [];
  for (const x of [-24, -12, 0, 12, 24]) {
    for (const z of [-20, -10, 0, 10, 20]) {
      samples.push(world.elevation(center.x + x, center.z + z));
    }
  }
  return samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)];
}

export function citadelAt(world, point) {
  for (const citadel of world.citadels) if (inCitadelCourt(point, citadel.citadel)) return citadel;
  return null;
}

export function citadelRampSurface(building, point) {
  const dz = point.z - building.z;
  if (Math.abs(point.x - building.x) > GATE_HALF - 0.2 || dz < WALL_Z || dz > CITADEL_RAMP_END) return null;
  const ratio = (dz - WALL_Z) / (CITADEL_RAMP_END - WALL_Z);
  return (building.baseHeight + CITADEL_FLOOR) * (1 - ratio) + building.rampHeight * ratio;
}

export function citadelSurface(world, point) {
  const deck = point.citadelDeck ?? point.wallPosition?.building;
  if (deck && world.citadels.has(deck)) {
    const stair = point.wallPosition?.stairProgress;
    return deck.baseHeight + (stair === undefined ? CITADEL_WALK : CITADEL_FLOOR + stair * (CITADEL_WALK - CITADEL_FLOOR));
  }
  const building = citadelAt(world, point);
  if (building) return building.baseHeight + CITADEL_FLOOR;
  for (const citadel of world.citadels) {
    const height = citadelRampSurface(citadel, point);
    if (height !== null) return height;
  }
  return world.elevation(point.x, point.z);
}

export function closestOnSegment(point, { a, b }) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSquared = dx * dx + dz * dz;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSquared)) : 0;
  return { x: a.x + dx * t, z: a.z + dz * t };
}

export function nearestCitadelEdge(point, edges) {
  let gap = Infinity;
  let nearest;
  for (const edge of edges) {
    const distance = pointSegmentDistance(point, edge.a, edge.b);
    if (distance < gap) { gap = distance; nearest = edge; }
  }
  return { edge: nearest, point: closestOnSegment(point, nearest), gap };
}

export function citadelDeckRoute(layout, start, startEdge, end, endEdge) {
  const forward = [];
  const backward = [];
  const { walk } = layout;
  for (let i = startEdge; i !== endEdge; i = (i + 1) % walk.length) forward.push(walk[(i + 1) % walk.length]);
  for (let i = startEdge; i !== endEdge; i = (i - 1 + walk.length) % walk.length) backward.push(walk[i]);
  forward.push(end);
  backward.push(end);
  const length = (path) => path.reduce((sum, point, i) => {
    const from = path[i - 1] ?? start;
    return sum + Math.hypot(from.x - point.x, from.z - point.z);
  }, 0);
  return length(forward) <= length(backward) ? forward : backward;
}
