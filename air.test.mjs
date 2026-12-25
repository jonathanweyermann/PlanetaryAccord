import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILDINGS, UNITS, addUnit, canHit, createGame, distance, isAir, maxBuildingHealth, orderBoard, orderFactionAttack, queueTraining, setUnitOrder,
  territoryOwner, updateGame,
} from './world.mjs';
import { PERSONALITIES } from './diplomacy-ai.mjs';
import { STANCE } from './diplomacy.mjs';
import { loadGame, newGame, saveGame } from './save.mjs';

const { WAR } = STANCE;
function airspace({ war = true } = {}) {
  const game = createGame(7, {
    factions: [{ id: 'a', home: { x: 0, z: 0 }, controller: 'human' }, { id: 'b', home: { x: 60, z: 0 }, controller: 'human' }], gatherables: [],
  });
  game.hostiles.length = 0;
  const enemy = game.factions.get('b');
  game.units.length = enemy.units.length = 0;
  if (war) {
    game.diplomacy.beginIncident('a', 'b', 'declaration');
    game.diplomacy.proceedToWar('a', 'b');
  }
  return { game, enemy };
}
function tick(game, seconds, until = () => false) {
  for (let step = 0; step < seconds * 20 && !until(); step++) updateGame(game, 0.05);
}
let nextSite = 9000;
function build(colony, type, x, z) {
  const site = { id: nextSite++, type, x, z, factionId: colony.country, progress: 1, heading: 0, rallyPoints: [], cooldown: 0, ...(BUILDINGS[type].trains && { queue: [] }) };
  site.health = maxBuildingHealth(site);
  colony.buildings.push(site);
  return site;
}
const squad = (colony, type, count, x, z) => Array.from({ length: count }, (_, index) => addUnit(colony, type, x + index * 0.9, z));

test('aircraft are fragile, and only some weapons can reach them', () => {
  for (const [type, unit] of Object.entries(UNITS)) if (unit.air) assert(unit.health < UNITS.skirmisher.health, `${type} is less durable than a light vehicle`);
  const plane = { type: 'gunship' };
  const reaches = (type) => canHit((UNITS[type] ?? BUILDINGS[type]).combat, plane);
  for (const type of ['infantry', 'sentinel', 'gunboat', 'interceptor', 'flak', 'command']) assert(reaches(type), `${type} reaches aircraft`);
  for (const type of ['skirmisher', 'vanguard', 'siege', 'frigate', 'cutter', 'gunship', 'bomber', 'tower', 'bastion']) {
    if ((UNITS[type] ?? BUILDINGS[type])?.combat) assert(!reaches(type), `${type} cannot reach aircraft`);
  }
  for (const type of ['interceptor', 'flak']) assert(!canHit((UNITS[type] ?? BUILDINGS[type]).combat, { type: 'infantry' }), `${type} cannot fire at the ground`);
});

test('aircraft fly straight over water, ridges and buildings', () => {
  const game = createGame(3769694225, { gatherables: [] });
  game.hostiles.length = 0;
  for (const colony of game.factions.values()) { colony.nextDecision = Infinity; colony.units.length = 0; }
  const { world, home } = game;
  let shore;
  for (let step = 0; step < 72 && !shore; step++) {
    const at = (radius) => ({ x: home.x + Math.cos(step * Math.PI / 36) * radius, z: home.z + Math.sin(step * Math.PI / 36) * radius });
    if ([30, 40, 50, 60, 70, 80].some((radius) => world.isWater(at(radius).x, at(radius).z)) && !world.isWater(at(90).x, at(90).z)) shore = at(90);
  }
  assert(shore, 'there is land across water');
  const drone = addUnit(game, 'drone', home.x, home.z);
  setUnitOrder(drone, { kind: 'move', ...shore });
  tick(game, distance(home, shore) / UNITS.drone.speed + 0.5);
  assert(distance(drone, shore) < 0.1);
});

