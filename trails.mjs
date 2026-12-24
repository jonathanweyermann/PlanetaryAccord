import { MAP_MIN, MAP_SIZE, randomFrom } from './planet.mjs';
import { MinHeap, pointSegmentDistance } from './navigation.mjs';

const CELL = 3;
const COLUMNS = Math.floor(MAP_SIZE / CELL);
const TRAIL_WIDTH = 2.5;
const PASS_WIDTH = 5.5;

// Forest is a solid wall to vehicles, so every landing zone gets winding trails to the deposits and relay of its sector,
// and the land routes between colonies stay open. Returns a test for ground where no tree may grow.
export function forestTrails(world) {
  const random = randomFrom(world.seed + 5381);
  const cleared = new Uint8Array(MAP_SIZE * MAP_SIZE);
  const clear = (x, z, radius) => {
    const left = Math.max(0, Math.floor(x - radius - MAP_MIN)), right = Math.min(MAP_SIZE - 1, Math.ceil(x + radius - MAP_MIN));
    const top = Math.max(0, Math.floor(z - radius - MAP_MIN)), bottom = Math.min(MAP_SIZE - 1, Math.ceil(z + radius - MAP_MIN));
    for (let row = top; row <= bottom; row++) {
      for (let column = left; column <= right; column++) {
        if ((column + 0.5 + MAP_MIN - x) ** 2 + (row + 0.5 + MAP_MIN - z) ** 2 < radius * radius) cleared[row * MAP_SIZE + column] = 1;
      }
    }
  };
  for (const { x, z } of world.passes) clear(x, z, PASS_WIDTH);

  const centre = (id) => ({ x: MAP_MIN + (id % COLUMNS + 0.5) * CELL, z: MAP_MIN + (Math.floor(id / COLUMNS) + 0.5) * CELL });
  const cellAt = ({ x, z }) => {
    const limit = (value) => Math.max(0, Math.min(COLUMNS - 1, Math.floor((value - MAP_MIN) / CELL)));
    return limit(z) * COLUMNS + limit(x);
  };
  // Uneven ground makes trails wander instead of running dead straight. Rovers swim, but trails prefer land.
  const ground = new Float32Array(COLUMNS * COLUMNS);
  for (let id = 0; id < ground.length; id++) {
    const { x, z } = centre(id);
    ground[id] = 1 + random() * 1.3 + (world.shoreDistance(x, z) < 1.5 ? 1.5 : 0);
  }
  for (const { a, b, radius } of world.ridges) {
    const reach = radius + 2.6;
    const [left, right] = [Math.min(a.x, b.x) - reach, Math.max(a.x, b.x) + reach];
    for (let x = left; x <= right; x += CELL) {
      for (let z = Math.min(a.z, b.z) - reach; z <= Math.max(a.z, b.z) + reach; z += CELL) {
        const id = cellAt({ x, z });
        if (pointSegmentDistance(centre(id), a, b) < reach) ground[id] = Infinity;
      }
    }
  }
  const sites = [...world.deposits, ...world.outposts];
  for (const sector of world.sectors) {
    const goals = sites.filter(({ x, z }) => x >= sector.minX && x < sector.maxX && z >= sector.minZ && z < sector.maxZ);
    // Neighbouring landing zones are joined up too, so the free sectors between colonies can be explored.
    for (const { home, minX, minZ } of world.sectors) {
      if ((minX === sector.maxX && minZ === sector.minZ) || (minZ === sector.maxZ && minX === sector.minX)) goals.push(home);
    }
    const waiting = new Set(goals.map(cellAt));
    const start = cellAt(sector.home);
    const costs = new Float32Array(ground.length).fill(Infinity);
    const parents = new Int32Array(ground.length).fill(-1);
    const open = new MinHeap();
    costs[start] = 0;
    open.push({ id: start, priority: 0 });
    while (open.items.length && waiting.size) {
      const { id, priority } = open.pop();
      if (priority > costs[id] + 1e-3) continue;
      waiting.delete(id);
      const column = id % COLUMNS;
      const row = Math.floor(id / COLUMNS);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!(dx || dz) || column + dx < 0 || row + dz < 0 || column + dx >= COLUMNS || row + dz >= COLUMNS) continue;
          const next = (row + dz) * COLUMNS + column + dx;
          const cost = Math.fround(costs[id] + ground[next] * (dx && dz ? Math.SQRT2 : 1));
          if (cost >= costs[next]) continue;
          costs[next] = cost;
          parents[next] = id;
          open.push({ id: next, priority: cost });
        }
      }
    }
    for (const goal of goals) {
      let from = goal;
      for (let id = cellAt(goal); id >= 0; id = parents[id]) {
        const to = centre(id);
        for (let step = 1; step <= 3; step++) clear(from.x + (to.x - from.x) * step / 3, from.z + (to.z - from.z) * step / 3, TRAIL_WIDTH);
        from = to;
      }
    }
  }
  return ({ x, z }) => cleared[Math.floor(z - MAP_MIN) * MAP_SIZE + Math.floor(x - MAP_MIN)] === 1;
}
