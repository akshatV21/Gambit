import { create } from 'zustand';
import {
  clearNodeShapes,
  createTreeFromFen,
  deleteFromHere,
  goToEnd,
  goToStart,
  makeMainline,
  navigateTo,
  parsePgnToTree,
  playMove,
  promoteVariation,
  setNodeComment,
  stepBackward,
  stepForward,
  switchVariation,
  toggleNodeNag,
  toggleNodeShape,
} from '@/core/moveTree';
import { DEFAULT_FEN } from '@/core/pieceTracker';
import { SAMPLE_GAMES } from '@/core/sampleGames';
import { soundEngine } from '@/core/soundEngine';
import { getPositionInfo } from '@/core/tauriBridge';
import type {
  AnalysisTab,
  BoardShape,
  MoveNode,
  MoveTreeState,
  NavSection,
  PieceSymbol,
  PositionInfo,
  Square,
} from '@/core/types';

let tabSeq = 1;
function makeTabId(): string {
  tabSeq += 1;
  return `tab_${tabSeq}`;
}

let captureSeq = 0;

function playSoundForNode(node: MoveNode | null | undefined, fallbackOnlyMove = false) {
  if (!node) return;
  if (node.isCheckmate) {
    soundEngine.play('gameEnd');
  } else if (node.isCheck) {
    soundEngine.play('check');
  } else if (node.promotion) {
    soundEngine.play('promote');
  } else if (node.flags.includes('k') || node.flags.includes('q')) {
    soundEngine.play('castle');
  } else if (node.capturedPiece || node.flags.includes('c') || node.flags.includes('e')) {
    soundEngine.play('capture');
  } else if (!fallbackOnlyMove || node.san) {
    soundEngine.play('move');
  }
}

function createDefaultTab(): AnalysisTab {
  // Load Kasparov's Immortal as an inspiring initial tab or clean Analysis Board
  const tree = createTreeFromFen(DEFAULT_FEN, {
    White: 'White',
    Black: 'Black',
    Event: 'Analysis Board',
  });
  return {
    id: 'tab_1',
    title: 'Analysis Board',
    tree,
    orientation: 'w',
    animateTransition: false,
    transientShapes: [],
    lastCaptured: null,
    positionInfo: null,
  };
}

function deriveTabTitle(tree: MoveTreeState): string {
  const w = tree.headers.White?.trim();
  const b = tree.headers.Black?.trim();
  if (w && b && (w !== 'White' || b !== 'Black')) {
    const shortW = w.split(',')[0].split(' ').slice(-1)[0];
    const shortB = b.split(',')[0].split(' ').slice(-1)[0];
    return `${shortW} vs ${shortB}`;
  }
  return tree.headers.Event || 'Analysis Board';
}

interface WorkspaceStore {
  activeSection: NavSection;
  tabs: AnalysisTab[];
  activeTabId: string;
  autoPlayActive: boolean;
  boardEditorOpen: boolean;
  requestImportTabNonce: number;

  setActiveSection: (section: NavSection) => void;
  setAutoPlay: (active: boolean) => void;
  setBoardEditorOpen: (open: boolean) => void;
  triggerImportTab: () => void;

  // Tab management
  addTab: (pgnOrFen?: { type: 'pgn' | 'fen'; data: string; title?: string }) => void;
  closeTab: (tabId: string) => void;
  selectTab: (tabId: string) => void;

  // Active tab board & tree actions
  makeMove: (
    from: Square,
    to: Square,
    promotion?: PieceSymbol,
    animate?: boolean
  ) => boolean;
  goToNode: (nodeId: string) => void;
  stepNext: () => boolean;
  stepPrev: () => void;
  jumpStart: () => void;
  jumpEnd: () => void;
  cycleVariation: (direction: 'next' | 'prev') => void;
  flipBoard: () => void;
  resetBoard: () => void;

  loadFen: (fen: string) => void;
  loadPgn: (pgn: string, titleOverride?: string) => void;
  loadSampleGame: (sampleId: string) => void;

