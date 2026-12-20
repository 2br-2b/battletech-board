import { label } from './hex.js';
import { getTerrain } from './state.js';
import { terrainInfo } from './terrain.js';

// Keyboard route: the cursor walks the hexes, Enter does what a tap does, M moves the selected item.
export function createBoardKeyboard({ canvas, board, getState, itemAt, selectItemAt, wantsTap, tapHex, getSelectedId, applyAction, toast }) {
  let cursor = null;

  function describe() {
    const terrain = getTerrain(getState().map, cursor.col, cursor.row);
    const found = itemAt(cursor);
    const occupant = found ? `, ${found.item.name}, seat ${found.item.seat}` : '';
    document.querySelector('#cursor-readout').textContent = `Hex ${label(cursor)}, ${terrainInfo(terrain.t).label}, elevation ${terrain.e}${occupant}`;
  }

  function move(dCol, dRow) {
    const { width, height } = getState().map;
    cursor = {
      col: Math.max(0, Math.min(width - 1, (cursor?.col ?? Math.floor(width / 2)) + dCol)),
      row: Math.max(0, Math.min(height - 1, (cursor?.row ?? Math.floor(height / 2)) + dRow)),
    };
    board.setEntities({ cursor });
    describe();
  }

  function activate() {
    if (wantsTap()) {
      tapHex(cursor);
      return;
    }
    if (!selectItemAt(cursor, true)) toast('Nothing on this hex.');
  }

  function moveSelected() {
    const state = getState();
    const found = [...state.pieces, ...state.markers].find(item => item.id === getSelectedId());
    if (!found) {
      toast('Select a piece or marker first (Enter on its hex).');
      return;
    }
    applyAction({ type: state.pieces.includes(found) ? 'pieceMove' : 'markerMove', id: found.id, c: cursor.col, r: cursor.row });
  }

  canvas.addEventListener('keydown', event => {
    if (!getState() || event.ctrlKey || event.metaKey || event.altKey) return;
    const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (steps[event.key]) move(...steps[event.key]);
    else if (event.key === 'Enter' || event.key === ' ') { if (!cursor) move(0, 0); activate(); }
    else if (event.key.toLowerCase() === 'm' && cursor) moveSelected();
    else return;
    event.preventDefault();
  });
  canvas.addEventListener('focus', () => { if (getState()) move(0, 0); });
  canvas.addEventListener('blur', () => board.setEntities({ cursor: null }));
  return { reset() { cursor = null; } };
}
