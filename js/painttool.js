import { eraseHex, fillRectangle, floodFill, getHex, paintHex } from './mapeditor.js';
import { TERRAIN_CODES, terrainInfo } from './terrain.js';

function addOptions(input, options) {
  for (const [value, text] of options) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = text;
    input.append(option);
  }
}

// Shared by editor.html and the host's terrain panel in index.html, which use the same control ids.
export function getBrushControls() {
  const controls = {
    tool: document.querySelector('#editor-tool'),
    terrain: document.querySelector('#terrain-type'),
    elevation: document.querySelector('#elevation'),
    mode: document.querySelector('#paint-mode'),
    height: document.querySelector('#building-height'),
    cf: document.querySelector('#building-cf'),
  };
  addOptions(controls.terrain, TERRAIN_CODES.map(code => [code, terrainInfo(code).label]));
  addOptions(controls.elevation, Array.from({ length: 6 }, (_, value) => [String(value), String(value)]));
  addOptions(controls.height, Array.from({ length: 5 }, (_, index) => [String(index + 1), String(index + 1)]));
  return controls;
}

// Paints onto whatever getMap() returns, so the editor can paint its map directly while the game paints a scratch copy.
export function createPaintTool({ controls, getMap, onChange, notify }) {
  let lastPainted = '';
  let rectangleStart = null;

  function brush() {
    return {
      t: controls.terrain.value,
      e: Number(controls.elevation.value),
      bh: Number(controls.height.value),
      cf: Math.max(0, Number(controls.cf.value) || 0),
    };
  }

  function paint(hex) {
    const key = `${hex.col},${hex.row}`;
    if (key === lastPainted) return;
    lastPainted = key;
    const tool = controls.tool.value;
    const map = getMap();
    if (tool === 'paint') paintHex(map, hex.col, hex.row, brush(), controls.mode.value);
    else if (tool === 'elevation') paintHex(map, hex.col, hex.row, brush(), 'elevation');
    else if (tool === 'erase') eraseHex(map, hex.col, hex.row);
    else return;
    onChange();
  }

  return {
    isPanning: () => controls.tool.value === 'pan',
    resetStroke() { lastPainted = ''; },
    start(hex) {
      lastPainted = '';
      const tool = controls.tool.value;
      if (tool === 'rectangle') rectangleStart = hex;
      else if (tool === 'fill') {
        const count = floodFill(getMap(), hex.col, hex.row, brush(), controls.mode.value);
        notify(`Filled ${count} connected hex${count === 1 ? '' : 'es'}.`);
        onChange();
      } else if (tool === 'eyedropper') {
        const value = getHex(getMap(), hex.col, hex.row);
        controls.terrain.value = value.t;
        controls.elevation.value = String(value.e);
        if (value.t === 'building') {
          controls.height.value = String(value.bh);
          controls.cf.value = String(value.cf);
        }
      } else paint(hex);
    },
    move(hex) {
      if (['paint', 'elevation', 'erase'].includes(controls.tool.value)) paint(hex);
    },
    end(hex) {
      if (controls.tool.value === 'rectangle' && rectangleStart) {
        const count = fillRectangle(getMap(), rectangleStart, hex, brush(), controls.mode.value);
        rectangleStart = null;
        notify(`Filled ${count} hex${count === 1 ? '' : 'es'}.`);
        onChange();
      }
      lastPainted = '';
    },
  };
}

export function cloneMap(map) {
  return { ...map, hexes: new Map([...map.hexes].map(([key, value]) => [key, { ...value }])) };
}

function terrainValue(hex) {
  return hex ? { t: hex.t, e: hex.e, bh: hex.bh, cf: hex.cf } : { t: 'clear', e: 0 };
}

// One batch per stroke: the hexes that differ between the live map and the scratch map the stroke painted on.
export function terrainChanges(live, scratch) {
  const changes = [];
  for (const key of new Set([...live.hexes.keys(), ...scratch.hexes.keys()])) {
    const after = terrainValue(scratch.hexes.get(key));
    if (JSON.stringify(terrainValue(live.hexes.get(key))) === JSON.stringify(after)) continue;
    const [c, r] = key.split(',').map(Number);
    changes.push({ c, r, ...after });
  }
  return changes;
}