test('troops without anti-air weapons are helpless against a Gunship, while Sentinels shoot it down', () => {
  for (const [type, survives] of [['skirmisher', true], ['vanguard', true], ['sentinel', false]]) {
    const { game, enemy } = airspace();
    const planes = squad(game, 'gunship', 2, 20, 15);
    const targets = squad(enemy, type, 2, 30, 15);
    for (const plane of planes) assert.equal(orderFactionAttack(game, [plane], targets[0]).error, undefined);
    tick(game, 40, () => planes.every((plane) => plane.health <= 0));
    assert.equal(planes.every((plane) => plane.health === UNITS.gunship.health), survives, type);
    assert.equal(planes.every((plane) => plane.health <= 0), !survives, type);
  }
});

test('bombers wreck an undefended site, and flak stops the same raid', () => {
  const raid = (guns) => {
    const { game, enemy } = airspace();
    const factory = build(enemy, 'factory', 40, 20);
    for (let index = 0; index < guns; index++) build(enemy, 'flak', 37, 16 + index * 8);
    const bombers = squad(game, 'bomber', 3, 15, 20);
    orderFactionAttack(game, bombers, factory);
    tick(game, 40, () => factory.health <= 0 || bombers.every((plane) => plane.health <= 0));
    return { razed: factory.health <= 0, alive: bombers.filter((plane) => plane.health > 0).length };
  };
  assert.deepEqual(raid(0), { razed: true, alive: 3 });
  assert.deepEqual(raid(2), { razed: false, alive: 0 });
});

test('Interceptors hunt other aircraft but refuse ground targets', () => {
  const { game, enemy } = airspace();
  const [fighter] = squad(game, 'interceptor', 1, 20, 15);
  const [bomber] = squad(enemy, 'bomber', 1, 30, 15);
  const [rover] = squad(enemy, 'rover', 1, 24, 15);
  assert.match(orderFactionAttack(game, [fighter], rover).error, /only attack aircraft/);
  tick(game, 25, () => bomber.health <= 0);
  assert(bomber.health <= 0, 'an idle fighter goes after a bomber nearby');
  assert.equal(rover.health, UNITS.rover.health);
  assert(fighter.health > 0);
  const [tank] = squad(game, 'vanguard', 1, 20, 18);
  const [gunship] = squad(enemy, 'gunship', 1, 24, 18);
  assert.match(orderFactionAttack(game, [tank], gunship).error, /cannot hit aircraft/);
});

test('fast aircraft sweep over a target instead of stopping above it', () => {
  const { game, enemy } = airspace();
  const factory = build(enemy, 'foundry', 40, 20);
  const [bomber] = squad(game, 'bomber', 1, 20, 20);
  orderFactionAttack(game, [bomber], factory);
  tick(game, 4);
  let farthest = 0;
  let sharpest = 0;
  for (let step = 0; step < 80; step++) {
    const before = bomber.heading;
    updateGame(game, 0.05);
    farthest = Math.max(farthest, distance(bomber, factory));
    sharpest = Math.max(sharpest, Math.abs(Math.atan2(Math.sin(bomber.heading - before), Math.cos(bomber.heading - before))));
  }
  assert(farthest > 7);
  assert(sharpest <= UNITS.bomber.turnRate * 0.05 + 1e-6);
});

test('an Airfield trains aircraft and repairs those that wait beside it', () => {
  const { game } = airspace({ war: false });
  const airfield = build(game, 'airfield', 10, 12);
  for (const type of Object.keys(game.resources)) game.resources[type] = 5000;
  game.population = 10;
  assert.equal(queueTraining(game, 'gunship', 1, [airfield]).error, null);
  tick(game, UNITS.gunship.time + 2, () => game.units.some(isAir));
  const plane = game.units.find(isAir);
  assert.equal(plane?.type, 'gunship');
  const far = addUnit(game, 'gunship', 40, 12);
  plane.health = far.health = 40;
  tick(game, 15);
  assert(plane.health > 100);
  assert.equal(far.health, 40);
});

test('aircraft cannot board a transport and may cross a closed border on their way', () => {
  const { game, enemy } = airspace({ war: false });
  const [plane] = squad(game, 'gunship', 1, 10, 10);
  const ship = addUnit(game, 'transport', 12, 10);
  assert(orderBoard(game, [plane], ship).error);
  assert.equal(territoryOwner(game.world, { x: 50, z: 14 }), enemy.country);
  Object.assign(plane, { x: 60, z: -40 });
  setUnitOrder(plane, { kind: 'move', x: 60, z: 90 });
  tick(game, 26);
  assert(plane.z > 80, 'it flew across');
  assert.notEqual(game.diplomacy.between('a', 'b').state, WAR);
});

