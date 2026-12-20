// Colour tokens live in css/themes.css so a theme can paint before any script runs; this list only feeds the picker.
export const THEME_STORAGE_KEY = 'btbrd.theme.v1';
export const DEFAULT_THEME = 'mossy';
export const THEMES = Object.freeze([
  { id: 'mossy', label: 'Mossy green', scheme: 'dark' },
  { id: 'deepblue', label: 'Deep blue', scheme: 'dark' },
  { id: 'whiteruled', label: 'White, ruled', scheme: 'light' },
  { id: 'cockpit', label: 'Mech cockpit', scheme: 'dark' },
  { id: 'industrial', label: 'Industrial', scheme: 'dark' },
  { id: 'cyber', label: 'Cyber', scheme: 'dark' },
  { id: 'materialDark', label: 'Material Dark', scheme: 'dark' },
  { id: 'parchment', label: 'Parchment', scheme: 'light' },
  { id: 'noir', label: 'Noir', scheme: 'dark' },
  { id: 'bloodmoon', label: 'Blood Moon', scheme: 'dark' },
  { id: 'chalkboard', label: 'Chalkboard', scheme: 'dark' },
  { id: 'corkboard', label: 'Corkboard', scheme: 'dark' },
  { id: 'newspaper', label: 'Newspaper', scheme: 'light' },
  { id: 'bubblegum', label: 'Bubblegum', scheme: 'light' },
  { id: 'battletech', label: 'American Mecha', scheme: 'dark' },
]);

export function isTheme(id) {
  return THEMES.some(theme => theme.id === id);
}