  promoteNode: (nodeId: string) => void;
  makeNodeMainline: (nodeId: string) => void;
  deleteNodeBranch: (nodeId: string) => void;
  updateComment: (nodeId: string, comment: string) => void;
  toggleNag: (nodeId: string, nag: number) => void;

  // Annotations
  toggleTransientShape: (shape: BoardShape) => void;
  togglePersistedShape: (shape: BoardShape) => void;
  clearTransientShapes: () => void;
  clearAllShapesOnCurrentNode: () => void;

  // Backend sync
  refreshPositionInfo: (tabId: string, fen: string) => Promise<void>;
}

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => {
  const initialTab = createDefaultTab();

  const updateActiveTab = (
    updater: (tab: AnalysisTab) => AnalysisTab,
    syncRust = false
  ) => {
    const { activeTabId, tabs } = get();
    let updatedFen: string | null = null;
    const nextTabs = tabs.map((t) => {
      if (t.id !== activeTabId) return t;
      const next = updater(t);
      if (syncRust) {
        updatedFen = next.tree.nodes[next.tree.currentNodeId]?.fen ?? null;
      }
      return next;
    });
    set({ tabs: nextTabs });
    if (syncRust && updatedFen) {
      void get().refreshPositionInfo(activeTabId, updatedFen);
    }
  };

  return {
    activeSection: 'analysis',
    tabs: [initialTab],
    activeTabId: initialTab.id,
    autoPlayActive: false,
    boardEditorOpen: false,
    requestImportTabNonce: 0,

    setActiveSection: (section) => set({ activeSection: section }),
    setAutoPlay: (active) => set({ autoPlayActive: active }),
    setBoardEditorOpen: (open) => set({ boardEditorOpen: open }),
    triggerImportTab: () =>
      set((s) => ({
        activeSection: 'analysis',
        requestImportTabNonce: s.requestImportTabNonce + 1,
      })),

    addTab: (payload) => {
      const { tabs, activeTabId } = get();
      const targetId = activeTabId || tabs[0]?.id || makeTabId();
      let tree = createTreeFromFen(DEFAULT_FEN, {
        White: 'White',
        Black: 'Black',
        Event: 'Analysis Board',
      });
      if (payload?.type === 'pgn') {
        tree = parsePgnToTree(payload.data);
      } else if (payload?.type === 'fen') {
        tree = createTreeFromFen(payload.data, { Event: 'Custom Position' });
      }
      const nextTitle = payload?.title ?? deriveTabTitle(tree);
      set((s) => ({
        tabs: s.tabs.map((t) =>
          t.id === targetId
            ? {
                ...t,
                title: nextTitle,
                tree,
                orientation: 'w',
                animateTransition: false,
                transientShapes: [],
                lastCaptured: null,
                positionInfo: null,
              }
            : t
        ),
        activeTabId: targetId,
        activeSection: 'analysis',
        autoPlayActive: false,
      }));
      const fen = tree.nodes[tree.currentNodeId]?.fen;
      if (fen) void get().refreshPositionInfo(targetId, fen);
    },

    closeTab: (tabId) => {
      const { tabs, activeTabId } = get();
      if (tabs.length <= 1) {
        // Reset the single remaining tab instead of leaving zero tabs
        get().resetBoard();
        return;
      }
      const idx = tabs.findIndex((t) => t.id === tabId);
      const nextTabs = tabs.filter((t) => t.id !== tabId);
      let nextActiveId = activeTabId;
      if (activeTabId === tabId) {
        const fallback = nextTabs[Math.max(0, idx - 1)] ?? nextTabs[0];
        nextActiveId = fallback.id;
      }
      set({ tabs: nextTabs, activeTabId: nextActiveId, autoPlayActive: false });
    },

    selectTab: (tabId) => {
      set({ activeTabId: tabId, autoPlayActive: false });
    },

    makeMove: (from, to, promotion, animate = true) => {
      const active = get().tabs.find((t) => t.id === get().activeTabId);
      if (!active) return false;

      const res = playMove(active.tree, { from, to, promotion });
      if (!res) {
        soundEngine.play('illegal');
        return false;
      }

      playSoundForNode(res.moveNode);
      captureSeq += 1;
      const capturedGhost = res.capturedTrackedPiece
        ? { piece: res.capturedTrackedPiece, key: captureSeq }
        : null;

      updateActiveTab(
        (tab) => ({
          ...tab,
          tree: res.tree,
          animateTransition: animate,
          transientShapes: [],
          lastCaptured: capturedGhost,
        }),
        true
      );
      return true;
    },

    goToNode: (nodeId) => {
      const active = get().tabs.find((t) => t.id === get().activeTabId);
      if (!active) return;
      const res = navigateTo(active.tree, nodeId);
      if (res.tree.currentNodeId === active.tree.currentNodeId) return;
      const targetNode = res.tree.nodes[res.tree.currentNodeId];
      if (res.animate) {
        playSoundForNode(targetNode, true);
      }
      updateActiveTab(
        (tab) => ({
          ...tab,
          tree: res.tree,
          animateTransition: res.animate,
          transientShapes: [],
          lastCaptured: null,
        }),
        true
      );
    },

    stepNext: () => {
      const active = get().tabs.find((t) => t.id === get().activeTabId);
      if (!active) return false;
      const res = stepForward(active.tree);
      if (!res.movedNode) {
        set({ autoPlayActive: false });
        return false;
      }
      playSoundForNode(res.movedNode);
      updateActiveTab(
        (tab) => ({
          ...tab,
          tree: res.tree,
          animateTransition: res.animate,
          transientShapes: [],
          lastCaptured: null,
        }),
        true
      );
      return true;
    },

    stepPrev: () => {
      const active = get().tabs.find((t) => t.id === get().activeTabId);
      if (!active) return;
      const res = stepBackward(active.tree);
      if (res.tree.currentNodeId === active.tree.currentNodeId) return;
      soundEngine.play('move');
      updateActiveTab(
        (tab) => ({
          ...tab,
          tree: res.tree,
          animateTransition: res.animate,
          transientShapes: [],
          lastCaptured: null,
        }),
        true
      );
    },

    jumpStart: () => {
      set({ autoPlayActive: false });
      updateActiveTab((tab) => {
        const res = goToStart(tab.tree);
        return {
          ...tab,
          tree: res.tree,
          animateTransition: res.animate,
          transientShapes: [],
          lastCaptured: null,
        };
      }, true);
    },

    jumpEnd: () => {
      set({ autoPlayActive: false });
      updateActiveTab((tab) => {
        const res = goToEnd(tab.tree);
        return {
          ...tab,
          tree: res.tree,
          animateTransition: res.animate,
          transientShapes: [],
          lastCaptured: null,
        };
      }, true);
    },

    cycleVariation: (direction) => {
      updateActiveTab((tab) => {
        const nextTree = switchVariation(tab.tree, direction);
        if (nextTree.currentNodeId !== tab.tree.currentNodeId) {
          soundEngine.play('move');
        }
        return {
          ...tab,
          tree: nextTree,
          animateTransition: false,
          transientShapes: [],
        };
      }, true);
    },

    flipBoard: () => {
      updateActiveTab((tab) => ({
        ...tab,
        orientation: tab.orientation === 'w' ? 'b' : 'w',
        animateTransition: false,
      }));
    },

    resetBoard: () => {
      set({ autoPlayActive: false });
      const freshTree = createTreeFromFen(DEFAULT_FEN, {
        White: 'White',
        Black: 'Black',
        Event: 'Analysis Board',
      });
      updateActiveTab(
        (tab) => ({
          ...tab,
          title: 'Analysis Board',
          tree: freshTree,
          animateTransition: false,
          transientShapes: [],
          lastCaptured: null,
        }),
        true
      );
    },

    loadFen: (fen) => {
      set({ autoPlayActive: false });
      const tree = createTreeFromFen(fen.trim(), {
        White: 'White',
        Black: 'Black',
        Event: 'Custom Position',
      });
      updateActiveTab(
        (tab) => ({
          ...tab,
          title: 'Custom Position',
          tree,
          animateTransition: false,
          transientShapes: [],
          lastCaptured: null,
        }),
        true
      );
    },

    loadPgn: (pgn, titleOverride) => {
      set({ autoPlayActive: false });
      const tree = parsePgnToTree(pgn);
      updateActiveTab(
        (tab) => ({
          ...tab,
          title: titleOverride ?? deriveTabTitle(tree),
          tree,
          animateTransition: false,
          transientShapes: [],
          lastCaptured: null,
        }),
        true
      );
    },

    loadSampleGame: (sampleId) => {
      const sample = SAMPLE_GAMES.find((g) => g.id === sampleId);
      if (!sample) return;
      get().loadPgn(sample.pgn, sample.title);
    },

    promoteNode: (nodeId) => {
      updateActiveTab((tab) => ({
        ...tab,
        tree: promoteVariation(tab.tree, nodeId),
      }));
    },

    makeNodeMainline: (nodeId) => {
      updateActiveTab((tab) => ({
        ...tab,
        tree: makeMainline(tab.tree, nodeId),
      }));
    },

    deleteNodeBranch: (nodeId) => {
      updateActiveTab(
        (tab) => ({
          ...tab,
          tree: deleteFromHere(tab.tree, nodeId),
          animateTransition: false,
        }),
        true
      );
    },

    updateComment: (nodeId, comment) => {
      updateActiveTab((tab) => ({
        ...tab,
        tree: setNodeComment(tab.tree, nodeId, comment),
      }));
    },

    toggleNag: (nodeId, nag) => {
      updateActiveTab((tab) => ({
        ...tab,
        tree: toggleNodeNag(tab.tree, nodeId, nag),
      }));
    },

    toggleTransientShape: (shape) => {
      updateActiveTab((tab) => {
        const exists = tab.transientShapes.some(
          (s) =>
            s.kind === shape.kind &&
            s.from === shape.from &&
            s.to === shape.to &&
            s.color === shape.color
        );
        const nextShapes = exists
          ? tab.transientShapes.filter(
              (s) =>
                !(
                  s.kind === shape.kind &&
                  s.from === shape.from &&
                  s.to === shape.to &&
                  s.color === shape.color
                )
            )
          : [
              ...tab.transientShapes.filter(
                (s) =>
                  !(
                    s.kind === shape.kind &&
                    s.from === shape.from &&
                    s.to === shape.to
                  )
              ),
              shape,
            ];
        return { ...tab, transientShapes: nextShapes };
      });
    },

    togglePersistedShape: (shape) => {
      updateActiveTab((tab) => ({
        ...tab,
        tree: toggleNodeShape(tab.tree, tab.tree.currentNodeId, shape),
      }));
    },

    clearTransientShapes: () => {
      updateActiveTab((tab) =>
        tab.transientShapes.length === 0
          ? tab
          : { ...tab, transientShapes: [] }
      );
    },

    clearAllShapesOnCurrentNode: () => {
      updateActiveTab((tab) => ({
        ...tab,
        transientShapes: [],
        tree: clearNodeShapes(tab.tree, tab.tree.currentNodeId),
      }));
    },

    refreshPositionInfo: async (tabId, fen) => {
      try {
        const info: PositionInfo = await getPositionInfo(fen);
        set((s) => ({
          tabs: s.tabs.map((t) =>
            t.id === tabId &&
            t.tree.nodes[t.tree.currentNodeId]?.fen === fen
              ? { ...t, positionInfo: info }
              : t
          ),
        }));
      } catch {
        // Ignore transient IPC errors
      }
    },
  };
});
