import { MOVEMENT_MODIFIERS, SEAT_COLORS } from './config.js';

const TMM_COLORS = Object.freeze({ walk: '#ffffff', run: '#15191d', jump: '#c53636', prone: '#f3d64c' });

export function seatColor(seat) {
  return SEAT_COLORS[seat - 1] ?? '#64748b';
}

export function movementSquare(mode, tmm) {
  const fill = TMM_COLORS[mode];
  if (!fill) return null;
  return { fill, text: mode === 'run' ? '#ffffff' : '#15191d', value: String(tmm) };
}

export function modifierForMode(mode) {
  return MOVEMENT_MODIFIERS[mode] ?? 0;
}

export function rotateFacing(facing, direction = 1) {
  return ((facing + direction) % 6 + 6) % 6;
}

export function facingVector(facing) {
  const angle = (-Math.PI / 2) + (Math.PI / 3) * facing;
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

export function contrastColor(hexColor) {
  const rgb = hexColor.match(/[a-f\d]{2}/gi)?.map(value => Number.parseInt(value, 16) / 255) ?? [0.4, 0.4, 0.4];
  const linear = rgb.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  return luminance > 0.42 ? '#101820' : '#ffffff';
}

// A piece with everything the renderer needs: seat colour, facing vector, TMM square and a readable label colour.
export function drawablePiece(piece) {
  const color = seatColor(piece.seat);
  return { ...piece, color, vector: facingVector(piece.facing), square: movementSquare(piece.mode, piece.tmm), textColor: contrastColor(color) };
}
