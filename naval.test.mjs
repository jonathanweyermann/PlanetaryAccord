import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_WATER, MIN_WATER } from './coast.mjs';
import { Navigation } from './navigation.mjs';
import { MAP_MAX, MAP_MIN, createPlanet } from './planet.mjs';
import {
  BIOMES, BUILDINGS, MAP_MIN_X, MAP_MAX_X, MAP_MIN_Z, MAP_MAX_Z, UNITS, buildingSite, canTravelAt, createGame,
  distance, orderBuilding, queueTraining, setRallyPoint, setUnitOrder, unitClearance, updateGame,
} from './world.mjs';

function coastalGame() {
  const game = createGame(3769694225, { testTier3: true, gatherables: [] });
  game.hostiles.length = 0;
  for (const colony of game.factions.values()) {
    if (colony !== game) colony.nextDecision = Infinity;
  }
  return game;
}

function tick(game, seconds, inspect = () => {}) {
  for (let step = 0; step < seconds * 10; step++) {
    updateGame(game, 0.1);
    inspect();
  }
}

test('land routes detour around long inlets and rovers can swim across them', () => {
  const game = coastalGame();
  const { world } = game;
  const navigable = (point) => canTravelAt(world, 'scout', point);
  const navigation = new Navigation({ minX: MAP_MIN_X, maxX: MAP_MAX_X, minZ: MAP_MIN_Z, maxZ: MAP_MAX_Z }, [], world.isWater);
  const radius = unitClearance('scout');
  // Two shores that face each other across an inlet of the same landmass.
  let start;
  let goal;
  for (let z = MAP_MIN_Z + 40; !start && z < MAP_MAX_Z - 40; z += 6) {
    for (let x = MAP_MIN_X + 40; !start && x < MAP_MAX_X - 100; x += 6) {
      const [a, b] = [{ x, z }, { x: x + 60, z }];
      if (world.shoreDistance(a.x, z) < 4 || world.shoreDistance(b.x, z) < 4 || world.shoreDistance(x + 30, z) > -10) continue;
      if (navigation.route(a, b, radius, 0.06, navigable, null, null, false).reaches) { start = a; goal = b; }
    }
  }
  assert(start, 'the map has an inlet to walk around');
  assert.equal(navigation.clearLine(start, goal, radius, navigable), false);
  const path = navigation.route(start, goal, radius, 0.06, navigable, null, null, false);
  assert.equal(path.reaches, true);
  const points = [start, ...path.points];
  assert(points.slice(1).every((point, index) => navigation.clearLine(points[index], point, radius, navigable)));

  const [rover] = game.units;
  Object.assign(rover, start);
  world.navigation = navigation;
  setUnitOrder(rover, { kind: 'move', ...goal });
  let swam = false;
  tick(game, 45, () => { swam ||= world.isWater(rover.x, rover.z); });
  assert(swam);
  assert(distance(rover, goal) < 0.1);
});

