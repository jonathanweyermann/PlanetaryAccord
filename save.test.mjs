import test from 'node:test';
import assert from 'node:assert/strict';
import { STANCE } from './diplomacy.mjs';
import { loadGame, newGame, saveGame } from './save.mjs';
import { addUnit, orderAttackMove, orderHarvestPatrol, updateGame } from './world.mjs';

function tick(game, seconds) { for (let left = Math.round(seconds / 0.05); left > 0; left--) updateGame(game, 0.05); }
function summary(game) {
  return JSON.stringify([...game.factions.values()].map((colony) => [colony.country, colony.resources, colony.population, [...colony.research],
    colony.lastAction, colony.units.map(({ id, type, x, z, health, order }) => [id, type, x, z, health, order?.kind]),
    colony.buildings.map(({ id, type, x, z, health, progress }) => [id, type, x, z, health, progress])])
    .concat([game.hostiles.map(({ x, z, health }) => [x, z, health]), game.world.harvestedGatherables.length, game.world.shells.length]));
}

test('a restored colony plays on exactly like the one that was saved', () => {
  const options = { difficulty: 'hard' };
  const game = newGame(2220413130, options);
  const rival = game.factions.get('drift');
  game.diplomacy.between(game.country, 'drift').state = STANCE.WAR;
  for (let index = 0; index < 4; index++) {
    addUnit(game, index ? 'vanguard' : 'siege', game.home.x - 9, game.home.z + index * 2);
    addUnit(rival, 'vanguard', game.home.x - 19, game.home.z + index * 2);
  }
  orderAttackMove(game, game.units, { x: game.home.x - 20, z: game.home.z + 4 });
  const { x, z } = game.home;
  orderHarvestPatrol(game, [game.units[0]], { minX: x - 12, maxX: x + 12, minZ: z - 12, maxZ: z + 12 });
  tick(game, 4);
  const chosen = new Set([1, 2]);
  const text = saveGame(game, options, { chosen });
  const restored = loadGame(text);
  assert.deepEqual(restored.extras.chosen, chosen);
  assert.equal(restored.game.world.difficulty.name, 'Hard');
  assert.notEqual(restored.game, game);
  assert.equal(summary(restored.game), summary(game));
  tick(game, 60);
  tick(restored.game, 60);
  assert.equal(summary(restored.game), summary(game));
  // A loaded game can itself be saved again.
  assert.equal(summary(loadGame(saveGame(restored.game, options)).game), summary(game));
});

test('saves from another version are refused', () => {
  const save = JSON.parse(saveGame(newGame(5)));
  assert.throws(() => loadGame(JSON.stringify({ ...save, version: 0 })), /another version/);
  assert.throws(() => loadGame(JSON.stringify({ ...save, origins: 3 })), /another version/);
});
