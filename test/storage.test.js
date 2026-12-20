import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createAutosaver, readGameAutosave, supportsFileAutosave } from '../js/storage.js';
import { addSeat, createGame, serializeGame } from '../js/state.js';
import { createMap } from '../js/mapeditor.js';

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    writes: 0,
    failing: false,
    getItem(key) { return key in data ? data[key] : null; },
    setItem(key, value) {
      if (this.failing) throw new Error('quota');
      this.writes += 1;
      data[key] = value;
    },
  };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('autosave debounces a burst of changes into one write of the latest text', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.localStorage = fakeStorage();
  let text = 'a';
  const results = [];
  const saver = createAutosaver('k', () => text, ok => results.push(ok));
  saver.schedule();
  text = 'b';
  saver.schedule();
  text = 'c';
  saver.schedule();
  mock.timers.tick(499);
  assert.equal(localStorage.writes, 0);
  mock.timers.tick(1);
  await settle();
  assert.equal(localStorage.writes, 1);
  assert.equal(localStorage.data.k, 'c');
  assert.deepEqual(results, [true]);
  mock.timers.reset();
});

test('flush writes a pending change at once and does nothing when idle', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.localStorage = fakeStorage();
  const saver = createAutosaver('k', () => 'now', () => {});
  saver.flush();
  await settle();
  assert.equal(localStorage.writes, 0);
  saver.schedule();
  saver.flush();
  await settle();
  assert.equal(localStorage.writes, 1);
  mock.timers.tick(1000);
  await settle();
  assert.equal(localStorage.writes, 1);
  mock.timers.reset();
});

test('a failed write reports false so the page can warn the host', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.localStorage = fakeStorage();
  localStorage.failing = true;
  const results = [];
  const saver = createAutosaver('k', () => 'x', ok => results.push(ok));
  saver.schedule();
  mock.timers.tick(500);
  await settle();
  assert.deepEqual(results, [false]);
  mock.timers.reset();
});

test('the file mirror receives the same text, and its failure also reports false', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.localStorage = fakeStorage();
  const mirrored = [];
  const results = [];
  const saver = createAutosaver('k', () => 'text', ok => results.push(ok));
  saver.setMirror(async value => { mirrored.push(value); });
  saver.schedule();
  mock.timers.tick(500);
  await settle();
  assert.deepEqual(mirrored, ['text']);
  saver.setMirror(async () => { throw new Error('disk'); });
  saver.schedule();
  mock.timers.tick(500);
  await settle();
  assert.deepEqual(results, [true, false]);
  assert.equal(localStorage.data.k, 'text');
  mock.timers.reset();
});

test('readGameAutosave returns null when nothing or garbage is stored, and the game when valid', () => {
  globalThis.localStorage = fakeStorage();
  assert.equal(readGameAutosave(), null);
  localStorage.data['btbrd.game.v1'] = 'not json';
  assert.equal(readGameAutosave().game, null);
  const game = addSeat(createGame(createMap('Test', 5, 5), 'K7M2Q'), 1, 'Host', 'tok');
  localStorage.data['btbrd.game.v1'] = serializeGame(game, { keepTokens: true });
  const result = readGameAutosave();
  assert.equal(result.game.roomCode, 'K7M2Q');
  assert.equal(result.game.seats[0].token, 'tok');
});

test('file autosave is unavailable without the File System Access API', () => {
  globalThis.window = {};
  assert.equal(supportsFileAutosave(), false);
  globalThis.window = { showSaveFilePicker() {} };
  assert.equal(supportsFileAutosave(), true);
});

test('exported saves drop tokens and names unless asked to keep them', () => {
  const game = addSeat(createGame(createMap('Test', 5, 5), 'K7M2Q'), 2, 'Pat', 'secret');
  const stripped = JSON.parse(serializeGame(game));
  assert.deepEqual(stripped.seats.map(seat => [seat.token, seat.playerName, seat.connected]), [['', '', false]]);
  assert.equal(JSON.parse(serializeGame(game, { keepTokens: true })).seats[0].token, 'secret');
});
