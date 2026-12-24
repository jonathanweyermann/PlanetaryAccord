import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCORD_HOLD_TIME, RANKS, RELAY_INCOME, RESEARCH, UNITS, addUnit, createGame, distance, formationSlots, orderAttackMove, orderHold, orderResearch,
  production, setUnitOrder, unitArmor, unitDamage, updateGame, victoryProgress,
} from './world.mjs';
import { STANCE } from './diplomacy.mjs';

function battlefield({ war = true, ...options } = {}) {
  const game = createGame(7, {
    factions: [{ id: 'a', home: { x: 0, z: 0 }, controller: 'human' }, { id: 'b', home: { x: 60, z: 0 }, controller: 'human' }],
    gatherables: [], ...options,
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
function tick(game, seconds) { for (let left = Math.round(seconds / 0.05); left > 0; left--) updateGame(game, 0.05); }

test('attack-moving troops stop to fight what they meet, then carry on to their destination', () => {
  const { game, enemy } = battlefield();
  const squad = [[8, 8], [8, 9], [8, 10]].map(([x, z]) => addUnit(game, 'sentinel', x, z));
  const picket = addUnit(enemy, 'infantry', 18, 13);
  orderHold([picket]);
  assert.equal(orderAttackMove(game, squad, { x: 26, z: 9 }), null);
  tick(game, 5);
  assert.equal(picket.health, 0);
  assert(squad.some((unit) => unit.kills === 1));
  tick(game, 12);
  assert(squad.every((unit) => distance(unit, { x: 26, z: 9 }) < 3));
});

test('idle troops chase nearby intruders and return to their post, while held troops stay put', () => {
  for (const hold of [false, true]) {
    const { game, enemy } = battlefield();
    const guard = addUnit(game, 'infantry', 10, 10);
    const intruder = addUnit(enemy, 'scout', 16.5, 10);
    if (hold) orderHold([guard]);
    tick(game, 2);
    assert.equal(guard.x > 11, !hold);
    assert.equal(intruder.health < UNITS.scout.health, !hold);
    intruder.health = 0;
    tick(game, 6);
    assert(distance(guard, { x: 10, z: 10 }) < 0.6);
  }
});

test('idle troops do not chase across a border at peace', () => {
  const { game, enemy } = battlefield({ war: false });
  const guard = addUnit(game, 'infantry', 28, 10);
  addUnit(enemy, 'scout', 32, 10);
  tick(game, 3);
  assert(distance(guard, { x: 28, z: 10 }) < 0.1);
});

test('patrolling troops walk back and forth until told otherwise', () => {
  const { game } = battlefield();
  const guard = addUnit(game, 'skirmisher', 8, 10);
  orderAttackMove(game, [guard], { x: 16, z: 10 }, { patrol: true });
  tick(game, 1.7);
  assert(guard.x > 14);
  tick(game, 1.4);
  assert(guard.x < 13);
  tick(game, 1.9);
  assert(guard.x > 11);
  assert.equal(guard.order.kind, 'attackMove');
});

test('weapons pick armed threats over civilians, and siege guns pick structures', () => {
  const { game, enemy } = battlefield();
  const gun = addUnit(game, 'sentinel', 20, 10);
  const scout = addUnit(enemy, 'scout', 21.5, 10);
  const soldier = addUnit(enemy, 'infantry', 22.5, 10);
  tick(game, 0.1);
  assert(soldier.health < UNITS.infantry.health);
  assert.equal(scout.health, UNITS.scout.health);
  assert.equal(gun.shotTarget.x, soldier.x);
});

test('siege shells splash troops standing around the target', () => {
  const { game, enemy } = battlefield();
  addUnit(game, 'siege', 12, 10);
  const target = addUnit(enemy, 'infantry', 20, 10);
  const beside = addUnit(enemy, 'infantry', 20.9, 10);
  const clear = addUnit(enemy, 'infantry', 20, 15);
  orderHold([target, beside, clear]);
  tick(game, 0.1);
  assert(target.health < UNITS.infantry.health - 30);
  assert(beside.health < UNITS.infantry.health && beside.health > target.health);
  assert.equal(clear.health, UNITS.infantry.health);
});

test('every ground unit has a role: equal-cost groups beat what they are made to beat', () => {
  // Three tanks cost about as much as six light vehicles or Sentinels, or twelve Infantry.
  const groups = { infantry: 12, skirmisher: 6, sentinel: 6, vanguard: 3, siege: 3 };
  const winner = (a, b) => {
    const { game, enemy } = battlefield();
    const line = (colony, type, x) => Array.from({ length: groups[type] }, (_, index) =>
      addUnit(colony, type, x, 10 + (index - groups[type] / 2) * 1.5));
    const left = line(game, a, 21);
    const right = line(enemy, b, 39);
    orderAttackMove(game, left, { x: 39, z: 10 });
    orderAttackMove(enemy, right, { x: 21, z: 10 });
    const alive = (units) => units.some((unit) => unit.health > 0);
    for (let round = 0; round < 90 && alive(left) && alive(right); round++) tick(game, 1);
    return alive(left) && !alive(right) ? a : alive(right) && !alive(left) ? b : null;
  };
  for (const [strong, weak] of [['skirmisher', 'infantry'], ['skirmisher', 'siege'], ['vanguard', 'infantry'],
    ['vanguard', 'skirmisher'], ['vanguard', 'siege'], ['sentinel', 'vanguard']]) {
    assert.equal(winner(strong, weak), strong, `${strong} against ${weak}`);
  }
});

test('kills promote units, and rank and research both raise their figures', () => {
  const { game, enemy } = battlefield();
  const tank = addUnit(game, 'vanguard', 12, 10);
  for (let index = 0; index < 3; index++) addUnit(enemy, 'infantry', 15 + index * 0.9, 10);
  tick(game, 8);
  assert.equal(tank.kills, 3);
  assert.equal(RANKS[tank.rank].name, 'Veteran');
  const base = UNITS.vanguard.combat.damage;
  assert.equal(unitDamage(game, tank), base * RANKS[1].damage);
  game.research.add('ballistics');
  assert(unitDamage(game, tank) > base * RANKS[1].damage);
  game.research.add('plating');
  assert(unitArmor(game, tank) < RANKS[1].armor);
  assert.equal(enemy.stats.losses, 3);
  assert.equal(game.stats.kills, 3);
});

test('advanced research needs its predecessor', () => {
  const { game } = battlefield();
  game.buildings[0].tier = 3;
  for (const resource of Object.keys(game.resources)) game.resources[resource] = 1000;
  assert.match(orderResearch(game, 'ballistics2'), /Hardened Munitions/);
  game.research.add('ballistics');
  assert.equal(orderResearch(game, 'ballistics2'), null);
  assert(RESEARCH[game.researchProject.id].requires);
});

test('formations put armour ahead of guns along the line of advance', () => {
  const { game } = battlefield();
  const units = ['siege', 'infantry', 'vanguard', 'siege', 'infantry', 'vanguard', 'rover', 'vanguard', 'infantry']
    .map((type, index) => addUnit(game, type, 5 + index % 3, 10 + Math.floor(index / 3)));
  const slots = formationSlots(units, { x: 25, z: 11 });
  assert.equal(slots.size, units.length);
  const front = (type) => units.filter((unit) => unit.type === type).map((unit) => slots.get(unit).x);
  assert(Math.min(...front('vanguard')) >= Math.max(...front('siege')));
  const points = [...slots.values()];
  for (const [index, point] of points.entries()) for (const other of points.slice(index + 1)) assert(distance(point, other) > 0.9);
});

test('defeating every rival wins by conquest', () => {
  const { game, enemy } = battlefield();
  assert.equal(victoryProgress(game).defeated, 0);
  enemy.buildings[0].health = 0;
  tick(game, 0.1);
  assert.equal(game.victory.kind, 'conquest');
});

test('lasting friendship with every survivor signs the Planetary Accord, and a lapse resets the clock', () => {
  const { game } = battlefield({ war: false, diplomacy: { initialRelations: [{ a: 'a', b: 'b', state: STANCE.FRIENDLY, aToB: 40, bToA: 40 }] } });
  tick(game, ACCORD_HOLD_TIME - 5);
  assert(!game.victory);
  const pair = game.diplomacy.between('a', 'b');
  pair.state = STANCE.NEUTRAL;
  tick(game, 0.1);
  pair.state = STANCE.FRIENDLY;
  tick(game, 10);
  assert(!game.victory);
  assert(victoryProgress(game).accordHeld < 11);
  tick(game, ACCORD_HOLD_TIME);
  assert.equal(game.victory.kind, 'accord');
});

test('difficulty scales rival income but never the player’s', () => {
  const metal = (difficulty, id) => {
    const game = createGame(2220413130, { difficulty });
    const colony = game.factions.get(id);
    colony.nextDecision = Infinity;
    colony.units.length = 0;
    colony.buildings.push({ id: 999, factionId: id, type: 'mine', x: colony.home.x + 8, z: colony.home.z, biome: 'plains', progress: 1,
      health: 100, deposit: { id: 'x', amount: 1000 } });
    const before = colony.resources.metal;
    tick(game, 10);
    return colony.resources.metal - before;
  };
  assert(metal('hard', 'aurora') > metal('standard', 'aurora') * 1.2);
  assert.equal(metal('hard', 'player'), metal('standard', 'player'));
});

test('rivals give up on goals their units cannot reach instead of waiting there forever', () => {
  const game = createGame(2220413130);
  const colony = game.factions.get('meridian');
  const rover = colony.units.find(({ type }) => type === 'rover');
  const site = colony.supplySites.find(({ surface }) => surface > 0);
  // A sealed pocket around the deposit leaves no way in.
  const corner = (index) => ({ x: site.x + Math.cos(index * Math.PI / 4) * 5, z: site.z + Math.sin(index * Math.PI / 4) * 5 });
  for (let index = 0; index < 8; index++) {
    game.world.navigation.addStructure({ index }, { a: corner(index), b: corner(index + 1), radius: 0.6, kind: 'ridge' });
  }
  rover.order = { kind: 'harvest', deposit: site, x: site.x, z: site.z, remaining: 20 };
  rover.route = null;
  tick(game, 60);
  assert.notEqual(rover.order?.deposit, site);
  assert(colony.outOfReach.has(site));
});

test('a rival fleet bombards coastal structures it is at war with', () => {
  const game = createGame(3769694225, { testTier3: true, gatherables: [] });
  game.hostiles.length = 0;
  for (const colony of game.factions.values()) colony.nextDecision = Infinity;
  const { world } = game;
  const rival = [...game.factions.values()].find((colony) => colony !== game);
  game.knownFactions.add(rival.country);
  rival.knownFactions.add(game.country);
  game.diplomacy.between(game.country, rival.country).state = STANCE.WAR;
  game.units.length = 0;
  rival.units.length = 0;
  // Command itself stands out of range inland, so the fleet goes for a solar array on the shore.
  let heading;
  let shore = 34;
  const along = (radius) => ({ x: game.home.x + Math.cos(heading) * radius, z: game.home.z + Math.sin(heading) * radius });
  const openSea = () => [...Array(48).keys()].map((step) => step * Math.PI / 24).some((angle) => {
    heading = angle;
    return world.shoreDistance(along(shore).x, along(shore).z) < -6;
  });
  while (!openSea()) assert(++shore < 110, 'the colony has a coast');
  const anchorage = along(shore);
  while (world.shoreDistance(along(shore).x, along(shore).z) < 2.5) shore -= 0.5;
  const array = { ...game.buildings[0], ...along(shore), id: game.nextId++, type: 'solar', health: 110, tier: undefined };
  game.buildings.push(array);
  for (let index = 0; index < 4; index++) addUnit(rival, 'frigate', anchorage.x + index % 2 * 3, anchorage.z + (index >> 1) * 3);
  rival.nextDecision = 0;
  const fleet = [...rival.units];
  tick(game, 0.1);
  assert(fleet.every(({ order }) => order?.target === array), 'the squadron sails for the array');
  tick(game, 30);
  assert.equal(array.health, 0);
  assert(fleet.every((ship) => world.isWater(ship.x, ship.z)));
});

test('relays pay their holder until enemy troops drive them out', () => {
  const { game, enemy } = battlefield();
  const [relay] = game.world.outposts;
  Object.assign(relay, { x: 26, z: 14, owner: null });
  const rover = addUnit(game, 'rover', 24, 12);
  const before = production(game).metal;
  setUnitOrder(rover, { kind: 'capture', target: relay, remaining: 4 });
  tick(game, 6);
  assert.equal(relay.owner, 'a');
  assert(Math.abs(production(game).metal - before - RELAY_INCOME.metal) < 1e-9);
  // A defender on the spot keeps the relay running.
  rover.x = 5;
  const [guard, raider] = [addUnit(game, 'vanguard', 27, 16), addUnit(enemy, 'infantry', 28, 11)];
  orderHold([guard, raider]);
  raider.health = guard.health = 1e6;
  tick(game, 10);
  assert.equal(relay.owner, 'a');
  guard.health = 0;
  tick(game, 10);
  assert.equal(relay.owner, null);
});

test('rivals claim the relays near them', () => {
  const game = createGame(2220413130);
  tick(game, 300);
  const held = game.world.outposts.filter(({ owner }) => owner);
  assert(held.length >= 2, `${held.length} relays held`);
  assert(held.every(({ owner }) => owner !== game.country));
});
