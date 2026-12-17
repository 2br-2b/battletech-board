const terrain = {
  clear: {
    label: 'Clear', color: null, pattern: null,
    note: '',
  },
  rough: {
    label: 'Rough', color: 'rgba(105, 91, 74, 0.38)', pattern: 'dots',
    note: '',
  },
  lightWoods: {
    label: 'Light Woods', color: 'rgba(91, 147, 92, 0.42)', pattern: 'diagonal',
    note: 'Light Woods: +1 defense (target-number modifier)',
  },
  heavyWoods: {
    label: 'Heavy Woods', color: 'rgba(37, 96, 58, 0.62)', pattern: 'crosshatch',
    note: 'Heavy Woods: +2 defense (target-number modifier)',
  },
  water1: {
    label: 'Water 1', color: 'rgba(89, 164, 210, 0.55)', pattern: 'waves',
    note: '',
  },
  water2: {
    label: 'Water 2', color: 'rgba(40, 110, 171, 0.68)', pattern: 'denseWaves',
    note: '',
  },
  building: {
    label: 'Building', color: 'rgba(112, 116, 121, 0.55)', pattern: 'bricks',
    note: '',
  },
};

export const TERRAIN_TYPES = Object.freeze(terrain);
export const TERRAIN_CODES = Object.freeze(Object.keys(terrain));
export const ELEVATION_COLORS = Object.freeze(['#F3E9D2', '#E6D3A8', '#D6BC85', '#C3A263', '#A98445', '#8A6A31']);

export function terrainInfo(code) {
  return TERRAIN_TYPES[code] ?? TERRAIN_TYPES.clear;
}

export function terrainName(code) {
  return terrainInfo(code).label;
}

export function createTerrainPattern(context, code) {
  const patternType = terrainInfo(code).pattern;
  if (!patternType) return null;
  const tile = document.createElement('canvas');
  tile.width = 16;
  tile.height = 16;
  const patternContext = tile.getContext('2d');
  patternContext.strokeStyle = 'rgba(17, 25, 35, 0.72)';
  patternContext.fillStyle = 'rgba(17, 25, 35, 0.72)';
  patternContext.lineWidth = 1.35;
  if (patternType === 'dots') {
    patternContext.beginPath();
    patternContext.arc(4, 4, 1.3, 0, Math.PI * 2);
    patternContext.arc(12, 12, 1.3, 0, Math.PI * 2);
    patternContext.fill();
  } else if (patternType === 'diagonal') {
    patternContext.beginPath();
    patternContext.moveTo(-4, 16);
    patternContext.lineTo(16, -4);
    patternContext.moveTo(4, 20);
    patternContext.lineTo(20, 4);
    patternContext.stroke();
  } else if (patternType === 'crosshatch') {
    patternContext.beginPath();
    patternContext.moveTo(-4, 16); patternContext.lineTo(16, -4);
    patternContext.moveTo(-4, 0); patternContext.lineTo(16, 20);
    patternContext.moveTo(0, -4); patternContext.lineTo(20, 16);
    patternContext.stroke();
  } else if (patternType === 'waves' || patternType === 'denseWaves') {
    patternContext.beginPath();
    for (let y = patternType === 'waves' ? 5 : 3; y < 16; y += patternType === 'waves' ? 8 : 5) {
      patternContext.moveTo(0, y);
      patternContext.quadraticCurveTo(4, y - 2, 8, y);
      patternContext.quadraticCurveTo(12, y + 2, 16, y);
    }
    patternContext.stroke();
  } else if (patternType === 'bricks') {
    patternContext.strokeRect(0, 0, 8, 8);
    patternContext.strokeRect(8, 8, 8, 8);
    patternContext.beginPath();
    patternContext.moveTo(8, 0); patternContext.lineTo(8, 8);
    patternContext.moveTo(0, 8); patternContext.lineTo(0, 16);
    patternContext.moveTo(16, 0); patternContext.lineTo(16, 8);
    patternContext.stroke();
  }
  return context.createPattern(tile, 'repeat');
}
