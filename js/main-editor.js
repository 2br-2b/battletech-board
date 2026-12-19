import { MAX_MAP_SIZE, MIN_MAP_SIZE } from './config.js';
import { label } from './hex.js';
import { createMap, eraseHex, fillRectangle, floodFill, getHex, paintHex, resizeMap } from './mapeditor.js';
import { formatMapFile, parseMapText } from './mapfile.js';
import { initializeBoard } from './render.js';
import { createAutosaver, downloadText } from './storage.js';
import { TERRAIN_CODES, terrainInfo } from './terrain.js';

const canvas = document.querySelector('#board');
const toolInput = document.querySelector('#editor-tool');
const terrainInput = document.querySelector('#terrain-type');
const elevationInput = document.querySelector('#elevation');
const modeInput = document.querySelector('#paint-mode');
const heightInput = document.querySelector('#building-height');
const cfInput = document.querySelector('#building-cf');
const nameInput = document.querySelector('#map-name');
const widthInput = document.querySelector('#map-width');
const heightMapInput = document.querySelector('#map-height');
const info = document.querySelector('#hex-info');
const toast = document.querySelector('#toast');
const STORAGE_KEY = 'btbrd.editor.v1';

function addOptions(input, options) {
  for (const [value, text] of options) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = text;
    input.append(option);
  }
}

addOptions(terrainInput, TERRAIN_CODES.map(code => [code, terrainInfo(code).label]));
addOptions(elevationInput, Array.from({ length: 6 }, (_, value) => [String(value), String(value)]));
addOptions(heightInput, Array.from({ length: 5 }, (_, index) => [String(index + 1), String(index + 1)]));

let map = createMap();
let board = initializeBoard(canvas, map);
let lastDownloadedText = '';
let lastPainted = '';
let rectangleStart = null;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('visible'), 3200);
}

function currentText() {
  map.name = nameInput.value;
  return formatMapFile(map);
}

const autosaver = createAutosaver(STORAGE_KEY, currentText, saved => {
  if (!saved) showToast('Editor autosave failed. Save the map to a file.');
});

function changed() {
  board.redraw();
  autosaver.schedule();
}

function updateMapFields() {
  nameInput.value = map.name;
  widthInput.value = String(map.width);
  heightMapInput.value = String(map.height);
}

function brush() {
  return {
    t: terrainInput.value,
    e: Number(elevationInput.value),
    bh: Number(heightInput.value),
    cf: Math.max(0, Number(cfInput.value) || 0),
  };
}

function paint(hex) {
  const key = `${hex.col},${hex.row}`;
  if (key === lastPainted) return;
  lastPainted = key;
  const tool = toolInput.value;
  if (tool === 'paint') paintHex(map, hex.col, hex.row, brush(), modeInput.value);
  else if (tool === 'elevation') paintHex(map, hex.col, hex.row, brush(), 'elevation');
  else if (tool === 'erase') eraseHex(map, hex.col, hex.row);
  else return;
  changed();
}

function setEditorToolHandlers() {
  board.setInputHandlers({
    shouldEdit: () => toolInput.value !== 'pan',
    onStart(hex) {
      lastPainted = '';
      if (toolInput.value === 'rectangle') rectangleStart = hex;
      else if (toolInput.value === 'fill') {
        const count = floodFill(map, hex.col, hex.row, brush(), modeInput.value);
        showToast(`Filled ${count} connected hex${count === 1 ? '' : 'es'}.`);
        changed();
      } else if (toolInput.value === 'eyedropper') {
        const value = getHex(map, hex.col, hex.row);
        terrainInput.value = value.t;
        elevationInput.value = String(value.e);
        if (value.t === 'building') {
          heightInput.value = String(value.bh);
          cfInput.value = String(value.cf);
        }
        showInfo(hex);
      } else paint(hex);
    },
    onMove(hex) {
      if (toolInput.value === 'paint' || toolInput.value === 'elevation' || toolInput.value === 'erase') paint(hex);
    },
    onEnd(hex) {
      if (toolInput.value === 'rectangle' && rectangleStart) {
        const count = fillRectangle(map, rectangleStart, hex, brush(), modeInput.value);
        rectangleStart = null;
        showToast(`Filled ${count} hex${count === 1 ? '' : 'es'}.`);
        changed();
      }
      lastPainted = '';
    },
  });
}

