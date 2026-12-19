import { canChange, createGame, addSeat, getTerrain, parseGameText, serializeGame } from './state.js';
import { createMap } from './mapeditor.js';
import { parseMapText } from './mapfile.js';
import { isInsideMap, label } from './hex.js';
import { initializeBoard } from './render.js';
import { contrastColor, facingVector, modifierForMode, movementSquare, rotateFacing, seatColor } from './pieces.js';
import { terrainInfo } from './terrain.js';
import { GAME_STORAGE_KEY, clearGameAutosave, createAutosaver, downloadText, readGameAutosave } from './storage.js';
import { NEUTRAL_TOOL_COLOR, createToolController } from './toolcontroller.js';
import { createPaintTool, getBrushControls } from './painttool.js';
import { createClientNetwork, createHostNetwork, createRoomCode } from './net.js';

const DRAG_SEND_INTERVAL_MS = 50;
const REMOTE_DRAG_EXPIRY_MS = 600;
const canvas = document.querySelector('#board');
const lobby = document.querySelector('#lobby');
const gameShell = document.querySelector('#game-shell');
const statusText = document.querySelector('#connection-status');
const toast = document.querySelector('#toast');
const board = initializeBoard(canvas, createMap());
const autosaver = createAutosaver(GAME_STORAGE_KEY, () => serializeGame(hostNetwork.getState()), saved => {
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
  getColor: () => (role === 'host' || role === 'seat' ? seatColor(localSeat) : NEUTRAL_TOOL_COLOR),
  onShare: overlay => (role === 'host' ? hostNetwork.setTool(overlay) : clientNetwork?.shareTool(overlay)),
  onClear: () => (role === 'host' ? hostNetwork?.clearTool() : clientNetwork?.clearTool()),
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
let boardTool = 'select';
let drag = null;
let toolEnd = null;
let scratchMap = null;
const remoteDrags = new Map();
let lastDragSentAt = 0;

function createSeatToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}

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
  const pieces = gameState.pieces.map(piece => ({
    ...piece,
    color: seatColor(piece.seat),
    vector: facingVector(piece.facing),
    square: movementSquare(piece.mode, piece.tmm),
    textColor: contrastColor(seatColor(piece.seat)),
  }));
  const markers = gameState.markers.map(marker => ({ ...marker, color: seatColor(marker.seat) }));
  board.setEntities({ pieces, markers, previews: allPreviews(), selectedId });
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

function addPopupField(parent, title, control) {
  const field = document.createElement('label');
  field.append(document.createTextNode(title), control);
  parent.append(field);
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

function closePopup() {
  document.querySelector('#popup').hidden = true;
}

function openItemPopup(kind, item) {
  const popup = document.querySelector('#popup');
  popup.replaceChildren();
  popup.hidden = false;
  const titleRow = document.createElement('div');
  titleRow.className = 'popup-title-row';
  const title = document.createElement('h2');
  title.id = 'popup-title';
  title.textContent = item.name;
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.addEventListener('click', closePopup);
  titleRow.append(title, close);
  popup.append(titleRow);

  const seat = gameState.seats.find(value => value.seat === item.seat);
  const owner = document.createElement('p');
  owner.textContent = `Seat ${item.seat} · ${seat?.playerName || 'Unknown player'} · ${label({ col: item.c, row: item.r })}`;
  popup.append(owner);
  const terrain = getTerrain(gameState.map, item.c, item.r);
  const terrainLine = document.createElement('p');
  terrainLine.textContent = `${terrainInfo(terrain.t).label} · elevation ${terrain.e}${terrain.t === 'building' ? ` · height ${terrain.bh} · CF ${terrain.cf}/${terrain.cfMax}` : ''}`;
  popup.append(terrainLine);
  if (terrainInfo(terrain.t).note) {
    const note = document.createElement('p');
    note.textContent = terrainInfo(terrain.t).note;
    popup.append(note);
  }

  const actor = role === 'host' ? { host: true, seat: localSeat } : { seat: localSeat };
  const editable = canChange(actor, item);
  if (kind === 'piece') {
    if (editable) {
      const name = document.createElement('input');
      name.maxLength = 24;
      name.value = item.name;
      name.addEventListener('change', () => applyAction({ type: 'pieceUpdate', id: item.id, fields: { name: name.value } }));
      addPopupField(popup, 'Name', name);
      const mode = document.createElement('select');
      for (const value of ['none', 'walk', 'run', 'jump', 'prone']) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value[0].toUpperCase() + value.slice(1);
        mode.append(option);
      }
      mode.value = item.mode;
      const attack = document.createElement('input');
      attack.type = 'number';
      attack.step = '1';
      attack.value = String(item.attackMod);
      mode.addEventListener('change', () => {
        attack.value = String(modifierForMode(mode.value));
        applyAction({ type: 'pieceUpdate', id: item.id, fields: { mode: mode.value } });
      });
      addPopupField(popup, 'Movement mode', mode);
      const tmm = document.createElement('input');
      tmm.type = 'number';
      tmm.min = '-2';
      tmm.max = '9';
      tmm.step = '1';
      tmm.value = String(item.tmm);
      tmm.addEventListener('change', () => applyAction({ type: 'pieceUpdate', id: item.id, fields: { tmm: Number(tmm.value) } }));
      addPopupField(popup, 'TMM', tmm);
      attack.addEventListener('change', () => applyAction({ type: 'pieceUpdate', id: item.id, fields: { attackMod: Number(attack.value) } }));
      addPopupField(popup, 'Attack modifier', attack);
      const rotate = document.createElement('div');
      rotate.className = 'popup-actions';
      for (const [direction, text] of [[-1, 'Rotate left'], [1, 'Rotate right']]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = text;
        button.addEventListener('click', () => {
          const current = gameState.pieces.find(value => value.id === item.id);
          if (current) applyAction({ type: 'pieceUpdate', id: item.id, fields: { facing: rotateFacing(current.facing, direction) } });
        });
        rotate.append(button);
      }
      popup.append(rotate);
    } else {
      const details = document.createElement('p');
      details.textContent = `Movement: ${item.mode} · TMM ${item.tmm} · Attack modifier ${item.attackMod} · Facing ${item.facing}`;
      popup.append(details);
    }
  } else if (editable) {
    const name = document.createElement('input');
    name.maxLength = 24;
    name.value = item.name;
    name.addEventListener('change', () => applyAction({ type: 'markerUpdate', id: item.id, fields: { name: name.value } }));
    addPopupField(popup, 'Name', name);
    const description = document.createElement('textarea');
    description.maxLength = 500;
    description.value = item.description;
    description.addEventListener('change', () => applyAction({ type: 'markerUpdate', id: item.id, fields: { description: description.value } }));
    addPopupField(popup, 'Description', description);
  } else {
    const description = document.createElement('p');
    description.textContent = item.description;
    popup.append(description);
  }

  if (role === 'host' && terrain.t === 'building') {
    const cf = document.createElement('input');
    cf.type = 'number';
    cf.min = '0';
    cf.max = String(terrain.cfMax);
    cf.step = '1';
    cf.value = String(terrain.cf);
    cf.addEventListener('change', () => applyAction({ type: 'buildingCf', c: item.c, r: item.r, cf: Number(cf.value) }));
    addPopupField(popup, 'Building current CF', cf);
  }
  if (editable) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = kind === 'piece' ? 'Delete piece' : 'Delete marker';
    remove.addEventListener('click', () => {
      applyAction({ type: kind === 'piece' ? 'pieceRemove' : 'markerRemove', id: item.id });
      selectedId = null;
      closePopup();
    });
    popup.append(remove);
  }
}

