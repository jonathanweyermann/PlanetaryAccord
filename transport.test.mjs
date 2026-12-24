import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame, newGame, saveGame } from './save.mjs';
import {
  UNITS, addUnit, availableCrew, berths, canTravelAt, carriedUnits, createGame, distance, findLanding, freeBerths, orderBoard, orderFactionAttack, orderUnload,
  setUnitOrder, territoryOwner, unitClearance, updateGame,
} from './world.mjs';

const SEED = 3769694225;
function tick(game, seconds, until = () => false) {
  for (let step = 0; step < seconds * 10 && !until(); step++) updateGame(game, 0.1);
}

// The player's troops by the shore and a transport afloat next to them, with every rival's planning switched off.
function harbour(types = ['infantry', 'infantry', 'vanguard'], create = createGame, options = { gatherables: [] }) {
  const game = create(SEED, options);
  game.hostiles.length = 0;
  for (const colony of game.factions.values()) if (colony !== game) { colony.nextDecision = Infinity; colony.units.length = 0; }
  game.units.length = 0;
  const { world } = game;
  let ship;
  for (let radius = 20; !ship && radius < 110; radius += 4) {
    for (let step = 0; !ship && step < 48; step++) {
      const at = { x: game.home.x + Math.cos(step * Math.PI / 24) * radius, z: game.home.z + Math.sin(step * Math.PI / 24) * radius };
      if (world.shoreDistance(at.x, at.z) < -6) ship = addUnit(game, 'transport', at.x, at.z);
    }
  }
  const start = { x: game.home.x, z: game.home.z + 6 };
  const troops = types.map((type, index) => addUnit(game, type, start.x + index * 1.8, start.z));
  return { game, ship, troops, world };
}
// Dry land the troops cannot walk to but the transport can serve.
function overseas(game, ship, from) {
  const { world } = game;
  const dry = (point) => canTravelAt(world, 'infantry', point);
  const spots = world.sectors.map(({ home }) => home).filter((home) => distance(home, game.home) > 1)
    .sort((a, b) => distance(a, game.home) - distance(b, game.home)).map((home) => ({ x: home.x + 7, z: home.z + 7 }));
  return { spots, dry, reach: (to) => world.navigation.route(from, to, unitClearance('infantry'), 1, dry, null, null, false).reaches };
}

test('a transport picks troops up at the beach, carries them off the map, and lands them elsewhere', () => {
  const { game, ship, troops, world } = harbour();
  const crew = availableCrew(game);
  assert.deepEqual(orderBoard(game, troops, ship), { count: 3, left: 0 });
  tick(game, 150, () => ship.cargo.length === 3 && !ship.order);
  assert.equal(ship.cargo.length, 3);
  assert.equal(freeBerths(ship), UNITS.transport.hold - 5);
  assert(troops.every((unit) => !game.units.includes(unit)));
  assert.equal(availableCrew(game), crew, 'people aboard still count as crew');
  assert(world.isWater(ship.x, ship.z));

  const { spots } = overseas(game, ship, game.home);
  const goal = spots.find((spot) => !territoryOwner(world, spot) && findLanding(game, ship, spot, spot));
  assert(goal, 'the transport can serve a free sector');
  assert.equal(orderUnload(game, ship, goal), null);
  tick(game, 400, () => !ship.cargo.length);
  assert.equal(ship.cargo.length, 0);
  assert(troops.every((unit) => game.units.includes(unit) && !unit.aboard && !world.isWater(unit.x, unit.z)));
  tick(game, 60);
  assert(troops.every((unit) => distance(unit, goal) < 6), 'troops walk on to the chosen point');
  assert(troops.every((unit) => troops.every((other) => other === unit || distance(unit, other) > 1)), 'and spread out there');
});

test('the hold has limited room and vehicles take more of it', () => {
  const { game, ship, troops } = harbour(Array(6).fill('vanguard'));
  assert.equal(berths('infantry'), 1);
  assert.equal(berths('vanguard'), 3);
  assert.deepEqual(orderBoard(game, troops, ship), { count: 4, left: 2 });
  assert.match(orderBoard(game, troops.filter((unit) => !unit.order), ship).error, /full/);
  assert.match(orderBoard(game, [addUnit(game, 'gunboat', ship.x + 4, ship.z)], ship).error, /ground units/);
  assert.match(orderUnload(game, ship), /empty/);
});

test('troops wait for a cancelled pickup no longer than it takes to notice', () => {
  const { game, ship, troops } = harbour();
  orderBoard(game, troops, ship);
  setUnitOrder(ship, null);
  tick(game, 0.5);
  assert(troops.every((unit) => !unit.order));
});

