import { MAX_MAP_FILE_BYTES, MAX_MAP_SIZE, MIN_MAP_SIZE, MAPSHEET_COLUMNS, MAPSHEET_ROWS } from './config.js';
import { DEFAULT_CLIMATE, isClimate } from './climates.js';
import { TERRAIN_CODES } from './terrain.js';

const VERSION = 1;
const DEFAULT_SHEET = { cols: MAPSHEET_COLUMNS, rows: MAPSHEET_ROWS };

function isIntIn(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function validateMap(value) {
  const errors = [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ['Map must be a JSON object.'];
  if (value.format !== 'btmap') errors.push('format must be "btmap".');
  if (value.version !== VERSION) errors.push(`version must be ${VERSION}.`);
  if (!Number.isInteger(value.width) || value.width < MIN_MAP_SIZE || value.width > MAX_MAP_SIZE) errors.push(`width must be an integer from ${MIN_MAP_SIZE} to ${MAX_MAP_SIZE}.`);
  if (!Number.isInteger(value.height) || value.height < MIN_MAP_SIZE || value.height > MAX_MAP_SIZE) errors.push(`height must be an integer from ${MIN_MAP_SIZE} to ${MAX_MAP_SIZE}.`);
  if (typeof value.name !== 'string') errors.push('name must be a string.');
  if (!Array.isArray(value.hexes)) errors.push('hexes must be an array.');
  if (value.climate !== undefined && !isClimate(value.climate)) errors.push('climate is not a known climate.');
  if (value.sheet !== undefined && (!value.sheet || value.sheet.cols !== MAPSHEET_COLUMNS || value.sheet.rows !== MAPSHEET_ROWS)) errors.push(`sheet must use ${MAPSHEET_COLUMNS} columns by ${MAPSHEET_ROWS} rows.`);

  const keys = new Set();
  if (Array.isArray(value.hexes) && Number.isInteger(value.width) && Number.isInteger(value.height)) {
    for (let i = 0; i < value.hexes.length; i += 1) {
      const hex = value.hexes[i];
      const at = `hexes[${i}]`;
      if (!hex || typeof hex !== 'object' || Array.isArray(hex)) {
        errors.push(`${at} must be an object.`);
        continue;
      }
      if (!Number.isInteger(hex.c) || hex.c < 0 || hex.c >= value.width || !Number.isInteger(hex.r) || hex.r < 0 || hex.r >= value.height) errors.push(`${at} is outside the map bounds.`);
      const key = `${hex.c},${hex.r}`;
      if (keys.has(key)) errors.push(`${at} duplicates hex ${key}.`);
      keys.add(key);
      if (!TERRAIN_CODES.includes(hex.t)) errors.push(`${at}.t is not a known terrain code.`);
      if (!isIntIn(hex.e, 0, 5)) errors.push(`${at}.e (elevation) must be an integer from 0 to 5.`);
      if (hex.t === 'building') {
        if (!isIntIn(hex.bh, 1, 5)) errors.push(`${at}.bh must be an integer from 1 to 5 for buildings.`);
        if (!Number.isInteger(hex.cf) || hex.cf < 0) errors.push(`${at}.cf must be a non-negative integer for buildings.`);
      } else if ('bh' in hex || 'cf' in hex) {
        errors.push(`${at} cannot include building fields unless t is "building".`);
      }
    }
  }
  return errors;
}

export function serializeMap(map) {
  const hexes = [];
  for (const [key, value] of map.hexes) {
    const [c, r] = key.split(',').map(Number);
    if (value.t === 'clear' && value.e === 0) continue;
    const hex = { c, r, t: value.t, e: value.e };
    if (value.t === 'building') {
      hex.bh = value.bh;
      hex.cf = value.cf;
    }
    hexes.push(hex);
  }
  hexes.sort((a, b) => a.c - b.c || a.r - b.r);
  const file = {
    format: 'btmap',
    version: VERSION,
    name: map.name,
    width: map.width,
    height: map.height,
    sheet: { ...DEFAULT_SHEET },
    hexes,
  };
  // Left out when it is the default so older files and diffs stay unchanged.
  if (map.climate && map.climate !== DEFAULT_CLIMATE) file.climate = map.climate;
  return file;
}

export function parseMapText(text) {
  if (typeof text !== 'string') return { map: null, errors: ['Map file must be text.'] };
  if (new TextEncoder().encode(text).byteLength > MAX_MAP_FILE_BYTES) return { map: null, errors: ['Map file exceeds the 1 MB limit.'] };
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return { map: null, errors: ['Map file is not valid JSON.'] };
  }
  const errors = validateMap(value);
  if (errors.length) return { map: null, errors };
  const hexes = new Map(value.hexes.map(hex => {
    const item = { t: hex.t, e: hex.e };
    if (hex.t === 'building') Object.assign(item, { bh: hex.bh, cf: hex.cf });
    return [`${hex.c},${hex.r}`, item];
  }));
  return { map: { name: value.name, width: value.width, height: value.height, hexes, climate: value.climate ?? DEFAULT_CLIMATE }, errors: [] };
}

export function formatMapFile(map) {
  return `${JSON.stringify(serializeMap(map), null, 2)}\n`;
}
