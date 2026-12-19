import { distance, isInsideMap, lineHexes } from './hex.js';

const SHARED_KINDS = ['measure', 'los'];
const keyOf = hex => `${hex.col},${hex.row}`;

export function measureHexes(a, b) {
  return { distance: distance(a, b), hexes: lineHexes(a, b) };
}

export function traceLineOfSight(a, b, epsilon = 0.00001) {
  if (a.col === b.col && a.row === b.row) return { crossed: [a], ambiguous: [], path: [a] };
  const positive = lineHexes(a, b, epsilon);
  const negative = lineHexes(a, b, -epsilon);
  const positiveKeys = new Set(positive.map(keyOf));
  const negativeKeys = new Set(negative.map(keyOf));
  const crossed = positive.filter(hex => negativeKeys.has(keyOf(hex)));
  const ambiguous = [...positive, ...negative].filter(hex => positiveKeys.has(keyOf(hex)) !== negativeKeys.has(keyOf(hex)));
  const uniqueAmbiguous = [...new Map(ambiguous.map(hex => [keyOf(hex), hex])).values()];
  const order = new Map();
  for (const sequence of [positive, negative]) {
    sequence.forEach((hex, index) => {
      const key = keyOf(hex);
      if (!order.has(key) || index < order.get(key)) order.set(key, index);
    });
  }
  crossed.sort((left, right) => (order.get(keyOf(left)) ?? 0) - (order.get(keyOf(right)) ?? 0));
  uniqueAmbiguous.sort((left, right) => (order.get(keyOf(left)) ?? 0) - (order.get(keyOf(right)) ?? 0));
  const path = [...new Map([...crossed, ...uniqueAmbiguous].map(hex => [keyOf(hex), hex])).values()];
  path.sort((left, right) => (order.get(keyOf(left)) ?? 0) - (order.get(keyOf(right)) ?? 0));
  return { crossed, ambiguous: uniqueAmbiguous, path };
}

export function lineDetails(map, hexes) {
  return hexes.map(hex => {
    const value = map.hexes.get(keyOf(hex)) ?? { t: 'clear', e: 0 };
    return { ...hex, t: value.t, e: value.e, bh: value.t === 'building' ? value.bh : null };
  });
}

// Shared overlays arrive from other peers, so only the endpoints are trusted; the hex sets are recomputed here.
export function isValidSharedTool(value, map) {
  return Boolean(value) && SHARED_KINDS.includes(value.kind)
    && [value.a, value.b].every(hex => hex && Number.isInteger(hex.col) && Number.isInteger(hex.row) && isInsideMap(hex, map.width, map.height));
}
