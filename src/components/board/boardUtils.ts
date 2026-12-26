import type { Color, ShapeColor, Square } from '@/core/types';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

export function squareToCoords(
  square: Square,
  orientation: Color
): { col: number; row: number } {
  const fileIdx = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rankNum = parseInt(square[1], 10); // 1..8
  if (orientation === 'w') {
    return { col: fileIdx, row: 8 - rankNum };
  }
  return { col: 7 - fileIdx, row: rankNum - 1 };
}

export function coordsToSquare(
  col: number,
  row: number,
  orientation: Color
): Square | null {
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const fileIdx = orientation === 'w' ? col : 7 - col;
  const rankNum = orientation === 'w' ? 8 - row : row + 1;
  return `${FILES[fileIdx]}${rankNum}` as Square;
}

export function isLightSquare(square: Square): boolean {
  const fileIdx = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rankNum = parseInt(square[1], 10);
  return (fileIdx + rankNum) % 2 === 0;
}

export function getShapeColorFromEvent(
  e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean },
  kind: 'arrow' | 'highlight'
): ShapeColor {
  if (e.shiftKey) return 'green';
  if (e.ctrlKey || e.metaKey) return 'blue';
  if (e.altKey) return 'yellow';
  return kind === 'highlight' ? 'red' : 'orange';
}

export const ARROW_FILL: Record<ShapeColor, string> = {
  orange: 'rgba(255, 170, 0, 0.84)',
  red: 'rgba(235, 97, 80, 0.84)',
  green: 'rgba(134, 200, 74, 0.86)',
  blue: 'rgba(82, 176, 220, 0.86)',
  yellow: 'rgba(247, 208, 62, 0.86)',
};

export const HIGHLIGHT_FILL: Record<ShapeColor, string> = {
  red: 'rgba(235, 97, 80, 0.72)',
  orange: 'rgba(255, 170, 0, 0.68)',
  green: 'rgba(134, 200, 74, 0.68)',
  blue: 'rgba(82, 176, 220, 0.68)',
  yellow: 'rgba(247, 208, 62, 0.68)',
};
