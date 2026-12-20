import { DEFAULT_CLIMATE, isClimate } from './climates.js';
import { MAX_MARKERS_PER_SEAT, MAX_PIECES_PER_SEAT, MOVEMENT_MODIFIERS, ROOM_ALPHABET, SEAT_COLORS } from './config.js';
import { isInsideMap } from './hex.js';
import { TERRAIN_CODES } from './terrain.js';

const MODES = new Set(Object.keys(MOVEMENT_MODIFIERS));
const SAVE_VERSION = 1;

function clone(value) {
  return structuredClone(value);
}

function fail(message) {
  throw new Error(message);
}

function seatFor(state, seat) {
  return state.seats.find(item => item.seat === seat);
}

function canEdit(actor, seat) {
  return actor?.host === true || (Number.isInteger(actor?.seat) && actor.seat === seat);
}

function assertOwner(actor, seat) {
  if (!canEdit(actor, seat)) fail('You cannot edit another player’s item.');
}

function findItem(items, id, kind) {
  const item = items.find(value => value.id === id);
  if (!item) fail(`${kind} not found.`);
  return item;
}

function mapCellKey(col, row) {
  return `${col},${row}`;
}

function occupied(items, col, row, exceptId = null) {
  return items.some(item => item.id !== exceptId && item.c === col && item.r === row);
}

function assertPosition(state, col, row) {
  if (!isInsideMap({ col, row }, state.map.width, state.map.height)) fail('Position is outside the map.');
}

function assertSeat(state, seat) {
  if (!Number.isInteger(seat) || !seatFor(state, seat)) fail('Seat is not assigned.');
}

function countOwned(items, seat) {
  return items.filter(item => item.seat === seat).length;
}

function nextId(state, prefix) {
  const counter = prefix === 'p' ? 'piece' : 'marker';
  state.counters[counter] += 1;
  return `${prefix}${state.counters[counter]}`;
}

function addPiece(state, action, actor) {
  const seat = action.seat ?? actor?.seat ?? (actor?.host === true ? 1 : undefined);
  assertOwner(actor, seat);
  assertSeat(state, seat);
  if (countOwned(state.pieces, seat) >= MAX_PIECES_PER_SEAT) fail(`Seat ${seat} already has ${MAX_PIECES_PER_SEAT} pieces.`);
  assertPosition(state, action.c, action.r);
  if (occupied(state.pieces, action.c, action.r)) fail('A piece already occupies that hex.');
  const mode = MODES.has(action.mode) ? action.mode : 'none';
  const piece = {
    id: nextId(state, 'p'), seat,
    name: String(action.name ?? 'Mech').slice(0, 24),
    c: action.c, r: action.r,
    facing: Number.isInteger(action.facing) && action.facing >= 0 && action.facing <= 5 ? action.facing : 0,
    mode,
    tmm: Number.isInteger(action.tmm) && action.tmm >= -2 && action.tmm <= 9 ? action.tmm : 0,
    attackMod: Number.isInteger(action.attackMod) ? action.attackMod : MOVEMENT_MODIFIERS[mode],
  };
  state.pieces.push(piece);
}

function updatePiece(state, action, actor) {
  const piece = findItem(state.pieces, action.id, 'Piece');
  assertOwner(actor, piece.seat);
  const updates = action.fields ?? {};
  for (const [key, value] of Object.entries(updates)) {
    if (key === 'name') piece.name = String(value).slice(0, 24);
    else if (key === 'mode') {
      if (!MODES.has(value)) fail('Movement mode is invalid.');
      piece.mode = value;
      piece.attackMod = MOVEMENT_MODIFIERS[value];
    } else if (key === 'tmm') {
      if (!Number.isInteger(value) || value < -2 || value > 9) fail('TMM must be an integer from -2 to 9.');
      piece.tmm = value;
    } else if (key === 'attackMod') {
      if (!Number.isInteger(value)) fail('Attack modifier must be an integer.');
      piece.attackMod = value;
    } else if (key === 'facing') {
      if (!Number.isInteger(value) || value < 0 || value > 5) fail('Facing must be an integer from 0 to 5.');
      piece.facing = value;
    } else fail(`Piece field “${key}” cannot be changed.`);
  }
}

