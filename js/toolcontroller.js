import { label } from './hex.js';
import { getTerrain } from './state.js';
import { terrainInfo } from './terrain.js';
import { isValidSharedTool, lineDetails, measureHexes, traceLineOfSight } from './tools.js';

export const NEUTRAL_TOOL_COLOR = '#b8c2cc';

function sameHex(left, right) {
  return left.col === right.col && left.row === right.row;
}

function buildOverlay(kind, a, b, color) {
  if (kind === 'measure') return { kind, a, b, color, distance: measureHexes(a, b).distance };
  const { crossed, ambiguous, path } = traceLineOfSight(a, b);
  return { kind, a, b, color, crossed, ambiguous, path };
}

function addLine(parent, tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}

function describeHex(entry, ambiguous) {
  const terrain = `${terrainInfo(entry.t).label}, elevation ${entry.e}${entry.bh ? `, height ${entry.bh}` : ''}`;
  return `${label(entry)} · ${terrain}${ambiguous ? ' (on the edge - the defender picks one hex of each pair)' : ''}`;
}

export function createToolController({ board, results, getMap, getColor, onShare, onClear }) {
  const remote = new Map();
  let kind = null;
  let a = null;
  let b = null;
  let shared = false;

  function complete() {
    return Boolean(kind && a && b);
  }

  function renderResults(overlay) {
    results.replaceChildren();
    if (!kind) return;
    if (!a) addLine(results, 'p', 'Pick hex A.');
    else if (!b) addLine(results, 'p', `Point A: ${label(a)}. Pick hex B.`);
    else if (kind === 'measure') addLine(results, 'p', `${label(a)} to ${label(b)}: ${overlay.distance} hexes.`);
    else {
      const map = getMap();
      addLine(results, 'p', `${label(a)} (elevation ${getTerrain(map, a.col, a.row).e}) to ${label(b)} (elevation ${getTerrain(map, b.col, b.row).e}). The app does not decide blocking.`);
      const ambiguous = new Set(overlay.ambiguous.map(hex => `${hex.col},${hex.row}`));
      const list = document.createElement('ol');
      for (const entry of lineDetails(map, overlay.path)) addLine(list, 'li', describeHex(entry, ambiguous.has(`${entry.col},${entry.row}`)));
      results.append(list);
    }
  }

  function refresh() {
    const overlays = [...remote.values()];
    let local = null;
    if (complete()) {
      local = buildOverlay(kind, a, b, getColor());
      overlays.push(local);
    }
    board.setEntities({ overlay: overlays });
    renderResults(local);
  }

  function shareIfNeeded() {
    if (shared && complete()) onShare({ kind, a, b });
  }

  function reset() {
    kind = null;
    a = null;
    b = null;
    if (shared) onClear();
    refresh();
  }

  return {
    isActive: () => kind !== null,
    refresh,
    select(next) {
      reset();
      kind = next;
      refresh();
    },
    stop: reset,
    pick(hex) {
      if (!kind) return;
      if (!a || b) { a = hex; b = null; if (shared) onClear(); } else b = hex;
      refresh();
      shareIfNeeded();
    },
    grabbedEnd(hex) {
      if (!complete()) return null;
      if (sameHex(hex, a)) return 'a';
      return sameHex(hex, b) ? 'b' : null;
    },
    moveEnd(end, hex) {
      if (end === 'a') a = hex; else b = hex;
      refresh();
      shareIfNeeded();
    },
    setShared(value) {
      shared = value;
      if (!shared) onClear();
      else shareIfNeeded();
    },
    setRemote(overlay, color) {
      if (!isValidSharedTool(overlay, getMap())) return;
      remote.set(overlay.seat ?? 'spectator', buildOverlay(overlay.kind, overlay.a, overlay.b, color));
      refresh();
    },
    clearRemote(seat) {
      remote.delete(seat ?? 'spectator');
      refresh();
    },
    clearAll() {
      remote.clear();
      shared = false;
      reset();
    },
  };
}
