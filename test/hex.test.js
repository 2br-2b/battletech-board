import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, fromCube, hexToPixel, label, lineHexes, neighbors, pixelToHex, toCube } from '../js/hex.js';

const sameHex = (a, b) => a.col === b.col && a.row === b.row;

test('odd-q coordinates round-trip through cube coordinates and labels', () => {
  for (let col = 0; col < 30; col += 1) {
    for (let row = 0; row < 34; row += 1) {
      const hex = { col, row };
      assert.deepEqual(fromCube(toCube(hex)), hex);
      assert.equal(label(hex), `${String(col + 1).padStart(2, '0')}${String(row + 1).padStart(2, '0')}`);
    }
  }
  assert.equal(label({ col: 0, row: 0 }), '0101');
  assert.equal(label({ col: 29, row: 33 }), '3034');
});

test('neighbors and distance use the six hex directions', () => {
  const origin = { col: 8, row: 12 };
  const around = neighbors(origin);
  assert.equal(around.length, 6);
  assert.equal(new Set(around.map(h => `${h.col},${h.row}`)).size, 6);
  for (const hex of around) assert.equal(distance(origin, hex), 1);
  assert.equal(distance(origin, origin), 0);
  assert.equal(distance({ col: 0, row: 0 }, { col: 4, row: 3 }), 5);
});

test('pixel conversions round-trip every default-board hex', () => {
  const size = 19;
  const origin = { x: 600, y: 450 };
  for (let col = 0; col < 30; col += 1) {
    for (let row = 0; row < 34; row += 1) {
      const hex = { col, row };
      assert.ok(sameHex(pixelToHex(hexToPixel(hex, size, origin), size, origin), hex));
    }
  }
});

test('lineHexes includes endpoints, same-hex and adjacent cases', () => {
  const start = { col: 4, row: 5 };
  assert.deepEqual(lineHexes(start, start), [start]);
  const end = neighbors(start)[0];
  const line = lineHexes(start, end);
  assert.equal(line.length, 2);
  assert.ok(sameHex(line[0], start));
  assert.ok(sameHex(line[1], end));
});

test('lineHexes is ordered and remains a contiguous shortest path', () => {
  const start = { col: 2, row: 3 };
  const end = { col: 9, row: 12 };
  const line = lineHexes(start, end);
  assert.equal(line.length, distance(start, end) + 1);
  assert.ok(sameHex(line[0], start));
  assert.ok(sameHex(line.at(-1), end));
  for (let i = 1; i < line.length; i += 1) assert.equal(distance(line[i - 1], line[i]), 1);
});

test('cube coordinates reject points outside the cube plane', () => {
  assert.throws(() => fromCube({ x: 1, y: 0, z: 0 }), /sum to zero/);
});