function movePiece(state, action, actor) {
  const piece = findItem(state.pieces, action.id, 'Piece');
  assertOwner(actor, piece.seat);
  assertPosition(state, action.c, action.r);
  if (occupied(state.pieces, action.c, action.r, piece.id)) fail('A piece already occupies that hex.');
  piece.c = action.c;
  piece.r = action.r;
}

function removeItem(state, items, action, actor, kind) {
  const item = findItem(items, action.id, kind);
  assertOwner(actor, item.seat);
  items.splice(items.indexOf(item), 1);
}

function addMarker(state, action, actor) {
  const seat = action.seat ?? actor?.seat ?? (actor?.host === true ? 1 : undefined);
  assertOwner(actor, seat);
  assertSeat(state, seat);
  if (countOwned(state.markers, seat) >= MAX_MARKERS_PER_SEAT) fail(`Seat ${seat} already has ${MAX_MARKERS_PER_SEAT} markers.`);
  assertPosition(state, action.c, action.r);
  if (occupied(state.markers, action.c, action.r)) fail('A marker already occupies that hex.');
  state.markers.push({
    id: nextId(state, 'm'), seat,
    name: String(action.name ?? 'Marker').slice(0, 24),
    description: String(action.description ?? '').slice(0, 500),
    c: action.c, r: action.r,
  });
}

function updateMarker(state, action, actor) {
  const marker = findItem(state.markers, action.id, 'Marker');
  assertOwner(actor, marker.seat);
  for (const [key, value] of Object.entries(action.fields ?? {})) {
    if (key === 'name') marker.name = String(value).slice(0, 24);
    else if (key === 'description') marker.description = String(value).slice(0, 500);
    else fail(`Marker field “${key}” cannot be changed.`);
  }
}

function moveMarker(state, action, actor) {
  const marker = findItem(state.markers, action.id, 'Marker');
  assertOwner(actor, marker.seat);
  assertPosition(state, action.c, action.r);
  if (occupied(state.markers, action.c, action.r, marker.id)) fail('A marker already occupies that hex.');
  marker.c = action.c;
  marker.r = action.r;
}

function setTerrain(state, action, actor) {
  if (actor?.host !== true) fail('Only the host can edit terrain.');
  if (!Array.isArray(action.hexes)) fail('Terrain update must contain a hex list.');
  for (const hex of action.hexes) {
    assertPosition(state, hex.c, hex.r);
    if (!TERRAIN_CODES.includes(hex.t) || !Number.isInteger(hex.e) || hex.e < 0 || hex.e > 5) fail('Terrain value is invalid.');
    const value = { t: hex.t, e: hex.e };
    if (hex.t === 'building') {
      if (!Number.isInteger(hex.bh) || hex.bh < 1 || hex.bh > 5 || !Number.isInteger(hex.cf) || hex.cf < 0) fail('Building height or CF is invalid.');
      const previous = state.map.hexes.get(mapCellKey(hex.c, hex.r));
      value.bh = hex.bh;
      value.cfMax = previous?.t === 'building' ? previous.cfMax : hex.cf;
      value.cf = Math.min(hex.cf, value.cfMax);
    }
    const key = mapCellKey(hex.c, hex.r);
    if (value.t === 'clear' && value.e === 0) state.map.hexes.delete(key);
    else state.map.hexes.set(key, value);
  }
}

function setClimate(state, action, actor) {
  if (actor?.host !== true) fail('Only the host can change the climate.');
  if (!isClimate(action.climate)) fail('Climate is not supported.');
  state.climate = action.climate;
}

function setBuildingCf(state, action, actor) {
  if (actor?.host !== true) fail('Only the host can edit building CF.');
  const hex = state.map.hexes.get(mapCellKey(action.c, action.r));
  if (!hex || hex.t !== 'building') fail('There is no building at that hex.');
  if (!Number.isInteger(action.cf) || action.cf < 0 || action.cf > hex.cfMax) fail(`Building CF must be from 0 to ${hex.cfMax}.`);
  hex.cf = action.cf;
}

function updatePlayerName(state, action, actor) {
  const seat = action.seat ?? actor?.seat ?? (actor?.host === true ? 1 : undefined);
  assertOwner(actor, seat);
  assertSeat(state, seat);
  seatFor(state, seat).playerName = String(action.name ?? '').slice(0, 24);
}

