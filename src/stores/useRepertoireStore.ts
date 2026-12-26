import { Chess } from 'chess.js';
import { create } from 'zustand';
import { parseUciMove } from '@/core/evalUtils';
import {
  exportTreeToPgn,
  goToStart,
  makeMainline,
  navigateTo,
  parsePgnToTree,
  playMove,
  promoteVariation,
  deleteFromHere,
  stepBackward,
  stepForward,
} from '@/core/moveTree';
import { createInitialPieces, DEFAULT_FEN } from '@/core/pieceTracker';
import { soundEngine } from '@/core/soundEngine';
import {
  createRepertoire,
  deleteRepertoire,
  getRepertoireCards,
  listRepertoires,
  reviewRepertoireCard,
  saveRepertoirePgn,
} from '@/core/tauriBridge';
import type {
  Color,
  MoveTreeState,
  PieceSymbol,
  RepertoireCard,
  RepertoireSummary,
  Square,
  TrackedPiece,
} from '@/core/types';

export const STARTER_PRESETS = [
  { id: 'italian-white', name: 'Italian Game (White)', color: 'w' as const },
  { id: 'london-white', name: 'London System (White)', color: 'w' as const },
  { id: 'sicilian-black', name: 'Sicilian Defense (Black)', color: 'b' as const },
];

interface RepertoireStore {
  repertoires: RepertoireSummary[];
  selectedId: string | null;
  mode: 'library' | 'edit' | 'drill';

  editTree: MoveTreeState;
  editOrientation: Color;

  drillCards: RepertoireCard[];
  drillIdx: number;
  drillPieces: TrackedPiece[];
  drillStatus: 'prompt' | 'correct' | 'wrong';
  drillFeedback: string | null;
  drillShowHint: boolean;
  drillSessionDone: boolean;

  loading: boolean;
  saving: boolean;
  hasUnsavedChanges: boolean;
  saveNotice: { message: string; tone: 'success' | 'warning' } | null;
  error: string | null;

  loadRepertoires: () => Promise<void>;
  createNewRepertoire: (params: {
    name: string;
    color: 'w' | 'b';
    presetId?: string;
  }) => Promise<void>;
  removeRepertoire: (id: string) => Promise<void>;
  openEditMode: (id: string) => void;
  backToLibrary: () => void;

  // Edit tree actions
  playEditMove: (from: Square, to: Square, promo?: PieceSymbol, anim?: boolean) => boolean;
  goToEditNode: (nodeId: string) => void;
  jumpEditStart: () => void;
  stepEditNext: () => void;
  stepEditPrev: () => void;
  promoteEditNode: (nodeId: string) => void;
  makeMainlineEditNode: (nodeId: string) => void;
  deleteEditNode: (nodeId: string) => void;
  saveEditTree: () => Promise<boolean>;
  clearSaveNotice: () => void;

  // FSRS Drill actions
  startDrill: (id: string, dueOnly?: boolean) => Promise<void>;
  attemptDrillMove: (from: Square, to: Square, promo?: PieceSymbol) => boolean;
  gradeDrillCard: (grade: 1 | 2 | 3 | 4) => Promise<void>;
  revealDrillHint: () => void;
  clearError: () => void;
}

const emptyTree = parsePgnToTree('*');

