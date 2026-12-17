import test from 'node:test';
import assert from 'node:assert/strict';
import { createMap, fillRectangle, floodFill, getHex, paintHex, resizeMap, setHex } from '../js/mapeditor.js';

test('painting supports independent terrain and elevation modes', () => {
  const map = createMap();
  paintHex(map, 2, 3, { t: 'heavyWoods', e: 4 });
  paintHex(map, 2, 3, { t: 'water2', e: 1 }, 'elevation');
  assert.deepEqual(getHex(map, 2, 3), { t: 'heavyWoods', e: 1 });
  paintHex(map, 2, 3, { t: 'building', e: 2, bh: 5, cf: 88 });
  assert.deepEqual(getHex(map, 2, 3), { t: 'building', e: 2, bh: 5, cf: 88 });
  paintHex(map, 2, 3, { t: 'clear', e: 2 }, 'terrain');
  assert.deepEqual(getHex(map, 2, 3), { t: 'clear', e: 2 });
});

test('flood fill follows contiguous terrain/elevation and respects board edges', () => {
  const map = createMap('Fill', 4, 3);
  setHex(map, 1, 1, { t: 'rough', e: 0 });
  setHex(map, 2, 1, { t: 'rough', e: 0 });
  setHex(map, 3, 1, { t: 'rough', e: 2 });
  assert.equal(floodFill(map, 1, 1, { t: 'lightWoods', e: 1 }), 2);
  assert.deepEqual(getHex(map, 3, 1), { t: 'rough', e: 2 });
});

test('rectangle fill uses inclusive corners and clips to the map', () => {
  const map = createMap('Rect', 3, 2);
  assert.equal(fillRectangle(map, { col: -1, row: 0 }, { col: 1, row: 1 }, { t: 'water1', e: 0 }), 4);
  assert.deepEqual(getHex(map, 1, 1), { t: 'water1', e: 0 });
});

test('resize removes only out-of-range terrain and enforces dimensions', () => {
  const map = createMap('Resize', 4, 4);
  setHex(map, 1, 1, { t: 'rough', e: 0 });
  setHex(map, 3, 3, { t: 'rough', e: 0 });
  resizeMap(map, 2, 2);
  assert.deepEqual([...map.hexes.keys()], ['1,1']);
  assert.throws(() => resizeMap(map, 0, 2), /dimensions/);
});
