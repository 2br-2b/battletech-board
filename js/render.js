import { DEFAULT_MAP_HEIGHT, DEFAULT_MAP_WIDTH, MAPSHEET_COLUMNS, MAPSHEET_ROWS } from './config.js';
import { hexToPixel } from './hex.js';
import { attachBoardInput } from './input.js';
import { createTerrainPattern, ELEVATION_COLORS, TERRAIN_CODES, terrainInfo } from './terrain.js';

const BASE_SIZE = 24;
const SQRT3 = Math.sqrt(3);

function makeCamera(bounds) {
  return {
    width: 1,
    height: 1,
    scale: 1,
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

function drawHex(context, center, size, value, patterns, patternCache) {
  const elevation = Number.isInteger(value?.e) ? Math.max(0, Math.min(5, value.e)) : 0;
  const code = terrainInfo(value?.t) ? value.t : 'clear';
  polygon(context, center, size - 0.7);
  context.fillStyle = ELEVATION_COLORS[elevation];
  context.fill();
  const definition = terrainInfo(code);
  if (definition.color) {
    polygon(context, center, size - 0.7);
    context.fillStyle = definition.color;
    context.fill();
  }
  if (patterns && definition.pattern) {
    if (!patternCache.has(code)) patternCache.set(code, createTerrainPattern(context, code));
    polygon(context, center, size - 0.7);
    context.fillStyle = patternCache.get(code);
    context.fill();
  }
  polygon(context, center, size - 0.7);
  context.lineWidth = 1;
  context.strokeStyle = 'rgba(30, 37, 40, .82)';
  context.stroke();

  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = `${Math.max(7, size * 0.29)}px system-ui, sans-serif`;
  context.fillStyle = '#17202a';
  context.fillText(`${String(center.col + 1).padStart(2, '0')}${String(center.row + 1).padStart(2, '0')}`, center.x, center.y - size * 0.2);
  let detail = '';
  if (elevation > 0) detail = `E${elevation}`;
  if (code === 'water1' || code === 'water2') detail = `${detail}${detail ? ' ' : ''}${code === 'water1' ? '1' : '2'}`;
  if (code === 'building') detail = `${detail}${detail ? ' ' : ''}H${value?.bh ?? 1} CF ${value?.cf ?? 40}`;
  if (detail) {
    context.font = `${Math.max(7, size * 0.27)}px system-ui, sans-serif`;
    context.fillText(detail, center.x, center.y + size * 0.23);
  }
}

function drawSheetBorders(context, width, height, size) {
  context.save();
  context.strokeStyle = 'rgba(30, 38, 44, .84)';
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
  let frame = 0;
  const cache = new Map();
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
    if (camera.scale === 1 && camera.panX === 0 && camera.panY === 0) {
      camera.scale = Math.min((rect.width - 20) / (bounds.right - bounds.left), (rect.height - 20) / (bounds.bottom - bounds.top), 1);
      camera.scale = Math.max(0.3, camera.scale);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);
    context.save();
    context.translate(rect.width / 2 + camera.panX, rect.height / 2 + camera.panY);
    context.scale(camera.scale, camera.scale);
    context.translate(-camera.centerX, -camera.centerY);
    cache.clear();
    for (let col = 0; col < map.width; col += 1) {
      for (let row = 0; row < map.height; row += 1) {
        const center = hexToPixel({ col, row }, BASE_SIZE);
        drawHex(context, { ...center, col, row }, BASE_SIZE, map.hexes.get(`${col},${row}`), patterns, cache);
      }
    }
    drawSheetBorders(context, map.width, map.height, BASE_SIZE);
    context.restore();
  }

  const resizeObserver = new ResizeObserver(scheduleDraw);
  resizeObserver.observe(canvas);
  attachBoardInput(canvas, camera, scheduleDraw);
  populateLegend();
  scheduleDraw();

  return {
    getMap: () => map,
    setMap(next) {
      map.width = next.width;
      map.height = next.height;
      map.hexes = next.hexes;
      bounds = boundsFor(map.width, map.height);
      camera.centerX = (bounds.left + bounds.right) / 2;
      camera.centerY = (bounds.top + bounds.bottom) / 2;
      camera.scale = 1;
      camera.panX = 0;
      camera.panY = 0;
      cache.clear();
      scheduleDraw();
    },
    redraw: scheduleDraw,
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