function itemAt(hex) {
  const marker = gameState?.markers.find(item => item.c === hex.col && item.r === hex.row);
  if (marker) return { kind: 'marker', item: marker };
  const piece = gameState?.pieces.find(item => item.c === hex.col && item.r === hex.row);
  return piece ? { kind: 'piece', item: piece } : null;
}

function beginPlacement(kind) {
  if (role !== 'host' && role !== 'seat') {
    showToast('Join a player seat before adding board items.');
    return;
  }
  const name = window.prompt(kind === 'piece' ? 'Piece name:' : 'Marker name:');
  if (name === null || !name.trim()) return;
  const description = kind === 'marker' ? (window.prompt('Marker description:') ?? '') : '';
  placement = { kind, name: name.trim().slice(0, 24), description: description.slice(0, 500) };
  boardTool = kind === 'piece' ? 'add-piece' : 'add-marker';
  updateToolButtons();
  showToast(`Tap a hex to place ${kind === 'piece' ? 'the piece' : 'the marker'}.`);
}

function updateToolButtons() {
  for (const button of document.querySelectorAll('.toolbar [data-tool]')) {
    button.setAttribute('aria-pressed', String(button.dataset.tool === boardTool));
  }
  document.querySelector('#terrain-panel').hidden = !isTerrainTool();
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

function attachGameInput() {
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
      const found = itemAt(hex);
      if (!found) return;
      selectedId = found.item.id;
      openItemPopup(found.kind, found.item);
      const actor = role === 'host' ? { host: true, seat: localSeat } : { seat: localSeat };
      drag = canChange(actor, found.item) ? { kind: found.kind, id: found.item.id, c: found.item.c, r: found.item.r } : null;
      showPreviews();
    },
    onMove(hex) {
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
      sendLiveDrag(drag.preview);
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
      const moving = drag;
      drag = null;
      showPreviews();
      if (!moving || !isInsideMap(hex, gameState.map.width, gameState.map.height)
          || (hex.col === moving.c && hex.row === moving.r)) return;
      applyAction({ type: moving.kind === 'piece' ? 'pieceMove' : 'markerMove', id: moving.id, c: hex.col, r: hex.row });
    },
    onTap(hex) {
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
    },
  });
}


