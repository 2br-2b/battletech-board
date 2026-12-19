import { DEFAULT_CLIMATE } from './climates.js';
import { MAX_MAP_SIZE, MIN_MAP_SIZE } from './config.js';
import { isInsideMap, neighbors } from './hex.js';

export function createMap(name = 'Untitled map', width = 30, height = 34) {
  return { name, width, height, hexes: new Map(), climate: DEFAULT_CLIMATE };
}

export function getHex(map, col, row) {
  return map.hexes.get(`${col},${row}`) ?? { t: 'clear', e: 0 };
}

function normalizeHex(value) {
  const result = { t: value.t, e: value.e };
  if (value.t === 'building') {
    result.bh = value.bh ?? 1;
    result.cf = value.cf ?? 40;
  }
  return result;
}

export function setHex(map, col, row, value) {
  if (!isInsideMap({ col, row }, map.width, map.height)) return false;
  const normalized = normalizeHex(value);
  if (normalized.t === 'clear' && normalized.e === 0) map.hexes.delete(`${col},${row}`);
  else map.hexes.set(`${col},${row}`, normalized);
  return true;
}

export function eraseHex(map, col, row) {
  return setHex(map, col, row, { t: 'clear', e: 0 });
}

export function paintHex(map, col, row, brush, mode = 'both') {
  if (!isInsideMap({ col, row }, map.width, map.height)) return false;
  const current = getHex(map, col, row);
  const next = { ...current };
  if (mode === 'terrain' || mode === 'both') {
    next.t = brush.t;
    if (next.t === 'building') {
      next.bh = brush.bh ?? 1;
      next.cf = brush.cf ?? 40;
    } else {
      delete next.bh;
      delete next.cf;
    }
  }
  if (mode === 'elevation' || mode === 'both') next.e = brush.e;
  return setHex(map, col, row, next);
}

function sameFillSource(a, b) {
  return a.t === b.t && a.e === b.e;
}

export function floodFill(map, startCol, startRow, brush, mode = 'both') {
  if (!isInsideMap({ col: startCol, row: startRow }, map.width, map.height)) return 0;
  const source = getHex(map, startCol, startRow);
  const queue = [{ col: startCol, row: startRow }];
  const visited = new Set();
  let changed = 0;
  while (queue.length) {
    const current = queue.pop();
    const key = `${current.col},${current.row}`;
    if (visited.has(key) || !isInsideMap(current, map.width, map.height)) continue;
    visited.add(key);
    const value = getHex(map, current.col, current.row);
    if (!sameFillSource(source, value)) continue;
    paintHex(map, current.col, current.row, brush, mode);
    changed += 1;
    queue.push(...neighbors(current));
  }
  return changed;
}

export function fillRectangle(map, first, last, brush, mode = 'both') {
  const minCol = Math.min(first.col, last.col);
  const maxCol = Math.max(first.col, last.col);
  const minRow = Math.min(first.row, last.row);
  const maxRow = Math.max(first.row, last.row);
  let changed = 0;
  for (let col = minCol; col <= maxCol; col += 1) {
    for (let row = minRow; row <= maxRow; row += 1) {
      if (paintHex(map, col, row, brush, mode)) changed += 1;
    }
  }
  return changed;
}

export function resizeMap(map, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height)
      || width < MIN_MAP_SIZE || width > MAX_MAP_SIZE
      || height < MIN_MAP_SIZE || height > MAX_MAP_SIZE) {
    throw new RangeError(`Map dimensions must be integers from ${MIN_MAP_SIZE} to ${MAX_MAP_SIZE}.`);
  }
  for (const key of map.hexes.keys()) {
    const [col, row] = key.split(',').map(Number);
    if (col >= width || row >= height) map.hexes.delete(key);
  }
  map.width = width;
  map.height = height;
  return map;
}
