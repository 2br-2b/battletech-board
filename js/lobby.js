import { addSeat, parseGameText } from './state.js';
import { createMap } from './mapeditor.js';
import { parseMapText } from './mapfile.js';

export function createSeatToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}

export async function loadStartingMap(source) {
  if (source === 'blank') return createMap();
  if (source === 'sample') {
    const response = await fetch(new URL('../samples/sample-map.btmap.json', import.meta.url));
    if (!response.ok) throw new Error(`Sample map could not be loaded (${response.status}).`);
    const result = parseMapText(await response.text());
    if (result.errors.length) throw new Error(result.errors.join(' '));
    return result.map;
  }
  if (source === 'map-file') {
    const file = document.querySelector('#host-map-file').files?.[0];
    if (!file) throw new Error('Choose a map file first.');
    const result = parseMapText(await file.text());
    if (result.errors.length) throw new Error(result.errors.join(' '));
    return result.map;
  }
  if (source === 'game-file') {
    const file = document.querySelector('#host-game-file').files?.[0];
    if (!file) throw new Error('Choose a game save first.');
    const result = parseGameText(await file.text());
    if (result.errors.length) throw new Error(result.errors.join(' '));
    return result.game;
  }
  throw new Error('Choose a supported starting board.');
}

// Nobody is connected right after a load; players come back through their seat tokens.
export function reopenSavedGame(game, hostSeatNumber, hostName) {
  const seats = game.seats.map(seat => ({ ...seat, connected: false }));
  if (hostSeatNumber === null) return { ...game, seats };
  const hostSeat = seats.find(seat => seat.seat === hostSeatNumber);
  if (!hostSeat) return addSeat({ ...game, seats }, hostSeatNumber, hostName, createSeatToken());
  Object.assign(hostSeat, { playerName: hostName, connected: true, token: hostSeat.token || createSeatToken() });
  return { ...game, seats };
}
