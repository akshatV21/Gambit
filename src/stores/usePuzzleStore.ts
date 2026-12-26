import { Chess } from 'chess.js';
import { create } from 'zustand';
import { parseUciMove } from '@/core/evalUtils';
import { applyMoveToPieces, createInitialPieces, DEFAULT_FEN } from '@/core/pieceTracker';
import { soundEngine } from '@/core/soundEngine';
import {
  getNextPuzzle,
  getPuzzleRushBatch,
  getPuzzleStats,
  importPuzzleCsv,
  onPuzzleImportProgress,
  pickCsvFile,
  savePreference,
  savePuzzleRushScore,
  submitPuzzleResult,
} from '@/core/tauriBridge';
import type {
  Color,
  PieceSymbol,
  PuzzleImportProgressEvent,
  PuzzleItem,
  PuzzleStatsInfo,
  Square,
  TrackedPiece,
} from '@/core/types';

let puzzleListenersReady = false;
let setupTimer: number | null = null;
let replyTimer: number | null = null;

interface PuzzleStore {
  mode: 'rated' | 'theme' | 'rush';
  selectedTheme: string;
  stats: PuzzleStatsInfo | null;

  activePuzzle: PuzzleItem | null;
  puzzleMoves: string[];
  stepIdx: number; // index in puzzleMoves; 0 = setup move, odd = player move, even = opponent reply
  fen: string;
  pieces: TrackedPiece[];
  orientation: Color;
  lastMove: { from: Square; to: Square } | null;
  animateTransition: boolean;
  status: 'loading' | 'playing' | 'solved' | 'failed';
  feedback: string;
  lastRatingDelta: number | null;
  showHint: boolean;
  recentIds: string[];

  // Puzzle Rush
  rushVariant: '3m' | '5m' | 'survival';
  rushActive: boolean;
  rushFinished: boolean;
  rushTimeMs: number | null;
  rushStrikes: number;
  rushScore: number;
  rushQueue: PuzzleItem[];
  rushQueueIdx: number;
  rushHistory: { id: string; rating: number; solved: boolean }[];

  importing: boolean;
  importProgress: PuzzleImportProgressEvent | null;
  error: string | null;

  initListeners: () => Promise<void>;
  loadStatsAndInitialPuzzle: () => Promise<void>;
  setMode: (mode: 'rated' | 'theme' | 'rush') => void;
  setSelectedTheme: (theme: string) => void;
  loadNextPuzzle: () => Promise<void>;

  attemptPuzzleMove: (from: Square, to: Square, promo?: PieceSymbol) => boolean;
  revealHint: () => void;
  showSolution: () => void;

  // Puzzle Rush
  setRushVariant: (variant: '3m' | '5m' | 'survival') => void;
  startPuzzleRush: () => Promise<void>;
  tickRushClock: (deltaMs: number) => void;
  stopPuzzleRush: () => void;

  importCsv: () => Promise<void>;
  clearError: () => void;
}

function clearTimers() {
  if (setupTimer !== null) {
    window.clearTimeout(setupTimer);
    setupTimer = null;
  }
  if (replyTimer !== null) {
    window.clearTimeout(replyTimer);
    replyTimer = null;
  }
}

function loadPuzzleIntoBoard(
  puzzle: PuzzleItem,
  set: (partial: Partial<PuzzleStore>) => void,
  get: () => PuzzleStore
) {
  clearTimers();
  const moves = puzzle.moves.trim().split(/\s+/).filter(Boolean);
  const baseChess = new Chess(puzzle.fen);
  const startPieces = createInitialPieces(puzzle.fen);
  // After setup move (moves[0]), it is the player's turn -> orientation matches opponent of puzzle.fen turn
  const setupTurn = baseChess.turn();
  const playerColor: Color = setupTurn === 'w' ? 'b' : 'w';

  set({
    activePuzzle: puzzle,
    puzzleMoves: moves,
    stepIdx: 0,
    fen: puzzle.fen,
    pieces: startPieces,
    orientation: playerColor,
    lastMove: null,
    animateTransition: false,
    status: 'playing',
    feedback: 'Watch the move...',
    lastRatingDelta: null,
    showHint: false,
  });

  // Animate opponent's setup move (moves[0]) after a short beat
  if (moves.length > 0) {
    const setupUci = moves[0];
    setupTimer = window.setTimeout(() => {
      if (get().activePuzzle?.id !== puzzle.id) return;
      const parsed = parseUciMove(setupUci);
      if (!parsed) return;
      const c = new Chess(puzzle.fen);
      const exec = c.move({
        from: parsed.from,
        to: parsed.to,
        promotion: parsed.promotion,
      });
      if (!exec) return;
      const { nextPieces } = applyMoveToPieces(get().pieces, {
        from: exec.from as Square,
        to: exec.to as Square,
        color: exec.color as Color,
        piece: exec.piece as PieceSymbol,
        promotion: exec.promotion as PieceSymbol | undefined,
        flags: exec.flags,
      });
      soundEngine.play(exec.captured ? 'capture' : 'move');
      set({
        fen: c.fen(),
        pieces: nextPieces,
        stepIdx: 1,
        lastMove: { from: exec.from as Square, to: exec.to as Square },
        animateTransition: true,
        feedback: `Find the best move for ${playerColor === 'w' ? 'White' : 'Black'}!`,
      });
    }, 320);
  }
}

