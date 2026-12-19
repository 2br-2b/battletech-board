import { climateInfo, DEFAULT_CLIMATE } from './climates.js';
import { DEFAULT_MAP_HEIGHT, DEFAULT_MAP_WIDTH, MAPSHEET_COLUMNS, MAPSHEET_ROWS } from './config.js';
import { hexToPixel, pixelToHex } from './hex.js';
import { attachBoardInput } from './input.js';
import { createTerrainPattern, TERRAIN_CODES, terrainInfo } from './terrain.js';

const BASE_SIZE = 24;
const SQRT3 = Math.sqrt(3);

function makeCamera(bounds) {
  return {
    width: 1,
    height: 1,
    scale: 1,
    // Stays true until the user zooms or pans, so resizes keep re-fitting the board.
    autoFit: true,
    panX: 0,
    panY: 0,
    centerX: (bounds.left + bounds.right) / 2,
    centerY: (bounds.top + bounds.bottom) / 2,
    screenToWorld(point) {
      return {
        x: (point.x - this.width / 2 - this.panX) / this.scale + this.centerX,
        y: (point.y - this.height / 2 - this.panY) / this.scale + this.centerY,
      };
    },
    zoomAround(point, scale, world = this.screenToWorld(point)) {
      const next = Math.max(0.3, Math.min(3, scale));
      this.panX = point.x - this.width / 2 - (world.x - this.centerX) * next;
      this.panY = point.y - this.height / 2 - (world.y - this.centerY) * next;
      this.scale = next;
      this.autoFit = false;
    },
  };
}

function boundsFor(width, height) {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (let col = 0; col < width; col += 1) {
    for (let row = 0; row < height; row += 1) {
      const point = hexToPixel({ col, row }, BASE_SIZE);
      left = Math.min(left, point.x - BASE_SIZE);
      right = Math.max(right, point.x + BASE_SIZE);
      top = Math.min(top, point.y - BASE_SIZE * SQRT3 / 2);
      bottom = Math.max(bottom, point.y + BASE_SIZE * SQRT3 / 2);
    }
  }
  return { left, right, top, bottom };
}

function polygon(context, center, size) {
  context.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 3) * i;
    const x = center.x + Math.cos(angle) * size;
    const y = center.y + Math.sin(angle) * size;
    if (i === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
}

function drawHex(context, center, size, value, patterns, patternCache, climate) {
  const elevation = Number.isInteger(value?.e) ? Math.max(0, Math.min(5, value.e)) : 0;
  const code = TERRAIN_CODES.includes(value?.t) ? value.t : 'clear';
  polygon(context, center, size - 0.7);
  context.fillStyle = climate.elevation[elevation];
  context.fill();
  const definition = terrainInfo(code);
  const tint = climate.terrain[code] ?? definition.color;
  if (tint) {
    polygon(context, center, size - 0.7);
    context.fillStyle = tint;
    context.fill();
  }
  if (patterns && definition.pattern) {
    if (!patternCache.has(code)) patternCache.set(code, createTerrainPattern(context, code, climate.ink));
    polygon(context, center, size - 0.7);
    context.fillStyle = patternCache.get(code);
    context.fill();
  }
  polygon(context, center, size - 0.7);
  context.lineWidth = 1;
  context.strokeStyle = climate.line;
  context.stroke();

  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = `${Math.max(7, size * 0.29)}px system-ui, sans-serif`;
  context.fillStyle = climate.text;
  context.fillText(`${String(center.col + 1).padStart(2, '0')}${String(center.row + 1).padStart(2, '0')}`, center.x, center.y - size * 0.2);
  let detail = '';
  if (elevation > 0) detail = `E${elevation}`;
  if (code === 'water1' || code === 'water2') detail = `${detail}${detail ? ' ' : ''}${code === 'water1' ? '1' : '2'}`;
  if (code === 'building') detail = `${detail}${detail ? ' ' : ''}H${value?.bh ?? 1} CF ${value?.cf ?? 40}${value?.cfMax === undefined ? '' : `/${value.cfMax}`}`;
  if (detail) {
    context.font = `${Math.max(7, size * 0.27)}px system-ui, sans-serif`;
    context.fillText(detail, center.x, center.y + size * 0.23);
  }
}

