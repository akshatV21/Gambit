import { Chess } from 'chess.js';
import type { Color, PieceSymbol } from './types';

export interface EditorPiece {
  color: Color;
  type: PieceSymbol;
}

export type EditorGrid = (EditorPiece | null)[][]; // [row 0..7 (rank 8..1)][col 0..7 (file a..h)]

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export function createEmptyGrid(): EditorGrid {
  return Array.from({ length: 8 }, () => Array<EditorPiece | null>(8).fill(null));
}

export function parseFenToEditorState(fen: string): {
  grid: EditorGrid;
  turn: Color;
  castling: CastlingRights;
} {
  const parts = fen.trim().split(/\s+/);
  const boardPart = parts[0] ?? '8/8/8/8/8/8/8/8';
  const turn: Color = parts[1] === 'b' ? 'b' : 'w';
  const castlingStr = parts[2] ?? 'KQkq';

  const grid = createEmptyGrid();
  const rows = boardPart.split('/');
  for (let r = 0; r < 8 && r < rows.length; r++) {
    let col = 0;
    for (const ch of rows[r]) {
      if (col >= 8) break;
      if (ch >= '1' && ch <= '8') {
        col += parseInt(ch, 10);
      } else {
        const lower = ch.toLowerCase();
        if (['p', 'n', 'b', 'r', 'q', 'k'].includes(lower)) {
          const color: Color = ch === ch.toUpperCase() ? 'w' : 'b';
          grid[r][col] = { color, type: lower as PieceSymbol };
          col += 1;
        }
      }
    }
  }

  return {
    grid,
    turn,
    castling: {
      wK: castlingStr.includes('K'),
      wQ: castlingStr.includes('Q'),
      bK: castlingStr.includes('k'),
      bQ: castlingStr.includes('q'),
    },
  };
}

export function buildFenFromEditorState(
  grid: EditorGrid,
  turn: Color,
  castling: CastlingRights
): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let rowStr = '';
    let empty = 0;
    for (let c = 0; c < 8; c++) {
      const cell = grid[r][c];
      if (!cell) {
        empty += 1;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr +=
          cell.color === 'w' ? cell.type.toUpperCase() : cell.type.toLowerCase();
      }
    }
    if (empty > 0) rowStr += String(empty);
    rows.push(rowStr || '8');
  }

  let castlingStr = '';
  if (castling.wK) castlingStr += 'K';
  if (castling.wQ) castlingStr += 'Q';
  if (castling.bK) castlingStr += 'k';
  if (castling.bQ) castlingStr += 'q';
  if (!castlingStr) castlingStr = '-';

  return `${rows.join('/')} ${turn} ${castlingStr} - 0 1`;
}

export function validateEditorFen(fen: string): { valid: boolean; error?: string } {
  try {
    const chess = new Chess(fen);
    void chess.fen();
    return { valid: true };
  } catch (e) {
    return {
      valid: false,
      error: e instanceof Error ? e.message : 'Illegal chess position',
    };
  }
}
