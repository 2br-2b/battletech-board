import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, addSeat, reduceGame, serializeGame, parseGameText, canChange, getTerrain } from '../js/state.js';
import { rotateFacing, movementSquare, modifierForMode } from '../js/pieces.js';

function gameWithSeats() {
  let game = createGame({ name: 'Test', width: 5, height: 5, hexes: new Map([['2,2', { t: 'building', e: 1, bh: 2, cf: 40 }]]) }, 'K7M2Q');
  game = addSeat(game, 1, 'Alex', 'secret-a');
  return addSeat(game, 2, 'Bo', 'secret-b');
}

test('host and owners can edit their own items; other seats and spectators cannot', () => {
  const game = gameWithSeats();
  const owned = reduceGame(game, { type: 'pieceAdd', name: 'Atlas', c: 0, r: 0 }, { seat: 1 });
  assert.equal(canChange({ seat: 1 }, owned.pieces[0]), true);
  assert.equal(canChange({ seat: 2 }, owned.pieces[0]), false);
  assert.equal(canChange({ host: true }, owned.pieces[0]), true);
  assert.throws(() => reduceGame(owned, { type: 'pieceMove', id: 'p1', c: 1, r: 0 }, { seat: 2 }), /cannot edit/);
  assert.throws(() => reduceGame(owned, { type: 'pieceAdd', c: 1, r: 1 }, {}), /cannot edit/);
});

test('piece movement validates bounds and prevents stacking; marker may share a piece hex', () => {
  let game = gameWithSeats();
  game = reduceGame(game, { type: 'pieceAdd', name: 'Atlas', c: 1, r: 1 }, { seat: 1 });
  game = reduceGame(game, { type: 'markerAdd', name: 'Minefield', c: 1, r: 1 }, { seat: 2 });
  assert.throws(() => reduceGame(game, { type: 'pieceAdd', c: 1, r: 1 }, { seat: 2 }), /already occupies/);
  assert.throws(() => reduceGame(game, { type: 'pieceMove', id: 'p1', c: -1, r: 0 }, { seat: 1 }), /outside/);
  assert.equal(game.markers.length, 1);
});

test('movement mode defaults and attack modifier auto-fill are editable', () => {
  let game = gameWithSeats();
  game = reduceGame(game, { type: 'pieceAdd', name: 'Atlas', c: 1, r: 1 }, { seat: 1 });
  assert.deepEqual(game.pieces[0], { id: 'p1', seat: 1, name: 'Atlas', c: 1, r: 1, facing: 0, mode: 'none', tmm: 0, attackMod: 0 });
  game = reduceGame(game, { type: 'pieceUpdate', id: 'p1', fields: { mode: 'jump' } }, { seat: 1 });
  assert.equal(game.pieces[0].attackMod, 3);
  game = reduceGame(game, { type: 'pieceUpdate', id: 'p1', fields: { attackMod: -1, tmm: 9, facing: 5 } }, { seat: 1 });
  assert.deepEqual([game.pieces[0].attackMod, game.pieces[0].tmm, game.pieces[0].facing], [-1, 9, 5]);
  assert.equal(modifierForMode('prone'), 2);
});

test('piece and marker limits, name lengths, and marker descriptions are enforced', () => {
  let game = gameWithSeats();
  for (let i = 0; i < 12; i += 1) game = reduceGame(game, { type: 'pieceAdd', name: 'x'.repeat(28), c: i % 5, r: Math.floor(i / 5) }, { seat: 1 });
  assert.equal(game.pieces[0].name.length, 24);
  assert.throws(() => reduceGame(game, { type: 'pieceAdd', c: 4, r: 4 }, { seat: 1 }), /12 pieces/);
  for (let i = 0; i < 12; i += 1) game = reduceGame(game, { type: 'markerAdd', name: 'Marker', c: i % 5, r: 2 + Math.floor(i / 5), description: 'd'.repeat(520) }, { seat: 2 });
  assert.equal(game.markers[0].description.length, 500);
  assert.throws(() => reduceGame(game, { type: 'markerAdd', c: 4, r: 4 }, { seat: 2 }), /12 markers/);
});

test('host-only terrain edits preserve building maximum CF and clamp current CF', () => {
  const game = gameWithSeats();
  assert.throws(() => reduceGame(game, { type: 'terrainSet', hexes: [{ c: 2, r: 2, t: 'building', e: 1, bh: 2, cf: 20 }] }, { seat: 1 }), /Only the host/);
  const terrainChanged = reduceGame(game, { type: 'terrainSet', hexes: [{ c: 2, r: 2, t: 'building', e: 1, bh: 3, cf: 30 }] }, { host: true });
  assert.deepEqual(getTerrain(terrainChanged.map, 2, 2), { t: 'building', e: 1, bh: 3, cf: 30, cfMax: 40 });
  const damaged = reduceGame(terrainChanged, { type: 'buildingCf', c: 2, r: 2, cf: 10 }, { host: true });
  assert.equal(getTerrain(damaged.map, 2, 2).cf, 10);
  assert.throws(() => reduceGame(damaged, { type: 'buildingCf', c: 2, r: 2, cf: 45 }, { host: true }), /from 0 to 40/);
});

test('game save serializes and restores complete state; malformed saves are rejected', () => {
  let game = gameWithSeats();
  game = reduceGame(game, { type: 'pieceAdd', name: 'Atlas', c: 0, r: 0 }, { seat: 1 });
  game = reduceGame(game, { type: 'markerAdd', name: 'Objective', description: 'north ridge', c: 0, r: 0 }, { seat: 2 });
  const { game: restored, errors } = parseGameText(serializeGame(game));
  assert.deepEqual(errors, []);
  assert.equal(restored.roomCode, 'K7M2Q');
  assert.deepEqual(restored.pieces, game.pieces);
  assert.deepEqual(restored.markers, game.markers);
  assert.deepEqual(getTerrain(restored.map, 2, 2), getTerrain(game.map, 2, 2));
  assert.ok(parseGameText('{').errors.length);
  assert.ok(parseGameText(JSON.stringify({ ...JSON.parse(serializeGame(game)), pieces: [{ id: 'bad' }] })).errors.length);
});

test('facing rotates in both directions across all six values and TMM appearance follows mode', () => {
  assert.equal(rotateFacing(0, -1), 5);
  assert.equal(rotateFacing(5, 1), 0);
  assert.equal(movementSquare('walk', 1).fill, '#ffffff');
  assert.equal(movementSquare('run', 2).text, '#ffffff');
  assert.equal(movementSquare('none', 0), null);
});