function campaign(personality) {
  const { game, enemy } = airspace();
  Object.assign(game, { controller: 'ai', personality: { ...Object.values(PERSONALITIES)[0], ...personality }, supplySites: [], nextDecision: 0 });
  enemy.nextDecision = Infinity;
  build(game, 'airfield', -8, 12);
  return { game, enemy };
}

test('an AI strike goes for what is left without air defense, and stays away when everything is covered', () => {
  const { game, enemy } = campaign({ risk: 0.5, aggression: 1 });
  const guarded = build(enemy, 'factory', 50, 14);
  for (const z of [10, 18, 22]) build(enemy, 'flak', 53, z);
  const open = build(enemy, 'foundry', 75, -45);
  game.nextAttack = 0;
  const planes = [...squad(game, 'bomber', 2, -8, 14), ...squad(game, 'gunship', 1, -5, 14)];
  tick(game, 3);
  assert(planes.every((plane) => plane.order?.strike && plane.order.target === open), 'the whole wing goes for the open site');
  tick(game, 60, () => open.health <= 0);
  assert(open.health <= 0);
  assert.equal(guarded.health, maxBuildingHealth(guarded));
  // The rest of the enemy colony now has cover too.
  for (const site of enemy.buildings.filter((item) => item.type !== 'flak')) for (const side of [-1, 1]) build(enemy, 'flak', site.x + 4 * side, site.z + 4);
  tick(game, 30);
  assert(planes.every((plane) => !plane.order?.strike));
});

test('an AI colony scrambles Interceptors, pulls damaged aircraft back and builds flak', () => {
  const { game, enemy } = campaign({});
  const [fighter] = squad(game, 'interceptor', 1, -8, 14);
  const [raider] = squad(enemy, 'gunship', 1, 14, 14);
  assert.equal(territoryOwner(game.world, raider), game.country);
  game.knownFactions.add(enemy.country);
  game.buildings[0].tier = 2;
  for (const type of Object.keys(game.resources)) game.resources[type] = 800;
  squad(game, 'rover', 2, 4, 6);
  tick(game, 2.5);
  assert.equal(fighter.order?.target, raider);
  assert(game.buildings.some((building) => building.type === 'flak'), 'flak is ordered');
  fighter.health = 20;
  raider.health = 0;
  setUnitOrder(fighter, { kind: 'attack', target: enemy.buildings[0] });
  tick(game, 2.5);
  assert.notEqual(fighter.order?.kind, 'attack');
});

test('a hive spits at aircraft that come close, but creatures cannot reach them', () => {
  const game = createGame(3769694225, { gatherables: [] });
  for (const colony of game.factions.values()) { colony.nextDecision = Infinity; colony.units.length = 0; }
  const hive = game.hostiles.find((hostile) => hostile.kind === 'hive');
  game.hostiles.splice(0, Infinity, hive);
  const near = addUnit(game, 'drone', hive.x + 5, hive.z);
  const far = addUnit(game, 'drone', hive.x + 12, hive.z);
  tick(game, 8);
  assert(near.health <= 0);
  assert.equal(far.health, UNITS.drone.health);
});

test('aircraft in the middle of an attack run survive a save', () => {
  const game = newGame(3769694225);
  const enemy = [...game.factions.values()].find((colony) => colony !== game);
  game.diplomacy.beginIncident(game.country, enemy.country, 'declaration');
  game.diplomacy.proceedToWar(game.country, enemy.country);
  const { x, z } = enemy.home;
  const bomber = addUnit(game, 'bomber', x + 8, z);
  orderFactionAttack(game, [bomber], enemy.buildings[0]);
  bomber.health = 5000;
  tick(game, 20, () => bomber.pass);
  assert(bomber.pass);
  const { game: loaded } = loadGame(saveGame(game));
  const copy = loaded.units.find((unit) => unit.id === bomber.id);
  assert.deepEqual(copy.pass, bomber.pass);
  assert.equal(copy.order.target, loaded.factions.get(enemy.country).buildings[0]);
});
