import { parseGameText } from './state.js';

export const GAME_STORAGE_KEY = 'btbrd.game.v1';
const AUTOSAVE_DELAY_MS = 500;

export function downloadText(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// Debounced so a drag or terrain stroke produces one write; onResult(true/false) lets the page show or clear a warning.
export function createAutosaver(key, getText, onResult) {
  let timer = 0;
  function write() {
    timer = 0;
    try {
      localStorage.setItem(key, getText());
      onResult(true);
    } catch {
      onResult(false);
    }
  }
  return {
    schedule() {
      clearTimeout(timer);
      timer = setTimeout(write, AUTOSAVE_DELAY_MS);
    },
    flush() {
      if (timer) { clearTimeout(timer); write(); }
    },
  };
}

export function readGameAutosave() {
  try {
    const text = localStorage.getItem(GAME_STORAGE_KEY);
    if (!text) return null;
    return parseGameText(text);
  } catch {
    return null;
  }
}

export function clearGameAutosave() {
  try { localStorage.removeItem(GAME_STORAGE_KEY); } catch { /* storage unavailable; nothing to clear */ }
}