function drawSheetBorders(context, width, height, size, climate) {
  context.save();
  context.strokeStyle = climate.sheet;
  context.lineWidth = 3;
  context.setLineDash([8, 4]);
  if (width > MAPSHEET_COLUMNS) {
    const x = hexToPixel({ col: MAPSHEET_COLUMNS - 1, row: 0 }, size).x + size * 0.75;
    context.beginPath();
    context.moveTo(x, -size);
    context.lineTo(x, height * SQRT3 * size + size);
    context.stroke();
  }
  if (height > MAPSHEET_ROWS) {
    const y = hexToPixel({ col: 0, row: MAPSHEET_ROWS - 1 }, size).y + size * SQRT3 / 2;
    context.beginPath();
    context.moveTo(-size, y);
    context.lineTo(width * 1.5 * size + size, y);
    context.stroke();
  }
  context.restore();
}

function drawPiece(context, piece, center, size, selected = false, alpha = 1) {
  const color = piece.color;
  const radius = size * 0.42;
  context.save();
  context.globalAlpha = alpha;
  context.fillStyle = color;
  context.strokeStyle = selected ? '#ffe08a' : '#ffffff';
  context.lineWidth = selected ? 3 : 1.7;
  context.beginPath();
  context.arc(center.x, center.y, radius, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  const direction = piece.vector;
  const tip = { x: center.x + direction.x * radius * 0.82, y: center.y + direction.y * radius * 0.82 };
  context.strokeStyle = '#111923';
  context.lineWidth = Math.max(1.5, size * 0.08);
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(center.x - direction.x * radius * 0.35, center.y - direction.y * radius * 0.35);
  context.lineTo(tip.x, tip.y);
  context.stroke();
  context.fillStyle = '#111923';
  context.beginPath();
  context.arc(tip.x, tip.y, size * 0.07, 0, Math.PI * 2);
  context.fill();

  const square = piece.square;
  if (square) {
    const side = size * 0.42;
    const x = center.x + size * 0.42;
    const y = center.y - size * 0.66;
    context.fillStyle = square.fill;
    context.fillRect(x, y, side, side);
    context.strokeStyle = '#111923';
    context.lineWidth = Math.max(1, size * 0.045);
    context.strokeRect(x, y, side, side);
    context.fillStyle = square.text;
    context.font = `700 ${Math.max(7, size * 0.24)}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(square.value, x + side / 2, y + side / 2);
  }
  context.font = `600 ${Math.max(8, size * 0.30)}px system-ui, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineWidth = Math.max(2, size * 0.12);
  context.strokeStyle = 'rgba(17, 25, 35, .96)';
  context.strokeText(piece.name, center.x, center.y + size * 0.72, size * 3.4);
  context.fillStyle = piece.textColor;
  context.fillText(piece.name, center.x, center.y + size * 0.72, size * 3.4);
  context.restore();
}

function drawMarker(context, marker, center, size, selected = false, alpha = 1) {
  const shared = marker.shared;
  const point = shared ? { x: center.x + size * 0.43, y: center.y + size * 0.43 } : center;
  const radius = shared ? size * 0.26 : size * 0.36;
  context.save();
  context.globalAlpha = alpha;
  context.fillStyle = marker.color;
  context.strokeStyle = selected ? '#ffe08a' : '#ffffff';
  context.lineWidth = selected ? 3 : 1.6;
  context.beginPath();
  context.moveTo(point.x, point.y - radius);
  context.lineTo(point.x + radius, point.y);
  context.lineTo(point.x, point.y + radius);
  context.lineTo(point.x - radius, point.y);
  context.closePath();
  context.fill();
  context.stroke();
  context.font = `600 ${Math.max(8, size * 0.28)}px system-ui, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineWidth = Math.max(2, size * 0.12);
  context.strokeStyle = 'rgba(17, 25, 35, .96)';
  context.strokeText(marker.name, center.x, center.y + size * 0.77, size * 3.4);
  context.fillStyle = '#ffffff';
  context.fillText(marker.name, center.x, center.y + size * 0.77, size * 3.4);
  context.restore();
}

function drawToolOverlay(context, overlay, size) {
  if (!overlay) return;
  const start = hexToPixel(overlay.a, size);
  const end = hexToPixel(overlay.b, size);
  if (overlay.kind === 'los') {
    for (const hex of overlay.crossed ?? []) {
      const center = hexToPixel(hex, size);
      polygon(context, center, size * 0.85);
      context.fillStyle = 'rgba(245, 211, 97, .35)';
      context.fill();
    }
    for (const hex of overlay.ambiguous ?? []) {
      const center = hexToPixel(hex, size);
      polygon(context, center, size * 0.85);
      context.fillStyle = 'rgba(238, 109, 97, .35)';
      context.fill();
    }
  }
  context.save();
  context.strokeStyle = overlay.color ?? '#ffffff';
  context.lineWidth = Math.max(2, size * 0.09);
  context.setLineDash(overlay.kind === 'los' ? [size * 0.3, size * 0.15] : []);
  context.beginPath();
  context.moveTo(start.x, start.y);
  context.lineTo(end.x, end.y);
  context.stroke();
  context.setLineDash([]);
  context.fillStyle = overlay.color ?? '#ffffff';
  for (const point of [start, end]) {
    context.beginPath();
    context.arc(point.x, point.y, size * 0.16, 0, Math.PI * 2);
    context.fill();
  }
  context.font = `700 ${Math.max(10, size * 0.42)}px system-ui, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'bottom';
  const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  context.lineWidth = Math.max(2, size * 0.12);
  context.strokeStyle = '#111923';
  const text = overlay.kind === 'measure' ? `${overlay.distance} hexes` : 'LOS';
  context.strokeText(text, mid.x, mid.y - size * 0.15);
  context.fillText(text, mid.x, mid.y - size * 0.15);
  context.restore();
}

function drawEntities(context, entities, size) {
  for (const overlay of [entities.overlay ?? []].flat()) drawToolOverlay(context, overlay, size);
  const pieces = entities.pieces ?? [];
  const markers = entities.markers ?? [];
  const previews = entities.previews ?? [];
  const cursor = entities.cursor;
  for (const piece of pieces) {
    const center = hexToPixel({ col: piece.c, row: piece.r }, size);
    drawPiece(context, piece, center, size, piece.id === entities.selectedId);
  }
  for (const marker of markers) {
    const shared = pieces.some(piece => piece.c === marker.c && piece.r === marker.r);
    const center = hexToPixel({ col: marker.c, row: marker.r }, size);
    drawMarker(context, { ...marker, shared }, center, size, marker.id === entities.selectedId);
  }
  for (const preview of previews) {
    const item = [...pieces, ...markers].find(value => value.id === preview.id);
    const following = Number.isFinite(preview.x) && Number.isFinite(preview.y);
    if (!item || (!following && item.c === preview.c && item.r === preview.r)) continue;
    // x and y are the other player's pointer, so the ghost glides instead of hopping between hexes.
    const center = following ? { x: preview.x, y: preview.y } : hexToPixel({ col: preview.c, row: preview.r }, size);
    if ('facing' in item) drawPiece(context, item, center, size, false, 0.45);
    else drawMarker(context, { ...item, shared: pieces.some(piece => piece.c === preview.c && piece.r === preview.r) }, center, size, false, 0.45);
  }
  if (cursor) {
    const center = hexToPixel({ col: cursor.col, row: cursor.row }, size);
    polygon(context, center, size - 2);
    // Widths are in device pixels so the cursor stays visible at any zoom.
    const pixel = 1 / Math.hypot(context.getTransform().a, context.getTransform().b);
    context.lineWidth = 5 * pixel;
    context.strokeStyle = '#fff';
    context.stroke();
    context.lineWidth = 2 * pixel;
    context.strokeStyle = '#000';
    context.stroke();
  }
}

function populateLegend() {
  const legend = document.querySelector('#legend');
  if (!legend) return;
  legend.replaceChildren();
  for (const code of TERRAIN_CODES) {
    const row = document.createElement('div');
    row.className = 'legend-row';
    const swatch = document.createElement('span');
    swatch.className = `legend-swatch terrain-${code}`;
    swatch.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = terrainInfo(code).label;
    row.append(swatch, label);
    legend.append(row);
  }
}

export function initializeBoard(canvas, initialMap = {}) {
  const map = {
    width: initialMap.width ?? DEFAULT_MAP_WIDTH,
    height: initialMap.height ?? DEFAULT_MAP_HEIGHT,
    hexes: initialMap.hexes ?? new Map(),
  };
  let patterns = true;
  let climate = climateInfo(initialMap.climate ?? DEFAULT_CLIMATE);
  let frame = 0;
  const cache = new Map();
  const inputHandlers = {};
  let entities = { pieces: [], markers: [], previews: [], overlay: null, selectedId: null };
  let bounds = boundsFor(map.width, map.height);
  const camera = makeCamera(bounds);
  const context = canvas.getContext('2d');

  function scheduleDraw() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  }

  function draw() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    camera.width = rect.width;
    camera.height = rect.height;
    if (camera.autoFit) {
      camera.scale = Math.min((rect.width - 20) / (bounds.right - bounds.left), (rect.height - 20) / (bounds.bottom - bounds.top), 2);
      camera.scale = Math.max(0.3, camera.scale);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);
    context.save();
    context.translate(rect.width / 2 + camera.panX, rect.height / 2 + camera.panY);
    context.scale(camera.scale, camera.scale);
    context.translate(-camera.centerX, -camera.centerY);
    for (let col = 0; col < map.width; col += 1) {
      for (let row = 0; row < map.height; row += 1) {
        const center = hexToPixel({ col, row }, BASE_SIZE);
        drawHex(context, { ...center, col, row }, BASE_SIZE, map.hexes.get(`${col},${row}`), patterns, cache, climate);
      }
    }
    drawSheetBorders(context, map.width, map.height, BASE_SIZE, climate);
    drawEntities(context, entities, BASE_SIZE);
    context.restore();
  }

  const resizeObserver = new ResizeObserver(scheduleDraw);
  resizeObserver.observe(canvas);
  inputHandlers.toHex = point => pixelToHex(camera.screenToWorld(point), BASE_SIZE);
  attachBoardInput(canvas, camera, scheduleDraw, inputHandlers);
  populateLegend();
  scheduleDraw();

  return {
    getMap: () => map,
    setMap(next) {
      map.name = next.name ?? map.name ?? 'Untitled map';
      map.width = next.width;
      map.height = next.height;
      map.hexes = next.hexes;
      bounds = boundsFor(map.width, map.height);
      camera.centerX = (bounds.left + bounds.right) / 2;
      camera.centerY = (bounds.top + bounds.bottom) / 2;
      camera.scale = 1;
      camera.autoFit = true;
      camera.panX = 0;
      camera.panY = 0;
      cache.clear();
      scheduleDraw();
    },
    // Unlike setMap this keeps the camera, so terrain edits during a game don't jump the view.
    updateTerrain(hexes) {
      map.hexes = hexes;
      cache.clear();
      scheduleDraw();
    },
    setEntities(next) {
      entities = { ...entities, ...next };
      scheduleDraw();
    },
    setInputHandlers(handlers) {
      Object.assign(inputHandlers, handlers);
      inputHandlers.toHex = point => pixelToHex(camera.screenToWorld(point), BASE_SIZE);
    },
    screenToHex(point) {
      return pixelToHex(camera.screenToWorld(point), BASE_SIZE);
    },
    redraw: scheduleDraw,
    setClimate(id) {
      climate = climateInfo(id);
      cache.clear();
      scheduleDraw();
    },
    togglePatterns(enabled) {
      patterns = Boolean(enabled);
      cache.clear();
      scheduleDraw();
    },
    dispose() {
      resizeObserver.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