test('rovers build floating shipyards and every kind of ship launches and rallies in water', () => {
  const game = coastalGame();
  const { world } = game;
  const [rover] = game.units;
  const land = { x: game.home.x, z: game.home.z - 12 };
  assert.match(buildingSite(game, 'shipyard', land).error, /open water/);
  let site;
  for (let dz = -30; dz <= 30; dz += 2) {
    for (let dx = 12; dx <= 70; dx += 2) {
      const point = { x: game.home.x + dx, z: game.home.z + dz };
      const candidate = buildingSite(game, 'shipyard', point);
      if (!candidate.error && (!site || distance(candidate, rover) < distance(site, rover))) site = candidate;
    }
  }
  assert(site);
  assert.match(buildingSite(game, 'farm', site).error, /dry land/);
  assert.equal(orderBuilding(game, 'shipyard', site, [rover]), null);
  const yard = game.buildings.at(-1);
  tick(game, BUILDINGS.shipyard.time + 40);
  assert.equal(yard.progress, 1);
  assert(world.isWater(rover.x, rover.z));
  const rally = { x: yard.x + 5, z: yard.z - 10 };
  assert(world.isWater(rally.x, rally.z));
  setRallyPoint(yard, rally);
  for (const type of BUILDINGS.shipyard.trains) {
    assert.equal(queueTraining(game, type, 1, [yard]).error, null);
    tick(game, UNITS[type].time + 10, () => {
      for (const boat of game.units.filter((unit) => UNITS[unit.type].naval)) assert(world.isWater(boat.x, boat.z));
    });
    const boat = game.units.find((unit) => unit.type === type);
    assert(boat && distance(boat, rally) < 3);
    setUnitOrder(boat, { kind: 'move', ...land });
    tick(game, 1);
    assert.equal(boat.order, null);
    assert(world.isWater(boat.x, boat.z));
    // Leave the rally point free for the next ship.
    game.units = game.units.filter((unit) => unit !== boat);
  }
});

test('each map draws 25-75% water in varied shapes and keeps every colony reachable on foot', () => {
  const biomes = Object.keys(BIOMES);
  const shares = [];
  const styles = new Set();
  for (let index = 1; index <= 36; index++) {
    const planet = createPlanet(Math.imul(index, 2654435761) >>> 0, biomes);
    let wet = 0;
    let samples = 0;
    for (let x = MAP_MIN + 2; x < MAP_MAX; x += 6) {
      for (let z = MAP_MIN + 2; z < MAP_MAX; z += 6) {
        samples++;
        wet += Number(planet.isWater(x, z));
      }
    }
    const share = wet / samples;
    assert(Math.abs(share - planet.waterShare) < 0.02);
    assert(share > MIN_WATER - 0.01 && share < MAX_WATER + 0.01, `${planet.seed} is ${share} water`);
    shares.push(share);
    styles.add(planet.coastStyle);
    for (const site of [...planet.deposits, ...planet.outposts]) assert(planet.shoreDistance(site.x, site.z) > 2, `${planet.seed} ${site.id} is dry`);
    const navigation = new Navigation({ minX: MAP_MIN, maxX: MAP_MAX, minZ: MAP_MIN, maxZ: MAP_MAX }, planet.ridges, planet.isWater);
    const [home, ...others] = planet.settlementHomes;
    others.push(planet.wildlife.find(({ role }) => role === 'brood'));
    for (const other of others) {
      const path = navigation.route(home, other, unitClearance('vanguard'), 4, (point) => !planet.isWater(point.x, point.z), null, null, false);
      assert(path.reaches, `${planet.seed} (${planet.coastStyle}) has a land route to every colony and the brood hive`);
    }
  }
  assert(Math.min(...shares) < 0.35 && Math.max(...shares) > 0.65, 'maps range from mostly land to mostly sea');
  assert(styles.size >= 6);
});

test('a search for a spot sealed inside a small clearing gives up early', () => {
  const bounds = { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };
  const corners = [{ x: 60, z: 60 }, { x: 70, z: 60 }, { x: 70, z: 70 }, { x: 60, z: 70 }];
  const fence = corners.map((a, index) => ({ kind: 'ridge', a, b: corners[(index + 1) % 4], radius: 1 }));
  const goal = { x: 65, z: 65 };
  const search = (ridges) => {
    const navigation = new Navigation(bounds, ridges);
    let checks = 0;
    const clearLine = navigation.clearLine.bind(navigation);
    navigation.clearLine = (...line) => { checks++; return clearLine(...line); };
    return { ...navigation.route({ x: -100, z: -100 }, goal, 0.4, 0.06), checks };
  };
  const closed = search(fence);
  assert.equal(closed.reaches, false);
  assert(closed.checks < 20000, `${closed.checks} checks`);
  assert.equal(search(fence.slice(1)).reaches, true);
});
