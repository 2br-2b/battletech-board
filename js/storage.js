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
  let mirror = null;
  async function write() {
    timer = 0;
    let ok = true;
    const text = getText();
    try { localStorage.setItem(key, text); } catch { ok = false; }
    // The disk file is an extra copy: localStorage stays the source the Resume panel reads.
    if (mirror) {
      try { await mirror(text); } catch { ok = false; }
    }
    onResult(ok);
  }
  return {
    setMirror(next) { mirror = next; },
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

// File autosave (Chromium File System Access API). The handle lives in IndexedDB so a reload can offer to reuse it.
const HANDLE_DB = 'btbrd.files';
const HANDLE_KEY = 'autosave';

export const supportsFileAutosave = () => typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';

function openHandleDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(HANDLE_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('handles');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function handleStore(mode, run) {
  const db = await openHandleDb();
  return new Promise((resolve, reject) => {
    const request = run(db.transaction('handles', mode).objectStore('handles'));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function pickAutosaveFile(suggestedName) {
  const handle = await window.showSaveFilePicker({ suggestedName, types: [{ description: 'BattleTech game save', accept: { 'application/json': ['.json'] } }] });
  await handleStore('readwrite', store => store.put(handle, HANDLE_KEY)).catch(() => {});
  return handle;
}

export async function readStoredAutosaveHandle() {
  try { return (await handleStore('readonly', store => store.get(HANDLE_KEY))) ?? null; } catch { return null; }
}

// Must be called from a click when the permission is not already granted.
export async function hasWritePermission(handle, request = false) {
  const options = { mode: 'readwrite' };
  if ((await handle.queryPermission(options)) === 'granted') return true;
  return request && (await handle.requestPermission(options)) === 'granted';
}

export async function writeFileAutosave(handle, text) {
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
}
