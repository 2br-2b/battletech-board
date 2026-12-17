import { createGame, addSeat, parseGameText, serializeGame } from './state.js';
import { createMap } from './mapeditor.js';
import { parseMapText } from './mapfile.js';
import { initializeBoard } from './render.js';
import { contrastColor, facingVector, movementSquare, seatColor } from './pieces.js';
import { createClientNetwork, createHostNetwork, createRoomCode } from './net.js';

const canvas = document.querySelector('#board');
const lobby = document.querySelector('#lobby');
const gameShell = document.querySelector('#game-shell');
const statusText = document.querySelector('#connection-status');
const toast = document.querySelector('#toast');
const board = initializeBoard(canvas, createMap());
let gameState = null;
let hostNetwork = null;
let clientNetwork = null;
let role = '';
let localSeat = null;
let seatChoices = [];
let mapSignature = '';

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('visible'), 3500);
}

function showGame() {
  lobby.hidden = true;
  gameShell.hidden = false;
  renderState();
  renderSeats();
  renderSeatPicker();
  document.querySelector('#terrain-mode').hidden = role !== 'host';
  document.querySelector('#save-game').hidden = role !== 'host';
}

function renderState() {
  if (!gameState) return;
  const signature = JSON.stringify({
    name: gameState.map.name,
    width: gameState.map.width,
    height: gameState.map.height,
    hexes: [...gameState.map.hexes],
  });
  if (signature !== mapSignature) {
    mapSignature = signature;
    board.setMap(gameState.map);
  }
  const pieces = gameState.pieces.map(piece => ({
    ...piece,
    color: seatColor(piece.seat),
    vector: facingVector(piece.facing),
    square: movementSquare(piece.mode, piece.tmm),
    textColor: contrastColor(seatColor(piece.seat)),
  }));
  const markers = gameState.markers.map(marker => ({ ...marker, color: seatColor(marker.seat) }));
  board.setEntities({ pieces, markers, previews: [], overlay: null, selectedId: null });
  renderSeats();
}

function renderSeats() {
  const container = document.querySelector('#seats');
  if (!container) return;
  container.replaceChildren();
  for (let seat = 1; seat <= 4; seat += 1) {
    const entry = gameState?.seats.find(value => value.seat === seat);
    const row = document.createElement('div');
    row.className = 'seat-row';
    const color = document.createElement('span');
    color.className = 'seat-color';
    color.style.backgroundColor = seatColor(seat);
    color.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = entry
      ? `Seat ${seat} · ${entry.playerName || 'Reserved'} · ${entry.connected ? 'connected' : 'away'}`
      : `Seat ${seat} · available`;
    row.append(color, label);
    container.append(row);
  }
}

function renderSeatPicker() {
  const picker = document.querySelector('#seat-picker');
  picker.replaceChildren();
  picker.hidden = role !== 'pending';
  if (picker.hidden) return;
  const prompt = document.createElement('span');
  prompt.textContent = 'Choose an available seat or spectate:';
  picker.append(prompt);
  for (const seat of seatChoices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `Seat ${seat}`;
    button.addEventListener('click', () => clientNetwork?.chooseSeat(seat));
    picker.append(button);
  }
  const spectate = document.createElement('button');
  spectate.type = 'button';
  spectate.textContent = 'Spectate';
  spectate.addEventListener('click', () => clientNetwork?.spectate());
  picker.append(spectate);
}

function updateStatus(kind, message) {
  statusText.dataset.status = kind;
  statusText.textContent = message;
}

function hostCallbacks() {
  return {
    onState(state) {
      gameState = state;
      renderState();
    },
    onStatus: updateStatus,
    onError: error => showToast(error.message ?? String(error)),
  };
}

function clientCallbacks() {
  return {
    onState(state) {
      gameState = state;
      showGame();
    },
    onWelcome(message) {
      role = message.role;
      localSeat = message.seat;
      seatChoices = message.choices;
      gameState = message.state;
      showGame();
      updateStatus(role === 'pending' ? 'choose-seat' : 'connected', role === 'pending'
        ? 'Choose a seat or spectate.'
        : `Connected as ${role === 'seat' ? `Seat ${localSeat}` : 'Spectator'}.`);
    },
    onSeatReleased() {
      role = 'pending';
      localSeat = null;
      seatChoices = gameState.seats.filter(seat => !seat.token).map(seat => seat.seat);
      renderSeatPicker();
    },
    onStatus: updateStatus,
    onError: message => showToast(String(message)),
  };
}