export function createGame(map, roomCode) {
  if (typeof roomCode !== 'string' || roomCode.length !== 5 || [...roomCode].some(char => !ROOM_ALPHABET.includes(char))) fail('Room code is invalid.');
  const hexes = new Map();
  for (const [key, value] of map.hexes) {
    if (value.t === 'building') hexes.set(key, { ...value, cfMax: value.cfMax ?? value.cf });
    else hexes.set(key, { ...value });
  }
  return {
    format: 'btgame', version: SAVE_VERSION, roomCode, seq: 0, climate: map.climate ?? DEFAULT_CLIMATE,
    map: { name: map.name, width: map.width, height: map.height, hexes },
    seats: [], pieces: [], markers: [], counters: { piece: 0, marker: 0 },
  };
}

export function addSeat(state, seat, playerName, token) {
  if (!Number.isInteger(seat) || seat < 1 || seat > SEAT_COLORS.length || seatFor(state, seat)) fail('Seat is unavailable.');
  const next = clone(state);
  next.seats.push({ seat, color: SEAT_COLORS[seat - 1], playerName: String(playerName ?? '').slice(0, 24), token, connected: true });
  next.seats.sort((a, b) => a.seat - b.seat);
  return next;
}

export function reduceGame(current, action, actor = {}) {
  const state = clone(current);
  switch (action?.type) {
    case 'pieceAdd': addPiece(state, action, actor); break;
    case 'pieceUpdate': updatePiece(state, action, actor); break;
    case 'pieceMove': movePiece(state, action, actor); break;
    case 'pieceRemove': removeItem(state, state.pieces, action, actor, 'Piece'); break;
    case 'markerAdd': addMarker(state, action, actor); break;
    case 'markerUpdate': updateMarker(state, action, actor); break;
    case 'markerMove': moveMarker(state, action, actor); break;
    case 'markerRemove': removeItem(state, state.markers, action, actor, 'Marker'); break;
    case 'terrainSet': setTerrain(state, action, actor); break;
    case 'climateSet': setClimate(state, action, actor); break;
    case 'buildingCf': setBuildingCf(state, action, actor); break;
    case 'playerName': updatePlayerName(state, action, actor); break;
    default: fail('Game action type is not supported.');
  }
  state.seq += 1;
  return state;
}

function plainMap(map) {
  const hexes = [];
  for (const [key, value] of map.hexes) {
    const [c, r] = key.split(',').map(Number);
    hexes.push({ c, r, ...value });
  }
  hexes.sort((a, b) => a.c - b.c || a.r - b.r);
  return { format: 'btmap', version: 1, name: map.name, width: map.width, height: map.height, sheet: { cols: 15, rows: 17 }, hexes };
}

// Exported files are shared, so by default they carry no reconnect tokens or names: seats come back free and players reclaim them.
export function serializeGame(state, { keepTokens = false } = {}) {
  const seats = keepTokens ? state.seats : state.seats.map(seat => ({ ...seat, token: '', playerName: '', connected: false }));
  return JSON.stringify({
    format: 'btgame', version: SAVE_VERSION, roomCode: state.roomCode, seq: state.seq, climate: state.climate ?? DEFAULT_CLIMATE, hostSeat: state.hostSeat === undefined ? 1 : state.hostSeat,
    map: plainMap(state.map), seats, pieces: state.pieces, markers: state.markers, counters: state.counters,
  }, null, 2);
}

