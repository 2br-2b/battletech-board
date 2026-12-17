import test from 'node:test';
import assert from 'node:assert/strict';
import { measureHexes, traceLineOfSight, lineDetails } from '../js/tools.js';
import { distance } from '../js/hex.js';

test('measure returns cube distance and ordered centre path', () => {
  const a = { col: 1, row: 2 };
  const b = { col: 7, row: 9 };
  const result = measureHexes(a, b);
  assert.equal(result.distance, distance(a, b));
  assert.equal(result.hexes.length, result.distance + 1);
  assert.deepEqual(result.hexes[0], a);
  assert.deepEqual(result.hexes.at(-1), b);
});

test('LOS handles identical and adjacent endpoints without ambiguity', () => {
  const a = { col: 3, row: 4 };
  assert.deepEqual(traceLineOfSight(a, a), { crossed: [a], ambiguous: [], path: [a] });
  const b = { col: 4, row: 4 };
  const result = traceLineOfSight(a, b);
  assert.deepEqual(result.crossed, [a, b]);
  assert.deepEqual(result.ambiguous, []);
});

test('LOS detects boundary ambiguity on a horizontal center ray', () => {
  const result = traceLineOfSight({ col: 0, row: 0 }, { col: 4, row: 0 });
  assert.ok(result.crossed.length > 0);
  assert.ok(result.ambiguous.length > 0);
  assert.ok(result.path.length >= result.crossed.length);
});

test('LOS returns terrain and elevation details in path order', () => {
  const map = { hexes: new Map([['1,1', { t: 'building', e: 2, bh: 3, cf: 40 }]]) };
  assert.deepEqual(lineDetails(map, [{ col: 1, row: 1 }]), [{ col: 1, row: 1, t: 'building', e: 2, bh: 3 }]);
});
