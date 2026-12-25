import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNITS, addUnit, canTravelAt, createGame, distance, findLanding, orderUnload, setUnitOrder, territoryOwner, unitClearance, updateGame,
} from './world.mjs';

const SEED = 3769694225;
function tick(game, seconds, until = () => false) {
  for (let step = 0; step < seconds * 10 && !until(); step++) updateGame(game, 0.1);
}
const naval = (entity) => Boolean(UNITS[entity?.type]?.naval);

// Every colony idle and without units, so each test sets up its own fleets.
function sea() {
  const game = createGame(SEED, { gatherables: [] });
  game.hostiles.length = 0;
  for (const colony of game.factions.values()) { colony.nextDecision = Infinity; colony.units.length = 0; }
  const { world } = game;
  const afloat = (point) => canTravelAt(world, 'frigate', point) && world.shoreDistance(point.x, point.z) < -3;
  const sails = (from, to) => world.navigation.route(from, to, unitClearance('frigate'), 1, (point) => canTravelAt(world, 'frigate', point), null, null, true).reaches;
  // Water that belongs to a colony, nearest to its Command first.
  const waters = (colony) => {
    const spots = [];
    for (let radius = 20; radius < 110; radius += 5) for (let step = 0; step < 40; step++) {
      const at = { x: colony.home.x + Math.cos(step * Math.PI / 20) * radius, z: colony.home.z + Math.sin(step * Math.PI / 20) * radius };
      if (afloat(at) && territoryOwner(world, at) === colony.country) spots.push(at);
    }
    return spots;
  };
  const [first] = waters(game);
  const rivals = [...game.factions.values()].filter((colony) => colony !== game)
    .map((colony) => ({ colony, spot: waters(colony).find((spot) => sails(first, spot)) })).filter(({ spot }) => spot)
    .sort((a, b) => distance(a.spot, first) - distance(b.spot, first));
  const war = (a, b) => { game.diplomacy.beginIncident(a.country, b.country, 'declaration'); game.diplomacy.proceedToWar(a.country, b.country); };
  const command = (colony, personality = {}) => {
    colony.controller = 'ai';
    colony.personality = { ...rivals[0].colony.personality, military: 1, aggression: 1, ...personality };
    colony.supplySites ??= [];
    colony.nextDecision = 0;
  };
  const line = (colony, types, at) => types.map((type, index) => addUnit(colony, type, at.x + index * 0.01, at.z)).map((ship, index) => {
    // Side by side, wherever there is room.
    for (let ring = 0; ring < 30; ring++) {
      const spot = { x: at.x + Math.cos(ring * 2.4) * ring * 0.9, z: at.z + Math.sin(ring * 2.4) * ring * 0.9 };
      if (afloat(spot) && !colony.units.some((other) => other !== ship && distance(other, spot) < 3)) { Object.assign(ship, spot); break; }
    }
    return ship;
  });
  return { game, world, first, rivals, war, command, line, afloat };
}

test('an AI fleet at war sails across the sea together and sinks enemy ships', () => {
  const { game, first, rivals, war, command, line } = sea();
  const [{ colony: rival, spot }] = rivals;
  const fleet = line(game, ['gunboat', 'gunboat', 'frigate', 'frigate'], first);
  const [prey] = line(rival, ['gunboat'], spot);
  war(game, rival);
  command(game);
  tick(game, 3);
  assert(fleet.every((ship) => ship.order?.kind === 'attack' && ship.order.target === prey), 'the whole squadron goes for the same ship');
  assert.equal(new Set(fleet.map((ship) => ship.order.pace)).size, 1);
  tick(game, 260, () => prey.health <= 0);
  assert(prey.health <= 0, 'the enemy ship is sunk');
  assert(fleet.filter((ship) => ship.health > 0).length >= 3);
});

test('an enemy ship off the coast is met by the fleet and does not pin down the army', () => {
  const { game, first, rivals, war, command, line, world } = sea();
  const [{ colony: rival }] = rivals;
  const troops = [0, 1, 2, 3, 4, 5].map((index) => addUnit(game, 'infantry', game.home.x + index * 1.5, game.home.z + 7));
  const fleet = line(game, ['gunboat', 'gunboat'], first);
  const [raider] = line(rival, ['cutter'], { x: first.x, z: first.z });
  const [gunboat] = line(rival, ['gunboat'], { x: first.x, z: first.z });
  assert.equal(territoryOwner(world, gunboat), game.country);
  war(game, rival);
  command(game);
  tick(game, 3);
  assert(fleet.every((ship) => [raider, gunboat].includes(ship.order?.target) || !ship.order), 'ships deal with ships');
  assert(troops.every((unit) => !naval(unit.order?.target)), 'the army is not sent after ships');
  tick(game, 60, () => gunboat.health <= 0);
  assert(gunboat.health <= 0);
});

