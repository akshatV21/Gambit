import { describe, expect, it } from 'vitest';
import {
  coordsToSquare,
  isLightSquare,
  squareToCoords,
} from '@/components/board/boardUtils';

describe('boardUtils', () => {
  it('assigns standard chessboard light/dark parity to all corner and queen squares', () => {
    expect(isLightSquare('a1')).toBe(false);
    expect(isLightSquare('h1')).toBe(true);
    expect(isLightSquare('a8')).toBe(true);
    expect(isLightSquare('h8')).toBe(false);
    expect(isLightSquare('d1')).toBe(true);
    expect(isLightSquare('d8')).toBe(false);
    expect(isLightSquare('e1')).toBe(false);
    expect(isLightSquare('e8')).toBe(true);
  });

  it('maps board coordinates accurately for both white and black orientations', () => {
    // White at bottom: top-left (0,0) = a8 (light), bottom-right (7,7) = h1 (light)
    expect(coordsToSquare(0, 0, 'w')).toBe('a8');
    expect(coordsToSquare(7, 7, 'w')).toBe('h1');
    expect(squareToCoords('a1', 'w')).toEqual({ col: 0, row: 7 });
    expect(squareToCoords('h8', 'w')).toEqual({ col: 7, row: 0 });

    // Black at bottom: top-left (0,0) = h1 (light), bottom-left (0,7) = h8 (dark), bottom-right (7,7) = a8 (light)
    expect(coordsToSquare(0, 0, 'b')).toBe('h1');
    expect(coordsToSquare(0, 7, 'b')).toBe('h8');
    expect(coordsToSquare(7, 7, 'b')).toBe('a8');
    expect(squareToCoords('h8', 'b')).toEqual({ col: 0, row: 7 });
    expect(squareToCoords('a8', 'b')).toEqual({ col: 7, row: 7 });
  });
});