async function loadStartingMap(source) {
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

async function startHostedGame() {
  const button = document.querySelector('#host-button');
  button.disabled = true;
  try {
    if (typeof window.Peer !== 'function') throw new Error('PeerJS did not load. Reload the page and try again.');
    const source = document.querySelector('#start-source').value;
    const hostName = document.querySelector('#player-name').value.trim().slice(0, 24) || 'Host';
    const loaded = await loadStartingMap(source);
    if (source === 'game-file') {
      gameState = loaded;
      gameState.seats = gameState.seats.map(seat => ({ ...seat, connected: false }));
      const hostSeat = gameState.seats.find(seat => seat.seat === 1);
      if (hostSeat) Object.assign(hostSeat, { playerName: hostName, connected: true });
      else gameState = addSeat(gameState, 1, hostName, '');
    } else {
      gameState = addSeat(createGame(loaded, createRoomCode()), 1, hostName, '');
    }
    role = 'host';
    localSeat = 1;
    mapSignature = '';
    hostNetwork = createHostNetwork(gameState, hostCallbacks());
    showGame();
    updateStatus('connecting', `Starting room ${gameState.roomCode}…`);
  } catch (error) {
    showToast(error.message);
    updateStatus('error', error.message);
  } finally {
    button.disabled = false;
  }
}

function startClient(asSpectator = false) {
  if (typeof window.Peer !== 'function') {
    showToast('PeerJS did not load. Reload the page and try again.');
    return;
  }
  const roomCode = document.querySelector('#room-code').value.trim().toUpperCase();
  const name = document.querySelector('#join-name').value.trim().slice(0, 24) || 'Player';
  if (!/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/.test(roomCode)) {
    showToast('Enter a valid 5-character room code.');
    return;
  }
  role = 'connecting';
  updateStatus('connecting', `Joining room ${roomCode}…`);
  clientNetwork = createClientNetwork(roomCode, name, clientCallbacks());
  if (asSpectator) {
    const timer = setInterval(() => {
      if (clientNetwork?.getState()) {
        clearInterval(timer);
        clientNetwork.spectate();
      }
    }, 100);
    setTimeout(() => clearInterval(timer), 15000);
  }
}

function saveGame() {
  if (role !== 'host' || !gameState) return;
  const text = serializeGame(hostNetwork?.getState() ?? gameState);
  const filename = `${gameState.map.name.trim().replace(/[^a-z0-9_-]+/gi, '-') || 'battletech-game'}.btgame.json`;
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  showToast('Game save downloaded.');
}

function leaveGame() {
  hostNetwork?.close();
  clientNetwork?.close();
  hostNetwork = null;
  clientNetwork = null;
  gameState = null;
  role = '';
  localSeat = null;
  seatChoices = [];
  mapSignature = '';
  gameShell.hidden = true;
  lobby.hidden = false;
  updateStatus('closed', 'Choose host, join, or spectate');
}

document.querySelector('#host-button').addEventListener('click', startHostedGame);
document.querySelector('#join-button').addEventListener('click', () => startClient());
document.querySelector('#spectate-button').addEventListener('click', () => startClient(true));
document.querySelector('#save-game').addEventListener('click', saveGame);
document.querySelector('#leave-game').addEventListener('click', leaveGame);
document.querySelector('#copy-link').addEventListener('click', async () => {
  const code = gameState?.roomCode;
  if (!code) return;
  const link = `${location.origin}${location.pathname}#${code}`;
  try {
    await navigator.clipboard.writeText(link);
    showToast('Join link copied.');
  } catch {
    window.prompt('Copy this join link:', link);
  }
});
document.querySelector('#patterns-toggle').addEventListener('change', event => board.togglePatterns(event.target.checked));
document.querySelector('#start-source').addEventListener('change', event => {
  document.querySelector('#host-map-file-row').hidden = event.target.value !== 'map-file';
  document.querySelector('#host-game-file-row').hidden = event.target.value !== 'game-file';
});

const linkedRoom = location.hash.slice(1).toUpperCase();
if (/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/.test(linkedRoom)) {
  document.querySelector('#room-code').value = linkedRoom;
}