test('warships may pass through foreign waters, but not stop there', () => {
  const { game, first, rivals, line, world } = sea();
  const [{ colony: other, spot }] = rivals;
  const [ship] = line(game, ['gunboat'], spot);
  assert.equal(territoryOwner(world, ship), other.country);
  const pair = game.diplomacy.between(game.country, other.country);
  setUnitOrder(ship, { kind: 'move', ...first });
  tick(game, 5);
  assert.equal(pair.incident, null, 'sailing home through these waters is no incident');
  assert.equal(territoryOwner(world, ship), other.country);
  setUnitOrder(ship, null);
  tick(game, 0.2);
  assert.equal(pair.incident?.aggressor, game.country, 'dropping anchor is');
});

test('a convoy is escorted: warships go ahead and the transport follows', () => {
  const { game, first, rivals, war, command, line } = sea();
  const [transport] = line(game, ['transport'], first);
  const inland = ({ home }) => ({ x: home.x + 7, z: home.z + 7 });
  const { colony: rival, landing } = rivals.map(({ colony }) => ({ colony, landing: findLanding(game, transport, inland(colony), inland(colony)) }))
    .find((option) => option.landing);
  const fleet = line(game, ['gunboat', 'gunboat'], { x: transport.x, z: transport.z });
  const troops = ['infantry', 'infantry', 'infantry'].map((type) => addUnit(game, type, game.home.x, game.home.z + 7));
  game.units = game.units.filter((unit) => !troops.includes(unit));
  for (const unit of troops) { unit.aboard = transport.id; transport.cargo.push(unit); }
  transport.mission = rival.country;
  war(game, rival);
  command(game);
  assert.equal(orderUnload(game, transport, inland(rival), false, { landed: rival.country }), null);
  tick(game, 3);
  assert(fleet.every((ship) => ship.order?.escort === rival.country));
  assert(distance(transport, landing) > 20);
  tick(game, 25);
  assert(fleet.some((ship) => distance(ship, transport.order) < distance(transport, transport.order)), 'an escort leads');
  tick(game, 400, () => !transport.cargo.length);
  assert.equal(transport.cargo.length, 0);
  assert(game.units.some((unit) => unit.landed === rival.country), 'the troops are ashore');
});

test('an AI colony beside a pond builds its Shipyard on the open sea', () => {
  const game = createGame(777, { gatherables: [] });
  const { world } = game;
  for (const colony of game.factions.values()) colony.nextDecision = Infinity;
  const colony = [...game.factions.values()].find(({ country }) => country === 'forge') ?? [...game.factions.values()][3];
  const rival = game;
  game.diplomacy.beginIncident(colony.country, rival.country, 'declaration');
  game.diplomacy.proceedToWar(colony.country, rival.country);
  Object.assign(colony, { nextDecision: 0, personality: { ...colony.personality, military: 1 } });
  colony.buildings[0].tier = 2;
  const stock = () => { for (const type of Object.keys(colony.resources)) colony.resources[type] = 3000; };
  const yard = () => colony.buildings.find(({ type }) => type === 'shipyard');
  for (let step = 0; step < 300 && !yard(); step++) { stock(); tick(game, 1); }
  assert(yard(), 'a Shipyard is laid down');
  const sails = (point) => canTravelAt(world, 'gunboat', point);
  const elsewhere = [...game.factions.values()].filter((other) => other !== colony).some((other) => {
    for (let radius = 30; radius < 100; radius += 6) for (let step = 0; step < 24; step++) {
      const at = { x: other.home.x + Math.cos(step * Math.PI / 12) * radius, z: other.home.z + Math.sin(step * Math.PI / 12) * radius };
      if (world.shoreDistance(at.x, at.z) < -3 && sails(at)) {
        const start = { x: yard().x, z: yard().z };
        if (world.navigation.route(at, start, unitClearance('gunboat'), 7, sails, null, null, true).reaches) return true;
        break;
      }
    }
    return false;
  });
  assert(elsewhere, 'its ships can reach a rival coast');
});
