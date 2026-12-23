// Shapes the seas. A land mask is drawn on a grid, then turned into a smooth map of the distance to the nearest shore.
const CELL = 2;
const ROUTE_CELL = 8;
export const MIN_WATER = 0.25;
export const MAX_WATER = 0.75;

// Each style bends the same noise field in its own way. scale is the size of its landforms in world units;
// lift raises (or sinks) the ground at u, v, which run from -1 to 1 across the map.
const STYLES = {
  continents: { scale: [125, 170], lift: () => 0 },
  archipelago: { scale: [52, 72], lift: () => 0 },
  lakes: { scale: [48, 66], lift: ({ edge }) => edge * 0.16 },
  'inland sea': { scale: [80, 115], lift: ({ x, z }) => Math.min(1, Math.hypot(x, z)) * 0.62 },
  'great island': { scale: [75, 105], lift: ({ x, z }) => -Math.min(1.2, Math.hypot(x, z)) * 0.62 },
  gulf: { scale: [85, 125], lift: ({ x, z, angle }) => (x * Math.cos(angle) + z * Math.sin(angle)) * 0.4 },
  fjords: { scale: [115, 150], channels: true, lift: () => 0 },
};
export const COAST_STYLES = Object.keys(STYLES);

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Exact squared distance from every node to the nearest node where the mask equals `target`, in cells.
function distanceField(mask, target, side) {
  const FAR = 1e9;
  const field = new Float64Array(side * side);
  for (let index = 0; index < field.length; index++) field[index] = mask[index] === target ? 0 : FAR;
  const line = new Float64Array(side);
  const hull = new Int32Array(side);
  const breaks = new Float64Array(side + 1);
  const pass = (offset, step) => {
    for (let index = 0; index < side; index++) line[index] = field[offset + index * step];
    let top = 0;
    hull[0] = 0;
    breaks[0] = -Infinity;
    breaks[1] = Infinity;
    for (let index = 1; index < side; index++) {
      let meet;
      do {
        const previous = hull[top];
        meet = (line[index] + index * index - line[previous] - previous * previous) / (2 * (index - previous));
      } while (meet <= breaks[top] && --top >= 0);
      top++;
      hull[top] = index;
      breaks[top] = meet;
      breaks[top + 1] = Infinity;
    }
    top = 0;
    for (let index = 0; index < side; index++) {
      while (breaks[top + 1] < index) top++;
      field[offset + index * step] = (index - hull[top]) ** 2 + line[hull[top]];
    }
  };
  for (let column = 0; column < side; column++) pass(column, side);
  for (let row = 0; row < side; row++) pass(row * side, 1);
  return field;
}

// Turns ponds and islets smaller than the limit into their surroundings.
function removeSpecks(land, side, value, limit) {
  const seen = new Uint8Array(land.length);
  for (let start = 0; start < land.length; start++) {
    if (seen[start] || land[start] !== value) continue;
    const patch = [start];
    seen[start] = 1;
    for (let index = 0; index < patch.length; index++) {
      const at = patch[index];
      const column = at % side;
      for (const next of [column ? at - 1 : -1, column < side - 1 ? at + 1 : -1, at - side, at + side]) {
        if (next < 0 || next >= land.length || seen[next] || land[next] !== value) continue;
        seen[next] = 1;
        patch.push(next);
      }
    }
    if (patch.length < limit) for (const at of patch) land[at] = 1 - value;
  }
}

function blur(field, side) {
  const next = new Float64Array(field.length);
  for (const step of [1, side]) {
    for (let row = 0; row < side; row++) {
      for (let column = 0; column < side; column++) {
        const index = row * side + column;
        const along = step === 1 ? column : row;
        const before = along ? field[index - step] : field[index];
        const after = along < side - 1 ? field[index + step] : field[index];
        next[index] = before * 0.25 + field[index] * 0.5 + after * 0.25;
      }
    }
    field.set(next);
  }
}

