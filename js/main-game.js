import { canChange, createGame, getTerrain, addSeat, serializeGame } from './state.js';
import { createMap } from './mapeditor.js';
import { createSeatToken, loadStartingMap, reopenSavedGame } from './lobby.js';
import { isInsideMap, label } from './hex.js';
import { terrainInfo } from './terrain.js';
import { applyClimateStyles, fillClimateSelect, initThemePicker } from './appearance.js';
import { climateInfo } from './climates.js';
import { initializeBoard } from './render.js';
import { contrastColor, facingVector, movementSquare, rotateFacing, seatColor } from './pieces.js';
import { closePopup, openItemPopup, renderSeatPicker, renderSeats, showToast } from './ui.js';
import { GAME_STORAGE_KEY, clearGameAutosave, createAutosaver, downloadText, hasWritePermission, pickAutosaveFile, readGameAutosave, readStoredAutosaveHandle, supportsFileAutosave, writeFileAutosave } from './storage.js';
import { NEUTRAL_TOOL_COLOR, createToolController } from './toolcontroller.js';
import { createPaintTool, getBrushControls } from './painttool.js';
import { createDiceRoller } from './dice.js';
import { createClientNetwork, createHostNetwork, createRoomCode } from './net.js';

const DRAG_SEND_INTERVAL_MS = 50;
const REMOTE_DRAG_EXPIRY_MS = 600;
const canvas = document.querySelector('#board');
const lobby = document.querySelector('#lobby');
const gameShell = document.querySelector('#game-shell');
const statusText = document.querySelector('#connection-status');
const board = initializeBoard(canvas, createMap());
const climateSelect = document.querySelector('#climate-select');
const plate = document.querySelector('#plate');
const roomChip = document.querySelector('#room-chip');
initThemePicker(document.querySelector('#theme-select'));
fillClimateSelect(climateSelect);
const autosaver = createAutosaver(GAME_STORAGE_KEY, () => currentGameText({ keepTokens: true }), saved => {
  autosaveFailed = !saved;
  updateBanner();
});
let autosaveFailed = false;
const brushControls = getBrushControls();
const paintTool = createPaintTool({
  controls: brushControls,
  getMap: () => scratchMap,
  onChange: () => board.updateTerrain(scratchMap.hexes),
  notify: message => showToast(message),
});
const tools = createToolController({
  board,
  results: document.querySelector('#tool-results'),
  getMap: () => gameState?.map ?? board.getMap(),
  getColor: () => (localSeat !== null && (role === 'host' || role === 'seat') ? seatColor(localSeat) : NEUTRAL_TOOL_COLOR),
  onShare: overlay => (role === 'host' ? hostNetwork.setTool(overlay) : clientNetwork?.shareTool(overlay)),
  onClear: () => (role === 'host' ? hostNetwork?.clearTool() : clientNetwork?.clearTool()),
});
const dice = createDiceRoller({
  stage: document.querySelector('#dice-stage'),
  log: document.querySelector('#dice-log'),
  onRoll: count => {
    if (role === 'host') hostNetwork.roll(count);
    else if (clientNetwork) clientNetwork.requestRoll(count);
    else showToast('Join a room to roll dice.');
  },
});
let gameState = null;
let hostNetwork = null;
let clientNetwork = null;
let role = '';
let localSeat = null;
let seatChoices = [];
let mapSignature = '';
let selectedId = null;
let placement = null;
let pendingKind = null;
const placeForm = document.querySelector('#place-panel');
const placeName = document.querySelector('#place-name');
const placeDescription = document.querySelector('#place-desc');
let boardTool = 'select';
let drag = null;
let cursor = null;
let lockedDragStart = null;
let connectionStale = false;
let toolEnd = null;
let scratchMap = null;
const remoteDrags = new Map();
let lastDragSentAt = 0;

function refreshSeats() {
  renderSeats(gameState, connectionStale, role === 'host' ? {
    hostSeat: localSeat,
    onRelease: seat => {
      hostNetwork.releaseSeat(seat);
      localSeat = hostNetwork.getHostSeat();
      refreshSeats();
    },
    onClaim: seat => {
      try {
        localSeat = hostNetwork.claimSeat(seat, document.querySelector('#player-name').value.trim().slice(0, 24) || 'Host');
      } catch (error) {
        showToast(error.message);
      }
      refreshSeats();
    },
    onKick: seat => {
      hostNetwork.kick(seat);
      hostNetwork.releaseSeat(seat);
    },
  } : null);
}

