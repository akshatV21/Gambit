import { describe, expect, it } from 'vitest';
import {
  createTreeFromFen,
  deleteFromHere,
  exportTreeToPgn,
  getMaterialState,
  makeMainline,
  parsePgnToTree,
  playMove,
  promoteVariation,
  stepBackward,
  stepForward,
} from '@/core/moveTree';
import { applyMoveToPieces, createInitialPieces } from '@/core/pieceTracker';

describe('PieceTracker', () => {
  it('preserves piece IDs on normal moves and captures', () => {
    const start = createInitialPieces();
    const e2Pawn = start.find((p) => p.square === 'e2')!;
    const { nextPieces } = applyMoveToPieces(start, {
      from: 'e2',
      to: 'e4',
      color: 'w',
      piece: 'p',
      flags: 'b',
    });

    const moved = nextPieces.find((p) => p.id === e2Pawn.id);
    expect(moved?.square).toBe('e4');
    expect(nextPieces).toHaveLength(32);
  });

  it('preserves BOTH King and Rook IDs during kingside and queenside castling', () => {
    const fen =
      'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
    const pieces = createInitialPieces(fen);
    const whiteKing = pieces.find((p) => p.square === 'e1')!;
    const h1Rook = pieces.find((p) => p.square === 'h1')!;

    const { nextPieces: afterKingside } = applyMoveToPieces(pieces, {
      from: 'e1',
      to: 'g1',
      color: 'w',
      piece: 'k',
      flags: 'k',
    });

    expect(afterKingside.find((p) => p.id === whiteKing.id)?.square).toBe('g1');
    expect(afterKingside.find((p) => p.id === h1Rook.id)?.square).toBe('f1');

    const a1Rook = pieces.find((p) => p.square === 'a1')!;
    const { nextPieces: afterQueenside } = applyMoveToPieces(pieces, {
      from: 'e1',
      to: 'c1',
      color: 'w',
      piece: 'k',
      flags: 'q',
    });

    expect(afterQueenside.find((p) => p.id === whiteKing.id)?.square).toBe('c1');
    expect(afterQueenside.find((p) => p.id === a1Rook.id)?.square).toBe('d1');
  });

  it('handles en passant capture and promotion cleanly', () => {
    const epFen = 'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3';
    const pieces = createInitialPieces(epFen);
    const e5Pawn = pieces.find((p) => p.square === 'e5')!;
    const f5Pawn = pieces.find((p) => p.square === 'f5')!;

    const { nextPieces, capturedPiece } = applyMoveToPieces(pieces, {
      from: 'e5',
      to: 'f6',
      color: 'w',
      piece: 'p',
      flags: 'e',
    });

    expect(capturedPiece?.id).toBe(f5Pawn.id);
    expect(nextPieces.find((p) => p.id === f5Pawn.id)).toBeUndefined();
    expect(nextPieces.find((p) => p.id === e5Pawn.id)?.square).toBe('f6');

    const promoFen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    const promoPieces = createInitialPieces(promoFen);
    const a7Pawn = promoPieces.find((p) => p.square === 'a7')!;
    const { nextPieces: promoted } = applyMoveToPieces(promoPieces, {
      from: 'a7',
      to: 'a8',
      color: 'w',
      piece: 'p',
      promotion: 'q',
      flags: 'np',
    });
    const newQueen = promoted.find((p) => p.id === a7Pawn.id);
    expect(newQueen?.square).toBe('a8');
    expect(newQueen?.type).toBe('q');
  });
});

describe('MoveTree & PGN Round-trip', () => {
  it('supports branching variations, promotion, mainline switch, and deletion', () => {
    let tree = createTreeFromFen();
    tree = playMove(tree, { from: 'e2', to: 'e4' })!.tree;
    const afterE4Id = tree.currentNodeId;
    const e5Res = playMove(tree, { from: 'e7', to: 'e5' })!;
    tree = e5Res.tree;

    // Step back to after 1. e4 and play Sicilian 1... c5
    tree = stepBackward(tree).tree;
    expect(tree.currentNodeId).toBe(afterE4Id);
    const c5Res = playMove(tree, { from: 'c7', to: 'c5' })!;
    tree = c5Res.tree;

    expect(tree.nodes[afterE4Id].childrenIds).toEqual([
      e5Res.moveNode.id,
      c5Res.moveNode.id,
    ]);

    // Promote 1...c5 to mainline
    tree = promoteVariation(tree, c5Res.moveNode.id);
    expect(tree.nodes[afterE4Id].childrenIds[0]).toBe(c5Res.moveNode.id);

    // Add a 3rd variation 1...e6 and make it mainline
    tree = stepBackward(tree).tree;
    const e6Res = playMove(tree, { from: 'e7', to: 'e6' })!;
    tree = makeMainline(e6Res.tree, e6Res.moveNode.id);
    expect(tree.nodes[afterE4Id].childrenIds[0]).toBe(e6Res.moveNode.id);

    // Delete 1...e6
    tree = deleteFromHere(tree, e6Res.moveNode.id);
    expect(tree.nodes[e6Res.moveNode.id]).toBeUndefined();
    expect(tree.currentNodeId).toBe(afterE4Id);
  });

  it('parses and exports PGN with variations, comments, NAGs, and [%cal]/[%csl] shapes', () => {
    const samplePgn = `[Event "Test Game"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]

1. e4! {Best by test [%cal Ge2e4] [%csl Re4]} 1... e5 (1... c5 {Sicilian}) 2. Nf3 1-0`;

    const parsed = parsePgnToTree(samplePgn);
    const step1 = stepForward(parsed);
    const e4Node = step1.movedNode!;
    expect(e4Node.san).toBe('e4');
    expect(e4Node.nags).toEqual([1]);
    expect(e4Node.comment).toBe('Best by test');
    expect(e4Node.shapes).toEqual([
      { kind: 'arrow', from: 'e2', to: 'e4', color: 'green' },
      { kind: 'highlight', from: 'e4', color: 'red' },
    ]);

    expect(e4Node.childrenIds).toHaveLength(2);
    const exported = exportTreeToPgn(parsed);
    expect(exported).toContain('[White "Alice"]');
    expect(exported).toContain('[%cal Ge2e4]');
    expect(exported).toContain('[%csl Re4]');
    expect(exported).toContain('( 1... c5 {Sicilian} )');
  });

  it('computes material balance correctly', () => {
    const mat = getMaterialState(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    );
    expect(mat.whiteAdvantage).toBe(0);
    expect(mat.capturedByWhite).toHaveLength(0);

    // Black missing queen
    const matAhead = getMaterialState(
      'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    );
    expect(matAhead.whiteAdvantage).toBe(9);
    expect(matAhead.capturedByWhite).toEqual(['q']);
  });
});