// `sites` are kept on dry land with room to build. Those marked `linked` can all reach each other on foot.
export function createCoast({ seed, min, size, sites, random, noise }) {
  const side = size / CELL + 1;
  const name = COAST_STYLES[Math.floor(random() * COAST_STYLES.length)];
  const style = STYLES[name];
  const target = MIN_WATER + 0.01 + random() * (MAX_WATER - MIN_WATER - 0.02);
  const scale = style.scale[0] + random() * (style.scale[1] - style.scale[0]);
  const angle = random() * Math.PI * 2;
  const shift = { x: (random() - 0.5) * 0.5, z: (random() - 0.5) * 0.5 };
  const place = (index) => min + index * CELL;
  const octaves = (x, z, salt) => noise(x, z, seed + salt) * 0.56 + noise(x * 2.07 + 9.3, z * 2.07, seed + salt + 1) * 0.28
    + noise(x * 4.3, z * 4.3 + 5.1, seed + salt + 2) * 0.16;

  const passes = [];
  // FREE nodes follow the noise. The rest are settled: the ocean rim, landing zones and land bridges.
  const FREE = 0, SEA = 1, GROUND = 2;
  const height = new Float64Array(side * side);
  const settled = new Uint8Array(side * side);
  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) {
      const index = row * side + column;
      const x = place(column);
      const z = place(row);
      // Warping the coordinates bends straight noise edges into bays and headlands.
      const warpX = x + (octaves(x / 70, z / 70, 5100) - 0.5) * 62;
      const warpZ = z + (octaves(x / 70 + 31, z / 70, 5200) - 0.5) * 62;
      const relief = octaves(warpX / scale, warpZ / scale, 5300);
      const u = x / (size / 2);
      const v = z / (size / 2);
      const lift = style.lift({ x: u - shift.x, z: v - shift.z, angle, edge: Math.max(Math.abs(u), Math.abs(v)) });
      height[index] = (style.channels ? Math.abs(relief - 0.5) * 1.6 : relief) + lift;
      const rim = 7 + clamp(octaves(x / 58, z / 58, 5400) * 2.4 - 0.7, 0, 1) ** 1.4 * 46;
      if (size / 2 - Math.max(Math.abs(x), Math.abs(z)) < rim) settled[index] = SEA;
    }
  }
  const settle = (x, z, radius) => {
    const reach = Math.ceil(radius / CELL);
    const column = Math.round((x - min) / CELL);
    const row = Math.round((z - min) / CELL);
    for (let r = Math.max(0, row - reach); r <= Math.min(side - 1, row + reach); r++) {
      for (let c = Math.max(0, column - reach); c <= Math.min(side - 1, column + reach); c++) {
        if (Math.hypot(place(c) - x, place(r) - z) <= radius) settled[r * side + c] = GROUND;
      }
    }
  };
  for (const site of sites) {
    const radius = site.linked ? 31 : 27;
    settle(site.x, site.z, radius);
    // Overlapping lobes keep a landing zone from looking like a stamped circle.
    for (let lobe = 0; lobe < 6; lobe++) {
      const heading = random() * Math.PI * 2;
      const reach = 16 + random() * 24;
      settle(site.x + Math.cos(heading) * reach, site.z + Math.sin(heading) * reach, 11 + random() * 11);
    }
  }
  const seaLevel = () => {
    const free = [];
    let sea = 0;
    for (let index = 0; index < settled.length; index++) {
      if (settled[index] === FREE) free.push(height[index]);
      else if (settled[index] === SEA) sea++;
    }
    free.sort((a, b) => a - b);
    const wanted = Math.round(target * settled.length - sea);
    return wanted <= 0 ? -Infinity : wanted >= free.length ? Infinity : free[wanted];
  };
  linkSites(sites.filter(({ linked }) => linked), seaLevel());

  // Finds the driest way between the linked sites and raises an isthmus wherever it crosses water.
  function linkSites(linked, level) {
    const width = Math.floor(size / ROUTE_CELL);
    const cost = new Float64Array(width * width);
    const center = (index) => min + (index + 0.5) * ROUTE_CELL;
    for (let index = 0; index < cost.length; index++) {
      const x = center(index % width);
      const z = center(Math.floor(index / width));
      const node = Math.round((z - min) / CELL) * side + Math.round((x - min) / CELL);
      const wet = settled[node] === SEA ? 40 : settled[node] === GROUND ? 0 : height[node] < level ? 3.5 + (level - height[node]) * 14 : 0;
      cost[index] = 1 + wet + noise(x / 19, z / 19, seed + 5500) * 1.6;
    }
    const cellOf = ({ x, z }) => Math.floor((z - min) / ROUTE_CELL) * width + Math.floor((x - min) / ROUTE_CELL);
    const waiting = new Set(linked.slice(1).map(cellOf));
    const joined = linked.length ? [cellOf(linked[0])] : [];
    while (waiting.size) {
      const best = new Float64Array(cost.length).fill(Infinity);
      const from = new Int32Array(cost.length).fill(-1);
      const open = new Set(joined);
      for (const cell of joined) best[cell] = 0;
      let reached = -1;
      while (open.size) {
        let at = -1;
        for (const cell of open) if (at < 0 || best[cell] < best[at]) at = cell;
        open.delete(at);
        if (waiting.has(at)) { reached = at; break; }
        const column = at % width;
        const row = Math.floor(at / width);
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dz || column + dx < 0 || column + dx >= width || row + dz < 0 || row + dz >= width) continue;
            const next = at + dx + dz * width;
            const total = best[at] + cost[next] * Math.hypot(dx, dz);
            if (total >= best[next]) continue;
            best[next] = total;
            from[next] = at;
            open.add(next);
          }
        }
      }
      waiting.delete(reached);
      const girth = 9 + random() * 5;
      for (let cell = reached; cell >= 0; cell = from[cell]) {
        joined.push(cell);
        const x = center(cell % width);
        const z = center(Math.floor(cell / width));
        const previous = from[cell];
        for (let step = 0; step < 4; step++) {
          const t = previous < 0 ? 0 : step / 4;
          const px = previous < 0 ? x : x + (center(previous % width) - x) * t;
          const pz = previous < 0 ? z : z + (center(Math.floor(previous / width)) - z) * t;
          settle(px, pz, girth + noise(px / 17, pz / 17, seed + 5600) * 7);
        }
        cost[cell] = 0.4;
        passes.push({ x, z });
      }
    }
  }

  const level = seaLevel();
  const land = new Uint8Array(side * side);
  for (let index = 0; index < land.length; index++) {
    land[index] = Number(settled[index] === GROUND || (settled[index] === FREE && height[index] >= level));
  }
  removeSpecks(land, side, 0, 55);
  removeSpecks(land, side, 1, 40);
  const toWater = distanceField(land, 0, side);
  const toLand = distanceField(land, 1, side);
  const shore = new Float64Array(side * side);
  for (let index = 0; index < shore.length; index++) {
    shore[index] = (land[index] ? Math.sqrt(toWater[index]) - 0.5 : 0.5 - Math.sqrt(toLand[index])) * CELL;
  }
  // Rounds off the grid's corners, so the coast curves and the slope never jumps.
  for (let round = 0; round < 3; round++) blur(shore, side);
  let wet = 0;
  for (const value of shore) if (value < 0) wet++;

  // Distance to the shore: positive on land, negative at sea.
  const shoreDistance = (x, z) => {
    const column = clamp((x - min) / CELL, 0, side - 1.000001);
    const row = clamp((z - min) / CELL, 0, side - 1.000001);
    const left = Math.floor(column);
    const top = Math.floor(row);
    const tx = column - left;
    const tz = row - top;
    const index = top * side + left;
    return (shore[index] * (1 - tx) + shore[index + 1] * tx) * (1 - tz)
      + (shore[index + side] * (1 - tx) + shore[index + side + 1] * tx) * tz;
  };
  // `passes` marks the ways between linked sites, which ridges must leave open.
  return { shoreDistance, passes, style: name, waterShare: wet / shore.length };
}