function refreshSeatPicker() {
  renderSeatPicker({
    visible: role === 'pending',
    choices: seatChoices,
    onChoose: seat => clientNetwork?.chooseSeat(seat),
    onSpectate: () => clientNetwork?.spectate(),
  });
}

function currentActor() {
  return role === 'host' ? { host: true, seat: localSeat } : { seat: localSeat };
}

function showGame() {
  lobby.hidden = true;
  gameShell.hidden = false;
  renderState();
  refreshSeats();
  refreshSeatPicker();
  document.querySelector('#terrain-mode').hidden = role !== 'host';
  climateSelect.disabled = role !== 'host';
  document.querySelector('#save-game').hidden = role !== 'host';
  for (const button of document.querySelectorAll('[data-tool="add-piece"], [data-tool="add-marker"]')) {
    button.hidden = role !== 'host' && role !== 'seat';
  }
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
    const sameSize = mapSignature && board.getMap().width === gameState.map.width && board.getMap().height === gameState.map.height;
    mapSignature = signature;
    if (sameSize) board.updateTerrain(gameState.map.hexes);
    else board.setMap(gameState.map);
  }
  const climate = gameState.climate ?? 'summer';
  board.setClimate(climate);
  applyClimateStyles(climate);
  climateSelect.value = climate;
  roomChip.textContent = gameState.roomCode;
  plate.textContent = `${gameState.map.name} · ${gameState.map.width} × ${gameState.map.height} · ${climateInfo(climate).label}`;
  const pieces = gameState.pieces.map(piece => ({
    ...piece,
    color: seatColor(piece.seat),
    vector: facingVector(piece.facing),
    square: movementSquare(piece.mode, piece.tmm),
    textColor: contrastColor(seatColor(piece.seat)),
  }));
  const markers = gameState.markers.map(marker => ({ ...marker, color: seatColor(marker.seat) }));
  board.setEntities({ pieces, markers, previews: allPreviews(), selectedId });
  refreshSeats();
}

function applyAction(action) {
  try {
    if (role === 'host') hostNetwork?.apply(action);
    else if (role === 'seat') clientNetwork?.sendAction(action);
    else throw new Error('Only players can change game items.');
  } catch (error) {
    showToast(error.message);
  }
}

function itemAt(hex) {
  const marker = gameState?.markers.find(item => item.c === hex.col && item.r === hex.row);
  if (marker) return { kind: 'marker', item: marker };
  const piece = gameState?.pieces.find(item => item.c === hex.col && item.r === hex.row);
  return piece ? { kind: 'piece', item: piece } : null;
}

function selectItemAt(hex, focus = false) {
  const found = itemAt(hex);
  if (!found) return null;
  selectedId = found.item.id;
  openItemPopup({
    kind: found.kind,
    item: found.item,
    getState: () => gameState,
    actor: currentActor(),
    apply: applyAction,
    onDeleted: () => { selectedId = null; },
    focus,
  });
  return found;
}

// Keyboard route: the cursor walks the hexes, Enter does what a tap does, M moves the selected item.
function describeCursor() {
  const { col, row } = cursor;
  const terrain = getTerrain(gameState.map, col, row);
  const found = itemAt(cursor);
  const occupant = found ? `, ${found.item.name}, seat ${found.item.seat}` : '';
  document.querySelector('#cursor-readout').textContent = `Hex ${label(cursor)}, ${terrainInfo(terrain.t).label}, elevation ${terrain.e}${occupant}`;
}

function moveCursor(dCol, dRow) {
  const { width, height } = gameState.map;
  cursor = {
    col: Math.max(0, Math.min(width - 1, (cursor?.col ?? Math.floor(width / 2)) + dCol)),
    row: Math.max(0, Math.min(height - 1, (cursor?.row ?? Math.floor(height / 2)) + dRow)),
  };
  board.setEntities({ cursor });
  describeCursor();
}

function activateCursor() {
  if (placement || isMeasuringTool()) {
    tapHex(cursor);
    return;
  }
  if (!selectItemAt(cursor, true)) showToast('Nothing on this hex.');
}

function moveSelectedToCursor() {
  const found = [...gameState.pieces, ...gameState.markers].find(item => item.id === selectedId);
  if (!found) {
    showToast('Select a piece or marker first (Enter on its hex).');
    return;
  }
  const isPiece = gameState.pieces.includes(found);
  applyAction({ type: isPiece ? 'pieceMove' : 'markerMove', id: found.id, c: cursor.col, r: cursor.row });
}