test('sinking a loaded transport takes everyone aboard with it', () => {
  const { game, ship, troops } = harbour();
  const enemy = [...game.factions.values()].find((colony) => colony !== game);
  for (const unit of troops) { unit.aboard = ship.id; ship.cargo.push(unit); }
  game.units = game.units.filter((unit) => !unit.aboard);
  game.diplomacy.beginIncident(enemy.country, game.country, 'declaration');
  game.diplomacy.proceedToWar(enemy.country, game.country);
  const raiders = [-3, 0, 3].map((offset) => addUnit(enemy, 'frigate', ship.x + offset, ship.z + 3));
  orderFactionAttack(enemy, raiders, ship);
  tick(game, 30, () => !game.units.includes(ship));
  assert(!game.units.includes(ship));
  assert(troops.every((unit) => unit.health === 0 && !game.units.includes(unit)));
  assert.equal(game.stats.losses, 4);
});

test('a loaded transport survives saving and loading', () => {
  const { game, ship, troops } = harbour(['infantry', 'skirmisher'], newGame, {});
  for (const unit of troops) { unit.aboard = ship.id; ship.cargo.push(unit); }
  game.units = game.units.filter((unit) => !unit.aboard);
  const { game: restored } = loadGame(saveGame(game));
  assert.deepEqual(carriedUnits(restored).map(({ type }) => type), ['infantry', 'skirmisher']);
  const copy = restored.units.find((unit) => unit.cargo);
  assert.equal(orderUnload(restored, copy), null);
  tick(restored, 200, () => !copy.cargo.length);
  assert.equal(copy.cargo.length, 0);
  assert.equal(carriedUnits(restored).length, 0);
});

test('troops cannot be landed behind a border that a ceasefire has closed, but can still be picked up from there', () => {
  const { game, ship, troops, world } = harbour(['infantry', 'infantry']);
  const rival = [...game.factions.values()].filter((colony) => colony !== game)
    .find(({ home }) => findLanding(game, ship, { x: home.x + 7, z: home.z + 7 }));
  const landing = findLanding(game, ship, { x: rival.home.x + 7, z: rival.home.z + 7 });
  assert.equal(territoryOwner(world, landing.shore), rival.country);
  game.diplomacy.beginIncident(game.country, rival.country, 'declaration');
  game.diplomacy.proceedToWar(game.country, rival.country);
  for (const unit of troops) Object.assign(unit, { x: landing.shore.x, z: landing.shore.z, territory: rival.country });
  Object.assign(ship, { x: landing.x, z: landing.z });
  game.diplomacy.between(game.country, rival.country).state = 'Ceasefire';
  assert.equal(orderBoard(game, troops, ship).count, 2);
  tick(game, 30, () => ship.cargo.length === 2);
  assert.equal(ship.cargo.length, 2);
  assert.match(orderUnload(game, ship, { x: rival.home.x + 7, z: rival.home.z + 7 }), /closed/);
});

test('an AI colony at war lands troops on a rival coast and fetches them once there is peace', () => {
  const { game, ship } = harbour(Array(14).fill('sentinel'));
  const rival = [...game.factions.values()].filter((colony) => colony !== game)
    .sort((a, b) => distance(a.home, game.home) - distance(b.home, game.home))
    .find(({ home }) => findLanding(game, ship, { x: home.x + 7, z: home.z + 7 }, { x: home.x + 7, z: home.z + 7 }));
  for (const colony of game.factions.values()) if (colony !== game) for (const building of colony.buildings) building.health = 1e6;
  addUnit(game, 'rover', game.home.x + 5, game.home.z);
  game.controller = 'ai';
  rival.controller = 'human';
  game.personality = { ...rival.personality, military: 1, aggression: 1 };
  game.supplySites = [];
  game.diplomacy.beginIncident(game.country, rival.country, 'declaration');
  game.diplomacy.proceedToWar(game.country, rival.country);
  const landed = () => game.units.filter((unit) => unit.landed === rival.country);
  tick(game, 500, () => landed().length >= 4);
  assert(landed().length >= 4, 'troops reach the rival coast');
  assert(landed().every((unit) => territoryOwner(game.world, unit) === rival.country));
  const pair = game.diplomacy.between(game.country, rival.country);
  assert.equal(pair.state, 'At War');
  tick(game, 20);
  Object.assign(pair, { state: 'Neutral', incident: null });
  for (const unit of game.units) if (unit.landed) setUnitOrder(unit, null);
  tick(game, 700, () => !landed().length && !ship.cargo.length);
  assert.equal(landed().length, 0, 'nobody is left behind');
  assert.equal(ship.cargo.length, 0);
});
