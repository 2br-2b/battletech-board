import { MAX_MAP_SIZE, MIN_MAP_SIZE } from './config.js';

const SQRT3 = Math.sqrt(3);

export function toCube({ col, row }) {
  if (!Number.isInteger(col) || !Number.isInteger(row)) throw new TypeError('col and row must be integers');
  const x = col;
  const z = row - Math.floor((col + 1) / 2);
  return { x, y: -x - z, z };
}

export function fromCube({ x, y, z }) {
  if (x + y + z !== 0) throw new RangeError('cube coordinates must sum to zero');
  const col = x;
  return { col, row: z + Math.floor((col + 1) / 2) };
}

export function distance(a, b) {
  const ac = toCube(a);
  const bc = toCube(b);
  return Math.max(Math.abs(ac.x - bc.x), Math.abs(ac.y - bc.y), Math.abs(ac.z - bc.z));
}

export function neighbors(hex) {
  const { x, y, z } = toCube(hex);
  return [
    { x: x + 1, y: y - 1, z },
    { x: x + 1, y, z: z - 1 },
    { x, y: y + 1, z: z - 1 },
    { x: x - 1, y: y + 1, z },
    { x: x - 1, y, z: z + 1 },
    { x, y: y - 1, z: z + 1 },
  ].map(fromCube);
}

export function label({ col, row }) {
  return `${String(col + 1).padStart(2, '0')}${String(row + 1).padStart(2, '0')}`;
}

export function hexToPixel(hex, size, origin = { x: 0, y: 0 }) {
  const { x, z } = toCube(hex);
  return {
    x: origin.x + size * 1.5 * x,
    y: origin.y + size * SQRT3 * (z + x / 2),
  };
}

function cubeRound(x, y, z) {
  let rx = Math.round(x);
  let ry = Math.round(y);
  let rz = Math.round(z);
  const dx = Math.abs(rx - x);
  const dy = Math.abs(ry - y);
  const dz = Math.abs(rz - z);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  return { x: rx, y: ry, z: rz };
}

export function pixelToHex(point, size, origin = { x: 0, y: 0 }) {
  if (!(size > 0)) throw new RangeError('size must be positive');
  const px = (point.x - origin.x) / size;
  const py = (point.y - origin.y) / size;
  const x = (2 / 3) * px;
  const z = py / SQRT3 - x / 2;
  const y = -x - z;
  return fromCube(cubeRound(x, y, z));
}

function cubeLerp(a, b, t) {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

function lineOffset(a, b, epsilon) {
  if (!epsilon) return { x: 0, z: 0 };
  const ap = { x: 1.5 * a.x, y: SQRT3 * (a.z + a.x / 2) };
  const bp = { x: 1.5 * b.x, y: SQRT3 * (b.z + b.x / 2) };
  const dx = bp.x - ap.x;
  const dy = bp.y - ap.y;
  const length = Math.hypot(dx, dy);
  if (!length) return { x: 0, z: 0 };
  const px = (-dy / length) * epsilon;
  const py = (dx / length) * epsilon;
  const x = (2 / 3) * px;
  return { x, z: py / SQRT3 - x / 2 };
}

export function lineHexes(a, b, epsilon = 0) {
  const start = toCube(a);
  const end = toCube(b);
  const steps = distance(a, b);
  if (steps === 0) return [a];
  const offset = lineOffset(start, end, epsilon);
  const result = [];
  for (let i = 0; i <= steps; i += 1) {
    const point = cubeLerp(start, end, i / steps);
    result.push(fromCube(cubeRound(point.x + offset.x, point.y - offset.x - offset.z, point.z + offset.z)));
  }
  return result;
}

export function isInsideMap({ col, row }, width, height) {
  return Number.isInteger(col) && Number.isInteger(row)
    && col >= 0 && col < width && row >= 0 && row < height;
}

export function validateDimensions(width, height) {
  return Number.isInteger(width) && Number.isInteger(height)
    && width >= MIN_MAP_SIZE && width <= MAX_MAP_SIZE
    && height >= MIN_MAP_SIZE && height <= MAX_MAP_SIZE;
}