function handleBoardKey(event) {
  if (!gameState || event.ctrlKey || event.metaKey || event.altKey) return;
  const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const key = event.key;
  if (steps[key]) moveCursor(...steps[key]);
  else if (key === 'Enter' || key === ' ') { if (!cursor) moveCursor(0, 0); activateCursor(); }
  else if (key.toLowerCase() === 'm' && cursor) moveSelectedToCursor();
  else return;
  event.preventDefault();
}

function beginPlacement(kind) {
  if (role !== 'host' && role !== 'seat') {
    showToast('Join a player seat before adding board items.');
    return;
  }
  if (localSeat === null) {
    showToast('Take a seat in the Players panel before adding board items.');
    return;
  }
  placement = null;
  pendingKind = kind;
  boardTool = kind === 'piece' ? 'add-piece' : 'add-marker';
  tools.stop();
  placeForm.reset();
  document.querySelector('#place-title').textContent = kind === 'piece' ? 'New piece' : 'New marker';
  document.querySelector('#place-desc-row').hidden = kind !== 'marker';
  updateToolButtons();
  placeName.focus();
}

placeForm.addEventListener('submit', event => {
  event.preventDefault();
  const name = placeName.value.trim().slice(0, 24);
  if (!name) return;
  placement = { kind: pendingKind, name, description: pendingKind === 'marker' ? placeDescription.value.slice(0, 500) : '' };
  pendingKind = null;
  updateToolButtons();
  showToast(`Tap a hex to place ${placement.kind === 'piece' ? 'the piece' : 'the marker'}.`);
});
document.querySelector('#place-cancel').addEventListener('click', () => document.querySelector('#clear-tool').click());

function updateToolButtons() {
  for (const button of document.querySelectorAll('.toolbar [data-tool]')) {
    button.setAttribute('aria-pressed', String(button.dataset.tool === boardTool));
  }
  document.querySelector('#terrain-panel').hidden = !isTerrainTool();
  placeForm.hidden = !pendingKind;
}

function allPreviews() {
  return [...(drag?.preview ? [drag.preview] : []), ...[...remoteDrags.values()].map(entry => entry.preview)];
}

function showPreviews() {
  board.setEntities({ previews: allPreviews() });
}

// Others' ghosts expire on their own, so a cancelled or finished drag never leaves one behind.
function showRemoteDrag(preview) {
  clearTimeout(remoteDrags.get(preview.id)?.timer);
  const timer = setTimeout(() => {
    remoteDrags.delete(preview.id);
    showPreviews();
  }, REMOTE_DRAG_EXPIRY_MS);
  remoteDrags.set(preview.id, { preview, timer });
  showPreviews();
}

function sendLiveDrag(preview) {
  const now = Date.now();
  if (now - lastDragSentAt < DRAG_SEND_INTERVAL_MS) return;
  lastDragSentAt = now;
  if (role === 'host') hostNetwork.sendDrag(preview);
  else if (role === 'seat') clientNetwork?.sendDrag(preview);
}

function isTerrainTool() {
  return boardTool === 'terrain' && role === 'host';
}

function cloneMap(map) {
  return { ...map, hexes: new Map([...map.hexes].map(([key, value]) => [key, { ...value }])) };
}

function terrainValue(hex) {
  return hex ? { t: hex.t, e: hex.e, bh: hex.bh, cf: hex.cf } : { t: 'clear', e: 0 };
}

// One batch per stroke: compare the scratch map with the live one and send only the hexes that differ.
function commitTerrainStroke() {
  const live = gameState.map;
  const changes = [];
  for (const key of new Set([...live.hexes.keys(), ...scratchMap.hexes.keys()])) {
    const before = terrainValue(live.hexes.get(key));
    const after = terrainValue(scratchMap.hexes.get(key));
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    const [c, r] = key.split(',').map(Number);
    changes.push({ c, r, ...after });
  }
  scratchMap = null;
  if (changes.length) applyAction({ type: 'terrainSet', hexes: changes });
  board.updateTerrain(gameState.map.hexes);
}

function isMeasuringTool() {
  return boardTool === 'measure' || boardTool === 'los';
}

function tapHex(hex) {
  if (!gameState || !isInsideMap(hex, gameState.map.width, gameState.map.height)) return;
  if (isMeasuringTool()) {
    tools.pick(hex);
    return;
  }
  if (placement) {
    const action = placement.kind === 'piece'
      ? { type: 'pieceAdd', name: placement.name, c: hex.col, r: hex.row }
      : { type: 'markerAdd', name: placement.name, description: placement.description, c: hex.col, r: hex.row };
    placement = null;
    boardTool = 'select';
    updateToolButtons();
    applyAction(action);
    return;
  }
  selectedId = null;
  closePopup();
  board.setEntities({ selectedId, previews: [] });
}

