import { MAX_MAP_SIZE, MIN_MAP_SIZE } from './config.js';
import { label } from './hex.js';
import { createMap, getHex, resizeMap } from './mapeditor.js';
import { formatMapFile, parseMapText } from './mapfile.js';
import { applyClimateStyles, fillClimateSelect, initThemePicker } from './appearance.js';
import { climateInfo } from './climates.js';
import { initializeBoard } from './render.js';
import { createPaintTool, getBrushControls } from './painttool.js';
import { createAutosaver, downloadText } from './storage.js';
import { terrainInfo } from './terrain.js';

const canvas = document.querySelector('#board');
const controls = getBrushControls();
const nameInput = document.querySelector('#map-name');
const widthInput = document.querySelector('#map-width');
const heightMapInput = document.querySelector('#map-height');
const info = document.querySelector('#hex-info');
const toast = document.querySelector('#toast');
const STORAGE_KEY = 'btbrd.editor.v1';
const climateSelect = document.querySelector('#climate-select');
const plate = document.querySelector('#plate');
initThemePicker(document.querySelector('#theme-select'));
fillClimateSelect(climateSelect);

let map = createMap();
let board = initializeBoard(canvas, map);
let lastDownloadedText = '';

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

const paintTool = createPaintTool({ controls, getMap: () => map, onChange: changed, notify: showToast });

function syncAppearance() {
  board.setClimate(map.climate);
  applyClimateStyles(map.climate);
  climateSelect.value = map.climate;
  plate.textContent = `${map.name} · ${map.width} × ${map.height} · ${climateInfo(map.climate).label}`;
}

function changed() {
  syncAppearance();
  board.redraw();
  autosaver.schedule();
}

function updateMapFields() {
  syncAppearance();
  nameInput.value = map.name;
  widthInput.value = String(map.width);
  heightMapInput.value = String(map.height);
}

function setEditorToolHandlers() {
  board.setInputHandlers({
    shouldEdit: () => !paintTool.isPanning(),
    onStart(hex) {
      paintTool.start(hex);
      if (controls.tool.value === 'eyedropper') showInfo(hex);
    },
    onMove: hex => paintTool.move(hex),
    onEnd: hex => paintTool.end(hex),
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
  const blank = createMap(nameInput.value || 'Untitled map', 30, 34);
  blank.climate = map.climate;
  replaceMap(blank);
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
nameInput.addEventListener('input', () => { map.name = nameInput.value; syncAppearance(); autosaver.schedule(); });
climateSelect.addEventListener('change', () => { map.climate = climateSelect.value; changed(); });
controls.terrain.addEventListener('change', () => board.redraw());
controls.elevation.addEventListener('change', () => board.redraw());
controls.tool.addEventListener('change', () => { paintTool.resetStroke(); showToast(`Tool: ${controls.tool.selectedOptions[0].textContent}.`); });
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

syncAppearance();
