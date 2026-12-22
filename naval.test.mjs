import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Navigation } from './navigation.mjs';
import {
  BUILDINGS, MAP_MIN_X, MAP_MAX_X, MAP_MIN_Z, MAP_MAX_Z, UNITS, buildingSite, canTravelAt, createGame,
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
  const start = { x: -154, z: 162 };
  const goal = { x: -68, z: 162 };
  const navigable = (point) => canTravelAt(world, 'scout', point);
  const navigation = new Navigation({ minX: MAP_MIN_X, maxX: MAP_MAX_X, minZ: MAP_MIN_Z, maxZ: MAP_MAX_Z }, [], world.isWater);
  const radius = unitClearance('scout');
  assert(navigable(start) && navigable(goal));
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

test('rovers build floating shipyards and all three ships launch and rally in water', () => {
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
  }
});