function attachGameInput() {
  canvas.addEventListener('keydown', handleBoardKey);
  canvas.addEventListener('focus', () => { if (gameState) moveCursor(0, 0); });
  canvas.addEventListener('blur', () => board.setEntities({ cursor: null }));
  board.setInputHandlers({
    shouldEdit(_event, hex) {
      if (isTerrainTool()) return !paintTool.isPanning();
      if (isMeasuringTool()) return Boolean(tools.grabbedEnd(hex));
      return Boolean(gameState && boardTool === 'select' && !placement && itemAt(hex));
    },
    onStart(hex) {
      if (isTerrainTool()) {
        scratchMap = cloneMap(gameState.map);
        paintTool.start(hex);
        return;
      }
      if (isMeasuringTool()) {
        toolEnd = tools.grabbedEnd(hex);
        return;
      }
      const found = selectItemAt(hex);
      if (!found) return;
      drag = canChange(currentActor(), found.item) ? { kind: found.kind, id: found.item.id, c: found.item.c, r: found.item.r } : null;
      lockedDragStart = drag ? null : { c: found.item.c, r: found.item.r };
      showPreviews();
    },
    onMove(hex, world) {
      if (scratchMap) {
        paintTool.move(hex);
        return;
      }
      if (toolEnd) {
        if (isInsideMap(hex, gameState.map.width, gameState.map.height)) tools.moveEnd(toolEnd, hex);
        return;
      }
      if (!drag || !isInsideMap(hex, gameState.map.width, gameState.map.height)) return;
      drag.preview = { id: drag.id, c: hex.col, r: hex.row };
      showPreviews();
      sendLiveDrag({ ...drag.preview, x: Math.round(world.x), y: Math.round(world.y) });
    },
    onEnd(hex) {
      if (scratchMap) {
        paintTool.end(hex);
        commitTerrainStroke();
        return;
      }
      if (toolEnd) {
        toolEnd = null;
        return;
      }
      if (lockedDragStart && (hex.col !== lockedDragStart.c || hex.row !== lockedDragStart.r)) showToast('You can only move your own pieces and markers.');
      lockedDragStart = null;
      const moving = drag;
      drag = null;
      showPreviews();
      if (!moving || !isInsideMap(hex, gameState.map.width, gameState.map.height)
          || (hex.col === moving.c && hex.row === moving.r)) return;
      applyAction({ type: moving.kind === 'piece' ? 'pieceMove' : 'markerMove', id: moving.id, c: hex.col, r: hex.row });
    },
    onTap: tapHex,
  });
}


function updateStatus(kind, message) {
  statusText.dataset.status = kind;
  statusText.textContent = message;
}

// A client could send anything in a roll message, so only well-formed dice are shown.
function showRoll(roll) {
  const valid = roll && Array.isArray(roll.values) && roll.values.length >= 1 && roll.values.length <= 2
    && roll.values.every(value => Number.isInteger(value) && value >= 1 && value <= 6) && typeof roll.name === 'string';
  if (!valid) return;
  dice.show({ name: roll.name.slice(0, 24), values: roll.values }, Number.isInteger(roll.seat) ? seatColor(roll.seat) : null);
}

function liveCallbacks() {
  return {
    onDrag: drag => showRemoteDrag({ id: drag.id, c: drag.c, r: drag.r, x: drag.x, y: drag.y }),
    onRoll: showRoll,
    onToolShare: overlay => tools.setRemote(overlay, overlay.seat ? seatColor(overlay.seat) : NEUTRAL_TOOL_COLOR),
    onToolClear: seat => tools.clearRemote(seat),
  };
}

function hostCallbacks() {
  return {
    onState(state) {
      gameState = state;
      renderState();
      autosaver.schedule();
    },
    ...liveCallbacks(),
    onStatus(kind, message) {
      updateStatus(kind, message);
      connectionStale = kind === 'reconnecting';
      if (role !== 'host') refreshSeats();
      if (kind === 'room-unavailable') offerNewRoomCode();
    },
    onError: error => showToast(error.message ?? String(error)),
  };
}

