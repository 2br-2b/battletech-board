import test from 'node:test';
import assert from 'node:assert/strict';
import { cloneMap, createPaintTool, terrainChanges } from '../js/painttool.js';
import { createMap, getHex, setHex } from '../js/mapeditor.js';

function setup(tool, overrides = {}) {
  const controls = {
    tool: { value: tool },
    terrain: { value: 'heavyWoods' },
    elevation: { value: '2' },
    mode: { value: 'both' },
    height: { value: '3' },
    cf: { value: '40' },
    ...overrides,
  };
  const map = createMap('Test', 6, 6);
  const events = { changes: 0, notes: [] };
  const paint = createPaintTool({ controls, getMap: () => map, onChange: () => { events.changes += 1; }, notify: note => events.notes.push(note) });
  return { controls, map, events, paint };
}

const hex = (col, row) => ({ col, row });

test('a stroke paints each hex once even when the pointer reports the same hex repeatedly', () => {
  const { map, events, paint } = setup('paint');
  paint.start(hex(1, 1));
  paint.move(hex(1, 1));
  paint.move(hex(1, 1));
  paint.move(hex(2, 1));
  paint.end(hex(2, 1));
  assert.equal(events.changes, 2);
  assert.deepEqual(getHex(map, 1, 1), { t: 'heavyWoods', e: 2 });
  assert.equal(getHex(map, 2, 1).t, 'heavyWoods');
});

test('the next stroke may paint the hex the previous one ended on', () => {
  const { events, paint } = setup('paint');
  paint.start(hex(1, 1));
  paint.end(hex(1, 1));
  paint.start(hex(1, 1));
  assert.equal(events.changes, 2);
});

test('rectangle and fill act on start/end, not while moving', () => {
  const rectangle = setup('rectangle');
  rectangle.paint.start(hex(0, 0));
  rectangle.paint.move(hex(2, 2));
  assert.equal(rectangle.events.changes, 0);
  rectangle.paint.end(hex(1, 1));
  assert.equal(rectangle.events.changes, 1);
  assert.deepEqual(rectangle.events.notes, ['Filled 4 hexes.']);

  const fill = setup('fill');
  fill.paint.start(hex(0, 0));
  assert.deepEqual(fill.events.notes, ['Filled 36 connected hexes.']);
});

test('eyedropper copies terrain, elevation and building fields into the controls without editing the map', () => {
  const { controls, map, events, paint } = setup('eyedropper');
  setHex(map, 3, 3, { t: 'building', e: 1, bh: 4, cf: 60 });
  paint.start(hex(3, 3));
  assert.equal(controls.terrain.value, 'building');
  assert.equal(controls.elevation.value, '1');
  assert.equal(controls.height.value, '4');
  assert.equal(controls.cf.value, '60');
  assert.equal(events.changes, 0);
});

test('pan mode is reported so the page can let the camera move instead', () => {
  assert.equal(setup('pan').paint.isPanning(), true);
  assert.equal(setup('paint').paint.isPanning(), false);
});

test('terrainChanges lists only differing hexes, treating a missing hex as clear', () => {
  const live = createMap('Test', 6, 6);
  setHex(live, 1, 1, { t: 'rough', e: 0 });
  setHex(live, 2, 2, { t: 'water1', e: 1 });
  const scratch = cloneMap(live);
  setHex(scratch, 1, 1, { t: 'clear', e: 0 });
  setHex(scratch, 4, 4, { t: 'building', e: 0, bh: 2, cf: 30 });
  const changes = terrainChanges(live, scratch);
  assert.equal(changes.length, 2);
  assert.deepEqual(changes.find(change => change.c === 1), { c: 1, r: 1, t: 'clear', e: 0 });
  assert.deepEqual(changes.find(change => change.c === 4), { c: 4, r: 4, t: 'building', e: 0, bh: 2, cf: 30 });
  assert.deepEqual(terrainChanges(live, cloneMap(live)), []);
});

test('cloneMap copies hexes so painting the clone leaves the original alone', () => {
  const map = createMap('Test', 4, 4);
  setHex(map, 1, 1, { t: 'rough', e: 0 });
  const copy = cloneMap(map);
  setHex(copy, 1, 1, { t: 'water1', e: 0 });
  assert.equal(getHex(map, 1, 1).t, 'rough');
});
