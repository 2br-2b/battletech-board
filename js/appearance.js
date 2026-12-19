import { CLIMATES, climateInfo } from './climates.js';
import { DEFAULT_THEME, isTheme, THEME_STORAGE_KEY, THEMES } from './themes.js';
import { TERRAIN_CODES } from './terrain.js';

function syncThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
}

function fillSelect(select, items) {
  select.replaceChildren(...items.map(item => new Option(item.label, item.id)));
}

export function initThemePicker(select) {
  const saved = document.documentElement.dataset.theme;
  const current = isTheme(saved) ? saved : DEFAULT_THEME;
  document.documentElement.dataset.theme = current;
  fillSelect(select, THEMES);
  select.value = current;
  syncThemeColor();
  select.addEventListener('change', () => {
    document.documentElement.dataset.theme = select.value;
    try { localStorage.setItem(THEME_STORAGE_KEY, select.value); } catch { /* the theme just won't persist */ }
    syncThemeColor();
  });
}

export function fillClimateSelect(select) {
  fillSelect(select, Object.entries(CLIMATES).map(([id, climate]) => ({ id, label: climate.label })));
}

// Legend swatches are plain DOM, so they read the climate through CSS variables.
export function applyClimateStyles(id) {
  const climate = climateInfo(id);
  const style = document.documentElement.style;
  style.setProperty('--ground', climate.elevation[0]);
  style.setProperty('--ink', climate.ink);
  for (const code of TERRAIN_CODES) {
    if (climate.terrain[code]) style.setProperty(`--terrain-${code}`, climate.terrain[code]);
  }
}