function clientCallbacks(asSpectator) {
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
      if (asSpectator && role === 'pending') queueMicrotask(() => clientNetwork?.spectate());
    },
    onSeatReleased(choices) {
      role = 'pending';
      localSeat = null;
      seatChoices = choices;
      refreshSeatPicker();
    },
    ...liveCallbacks(),
    onStatus(kind, message) {
      updateStatus(kind, message);
      if (kind === 'host-lost') {
        role = '';
        localSeat = null;
        renderSeats(null);
      }
    },
    onError: message => showToast(String(message)),
  };
}

function openRoom(game, hostSeat = 1) {
  gameState = game;
  role = 'host';
  localSeat = hostSeat;
  mapSignature = '';
  hostNetwork = createHostNetwork(game, { ...hostCallbacks(), hostSeat });
  showGame();
  setUpFileAutosave();
  updateStatus('connecting', `Starting room ${game.roomCode}…`);
  updateBanner();
  autosaver.schedule();
}

function offerNewRoomCode() {
  if (!window.confirm(`Room code ${gameState.roomCode} is still held by the signalling server. Start with a new code? Players will need to join with the new code.`)) {
    updateStatus('error', `Room code ${gameState.roomCode} is unavailable.`);
    return;
  }
  const game = { ...hostNetwork.getState(), roomCode: createRoomCode() };
  const hostSeat = hostNetwork.getHostSeat();
  hostNetwork.close();
  openRoom(game, hostSeat);
  showToast(`New room code ${game.roomCode}. Tell your players.`);
}

function updateBanner() {
  const banner = document.querySelector('#game-banner');
  if (role !== 'host') { banner.textContent = ''; return; }
  const hint = 'Keep this tab open and visible. Don\'t minimise it or switch to another app.';
  banner.textContent = autosaveFailed ? `${hint} Autosave failed - please download a game save.` : hint;
}

function showResumeOffer() {
  const saved = readGameAutosave();
  if (!saved) return;
  const panel = document.querySelector('#resume-panel');
  if (!saved.game) {
    showToast(`Saved game could not be restored: ${saved.errors.join(' ')}`);
    return;
  }
  document.querySelector('#resume-summary').textContent = `Saved game: ${saved.game.map.name || 'Untitled map'}, ${saved.game.pieces.length} pieces, room ${saved.game.roomCode}.`;
  panel.hidden = false;
  document.querySelector('#resume-button').onclick = () => {
    panel.hidden = true;
    const hostSeat = saved.game.hostSeat === undefined ? 1 : saved.game.hostSeat;
    const hostName = saved.game.seats.find(seat => seat.seat === hostSeat)?.playerName || document.querySelector('#player-name').value.trim() || 'Host';
    openRoom(reopenSavedGame(saved.game, hostSeat, hostName), hostSeat);
  };
  document.querySelector('#new-game-button').onclick = () => { panel.hidden = true; };
  document.querySelector('#discard-button').onclick = () => {
    clearGameAutosave();
    panel.hidden = true;
  };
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
      const hostSeat = loaded.hostSeat === undefined ? 1 : loaded.hostSeat;
      openRoom(reopenSavedGame(loaded, hostSeat, hostName), hostSeat);
    } else {
      openRoom(addSeat(createGame(loaded, createRoomCode()), 1, hostName, createSeatToken()));
    }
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
  clientNetwork = createClientNetwork(roomCode, name, clientCallbacks(asSpectator));
}

// Only the browser's own autosave keeps tokens (it is how a host resumes with players reconnecting); files leave without them.
function currentGameText({ keepTokens = false } = {}) {
  return serializeGame({ ...hostNetwork.getState(), hostSeat: hostNetwork.getHostSeat() }, { keepTokens });
}

async function attachAutosaveFile(handle) {
  autosaver.setMirror(() => writeFileAutosave(handle, currentGameText()));
  const button = document.querySelector('#file-autosave');
  button.textContent = `Autosaving to ${handle.name}`;
  button.dataset.attached = 'true';
  autosaver.schedule();
}

async function setUpFileAutosave() {
  const button = document.querySelector('#file-autosave');
  button.hidden = !supportsFileAutosave() || role !== 'host';
  if (button.hidden) return;
  const stored = await readStoredAutosaveHandle();
  if (stored && await hasWritePermission(stored).catch(() => false)) await attachAutosaveFile(stored);
  else if (stored) button.textContent = `Reconnect autosave file (${stored.name})`;
  button.onclick = async () => {
    try {
      const reuse = stored && button.dataset.attached !== 'true' && await hasWritePermission(stored, true).catch(() => false);
      const handle = reuse ? stored : await pickAutosaveFile(`${gameState.map.name.trim().replace(/[^a-z0-9_-]+/gi, '-') || 'battletech-game'}.btgame.json`);
      await attachAutosaveFile(handle);
      showToast(`Autosaving to ${handle.name}.`);
    } catch (error) {
      if (error.name !== 'AbortError') showToast(`Could not use that file: ${error.message}`);
    }
  };
}

