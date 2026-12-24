const BUCKET_SIZE = 8;
const TILE_SIZE = 1.5;
const MAX_EXPANSIONS = 48000;
// Enough to walk to the nearest shore when water separates the two points entirely.
const MAX_STRANDED_EXPANSIONS = 1500;
const MAX_TRAFFIC_EXPANSIONS = 128;
// After this many steps a search checks whether its goal is sealed inside a small clearing.
const POCKET_CHECK_AT = 1000;
const POCKET_TILES = 500;
const COAST_TILE_SIZE = 6;
const COAST_GUIDES = 12;
const EPSILON = 1e-7;

const distanceSquared = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
const distance = (a, b) => Math.sqrt(distanceSquared(a, b));

function pointSegmentDistanceSquared(point, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSquared = dx * dx + dz * dz;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSquared)) : 0;
  return (point.x - a.x - dx * t) ** 2 + (point.z - a.z - dz * t) ** 2;
}

export function pointSegmentDistance(point, a, b) {
  return Math.sqrt(pointSegmentDistanceSquared(point, a, b));
}

function cross(a, b, c) {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

export function segmentGap(a, b, c, d) {
  return Math.sqrt(segmentGapSquared(a, b, c, d));
}

function segmentGapSquared(a, b, c, d) {
  if (c === d) return pointSegmentDistanceSquared(c, a, b);
  if (a === b) return pointSegmentDistanceSquared(a, c, d);
  if (Math.max(a.x, b.x) >= Math.min(c.x, d.x) && Math.max(c.x, d.x) >= Math.min(a.x, b.x)
    && Math.max(a.z, b.z) >= Math.min(c.z, d.z) && Math.max(c.z, d.z) >= Math.min(a.z, b.z)
    && cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0) return 0;
  return Math.min(pointSegmentDistanceSquared(a, c, d), pointSegmentDistanceSquared(b, c, d),
    pointSegmentDistanceSquared(c, a, b), pointSegmentDistanceSquared(d, a, b));
}

export class MinHeap {
  items = [];

  push(item) {
    let index = this.items.length;
    while (index) {
      const parent = (index - 1) >> 1;
      if (this.items[parent].priority <= item.priority) break;
      this.items[index] = this.items[parent];
      index = parent;
    }
    this.items[index] = item;
  }

  pop() {
    const first = this.items[0];
    const tail = this.items.pop();
    if (!this.items.length) return first;
    let index = 0;
    while (2 * index + 1 < this.items.length) {
      let child = 2 * index + 1;
      if (child + 1 < this.items.length && this.items[child + 1].priority < this.items[child].priority) child++;
      if (this.items[child].priority >= tail.priority) break;
      this.items[index] = this.items[child];
      index = child;
    }
    this.items[index] = tail;
    return first;
  }
}

const bucketKey = (x, z) => (z + 4096) * 8192 + x + 4096;

export class Navigation {
  constructor(bounds, ridges, isWater) {
    this.bounds = bounds;
    this.columns = Math.ceil((bounds.maxX - bounds.minX) / TILE_SIZE);
    this.rows = Math.ceil((bounds.maxZ - bounds.minZ) / TILE_SIZE);
    this.buckets = new Map();
    this.structureKeys = new Map();
    this.wallOpenings = new Map();
    this.revision = 0;
    // Counts only changes that can open a way through, so a failed search is not repeated when something is built.
    this.openings = 0;
    this.ridges = new Set(ridges);
    for (const ridge of this.ridges) this.insert(ridge);
    if (isWater) {
      const columns = Math.ceil((bounds.maxX - bounds.minX) / COAST_TILE_SIZE);
      const rows = Math.ceil((bounds.maxZ - bounds.minZ) / COAST_TILE_SIZE);
      const tiles = new Uint8Array(columns * rows);
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const x = bounds.minX + (column + 0.5) * COAST_TILE_SIZE;
          const z = bounds.minZ + (row + 0.5) * COAST_TILE_SIZE;
          tiles[row * columns + column] = Number(isWater(x, z));
        }
      }
      this.coast = { columns, rows, tiles, isWater, guides: new Map() };
    }
  }

  coastGuide(start, target, water) {
    if (!this.coast || water === undefined) return null;
    const { columns, rows, tiles, guides, isWater } = this.coast;
    const steps = Math.ceil(distance(start, target) / (COAST_TILE_SIZE / 2));
    let crossesShore = false;
    for (let index = 1; index < steps; index++) {
      const t = index / steps;
      if (isWater(start.x + (target.x - start.x) * t, start.z + (target.z - start.z) * t) !== water) {
        crossesShore = true;
        break;
      }
    }
    if (!crossesShore) return null;
    const tileAt = ({ x, z }) => {
      const column = Math.max(0, Math.min(columns - 1, Math.floor((x - this.bounds.minX) / COAST_TILE_SIZE)));
      const row = Math.max(0, Math.min(rows - 1, Math.floor((z - this.bounds.minZ) / COAST_TILE_SIZE)));
      return row * columns + column;
    };
    const goal = tileAt(target);
    const domain = Number(water);
    if (tiles[goal] !== domain) return null;
    let costs = guides.get(goal);
    if (!costs) {
      // Walking distance to the goal in tiles, plus one so that zero means unreachable.
      costs = new Float32Array(tiles.length);
      const queue = new MinHeap();
      queue.push({ id: goal, priority: 1 });
      costs[goal] = 1;
      while (queue.items.length) {
        const { id, priority } = queue.pop();
        if (priority > costs[id] + EPSILON) continue;
        const column = id % columns;
        const row = Math.floor(id / columns);
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (column + dx < 0 || column + dx >= columns || row + dz < 0 || row + dz >= rows) continue;
            const next = id + dx + dz * columns;
            const cost = Math.fround(costs[id] + (dx && dz ? Math.SQRT2 : 1));
            if (tiles[next] !== domain || (costs[next] && costs[next] <= cost)) continue;
            if (dx && dz && (tiles[id + dx] !== domain || tiles[id + dz * columns] !== domain)) continue;
            costs[next] = cost;
            queue.push({ id: next, priority: cost });
          }
        }
      }
      if (guides.size >= COAST_GUIDES) guides.delete(guides.keys().next().value);
      guides.set(goal, costs);
    }
    const guide = (point) => Math.max(0, costs[tileAt(point)] - 2) * COAST_TILE_SIZE;
    const origin = tileAt(start);
    guide.separated = tiles[origin] === domain && !costs[origin];
    return guide;
  }

  inBounds({ x, z }) {
    const { minX, maxX, minZ, maxZ } = this.bounds;
    return x >= minX && x <= maxX && z >= minZ && z <= maxZ;
  }

  *bucketKeys(a, b, padding) {
    const x0 = Math.floor((Math.min(a.x, b.x) - padding) / BUCKET_SIZE);
    const x1 = Math.floor((Math.max(a.x, b.x) + padding) / BUCKET_SIZE);
    const z0 = Math.floor((Math.min(a.z, b.z) - padding) / BUCKET_SIZE);
    const z1 = Math.floor((Math.max(a.z, b.z) + padding) / BUCKET_SIZE);
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) yield bucketKey(x, z);
    }
  }

  insert(shape) {
    for (const key of this.bucketKeys(shape.a, shape.b, shape.radius)) {
      if (!this.buckets.has(key)) this.buckets.set(key, new Set());
      this.buckets.get(key).add(shape);
    }
  }

  remove(shape) {
    for (const key of this.bucketKeys(shape.a, shape.b, shape.radius)) {
      const bucket = this.buckets.get(key);
      if (!bucket) continue;
      bucket.delete(shape);
      if (!bucket.size) this.buckets.delete(key);
    }
  }

  cutRidges(cut) {
    for (const ridge of [...this.ridges]) {
      const intervals = cut(ridge);
      if (!intervals.length) continue;
      this.ridges.delete(ridge);
      this.remove(ridge);
      const point = (t) => ({ x: ridge.a.x + (ridge.b.x - ridge.a.x) * t, z: ridge.a.z + (ridge.b.z - ridge.a.z) * t });
      let from = 0;
      for (const [start, end] of [...intervals, [1, 1]]) {
        if (start - from > EPSILON) {
          const piece = { ...ridge, a: point(from), b: point(start) };
          this.ridges.add(piece);
          this.insert(piece);
        }
        from = Math.max(from, end);
      }
      this.revision++;
      this.openings++;
    }
  }

  addStructure(entity, shape) {
    const shapes = Array.isArray(shape) ? shape : [shape];
    this.structureKeys.set(entity, shapes);
    for (const element of shapes) this.insert(element);
    this.revision++;
  }

  removeStructure(entity) {
    const shapes = this.structureKeys.get(entity);
    if (!shapes) return;
    for (const shape of shapes) {
      this.remove(shape);
      if (shape.kind === 'wall') this.wallOpenings.set(`${entity.x},${entity.z}`, shape);
    }
    this.structureKeys.delete(entity);
    this.revision++;
    this.openings++;
  }

  intersects(a, b, padding = 0, filter = () => true) {
    const left = Math.min(a.x, b.x);
    const right = Math.max(a.x, b.x);
    const top = Math.min(a.z, b.z);
    const bottom = Math.max(a.z, b.z);
    // The busiest loop in the simulation, so it walks the buckets directly instead of through the generator.
    const x0 = Math.floor((left - padding) / BUCKET_SIZE);
    const x1 = Math.floor((right + padding) / BUCKET_SIZE);
    const z0 = Math.floor((top - padding) / BUCKET_SIZE);
    const z1 = Math.floor((bottom + padding) / BUCKET_SIZE);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const bucket = this.buckets.get(bucketKey(x, z));
      if (!bucket) continue;
      for (const shape of bucket) {
        const reach = shape.radius + padding - EPSILON;
        if (reach <= 0 || (shape.a.x < left - reach && shape.b.x < left - reach)
          || (shape.a.x > right + reach && shape.b.x > right + reach)
          || (shape.a.z < top - reach && shape.b.z < top - reach)
          || (shape.a.z > bottom + reach && shape.b.z > bottom + reach)) continue;
        if (filter(shape) && segmentGapSquared(a, b, shape.a, shape.b) < reach ** 2) return true;
      }
    }
    return false;
  }

  clearLine(a, b, padding, allowed) {
    if (!this.inBounds(b) || this.intersects(a, b, padding)) return false;
    if (!allowed) return true;
    const steps = Math.max(1, Math.ceil(distance(a, b) / 0.55));
    for (let index = 1; index <= steps; index++) {
      const t = index / steps;
      if (!allowed({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })) return false;
    }
    return true;
  }

  clearShot(from, target, aim = target, raised = null) {
    return !this.intersects(from, aim, 0, (shape) => shape.entity !== target && (shape.kind === 'wall' || shape.kind === 'ridge'
      || (shape.kind === 'citadelWall' && shape.entity !== raised)));
  }

  // Whether everything near the target is walled in, by looking outward from it instead of toward it.
  sealed(target, padding, range, allowed) {
    const { minX, minZ } = this.bounds;
    const pointAt = (id) => ({ x: minX + (id % this.columns + 0.5) * TILE_SIZE, z: minZ + (Math.floor(id / this.columns) + 0.5) * TILE_SIZE });
    const reach = Math.ceil(range / TILE_SIZE) + 1;
    const column = Math.floor((target.x - minX) / TILE_SIZE);
    const row = Math.floor((target.z - minZ) / TILE_SIZE);
    const found = new Set();
    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        if (column + dx < 0 || column + dx >= this.columns || row + dz < 0 || row + dz >= this.rows) continue;
        const id = (row + dz) * this.columns + column + dx;
        const point = pointAt(id);
        // Beyond the target's own reach, only tiles that lead straight to it count.
        if (distance(point, target) > range && !this.clearLine(target, point, padding, allowed)) continue;
        if (this.clearLine(point, point, padding, allowed)) found.add(id);
      }
    }
    for (const id of found) {
      if (found.size > POCKET_TILES) return false;
      const from = pointAt(id);
      const at = id % this.columns;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const next = id + dx + dz * this.columns;
          if (at + dx < 0 || at + dx >= this.columns || next < 0 || next >= this.columns * this.rows || found.has(next)) continue;
          if (this.clearLine(from, pointAt(next), padding, allowed)) found.add(next);
        }
      }
    }
    return true;
  }

  route(start, target, padding, range, allowed, canReach, clearTraffic, water) {
    const traversable = (a, b) => (!clearTraffic || clearTraffic(a, b)) && this.clearLine(a, b, padding, allowed);
    const { minX, minZ } = this.bounds;
    const pointAt = (column, row) => ({ x: minX + (column + 0.5) * TILE_SIZE, z: minZ + (row + 0.5) * TILE_SIZE });
    const direct = (from, gap) => {
      if (!gap || (gap <= range && (!canReach || canReach(from)))) return from;
      const stop = Math.min(gap, range * 0.96);
      const point = { x: target.x + (from.x - target.x) * stop / gap, z: target.z + (from.z - target.z) * stop / gap };
      return (!canReach || canReach(point)) && traversable(from, point) ? point : null;
    };
    const exact = direct(start, distance(start, target));
    if (exact) return { points: [exact], reaches: true };
    const coastDistance = clearTraffic ? null : this.coastGuide(start, target, water);

    const open = new MinHeap();
    const visited = new Map();
    const gridSize = this.columns * this.rows;
    const access = [];
    const accessByTile = new Map();
    for (const { a, b, radius } of this.wallOpenings.values()) {
      const span = distance(a, b);
      const offset = (padding + radius + 0.35) / span;
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      for (const side of [-1, 0, 1]) {
        const point = { x: mid.x + (b.z - a.z) * offset * side, z: mid.z - (b.x - a.x) * offset * side };
        const id = gridSize + access.length;
        access.push({ id, point });
        const column = Math.floor((point.x - minX) / TILE_SIZE);
        const row = Math.floor((point.z - minZ) / TILE_SIZE);
        for (let dz = -2; dz <= 2; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (column + dx < 0 || row + dz < 0 || column + dx >= this.columns || row + dz >= this.rows) continue;
            const tile = (row + dz) * this.columns + column + dx;
            if (!accessByTile.has(tile)) accessByTile.set(tile, []);
            accessByTile.get(tile).push({ id, point });
          }
        }
      }
    }
    const startColumn = Math.floor((start.x - minX) / TILE_SIZE);
    const startRow = Math.floor((start.z - minZ) / TILE_SIZE);
    function add(id, point, cost, gap, parent) {
      const estimate = Math.max(gap, coastDistance?.(point) ?? 0);
      const node = { id, point, cost, gap, parent, priority: cost + Math.max(0, estimate - range) * 1.3 };
      visited.set(id, node);
      open.push(node);
    }
    function connect(parent, id, point) {
      const from = parent?.point ?? start;
      const cost = (parent?.cost ?? 0) + distance(from, point);
      if (cost < (visited.get(id)?.cost ?? Infinity) && traversable(from, point)) {
        add(id, point, cost, distance(point, target), parent);
      }
    }
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const col = startColumn + dx;
        const row = startRow + dz;
        if (col < 0 || row < 0 || col >= this.columns || row >= this.rows) continue;
        const candidate = pointAt(col, row);
        connect(null, row * this.columns + col, candidate);
      }
    }
    for (const { id, point } of accessByTile.get(startRow * this.columns + startColumn) ?? []) connect(null, id, point);
    let best;
    let end;
    let steps = 0;
    // Traffic is a local, moving obstacle. Keep the full search for permanent terrain.
    const limit = clearTraffic ? MAX_TRAFFIC_EXPANSIONS : coastDistance?.separated ? MAX_STRANDED_EXPANSIONS : MAX_EXPANSIONS;
    while (open.items.length && steps++ < limit) {
      if (steps === POCKET_CHECK_AT && !clearTraffic && !this.wallOpenings.size && this.sealed(target, padding, range, allowed)) break;
      const node = open.pop();
      if (visited.get(node.id) !== node) continue;
      if (!best || node.gap < best.gap) best = node;
      if (node.gap < range + TILE_SIZE * 4) {
        end = direct(node.point, node.gap);
        if (end) { best = node; break; }
      }
      const gridNode = node.id < gridSize;
      const column = gridNode ? node.id % this.columns : Math.floor((node.point.x - minX) / TILE_SIZE);
      const row = gridNode ? Math.floor(node.id / this.columns) : Math.floor((node.point.z - minZ) / TILE_SIZE);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const col = column + dx;
          const nextRow = row + dz;
          if ((gridNode && !(dx || dz)) || col < 0 || nextRow < 0 || col >= this.columns || nextRow >= this.rows) continue;
          const id = nextRow * this.columns + col;
          connect(node, id, pointAt(col, nextRow));
        }
      }
      for (const { id, point } of accessByTile.get(row * this.columns + column) ?? []) connect(node, id, point);
    }
    if (!best || !end && best.gap >= distance(start, target) - 0.1) return { points: [], reaches: false };
    const path = end ? [end] : [];
    for (let node = best; node; node = node.parent) path.push(node.point);
    path.reverse();
    const points = [];
    let from = start;
    for (let index = 0; index < path.length;) {
      let farther = Math.min(path.length - 1, index + 18);
      while (farther > index && !traversable(from, path[farther])) farther--;
      from = path[farther];
      points.push(from);
      index = farther + 1;
    }
    return { points, reaches: Boolean(end) };
  }
}
