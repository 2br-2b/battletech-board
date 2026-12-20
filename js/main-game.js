import { canChange, serializeGame } from './state.js';
import { createMap } from './mapeditor.js';
import { gameFileName, showResumeOffer, startHostedGame } from './lobby.js';
import { isInsideMap } from './hex.js';
import { createBoardKeyboard } from './boardkeys.js';
import { createDragGhosts } from './dragghost.js';
import { resetFileAutosave, setUpFileAutosave } from './fileautosave.js';
import { wireShellControls } from './shellcontrols.js';
import { applyClimateStyles, fillClimateSelect, initThemePicker } from './appearance.js';
import { climateInfo } from './climates.js';
import { initializeBoard } from './render.js';
import { drawablePiece, rotateFacing, seatColor } from './pieces.js';
import { closePopup, openItemPopup, renderSeatPicker, renderSeats, showToast } from './ui.js';
import { GAME_STORAGE_KEY, createAutosaver, downloadText } from './storage.js';
import { NEUTRAL_TOOL_COLOR, createToolController } from './toolcontroller.js';
import { cloneMap, createPaintTool, getBrushControls, terrainChanges } from './painttool.js';
import { createToolbar } from './toolbar.js';
import { createDiceRoller } from './dice.js';
import { createClientNetwork, createHostNetwork } from './net.js';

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
const ghosts = createDragGhosts({
  board,
  send: preview => (role === 'host' ? hostNetwork.sendDrag(preview) : clientNetwork?.sendDrag(preview)),
});
const toolbar = createToolbar({
  tools,
  isHost: () => role === 'host',
  getPlaceBlocker: () => {
    if (role !== 'host' && role !== 'seat') return 'Join a player seat before adding board items.';
    return localSeat === null ? 'Take a seat in the Players panel before adding board items.' : null;
  },
  toast: showToast,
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
let drag = null;
let lockedDragStart = null;
let connectionStale = false;
let toolEnd = null;
let scratchMap = null;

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
  const pieces = gameState.pieces.map(drawablePiece);
  const markers = gameState.markers.map(marker => ({ ...marker, color: seatColor(marker.seat) }));
  board.setEntities({ pieces, markers, previews: ghosts.list(), selectedId });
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

function commitTerrainStroke() {
  const changes = terrainChanges(gameState.map, scratchMap);
  scratchMap = null;
  if (changes.length) applyAction({ type: 'terrainSet', hexes: changes });
  board.updateTerrain(gameState.map.hexes);
}

function tapHex(hex) {
  if (!gameState || !isInsideMap(hex, gameState.map.width, gameState.map.height)) return;
  if (toolbar.isMeasuring()) {
    tools.pick(hex);
    return;
  }
  if (toolbar.hasPlacement()) {
    const placement = toolbar.takePlacement();
    applyAction(placement.kind === 'piece'
      ? { type: 'pieceAdd', name: placement.name, c: hex.col, r: hex.row }
      : { type: 'markerAdd', name: placement.name, description: placement.description, c: hex.col, r: hex.row });
    return;
  }
  selectedId = null;
  closePopup();
  board.setEntities({ selectedId, previews: [] });
}

function attachGameInput() {
  board.setInputHandlers({
    shouldEdit(_event, hex) {
      if (toolbar.isTerrain()) return !paintTool.isPanning();
      if (toolbar.isMeasuring()) return Boolean(tools.grabbedEnd(hex));
      return Boolean(gameState && toolbar.isSelecting() && itemAt(hex));
    },
    onStart(hex) {
      if (toolbar.isTerrain()) {
        scratchMap = cloneMap(gameState.map);
        paintTool.start(hex);
        return;
      }
      if (toolbar.isMeasuring()) {
        toolEnd = tools.grabbedEnd(hex);
        return;
      }
      const found = selectItemAt(hex);
      if (!found) return;
      drag = canChange(currentActor(), found.item) ? { kind: found.kind, id: found.item.id, c: found.item.c, r: found.item.r } : null;
      lockedDragStart = drag ? null : { c: found.item.c, r: found.item.r };
      ghosts.refresh();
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
      ghosts.setLocal(drag.preview);
      ghosts.sendLive({ ...drag.preview, x: Math.round(world.x), y: Math.round(world.y) });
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
      ghosts.setLocal(null);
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
    onDrag: drag => ghosts.showRemote({ id: drag.id, c: drag.c, r: drag.r, x: drag.x, y: drag.y }),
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
  setUpFileAutosave({ autosaver, button: document.querySelector('#file-autosave'), getText: currentGameText, getFileName: () => gameFileName(gameState), toast: showToast });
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

const offerResume = () => showResumeOffer({ openRoom, toast: showToast });

function updateBanner() {
  const banner = document.querySelector('#game-banner');
  if (role !== 'host') { banner.textContent = ''; return; }
  const hint = 'Keep this tab open and visible. Don\'t minimise it or switch to another app.';
  banner.textContent = autosaveFailed ? `${hint} Autosave failed - please download a game save.` : hint;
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

function saveGame() {
  if (role !== 'host' || !gameState) return;
  downloadText(gameFileName(gameState), currentGameText());
  showToast('Game save downloaded.');
}

function leaveGame() {
  tools.clearAll();
  autosaver.flush();
  resetFileAutosave(autosaver, document.querySelector('#file-autosave'));
  hostNetwork?.close();
  clientNetwork?.close();
  hostNetwork = null;
  clientNetwork = null;
  gameState = null;
  keyboard.reset();
  role = '';
  localSeat = null;
  seatChoices = [];
  mapSignature = '';
  gameShell.hidden = true;
  lobby.hidden = false;
  updateStatus('closed', 'Choose host, join, or spectate');
  updateBanner();
  offerResume();
}

window.addEventListener('beforeunload', event => {
  if (role !== 'host') return;
  autosaver.flush();
  event.preventDefault();
  event.returnValue = '';
});

document.querySelector('#host-button').addEventListener('click', () => startHostedGame({
  openRoom,
  onError: error => {
    showToast(error.message);
    updateStatus('error', error.message);
  },
}));
document.querySelector('#join-button').addEventListener('click', () => startClient());
document.querySelector('#spectate-button').addEventListener('click', () => startClient(true));
document.querySelector('#save-game').addEventListener('click', saveGame);
document.querySelector('#share-tool').addEventListener('change', event => tools.setShared(event.target.checked));
document.querySelector('#leave-game').addEventListener('click', leaveGame);
climateSelect.addEventListener('change', () => applyAction({ type: 'climateSet', climate: climateSelect.value }));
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
  toolbar.reset();
  selectedId = null;
  closePopup();
  board.setEntities({ selectedId, previews: [] });
});
const keyboard = createBoardKeyboard({
  canvas,
  board,
  getState: () => gameState,
  itemAt,
  selectItemAt,
  wantsTap: () => toolbar.hasPlacement() || toolbar.isMeasuring(),
  tapHex,
  getSelectedId: () => selectedId,
  applyAction,
  toast: showToast,
});
wireShellControls({ board, getRoomCode: () => gameState?.roomCode, toast: showToast });
attachGameInput();

const linkedRoom = location.hash.slice(1).toUpperCase();
if (/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/.test(linkedRoom)) {
  document.querySelector('#room-code').value = linkedRoom;
  document.querySelector('.lobby-grid').classList.add('link-arrival');
}
offerResume();
if (window.matchMedia('(max-width: 760px)').matches) document.querySelector('#panel-toggle').click();
