import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMapFile, parseMapText, serializeMap, validateMap } from '../js/mapfile.js';

const valid = {
  format: 'btmap', version: 1, name: 'Example', width: 30, height: 34,
  sheet: { cols: 15, rows: 17 }, hexes: [{ c: 4, r: 7, t: 'building', e: 0, bh: 3, cf: 40 }],
};

test('map save parses back to identical sparse terrain data', () => {
  const map = { name: 'Lake', width: 30, height: 34, hexes: new Map([
    ['0,0', { t: 'clear', e: 0 }],
    ['2,4', { t: 'water2', e: 3 }],
    ['4,7', { t: 'building', e: 1, bh: 3, cf: 32 }],
  ]) };
  const text = formatMapFile(map);
  const { map: result, errors } = parseMapText(text);
  assert.deepEqual(errors, []);
  assert.equal(result.name, map.name);
  assert.deepEqual(result.hexes, new Map([['2,4', { t: 'water2', e: 3 }], ['4,7', { t: 'building', e: 1, bh: 3, cf: 32 }]]));
  assert.deepEqual(serializeMap(result), serializeMap(map));
});

test('map validator rejects required schema and bounds errors', () => {
  assert.deepEqual(validateMap(valid), []);
  const invalid = { ...valid, width: 0, version: 8, hexes: [{ c: 31, r: 0, t: 'lava', e: 6 }] };
  const errors = validateMap(invalid).join(' ');
  assert.match(errors, /version/);
  assert.match(errors, /width/);
  assert.match(errors, /bounds/);
  assert.match(errors, /terrain/);
  assert.match(errors, /elevation/);
});

test('buildings require valid height and CF; non-buildings reject building fields', () => {
  assert.match(validateMap({ ...valid, hexes: [{ c: 1, r: 1, t: 'building', e: 0, bh: 6, cf: -1 }] }).join(' '), /bh.*1 to 5.*cf.*non-negative/);
  assert.match(validateMap({ ...valid, hexes: [{ c: 1, r: 1, t: 'rough', e: 0, bh: 1 }] }).join(' '), /building fields/);
});

test('map validator rejects duplicates and parser ignores unknown fields', () => {
  const duplicate = { ...valid, hexes: [{ c: 1, r: 2, t: 'rough', e: 0 }, { c: 1, r: 2, t: 'rough', e: 0 }] };
  assert.match(validateMap(duplicate).join(' '), /duplicates/);
  const { map, errors } = parseMapText(JSON.stringify({ ...valid, extra: true, hexes: [{ c: 1, r: 2, t: 'rough', e: 0, extra: 'ignored' }] }));
  assert.deepEqual(errors, []);
  assert.deepEqual(map.hexes.get('1,2'), { t: 'rough', e: 0 });
});

test('parser returns human-readable errors for invalid JSON and oversized files', () => {
  assert.match(parseMapText('{').errors.join(' '), /valid JSON/);
  assert.match(parseMapText(' '.repeat(1024 * 1024 + 1)).errors.join(' '), /1 MB/);
});
