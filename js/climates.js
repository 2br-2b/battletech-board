// Appearance only: a climate recolours the board and never changes terrain rules.
const ink = 'rgba(17, 25, 35, 0.72)';

const climates = {
  summer: {
    label: 'Summer',
    elevation: ['#E3EBC8', '#CFDDA6', '#B8CC85', '#9FB868', '#86A04F', '#6B8239'],
    terrain: { rough: 'rgba(120, 100, 70, 0.38)', lightWoods: 'rgba(44, 130, 64, 0.45)', heavyWoods: 'rgba(14, 82, 42, 0.66)', water1: 'rgba(80, 165, 215, 0.58)', water2: 'rgba(30, 105, 170, 0.7)', building: 'rgba(112, 116, 121, 0.58)' },
    ink, line: 'rgba(30, 40, 30, 0.7)', text: '#17202a', sheet: 'rgba(30, 38, 44, 0.84)',
  },
  spring: {
    label: 'Spring',
    elevation: ['#F1F5DC', '#E3EEC0', '#D1E3A3', '#BDD488', '#A7C36F', '#90AE58'],
    terrain: { rough: 'rgba(150, 120, 105, 0.36)', lightWoods: 'rgba(96, 170, 100, 0.45)', heavyWoods: 'rgba(44, 120, 78, 0.62)', water1: 'rgba(120, 200, 230, 0.6)', water2: 'rgba(50, 150, 205, 0.68)', building: 'rgba(125, 120, 128, 0.52)' },
    ink, line: 'rgba(50, 70, 50, 0.6)', text: '#1d2a22', sheet: 'rgba(40, 60, 46, 0.8)',
  },
  fall: {
    label: 'Fall',
    elevation: ['#F4E4C6', '#EBCB96', '#DDAA68', '#C98748', '#AF6A33', '#8F5126'],
    terrain: { rough: 'rgba(100, 70, 50, 0.4)', lightWoods: 'rgba(204, 96, 30, 0.46)', heavyWoods: 'rgba(130, 40, 20, 0.62)', water1: 'rgba(90, 150, 165, 0.6)', water2: 'rgba(40, 100, 125, 0.72)', building: 'rgba(110, 104, 100, 0.58)' },
    ink: 'rgba(40, 20, 10, 0.72)', line: 'rgba(60, 35, 20, 0.7)', text: '#2a1a0e', sheet: 'rgba(60, 35, 20, 0.84)',
  },
  winter: {
    label: 'Winter',
    elevation: ['#F7FAFC', '#E8EFF5', '#D6E1EC', '#C2D1E0', '#AEC0D3', '#97ACC2'],
    terrain: { rough: 'rgba(100, 112, 130, 0.42)', lightWoods: 'rgba(60, 110, 100, 0.46)', heavyWoods: 'rgba(24, 66, 68, 0.66)', water1: 'rgba(120, 175, 210, 0.6)', water2: 'rgba(50, 110, 165, 0.7)', building: 'rgba(100, 108, 120, 0.58)' },
    ink: 'rgba(20, 35, 55, 0.74)', line: 'rgba(60, 85, 110, 0.7)', text: '#16222f', sheet: 'rgba(40, 60, 85, 0.84)',
  },
  desert: {
    label: 'Desert',
    elevation: ['#F6E7C1', '#EBD197', '#DDB86F', '#CC9C4E', '#B5803A', '#946428'],
    terrain: { rough: 'rgba(140, 78, 48, 0.42)', lightWoods: 'rgba(140, 150, 60, 0.46)', heavyWoods: 'rgba(78, 100, 40, 0.62)', water1: 'rgba(70, 170, 175, 0.62)', water2: 'rgba(25, 115, 135, 0.72)', building: 'rgba(120, 108, 98, 0.58)' },
    ink: 'rgba(50, 28, 12, 0.72)', line: 'rgba(80, 50, 25, 0.7)', text: '#2e1c0a', sheet: 'rgba(70, 42, 20, 0.84)',
  },
  jungle: {
    label: 'Jungle bog',
    elevation: ['#DDE3BF', '#C2CC98', '#A3B074', '#85965A', '#6A7C46', '#506032'],
    terrain: { rough: 'rgba(90, 66, 38, 0.48)', lightWoods: 'rgba(24, 120, 66, 0.52)', heavyWoods: 'rgba(6, 64, 36, 0.74)', water1: 'rgba(70, 125, 105, 0.66)', water2: 'rgba(28, 78, 70, 0.78)', building: 'rgba(100, 100, 88, 0.6)' },
    ink: 'rgba(8, 24, 14, 0.76)', line: 'rgba(20, 40, 24, 0.72)', text: '#0f1e12', sheet: 'rgba(14, 34, 20, 0.86)',
  },
};

export const CLIMATES = Object.freeze(climates);
export const CLIMATE_IDS = Object.freeze(Object.keys(climates));
export const DEFAULT_CLIMATE = 'summer';

export function isClimate(id) {
  return CLIMATE_IDS.includes(id);
}

export function climateInfo(id) {
  return CLIMATES[id] ?? CLIMATES[DEFAULT_CLIMATE];
}
