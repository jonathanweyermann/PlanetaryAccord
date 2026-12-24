import test from 'node:test';
import assert from 'node:assert/strict';
import { STANCE } from './diplomacy.mjs';
import { PERSONALITIES, ambition, intrusionScore } from './diplomacy-ai.mjs';
import { addUnit, createGame, distance, matchup, orderFactionAttack, setUnitOrder, territoryOwner, unitClearance, updateGame } from './world.mjs';

function tick(game, seconds, step = 0.05) { for (let left = Math.round(seconds / step); left > 0; left--) updateGame(game, step); }
function rivals(controllers = ['human', 'human'], options = {}) {
  const game = createGame(7, {
    factions: controllers.map((controller, index) => ({ id: 'ab'[index], home: { x: index * 60, z: 0 }, controller, personality: 'militaristic' })),
    gatherables: [], ...options,
  });
  game.hostiles.length = 0;
  return { game, enemy: game.factions.get('b') };
}

test('trails let rovers reach the deposits and relay of every colony, even in deep forest', () => {
  for (const seed of [2220413130, 3576916120, 922480359]) {
    const { world, factions } = createGame(seed);
    const lost = [];
    let sites = 0;
    for (const { home, country } of factions.values()) {
      for (const site of [...world.deposits, ...world.outposts]) {
        if (territoryOwner(world, site) !== country) continue;
        sites++;
        const start = { x: home.x - 3.4, z: home.z + 2.2 };
        if (!world.navigation.route(start, site, unitClearance('rover'), 2.2, null, null, null, false).reaches) lost.push(site.id);
      }
    }
    assert(sites > 25);
    assert(lost.length <= 1, `seed ${seed}: ${lost.length} of ${sites} sites are cut off: ${lost}`);
  }
});

test('AI colonies grow instead of sitting on one mine', () => {
  const game = createGame(2220413130);
  tick(game, 540, 0.1);
  for (const colony of [...game.factions.values()].filter(({ controller }) => controller === 'ai')) {
    const working = (type) => colony.buildings.filter((building) => building.type === type && building.progress === 1).length;
    assert(working('mine') >= 2, `${colony.name} runs ${working('mine')} mine(s)`);
    assert.equal(colony.buildings[0].tier, 2, `${colony.name} has not upgraded Command`);
  }
});

test('ambition grows with peace, wealth and temperament, and waits for the settling-in period', () => {
  const { game } = rivals(['ai', 'ai'], { diplomacy: { settlementGrace: 100 } });
  const { diplomacy } = game;
  const leader = (personality, metal = 0) => ({ personality: PERSONALITIES[personality], resources: { metal } });
  diplomacy.time = 90;
  assert.equal(ambition(diplomacy, leader('militaristic', 9000)), 0);
  diplomacy.time = 700;
  assert(ambition(diplomacy, leader('militaristic')) > ambition(diplomacy, leader('balanced')));
  assert(ambition(diplomacy, leader('balanced')) > ambition(diplomacy, leader('commercial')));
  assert(ambition(diplomacy, leader('commercial', 6000)) > ambition(diplomacy, leader('commercial')));
});

test('an old agreement no longer rules out war forever', () => {
  const { game } = rivals(['ai', 'ai'], { diplomacy: { settlementGrace: 0 } });
  const { diplomacy } = game;
  diplomacy.between('a', 'b').views.get('a').agreements = 1;
  diplomacy.time = 120;
  assert.equal(intrusionScore(diplomacy, 'a', 'b'), -Infinity);
  diplomacy.time = 3600;
  assert(intrusionScore(diplomacy, 'a', 'b') > -Infinity);
});

test('a rover cannot keep a fallen Command alive under fire', () => {
  const { game, enemy } = rivals();
  game.diplomacy.between('a', 'b').state = STANCE.WAR;
  game.units.length = enemy.units.length = 0;
  const [command] = enemy.buildings;
  command.health = 60;
  const mechanic = addUnit(enemy, 'rover', 63, 0);
  setUnitOrder(mechanic, { kind: 'repair', building: command });
  const tanks = [-1.5, 0, 1.5].map((z) => addUnit(game, 'vanguard', 53.5, z));
  orderFactionAttack(game, tanks, command);
  tick(game, 40);
  assert.equal(mechanic.health, 0);
  assert(enemy.defeat);
  assert.equal(game.stats.razed, 1);
});

test('weapon match-ups apply to units only', () => {
  assert(matchup({ type: 'sentinel' }, { type: 'vanguard' }) > 1);
  assert(matchup({ type: 'siege' }, { type: 'infantry' }) < 1);
  assert.equal(matchup({ type: 'siege' }, { type: 'mine', progress: 1 }), 1);
  assert.equal(matchup({ type: 'skirmisher' }, { kind: 'reptile' }), 1);
});
