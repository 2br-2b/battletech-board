import { addSeat, createGame, parseGameText } from './state.js';
import { clearGameAutosave, readGameAutosave } from './storage.js';
import { createRoomCode } from './net.js';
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

export function gameFileName(state) {
  return `${state.map.name.trim().replace(/[^a-z0-9_-]+/gi, '-') || 'battletech-game'}.btgame.json`;
}

const hostSeatOf = game => (game.hostSeat === undefined ? 1 : game.hostSeat);
const typedName = () => document.querySelector('#player-name').value.trim().slice(0, 24);

export function showResumeOffer({ openRoom, toast }) {
  const saved = readGameAutosave();
  if (!saved) return;
  const panel = document.querySelector('#resume-panel');
  if (!saved.game) {
    toast(`Saved game could not be restored: ${saved.errors.join(' ')}`);
    return;
  }
  document.querySelector('#resume-summary').textContent = `Saved game: ${saved.game.map.name || 'Untitled map'}, ${saved.game.pieces.length} pieces, room ${saved.game.roomCode}.`;
  panel.hidden = false;
  document.querySelector('#resume-button').onclick = () => {
    panel.hidden = true;
    const hostSeat = hostSeatOf(saved.game);
    const hostName = saved.game.seats.find(seat => seat.seat === hostSeat)?.playerName || typedName() || 'Host';
    openRoom(reopenSavedGame(saved.game, hostSeat, hostName), hostSeat);
  };
  document.querySelector('#new-game-button').onclick = () => { panel.hidden = true; };
  document.querySelector('#discard-button').onclick = () => {
    clearGameAutosave();
    panel.hidden = true;
  };
}

export async function startHostedGame({ openRoom, onError }) {
  const button = document.querySelector('#host-button');
  button.disabled = true;
  try {
    if (typeof window.Peer !== 'function') throw new Error('PeerJS did not load. Reload the page and try again.');
    const source = document.querySelector('#start-source').value;
    const hostName = typedName() || 'Host';
    const loaded = await loadStartingMap(source);
    if (source === 'game-file') openRoom(reopenSavedGame(loaded, hostSeatOf(loaded), hostName), hostSeatOf(loaded));
    else openRoom(addSeat(createGame(loaded, createRoomCode()), 1, hostName, createSeatToken()));
  } catch (error) {
    onError(error);
  } finally {
    button.disabled = false;
  }
}
