import { describe, expect, it } from 'vitest';
import {
  buildFenFromEditorState,
  createEmptyGrid,
  parseFenToEditorState,
  validateEditorFen,
} from '@/core/boardEditorUtils';
import { DEFAULT_FEN } from '@/core/pieceTracker';

describe('boardEditorUtils', () => {
  it('round-trips standard starting FEN through editor grid', () => {
    const parsed = parseFenToEditorState(DEFAULT_FEN);
    expect(parsed.turn).toBe('w');
    expect(parsed.castling).toEqual({ wK: true, wQ: true, bK: true, bQ: true });
    expect(parsed.grid[0][0]).toEqual({ color: 'b', type: 'r' });
    expect(parsed.grid[7][4]).toEqual({ color: 'w', type: 'k' });

    const rebuilt = buildFenFromEditorState(
      parsed.grid,
      parsed.turn,
      parsed.castling
    );
    expect(rebuilt).toBe(DEFAULT_FEN);
    expect(validateEditorFen(rebuilt).valid).toBe(true);
  });

  it('rejects illegal empty board without kings', () => {
    const empty = createEmptyGrid();
    const fen = buildFenFromEditorState(empty, 'w', {
      wK: false,
      wQ: false,
      bK: false,
      bQ: false,
    });
    expect(validateEditorFen(fen).valid).toBe(false);
  });
});
