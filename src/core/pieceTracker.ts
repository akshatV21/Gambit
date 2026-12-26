import { Chess } from 'chess.js';
import type { Color, PieceSymbol, Square, TrackedPiece } from './types';

export const DEFAULT_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export function createInitialPieces(fen: string = DEFAULT_FEN): TrackedPiece[] {
  const chess = new Chess(fen);
  const board = chess.board();
  const pieces: TrackedPiece[] = [];
  const counts: Record<string, number> = {};

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (!cell) continue;
      const rank = 8 - r;
      const square = `${FILES[f]}${rank}` as Square;
      const baseKey = `${cell.color}-${cell.type}-${square}`;
      counts[baseKey] = (counts[baseKey] ?? 0) + 1;
      pieces.push({
        id: `${baseKey}-${counts[baseKey]}`,
        color: cell.color as Color,
        type: cell.type as PieceSymbol,
        square,
      });
    }
  }

  return pieces;
}

export interface ApplyMoveInput {
  from: Square;
  to: Square;
  color: Color;
  piece: PieceSymbol;
  promotion?: PieceSymbol;
  flags: string;
}

/**
 * Applies a chess move to a `TrackedPiece[]` array while preserving each
 * surviving piece's stable `id` so React/CSS transitions slide pieces smoothly
 * instead of unmounting/remounting DOM elements.
 *
 * Handles:
 * - Normal moves (preserving moving piece's ID)
 * - Captures (removing target piece & returning it as `capturedPiece`)
 * - En passant (`flags.includes('e')`) removing the pawn on the adjacent file/origin rank
 * - Promotions (`promotion` updates `type` while preserving `id`)
 * - Kingside (`k`) & Queenside (`q`) castling (moves BOTH King & Rook with IDs intact!)
 */
export function applyMoveToPieces(
  pieces: TrackedPiece[],
  move: ApplyMoveInput
): { nextPieces: TrackedPiece[]; capturedPiece: TrackedPiece | null } {
  let capturedPiece: TrackedPiece | null = null;
  let capturedSquare: Square | null = null;

  if (move.flags.includes('e')) {
    // En passant: captured pawn is on target file, origin rank
    capturedSquare = `${move.to[0]}${move.from[1]}` as Square;
  } else if (move.flags.includes('c')) {
    capturedSquare = move.to;
  }

  // Determine castling rook movement if applicable
  let rookFrom: Square | null = null;
  let rookTo: Square | null = null;
  if (move.flags.includes('k')) {
    const rank = move.color === 'w' ? '1' : '8';
    rookFrom = `h${rank}` as Square;
    rookTo = `f${rank}` as Square;
  } else if (move.flags.includes('q')) {
    const rank = move.color === 'w' ? '1' : '8';
    rookFrom = `a${rank}` as Square;
    rookTo = `d${rank}` as Square;
  }

  const nextPieces: TrackedPiece[] = [];
  for (const p of pieces) {
    if (capturedSquare && p.square === capturedSquare && p.square !== move.from) {
      capturedPiece = p;
      continue;
    }
    if (p.square === move.from) {
      nextPieces.push({
        ...p,
        square: move.to,
        type: move.promotion ?? p.type,
      });
      continue;
    }
    if (rookFrom && rookTo && p.square === rookFrom) {
      nextPieces.push({
        ...p,
        square: rookTo,
      });
      continue;
    }
    nextPieces.push(p);
  }

  return { nextPieces, capturedPiece };
}
