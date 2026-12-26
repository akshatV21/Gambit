import React, { useMemo, useState } from 'react';
import {
  Bot,
  Compass,
  Eraser,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { ChessPieceSvg } from '@/assets/pieces';
import { FILES, RANKS } from '@/components/board/boardUtils';
import {
  buildFenFromEditorState,
  CastlingRights,
  createEmptyGrid,
  EditorPiece,
  parseFenToEditorState,
  validateEditorFen,
} from '@/core/boardEditorUtils';
import { DEFAULT_FEN } from '@/core/pieceTracker';
import { BOARD_THEMES } from '@/core/themes';
import type { Color, PieceSymbol } from '@/core/types';
import { usePlayStore } from '@/stores/usePlayStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

interface BoardEditorModalProps {
  initialFen: string;
  onClose: () => void;
}

const PALETTE_PIECES: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];

export const BoardEditorModal: React.FC<BoardEditorModalProps> = ({
  initialFen,
  onClose,
}) => {
  const prefs = usePreferencesStore();
  const loadFen = useWorkspaceStore((s) => s.loadFen);
  const setActiveSection = useWorkspaceStore((s) => s.setActiveSection);
  const startBotFromPosition = usePlayStore((s) => s.startFromPosition);

  const initial = useMemo(() => parseFenToEditorState(initialFen), [initialFen]);
  const [grid, setGrid] = useState(initial.grid);
  const [turn, setTurn] = useState<Color>(initial.turn);
  const [castling, setCastling] = useState<CastlingRights>(initial.castling);
  const [brush, setBrush] = useState<EditorPiece | 'erase'>({
    color: 'w',
    type: 'q',
  });
  const [fenDraft, setFenDraft] = useState(() =>
    buildFenFromEditorState(initial.grid, initial.turn, initial.castling)
  );

  const theme = BOARD_THEMES[prefs.boardTheme] ?? BOARD_THEMES.green;
  const validation = useMemo(() => validateEditorFen(fenDraft), [fenDraft]);

  const syncFenFromState = (
    nextGrid: typeof grid,
    nextTurn: Color,
    nextCastling: CastlingRights
  ) => {
    setGrid(nextGrid);
    setTurn(nextTurn);
    setCastling(nextCastling);
    setFenDraft(buildFenFromEditorState(nextGrid, nextTurn, nextCastling));
  };

  const handleSquareClick = (row: number, col: number) => {
    const next = grid.map((r) => [...r]);
    if (brush === 'erase') {
      next[row][col] = null;
    } else {
      const existing = next[row][col];
      if (
        existing &&
        existing.color === brush.color &&
        existing.type === brush.type
      ) {
        next[row][col] = null;
      } else {
        next[row][col] = { ...brush };
      }
    }
    syncFenFromState(next, turn, castling);
  };

  const handleApplyFenInput = (val: string) => {
    setFenDraft(val);
    const parsed = parseFenToEditorState(val);
    setGrid(parsed.grid);
    setTurn(parsed.turn);
    setCastling(parsed.castling);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#45423e] bg-[#262421] shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#3d3a37] bg-[#211f1c] px-5 py-3.5">
          <h2 className="text-base font-extrabold text-white">Board Editor</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#bababa] hover:bg-[#35322e] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-5 p-5 md:grid-cols-[384px_1fr]">
          {/* Interactive 8x8 Grid */}
          <div className="grid h-[384px] w-[384px] grid-cols-8 grid-rows-8 overflow-hidden rounded border border-[#3d3a37] shadow-lg select-none">
            {RANKS.map((rank, rIdx) =>
              FILES.map((file, cIdx) => {
                const light = (rIdx + cIdx) % 2 === 0;
                const piece = grid[rIdx][cIdx];
                return (
                  <button
                    key={`${file}${rank}`}
                    type="button"
                    onClick={() => handleSquareClick(rIdx, cIdx)}
                    className="relative flex h-full w-full items-center justify-center p-0.5 hover:ring-2 hover:ring-inset hover:ring-white/60"
                    style={{ backgroundColor: light ? theme.light : theme.dark }}
                  >
                    {piece && (
                      <ChessPieceSvg
                        color={piece.color}
                        type={piece.type}
                        pieceSet={prefs.pieceSet}
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Piece Palette & FEN Controls */}
          <div className="flex flex-col justify-between space-y-4 text-xs">
            <div className="space-y-3">
              {/* Piece Brushes */}
              <div>
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
                  Select Piece (Click Board to Place / Toggle)
                </div>
                <div className="space-y-1.5">
                  {(['w', 'b'] as Color[]).map((col) => (
                    <div key={col} className="grid grid-cols-6 gap-1">
                      {PALETTE_PIECES.map((type) => {
                        const active =
                          brush !== 'erase' &&
                          brush.color === col &&
                          brush.type === type;
                        return (
                          <button
                            key={`${col}-${type}`}
                            type="button"
                            onClick={() => setBrush({ color: col, type })}
                            className={`aspect-square rounded border p-1 transition-colors ${
                              active
                                ? 'border-[#81b64c] bg-[#81b64c]/25'
                                : 'border-[#3d3a37] bg-[#211f1c] hover:border-[#5c5852]'
                            }`}
                          >
                            <ChessPieceSvg
                              color={col}
                              type={type}
                              pieceSet={prefs.pieceSet}
                            />
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>

              {/* Erase + Board Presets */}
              <div className="grid grid-cols-3 gap-1.5 font-semibold">
                <button
                  type="button"
                  onClick={() => setBrush('erase')}
                  className={`flex items-center justify-center gap-1 rounded border py-1.5 ${
                    brush === 'erase'
                      ? 'border-[#fa412d] bg-[#fa412d]/20 text-white'
                      : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                  }`}
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Erase
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const def = parseFenToEditorState(DEFAULT_FEN);
                    syncFenFromState(def.grid, def.turn, def.castling);
                  }}
                  className="flex items-center justify-center gap-1 rounded border border-[#3d3a37] bg-[#211f1c] py-1.5 text-[#bababa] hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Start Pos
                </button>
                <button
                  type="button"
                  onClick={() =>
                    syncFenFromState(createEmptyGrid(), 'w', {
                      wK: false,
                      wQ: false,
                      bK: false,
                      bQ: false,
                    })
                  }
                  className="flex items-center justify-center gap-1 rounded border border-[#3d3a37] bg-[#211f1c] py-1.5 text-[#bababa] hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              </div>

              {/* Side to Move & Castling */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="mb-1 text-[10.5px] font-bold uppercase text-[#8b8987]">
                    Side to Move
                  </div>
                  <div className="grid grid-cols-2 gap-1 font-bold">
                    {(['w', 'b'] as Color[]).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => syncFenFromState(grid, c, castling)}
                        className={`rounded border py-1.5 ${
                          turn === c
                            ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                            : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa]'
                        }`}
                      >
                        {c === 'w' ? 'White' : 'Black'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[10.5px] font-bold uppercase text-[#8b8987]">
                    Castling Rights
                  </div>
                  <div className="grid grid-cols-4 gap-1 font-bold">
                    {(
                      [
                        { k: 'wK', label: 'K' },
                        { k: 'wQ', label: 'Q' },
                        { k: 'bK', label: 'k' },
                        { k: 'bQ', label: 'q' },
                      ] as { k: keyof CastlingRights; label: string }[]
                    ).map((item) => (
                      <button
                        key={item.k}
                        type="button"
                        onClick={() => {
                          const next = {
                            ...castling,
                            [item.k]: !castling[item.k],
                          };
                          syncFenFromState(grid, turn, next);
                        }}
                        className={`rounded border py-1.5 ${
                          castling[item.k]
                            ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                            : 'border-[#3d3a37] bg-[#211f1c] text-[#706d69]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Live FEN */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[10.5px] font-bold uppercase text-[#8b8987]">
                    FEN
                  </span>
                  {!validation.valid && (
                    <span className="text-[10.5px] font-semibold text-[#ff7364]">
                      Illegal position (must have both kings, etc.)
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={fenDraft}
                  onChange={(e) => handleApplyFenInput(e.target.value)}
                  className="w-full rounded border border-[#3d3a37] bg-[#211f1c] px-2.5 py-1.5 font-mono text-[11px] text-white focus:border-[#81b64c] focus:outline-none"
                />
              </div>
            </div>

            {/* Load Actions */}
            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                disabled={!validation.valid}
                onClick={() => {
                  loadFen(fenDraft);
                  setActiveSection('analysis');
                  onClose();
                }}
                className="flex items-center justify-center gap-1.5 rounded bg-[#81b64c] py-2.5 font-bold text-white hover:bg-[#95bb4a] disabled:opacity-40"
              >
                <Compass className="h-4 w-4" />
                Open in Analysis
              </button>
              <button
                type="button"
                disabled={!validation.valid}
                onClick={() => {
                  startBotFromPosition(fenDraft);
                  setActiveSection('play');
                  onClose();
                }}
                className="flex items-center justify-center gap-1.5 rounded bg-[#2f2d2a] py-2.5 font-bold text-white hover:bg-[#3d3a37] disabled:opacity-40"
              >
                <Bot className="h-4 w-4 text-[#81b64c]" />
                Play vs Bot
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
