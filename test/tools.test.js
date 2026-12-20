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

// Board hexes are flat-topped, so a column is a screen-vertical line through hex centres, and a screen-horizontal
// line between two same-row hexes runs along hex sides. A 60° line along sides cannot join two hex centres,
// so the diagonal case pins the nearest centre-to-centre diagonal instead (30° from horizontal).
// Official rule (Total Warfare, "LOS Exactly Between Two Hexes"): when the line passes exactly between two hexes, the player controlling the target decides which of the two lies along the LOS.
// The result's `ambiguous` list holds those hexes, two per edge step.
const keys = hexes => hexes.map(hex => `${hex.col},${hex.row}`);

test('LOS down a column crosses only hex centres, with no ambiguity', () => {
  const result = traceLineOfSight({ col: 2, row: 5 }, { col: 2, row: 10 });
  assert.deepEqual(keys(result.crossed), ['2,5', '2,6', '2,7', '2,8', '2,9', '2,10']);
  assert.deepEqual(result.ambiguous, []);
});

test('LOS along a row runs on hex sides: each step leaves a pair of defender's-choice hexes', () => {
  const result = traceLineOfSight({ col: 2, row: 5 }, { col: 8, row: 5 });
  assert.deepEqual(keys(result.crossed), ['2,5', '4,5', '6,5', '8,5']);
  assert.deepEqual(keys(result.ambiguous), ['3,6', '3,5', '5,6', '5,5', '7,6', '7,5']);
});

test('LOS on a centre-to-centre diagonal has no defender's-choice hexes', () => {
  const result = traceLineOfSight({ col: 2, row: 5 }, { col: 6, row: 7 });
  assert.deepEqual(keys(result.crossed), ['2,5', '3,6', '4,6', '5,7', '6,7']);
  assert.deepEqual(result.ambiguous, []);
});

test('LOS never lists a hex as both crossed and defender's choice', () => {
  for (const [a, b] of [[{ col: 0, row: 0 }, { col: 9, row: 3 }], [{ col: 5, row: 8 }, { col: 1, row: 2 }], [{ col: 2, row: 5 }, { col: 8, row: 5 }]]) {
    const result = traceLineOfSight(a, b);
    const crossed = new Set(keys(result.crossed));
    assert.ok(keys(result.ambiguous).every(key => !crossed.has(key)));
  }
});