function validateGame(value) {
  const errors = [];
  if (!value || typeof value !== 'object' || value.format !== 'btgame' || value.version !== SAVE_VERSION) return ['Game save format or version is unsupported.'];
  if (typeof value.roomCode !== 'string' || value.roomCode.length !== 5 || [...value.roomCode].some(char => !ROOM_ALPHABET.includes(char))) errors.push('roomCode is invalid.');
  if (!Number.isInteger(value.seq) || value.seq < 0) errors.push('seq must be a non-negative integer.');
  if (value.climate !== undefined && !isClimate(value.climate)) errors.push('climate is not a known climate.');
  if (value.hostSeat !== undefined && value.hostSeat !== null && (!Number.isInteger(value.hostSeat) || value.hostSeat < 1 || value.hostSeat > 4)) errors.push('hostSeat must be a seat number or null.');
  if (!value.map || !Number.isInteger(value.map.width) || value.map.width < 1 || value.map.width > 60 || !Number.isInteger(value.map.height) || value.map.height < 1 || value.map.height > 60 || !Array.isArray(value.map.hexes)) errors.push('map dimensions or hex list are invalid.');
  if (!Array.isArray(value.seats) || value.seats.length > 4 || !Array.isArray(value.pieces) || !Array.isArray(value.markers)) errors.push('seats, pieces, or markers are invalid.');
  if (!value.counters || !Number.isInteger(value.counters.piece) || !Number.isInteger(value.counters.marker)) errors.push('counters are invalid.');
  if (errors.length) return errors;
  const seatIds = new Set();
  for (const seat of value.seats) {
    if (!Number.isInteger(seat.seat) || seat.seat < 1 || seat.seat > 4 || seatIds.has(seat.seat) || seat.color !== SEAT_COLORS[seat.seat - 1] || typeof seat.playerName !== 'string' || typeof seat.token !== 'string' || typeof seat.connected !== 'boolean') errors.push('A seat entry is invalid.');
    seatIds.add(seat.seat);
  }
  const occupiedPieces = new Set();
  for (const piece of value.pieces) {
    if (!piece || !seatIds.has(piece.seat) || !isInsideMap({ col: piece.c, row: piece.r }, value.map.width, value.map.height) || typeof piece.name !== 'string' || piece.name.length > 24 || !Number.isInteger(piece.facing) || piece.facing < 0 || piece.facing > 5 || !MODES.has(piece.mode) || !Number.isInteger(piece.tmm) || piece.tmm < -2 || piece.tmm > 9 || !Number.isInteger(piece.attackMod)) errors.push('A piece entry is invalid.');
    const key = `${piece.c},${piece.r}`;
    if (occupiedPieces.has(key)) errors.push('Two pieces occupy the same hex.');
    occupiedPieces.add(key);
  }
  const occupiedMarkers = new Set();
  for (const marker of value.markers) {
    if (!marker || !seatIds.has(marker.seat) || !isInsideMap({ col: marker.c, row: marker.r }, value.map.width, value.map.height) || typeof marker.name !== 'string' || marker.name.length > 24 || typeof marker.description !== 'string' || marker.description.length > 500) errors.push('A marker entry is invalid.');
    const key = `${marker.c},${marker.r}`;
    if (occupiedMarkers.has(key)) errors.push('Two markers occupy the same hex.');
    occupiedMarkers.add(key);
  }
  const mapKeys = new Set();
  for (const hex of value.map.hexes) {
    if (!isInsideMap({ col: hex.c, row: hex.r }, value.map.width, value.map.height) || !TERRAIN_CODES.includes(hex.t) || !Number.isInteger(hex.e) || hex.e < 0 || hex.e > 5) errors.push('A map hex is invalid.');
    const key = `${hex.c},${hex.r}`;
    if (mapKeys.has(key)) errors.push('The map contains duplicate hexes.');
    mapKeys.add(key);
    if (hex.t === 'building' && (!Number.isInteger(hex.bh) || hex.bh < 1 || hex.bh > 5 || !Number.isInteger(hex.cf) || hex.cf < 0 || !Number.isInteger(hex.cfMax) || hex.cfMax < hex.cf)) errors.push('A building hex is invalid.');
    if (hex.t !== 'building' && ('bh' in hex || 'cf' in hex || 'cfMax' in hex)) errors.push('A non-building hex has building fields.');
  }
  return errors;
}

export function parseGameText(text) {
  let value;
  try { value = JSON.parse(text); } catch { return { game: null, errors: ['Game save is not valid JSON.'] }; }
  const errors = validateGame(value);
  if (errors.length) return { game: null, errors };
  const hexes = new Map(value.map.hexes.map(hex => {
    const item = { t: hex.t, e: hex.e };
    if (hex.t === 'building') Object.assign(item, { bh: hex.bh, cf: hex.cf, cfMax: hex.cfMax });
    return [`${hex.c},${hex.r}`, item];
  }));
  return { game: { ...value, climate: value.climate ?? DEFAULT_CLIMATE, map: { name: value.map.name, width: value.map.width, height: value.map.height, hexes } }, errors: [] };
}

export function canChange(actor, item) {
  return canEdit(actor, item.seat);
}

export function getTerrain(map, col, row) {
  return map.hexes.get(mapCellKey(col, row)) ?? { t: 'clear', e: 0 };
}

export function getSeat(map, seat) {
  return map.seats.find(value => value.seat === seat) ?? null;
}

export const GAME_MODES = Object.freeze([...MODES]);