function updateStatus(kind, message) {
  statusText.dataset.status = kind;
  statusText.textContent = message;
}

function liveCallbacks() {
  return {
    onDrag: drag => showRemoteDrag({ id: drag.id, c: drag.c, r: drag.r }),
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
      renderSeatPicker();
    },
    ...liveCallbacks(),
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

// Nobody is connected right after a load; players come back through their seat tokens.
function reopenSavedGame(game, hostName) {
  const seats = game.seats.map(seat => ({ ...seat, connected: false }));
  const hostSeat = seats.find(seat => seat.seat === 1);
  if (!hostSeat) return addSeat({ ...game, seats }, 1, hostName, createSeatToken());
  Object.assign(hostSeat, { playerName: hostName, connected: true, token: hostSeat.token || createSeatToken() });
  return { ...game, seats };
}

function openRoom(game) {
  gameState = game;
  role = 'host';
  localSeat = 1;
  mapSignature = '';
  hostNetwork = createHostNetwork(game, hostCallbacks());
  showGame();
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
  hostNetwork.close();
  openRoom(game);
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
    const hostName = saved.game.seats.find(seat => seat.seat === 1)?.playerName || document.querySelector('#player-name').value.trim() || 'Host';
    openRoom(reopenSavedGame(saved.game, hostName));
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
    openRoom(source === 'game-file'
      ? reopenSavedGame(loaded, hostName)
      : addSeat(createGame(loaded, createRoomCode()), 1, hostName, createSeatToken()));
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

function saveGame() {
  if (role !== 'host' || !gameState) return;
  const text = serializeGame(hostNetwork?.getState() ?? gameState);
  const filename = `${gameState.map.name.trim().replace(/[^a-z0-9_-]+/gi, '-') || 'battletech-game'}.btgame.json`;
  downloadText(filename, text);
  showToast('Game save downloaded.');
}

function leaveGame() {
  tools.clearAll();
  autosaver.flush();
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
for (const button of document.querySelectorAll('.toolbar [data-tool]')) {
  button.addEventListener('click', () => {
    if (button.dataset.tool === 'add-piece') beginPlacement('piece');
    else if (button.dataset.tool === 'add-marker') beginPlacement('marker');
    else {
      placement = null;
      boardTool = button.dataset.tool;
      if (isMeasuringTool()) tools.select(boardTool); else tools.stop();
      updateToolButtons();
    }
  });
}
document.querySelector('#clear-tool').addEventListener('click', () => {
  placement = null;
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
}
showResumeOffer();