export const usePuzzleStore = create<PuzzleStore>((set, get) => ({
  mode: 'rated',
  selectedTheme: 'all',
  stats: null,

  activePuzzle: null,
  puzzleMoves: [],
  stepIdx: 0,
  fen: DEFAULT_FEN,
  pieces: createInitialPieces(DEFAULT_FEN),
  orientation: 'w',
  lastMove: null,
  animateTransition: false,
  status: 'loading',
  feedback: 'Loading tactical puzzles...',
  lastRatingDelta: null,
  showHint: false,
  recentIds: [],

  rushVariant: '3m',
  rushActive: false,
  rushFinished: false,
  rushTimeMs: null,
  rushStrikes: 0,
  rushScore: 0,
  rushQueue: [],
  rushQueueIdx: 0,
  rushHistory: [],

  importing: false,
  importProgress: null,
  error: null,

  initListeners: async () => {
    if (puzzleListenersReady) return;
    puzzleListenersReady = true;
    await onPuzzleImportProgress((prog) => {
      set({ importProgress: prog });
    });
  },

  loadStatsAndInitialPuzzle: async () => {
    try {
      const stats = await getPuzzleStats();
      set({ stats });
      if (!get().activePuzzle) {
        await get().loadNextPuzzle();
      }
    } catch (e) {
      set({
        status: 'failed',
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  setMode: (mode) => {
    clearTimers();
    set({
      mode,
      rushActive: false,
      rushFinished: false,
      lastRatingDelta: null,
    });
    void savePreference('puzzleMode', JSON.stringify(mode));
    if (mode !== 'rush') {
      void get().loadNextPuzzle();
    }
  },

  setSelectedTheme: (theme) => {
    set({ selectedTheme: theme });
    void savePreference('puzzleTheme', JSON.stringify(theme));
    if (get().mode === 'theme') {
      void get().loadNextPuzzle();
    }
  },

  loadNextPuzzle: async () => {
    const { mode, selectedTheme, recentIds } = get();
    set({ status: 'loading', error: null });
    try {
      const puzzle = await getNextPuzzle({
        theme: mode === 'theme' ? selectedTheme : null,
        excludeIds: recentIds.slice(-20),
      });
      if (!puzzle) {
        set({
          status: 'failed',
          feedback: 'No puzzles available for this filter.',
        });
        return;
      }
      set((s) => ({
        recentIds: [...s.recentIds.slice(-30), puzzle.id],
      }));
      loadPuzzleIntoBoard(puzzle, set, get);
    } catch (e) {
      set({
        status: 'failed',
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  attemptPuzzleMove: (from, to, promo) => {
    const state = get();
    if (state.status !== 'playing' || !state.activePuzzle) return false;
    if (state.stepIdx === 0 || state.stepIdx >= state.puzzleMoves.length) return false;

    const chess = new Chess(state.fen);
    let exec;
    try {
      exec = chess.move({ from, to, promotion: promo });
    } catch {
      soundEngine.play('illegal');
      return false;
    }
    if (!exec) {
      soundEngine.play('illegal');
      return false;
    }

    const playedUci = `${exec.from}${exec.to}${exec.promotion ?? ''}`;
    const expectedUci = state.puzzleMoves[state.stepIdx];
    const isAltMate = chess.isCheckmate();

    if (playedUci === expectedUci || isAltMate) {
      const { nextPieces } = applyMoveToPieces(state.pieces, {
        from: exec.from as Square,
        to: exec.to as Square,
        color: exec.color as Color,
        piece: exec.piece as PieceSymbol,
        promotion: exec.promotion as PieceSymbol | undefined,
        flags: exec.flags,
      });

      const nextIdx = state.stepIdx + 1;
      const puzzleCompleted = isAltMate || nextIdx >= state.puzzleMoves.length;

      soundEngine.play(
        puzzleCompleted
          ? 'promote'
          : isAltMate
            ? 'gameEnd'
            : exec.captured
              ? 'capture'
              : 'move'
      );

      set({
        fen: chess.fen(),
        pieces: nextPieces,
        stepIdx: nextIdx,
        lastMove: { from: exec.from as Square, to: exec.to as Square },
        animateTransition: false,
        showHint: false,
      });

      if (puzzleCompleted) {
        if (state.mode === 'rush' && state.rushActive) {
          const nextScore = state.rushScore + 1;
          const nextQIdx = state.rushQueueIdx + 1;
          const nextHistory = [
            ...state.rushHistory,
            {
              id: state.activePuzzle.id,
              rating: state.activePuzzle.rating,
              solved: true,
            },
          ];
          set({
            status: 'solved',
            feedback: 'Solved!',
            rushScore: nextScore,
            rushHistory: nextHistory,
          });
          replyTimer = window.setTimeout(() => {
            if (!get().rushActive) return;
            const nextPz = get().rushQueue[nextQIdx];
            if (!nextPz) {
              get().stopPuzzleRush();
            } else {
              set({ rushQueueIdx: nextQIdx });
              loadPuzzleIntoBoard(nextPz, set, get);
            }
          }, 360);
        } else {
          set({ status: 'solved', feedback: 'Puzzle Solved!' });
          void submitPuzzleResult(state.activePuzzle.id, true).then((res) => {
            set((s) => ({
              lastRatingDelta: res.ratingDelta,
              stats: s.stats ? { ...s.stats, profile: res.profile } : s.stats,
            }));
          });
        }
        return true;
      }

      // Opponent auto-reply at `nextIdx`
      const replyUci = state.puzzleMoves[nextIdx];
      set({ feedback: 'Correct! Keep going...' });
      replyTimer = window.setTimeout(() => {
        const cur = get();
        if (cur.status !== 'playing' || !cur.activePuzzle) return;
        const parsedReply = parseUciMove(replyUci);
        if (!parsedReply) return;
        const c2 = new Chess(cur.fen);
        const exec2 = c2.move({
          from: parsedReply.from,
          to: parsedReply.to,
          promotion: parsedReply.promotion,
        });
        if (!exec2) return;
        const { nextPieces: np2 } = applyMoveToPieces(cur.pieces, {
          from: exec2.from as Square,
          to: exec2.to as Square,
          color: exec2.color as Color,
          piece: exec2.piece as PieceSymbol,
          promotion: exec2.promotion as PieceSymbol | undefined,
          flags: exec2.flags,
        });
        soundEngine.play(exec2.captured ? 'capture' : 'move');
        set({
          fen: c2.fen(),
          pieces: np2,
          stepIdx: nextIdx + 1,
          lastMove: { from: exec2.from as Square, to: exec2.to as Square },
          animateTransition: true,
          feedback: 'Your turn — find the continuation!',
        });
      }, 320);

      return true;
    }

    // Wrong move
    soundEngine.play('illegal');
    if (state.mode === 'rush' && state.rushActive) {
      const strikes = state.rushStrikes + 1;
      const nextHistory = [
        ...state.rushHistory,
        {
          id: state.activePuzzle.id,
          rating: state.activePuzzle.rating,
          solved: false,
        },
      ];
      if (strikes >= 3) {
        set({
          rushStrikes: strikes,
          rushHistory: nextHistory,
          status: 'failed',
          feedback: '3 strikes — Puzzle Rush complete!',
        });
        get().stopPuzzleRush();
      } else {
        const nextQIdx = state.rushQueueIdx + 1;
        set({
          rushStrikes: strikes,
          rushHistory: nextHistory,
          status: 'failed',
          feedback: `Strike ${strikes}/3 — moving to next puzzle!`,
        });
        replyTimer = window.setTimeout(() => {
          if (!get().rushActive) return;
          const nextPz = get().rushQueue[nextQIdx];
          if (!nextPz) {
            get().stopPuzzleRush();
          } else {
            set({ rushQueueIdx: nextQIdx });
            loadPuzzleIntoBoard(nextPz, set, get);
          }
        }, 550);
      }
      return false;
    }

    // Normal Rated / Theme mode failure
    set({
      status: 'failed',
      feedback: `${exec.san} is incorrect. Try the next puzzle or view the solution.`,
    });
    void submitPuzzleResult(state.activePuzzle.id, false).then((res) => {
      set((s) => ({
        lastRatingDelta: res.ratingDelta,
        stats: s.stats ? { ...s.stats, profile: res.profile } : s.stats,
      }));
    });
    return false;
  },

  revealHint: () => {
    const { puzzleMoves, stepIdx } = get();
    if (stepIdx >= puzzleMoves.length) return;
    set({
      showHint: true,
      feedback: 'Hint highlighted on the board.',
    });
  },

  showSolution: () => {
    const state = get();
    if (!state.activePuzzle || state.stepIdx >= state.puzzleMoves.length) return;
    const uci = state.puzzleMoves[state.stepIdx];
    const parsed = parseUciMove(uci);
    if (!parsed) return;
    const c = new Chess(state.fen);
    const exec = c.move({
      from: parsed.from,
      to: parsed.to,
      promotion: parsed.promotion,
    });
    if (!exec) return;
    const { nextPieces } = applyMoveToPieces(state.pieces, {
      from: exec.from as Square,
      to: exec.to as Square,
      color: exec.color as Color,
      piece: exec.piece as PieceSymbol,
      promotion: exec.promotion as PieceSymbol | undefined,
      flags: exec.flags,
    });
    soundEngine.play('move');
    set({
      fen: c.fen(),
      pieces: nextPieces,
      stepIdx: state.stepIdx + 1,
      lastMove: { from: exec.from as Square, to: exec.to as Square },
      animateTransition: true,
      status: 'failed',
      feedback: `Solution move: ${exec.san}`,
      showHint: false,
    });
  },

  setRushVariant: (variant) => {
    set({ rushVariant: variant });
    void savePreference('puzzleRushVariant', JSON.stringify(variant));
  },

  startPuzzleRush: async () => {
    const variant = get().rushVariant;
    set({ error: null, status: 'loading' });
    try {
      const batch = await getPuzzleRushBatch(50);
      if (batch.length === 0) {
        set({ status: 'failed', error: 'No puzzles available for Puzzle Rush.' });
        return;
      }
      const timeMs =
        variant === '3m' ? 180_000 : variant === '5m' ? 300_000 : null;
      set({
        mode: 'rush',
        rushActive: true,
        rushFinished: false,
        rushTimeMs: timeMs,
        rushStrikes: 0,
        rushScore: 0,
        rushQueue: batch,
        rushQueueIdx: 0,
        rushHistory: [],
      });
      loadPuzzleIntoBoard(batch[0], set, get);
    } catch (e) {
      set({
        status: 'failed',
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  tickRushClock: (deltaMs) => {
    const state = get();
    if (!state.rushActive || state.rushTimeMs === null) return;
    const next = Math.max(0, state.rushTimeMs - deltaMs);
    if (next === 0) {
      set({ rushTimeMs: 0 });
      get().stopPuzzleRush();
    } else {
      set({ rushTimeMs: next });
    }
  },

  stopPuzzleRush: () => {
    clearTimers();
    const { rushVariant, rushScore, rushActive } = get();
    if (!rushActive) return;
    soundEngine.play('gameEnd');
    set({
      rushActive: false,
      rushFinished: true,
      status: 'failed',
      feedback: `Puzzle Rush finished! Final score: ${rushScore}`,
    });
    void savePuzzleRushScore(rushVariant, rushScore).then((profile) => {
      set((s) => ({
        stats: s.stats ? { ...s.stats, profile } : s.stats,
      }));
    });
  },

  importCsv: async () => {
    try {
      const path = await pickCsvFile();
      if (!path) return;
      set({ importing: true, importProgress: null, error: null });
      await importPuzzleCsv(path);
      const stats = await getPuzzleStats();
      set({ importing: false, importProgress: null, stats });
    } catch (e) {
      set({
        importing: false,
        importProgress: null,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  clearError: () => set({ error: null }),
}));