function saveGame() {
  if (role !== 'host' || !gameState) return;
  const text = currentGameText();
  const filename = `${gameState.map.name.trim().replace(/[^a-z0-9_-]+/gi, '-') || 'battletech-game'}.btgame.json`;
  downloadText(filename, text);
  showToast('Game save downloaded.');
}

function leaveGame() {
  tools.clearAll();
  autosaver.flush();
  autosaver.setMirror(null);
  document.querySelector('#file-autosave').hidden = true;
  delete document.querySelector('#file-autosave').dataset.attached;
  hostNetwork?.close();
  clientNetwork?.close();
  hostNetwork = null;
  clientNetwork = null;
  gameState = null;
  cursor = null;
  role = '';
  localSeat = null;
  seatChoices = [];
  mapSignature = '';
  gameShell.hidden = true;
  lobby.hidden = false;
  updateStatus('closed', 'Choose host, join, or spectate');
  updateBanner();
  showResumeOffer();
}

window.addEventListener('beforeunload', event => {
  if (role !== 'host') return;
  autosaver.flush();
  event.preventDefault();
  event.returnValue = '';
});

document.querySelector('#host-button').addEventListener('click', startHostedGame);
document.querySelector('#join-button').addEventListener('click', () => startClient());
document.querySelector('#spectate-button').addEventListener('click', () => startClient(true));
document.querySelector('#save-game').addEventListener('click', saveGame);
document.querySelector('#share-tool').addEventListener('change', event => tools.setShared(event.target.checked));
document.querySelector('#panel-toggle').addEventListener('click', event => {
  const panel = document.querySelector('#side-panel');
  panel.hidden = !panel.hidden;
  event.target.setAttribute('aria-expanded', String(!panel.hidden));
  event.target.textContent = panel.hidden ? 'Show panel' : 'Hide panel';
  document.querySelector('.board-layout').classList.toggle('panel-hidden', panel.hidden);
});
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
climateSelect.addEventListener('change', () => applyAction({ type: 'climateSet', climate: climateSelect.value }));
document.querySelector('#patterns-toggle').addEventListener('change', event => board.togglePatterns(event.target.checked));
document.querySelector('#start-source').addEventListener('change', event => {
  document.querySelector('#host-map-file-row').hidden = event.target.value !== 'map-file';
  document.querySelector('#host-game-file-row').hidden = event.target.value !== 'game-file';
});
for (const button of document.querySelectorAll('.toolbar [data-tool]')) {
  button.addEventListener('click', () => {
    if (button.dataset.tool === 'add-piece') beginPlacement('piece');
    else if (button.dataset.tool === 'add-marker') beginPlacement('marker');
    else {
      placement = null;
      pendingKind = null;
      boardTool = button.dataset.tool;
      if (isMeasuringTool()) tools.select(boardTool); else tools.stop();
      updateToolButtons();
    }
  });
}
document.addEventListener('keydown', event => {
  if (event.target.matches('input, textarea, select') || event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === 'escape') document.querySelector('#clear-tool').click();
  const piece = gameState?.pieces.find(item => item.id === selectedId);
  if ((key === 'q' || key === 'e') && piece && canChange(currentActor(), piece)) {
    applyAction({ type: 'pieceUpdate', id: piece.id, fields: { facing: rotateFacing(piece.facing, key === 'e' ? 1 : -1) } });
  }
});
document.querySelector('#clear-tool').addEventListener('click', () => {
  placement = null;
  pendingKind = null;
  boardTool = 'select';
  tools.stop();
  selectedId = null;
  closePopup();
  updateToolButtons();
  board.setEntities({ selectedId, previews: [] });
});
attachGameInput();

const linkedRoom = location.hash.slice(1).toUpperCase();
if (/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/.test(linkedRoom)) {
  document.querySelector('#room-code').value = linkedRoom;
  document.querySelector('.lobby-grid').classList.add('link-arrival');
}
showResumeOffer();
if (window.matchMedia('(max-width: 760px)').matches) document.querySelector('#panel-toggle').click();