function showInfo(hex) {
  const value = getHex(map, hex.col, hex.row);
  const building = value.t === 'building' ? `, building height ${value.bh}, CF ${value.cf}` : '';
  info.textContent = `${label(hex)} · ${terrainInfo(value.t).label} · elevation ${value.e}${building}`;
}

function replaceMap(next) {
  map = next;
  board.setMap(map);
  updateMapFields();
  changed();
}

function loadText(text) {
  const result = parseMapText(text);
  if (result.errors.length) {
    showToast(result.errors.join(' '));
    return false;
  }
  replaceMap(result.map);
  showToast(`Loaded “${result.map.name}”.`);
  return true;
}

function saveToFile() {
  const text = currentText();
  const safeName = map.name.trim().replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '') || 'battletech-map';
  downloadText(`${safeName}.btmap.json`, text);
  lastDownloadedText = text;
  showToast('Map downloaded.');
}

function applyDimensions() {
  const width = Number(widthInput.value);
  const height = Number(heightMapInput.value);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < MIN_MAP_SIZE || height < MIN_MAP_SIZE || width > MAX_MAP_SIZE || height > MAX_MAP_SIZE) {
    showToast(`Map dimensions must be from ${MIN_MAP_SIZE} to ${MAX_MAP_SIZE}.`);
    updateMapFields();
    return;
  }
  const removed = [...map.hexes.keys()].some(key => {
    const [col, row] = key.split(',').map(Number);
    return col >= width || row >= height;
  });
  if (removed && !confirm('Shrinking the map will erase terrain outside the new bounds. Continue?')) {
    updateMapFields();
    return;
  }
  resizeMap(map, width, height);
  board.setMap(map);
  changed();
}

function newBlankMap() {
  if (!confirm('Start a blank map? Download the current map first if you want to keep it.')) return;
  replaceMap(createMap(nameInput.value || 'Untitled map', 30, 34));
  lastDownloadedText = '';
}

function updatePointerInfo(event) {
  const rect = canvas.getBoundingClientRect();
  const hex = board.screenToHex({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  if (hex.col >= 0 && hex.row >= 0 && hex.col < map.width && hex.row < map.height) showInfo(hex);
}

setEditorToolHandlers();
canvas.addEventListener('pointermove', updatePointerInfo);

document.querySelector('#resize-map').addEventListener('click', applyDimensions);
document.querySelector('#new-map').addEventListener('click', newBlankMap);
document.querySelector('#save-map').addEventListener('click', saveToFile);
document.querySelector('#patterns-toggle').addEventListener('change', event => board.togglePatterns(event.target.checked));
nameInput.addEventListener('input', () => { map.name = nameInput.value; autosaver.schedule(); });
terrainInput.addEventListener('change', () => board.redraw());
elevationInput.addEventListener('change', () => board.redraw());
toolInput.addEventListener('change', () => { lastPainted = ''; showToast(`Tool: ${toolInput.selectedOptions[0].textContent}.`); });
document.querySelector('#load-map').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (file) loadText(await file.text());
  event.target.value = '';
});

for (const eventName of ['dragenter', 'dragover']) document.addEventListener(eventName, event => event.preventDefault());
document.addEventListener('drop', async event => {
  event.preventDefault();
  const file = event.dataTransfer?.files?.[0];
  if (file) loadText(await file.text());
});

window.addEventListener('beforeunload', event => {
  if (currentText() !== lastDownloadedText) {
    event.preventDefault();
    event.returnValue = '';
  }
});

try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    const loaded = parseMapText(saved);
    if (!loaded.errors.length) {
      map = loaded.map;
      board.setMap(map);
      updateMapFields();
      showToast('Restored editor autosave.');
    } else showToast(`Editor autosave could not be restored: ${loaded.errors.join(' ')}`);
  }
} catch {
  showToast('Browser storage is unavailable; use Save map to keep your work.');
}