export const useRepertoireStore = create<RepertoireStore>((set, get) => ({
  repertoires: [],
  selectedId: null,
  mode: 'library',

  editTree: emptyTree,
  editOrientation: 'w',

  drillCards: [],
  drillIdx: 0,
  drillPieces: createInitialPieces(DEFAULT_FEN),
  drillStatus: 'prompt',
  drillFeedback: null,
  drillShowHint: false,
  drillSessionDone: false,

  loading: false,
  saving: false,
  hasUnsavedChanges: false,
  saveNotice: null,
  error: null,

  loadRepertoires: async () => {
    set({ loading: true });
    try {
      const list = await listRepertoires();
      set({ repertoires: list, loading: false });
    } catch (e) {
      set({
        loading: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  createNewRepertoire: async (params) => {
    set({ saving: true, error: null });
    try {
      const created = await createRepertoire(params);
      await get().loadRepertoires();
      const tree = parsePgnToTree(created.pgn);
      set({
        selectedId: created.id,
        mode: 'edit',
        editTree: tree,
        editOrientation: created.color,
        saving: false,
        hasUnsavedChanges: false,
        saveNotice: null,
      });
    } catch (e) {
      set({
        saving: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  removeRepertoire: async (id) => {
    try {
      await deleteRepertoire(id);
      if (get().selectedId === id) {
        set({ selectedId: null, mode: 'library' });
      }
      await get().loadRepertoires();
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    }
  },

  openEditMode: (id) => {
    const rep = get().repertoires.find((r) => r.id === id);
    if (!rep) return;
    const tree = parsePgnToTree(rep.pgn);
    set({
      selectedId: id,
      mode: 'edit',
      editTree: tree,
      editOrientation: rep.color,
      hasUnsavedChanges: false,
      saveNotice: null,
      error: null,
    });
  },

  backToLibrary: () => {
    set({
      mode: 'library',
      hasUnsavedChanges: false,
      saveNotice: null,
      error: null,
    });
    void get().loadRepertoires();
  },

  playEditMove: (from, to, promo) => {
    const res = playMove(get().editTree, { from, to, promotion: promo });
    if (!res) {
      soundEngine.play('illegal');
      return false;
    }
    soundEngine.play(res.moveNode.capturedPiece ? 'capture' : 'move');
    set({
      editTree: res.tree,
      hasUnsavedChanges: true,
      saveNotice: null,
    });
    return true;
  },

  goToEditNode: (nodeId) => {
    const res = navigateTo(get().editTree, nodeId);
    set({ editTree: res.tree });
  },

  jumpEditStart: () => {
    const res = goToStart(get().editTree);
    set({ editTree: res.tree });
  },

  stepEditNext: () => {
    const res = stepForward(get().editTree);
    if (res.movedNode) {
      soundEngine.play('move');
      set({ editTree: res.tree });
    }
  },

  stepEditPrev: () => {
    const res = stepBackward(get().editTree);
    if (res.tree.currentNodeId !== get().editTree.currentNodeId) {
      soundEngine.play('move');
      set({ editTree: res.tree });
    }
  },

  promoteEditNode: (nodeId) => {
    set({
      editTree: promoteVariation(get().editTree, nodeId),
      hasUnsavedChanges: true,
      saveNotice: null,
    });
  },

  makeMainlineEditNode: (nodeId) => {
    set({
      editTree: makeMainline(get().editTree, nodeId),
      hasUnsavedChanges: true,
      saveNotice: null,
    });
  },

  deleteEditNode: (nodeId) => {
    set({
      editTree: deleteFromHere(get().editTree, nodeId),
      hasUnsavedChanges: true,
      saveNotice: null,
    });
  },

  saveEditTree: async () => {
    const { selectedId, editTree } = get();
    if (!selectedId) {
      set({ error: 'No repertoire selected to save.' });
      return false;
    }
    set({ saving: true, error: null, saveNotice: null });
    try {
      const pgn = exportTreeToPgn(editTree);
      const updated = await saveRepertoirePgn(selectedId, pgn);
      set((s) => ({
        repertoires: s.repertoires.map((r) =>
          r.id === updated.id ? updated : r
        ),
      }));
      await get().loadRepertoires();
      const sideName = updated.color === 'w' ? 'White' : 'Black';
      const saveNotice =
        updated.totalCards > 0
          ? {
              tone: 'success' as const,
              message: `Saved! Synced ${updated.totalCards} FSRS card${
                updated.totalCards === 1 ? '' : 's'
              } (${updated.dueCards} due for drill).`,
            }
          : {
              tone: 'warning' as const,
              message: `PGN saved, but 0 ${sideName} moves found yet. Play at least one ${sideName} move to generate FSRS cards.`,
            };
      set({
        saving: false,
        hasUnsavedChanges: false,
        saveNotice,
      });
      return true;
    } catch (e) {
      set({
        saving: false,
        error: e instanceof Error ? e.message : String(e),
      });
      return false;
    }
  },

  clearSaveNotice: () => set({ saveNotice: null }),

  startDrill: async (id, dueOnly = true) => {
    if (get().mode === 'edit' && get().selectedId === id && get().hasUnsavedChanges) {
      const ok = await get().saveEditTree();
      if (!ok) return;
    }
    const rep = get().repertoires.find((r) => r.id === id);
    if (!rep) return;
    set({ loading: true, error: null });
    try {
      let cards = await getRepertoireCards(id, dueOnly);
      if (cards.length === 0 && dueOnly) {
        // Fallback to all cards if user wants to practice ahead
        cards = await getRepertoireCards(id, false);
      }
      if (cards.length === 0) {
        set({
          loading: false,
          error: 'No moves in this repertoire yet. Add lines in Edit mode first.',
        });
        return;
      }
      set({
        selectedId: id,
        mode: 'drill',
        editOrientation: rep.color,
        drillCards: cards,
        drillIdx: 0,
        drillPieces: createInitialPieces(cards[0].fen),
        drillStatus: 'prompt',
        drillFeedback: 'Play the repertoire move from this position.',
        drillShowHint: false,
        drillSessionDone: false,
        loading: false,
      });
    } catch (e) {
      set({
        loading: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  attemptDrillMove: (from, to, promo) => {
    const { drillCards, drillIdx, drillStatus } = get();
    if (drillStatus === 'correct') return false;
    const card = drillCards[drillIdx];
    if (!card) return false;

    const chess = new Chess(card.fen);
    let played;
    try {
      played = chess.move({ from, to, promotion: promo });
    } catch {
      soundEngine.play('illegal');
      return false;
    }
    if (!played) {
      soundEngine.play('illegal');
      return false;
    }

    const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
    if (uci === card.expectedUci) {
      soundEngine.play(played.captured ? 'capture' : 'move');
      set({
        drillPieces: createInitialPieces(chess.fen()),
        drillStatus: 'correct',
        drillFeedback: `Correct! ${card.expectedSan} is the repertoire move. Rate how easy it felt:`,
        drillShowHint: false,
      });
      return true;
    }

    soundEngine.play('illegal');
    set({
      drillStatus: 'wrong',
      drillFeedback: `${played.san} is not in your repertoire here. Try again or show hint.`,
    });
    return false;
  },

  gradeDrillCard: async (grade) => {
    const { drillCards, drillIdx } = get();
    const card = drillCards[drillIdx];
    if (!card) return;
    try {
      await reviewRepertoireCard(card.id, grade);
      const nextIdx = drillIdx + 1;
      if (nextIdx >= drillCards.length) {
        set({ drillSessionDone: true });
        await get().loadRepertoires();
      } else {
        const nextCard = drillCards[nextIdx];
        set({
          drillIdx: nextIdx,
          drillPieces: createInitialPieces(nextCard.fen),
          drillStatus: 'prompt',
          drillFeedback: 'Play the repertoire move from this position.',
          drillShowHint: false,
        });
      }
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    }
  },

  revealDrillHint: () => {
    const card = get().drillCards[get().drillIdx];
    if (!card) return;
    const parsed = parseUciMove(card.expectedUci);
    set({
      drillShowHint: true,
      drillFeedback: parsed
        ? `Hint: Move the piece on ${parsed.from} (${card.expectedSan}).`
        : `Hint: ${card.expectedSan}`,
    });
  },

  clearError: () => set({ error: null }),
}));
