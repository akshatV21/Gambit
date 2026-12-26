import { Chess } from 'chess.js';
import { create } from 'zustand';
import { BOT_ROSTER } from '@/core/bots';
import {
  createTreeFromFen,
  goToEnd,
  goToStart,
  navigateTo,
  playMove,
  stepBackward,
  stepForward,
} from '@/core/moveTree';
import { soundEngine } from '@/core/soundEngine';
import {
  evaluateTrainingMove,
  getBotMove,
  sampleMiddlegamePosition,
  savePreference,
} from '@/core/tauriBridge';
import type {
  BoardShape,
  Color,
  GameOverInfo,
  MiddlegameSample,
  MoveNode,
  MoveTreeState,
  PieceSymbol,
  Square,
  TrackedPiece,
  TrainingMoveFeedback,
} from '@/core/types';
import { usePreferencesStore } from './usePreferencesStore';

let sessionToken = 0;

function promoteChildToMainline(
  tree: MoveTreeState,
  parentId: string,
  childId: string
): MoveTreeState {
  const parent = tree.nodes[parentId];
  if (!parent || parent.childrenIds[0] === childId) {
    return tree;
  }
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [parentId]: {
        ...parent,
        childrenIds: [
          childId,
          ...parent.childrenIds.filter((id) => id !== childId),
        ],
      },
    },
  };
}

export type MiddlegameSource = 'database' | 'synced' | 'starter';
export type MiddlegameMode = 'bot' | 'self';

function checkTerminal(fen: string): GameOverInfo | null {
  try {
    const chess = new Chess(fen);
    if (chess.isCheckmate()) {
      const loser = chess.turn();
      const winner: Color = loser === 'w' ? 'b' : 'w';
      return {
        winner,
        reason: 'Checkmate',
        resultString: winner === 'w' ? '1-0' : '0-1',
      };
    }
    if (chess.isStalemate()) {
      return { winner: 'draw', reason: 'Stalemate', resultString: '1/2-1/2' };
    }
    if (chess.isThreefoldRepetition()) {
      return {
        winner: 'draw',
        reason: 'Threefold repetition',
        resultString: '1/2-1/2',
      };
    }
    if (chess.isInsufficientMaterial()) {
      return {
        winner: 'draw',
        reason: 'Insufficient material',
        resultString: '1/2-1/2',
      };
    }
    if (chess.isDraw()) {
      return {
        winner: 'draw',
        reason: '50-move rule / Draw',
        resultString: '1/2-1/2',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function playNodeSound(node: MoveNode, over: GameOverInfo | null) {
  if (over) {
    soundEngine.play('gameEnd');
    return;
  }
  if (node.isCheck) soundEngine.play('check');
  else if (node.promotion) soundEngine.play('promote');
  else if (node.flags.includes('k') || node.flags.includes('q'))
    soundEngine.play('castle');
  else if (node.capturedPiece || node.flags.includes('c') || node.flags.includes('e'))
    soundEngine.play('capture');
  else soundEngine.play('move');
}

function isTopMoveClass(fb: TrainingMoveFeedback): boolean {
  if (fb.rankInTop !== null && fb.rankInTop <= 3) return true;
  return (
    fb.classification === 'brilliant' ||
    fb.classification === 'great' ||
    fb.classification === 'best' ||
    fb.classification === 'excellent'
  );
}

interface MiddlegameStore {
  source: MiddlegameSource;
  selectedDatabaseId: string | null;
  sidePreference: 'random' | 'w' | 'b';
  minMove: number;
  maxMove: number;
  ecoFilter: string;
  minElo: number | null;

  mode: MiddlegameMode;
  botId: string;
  showLiveReview: boolean;
  showEngineLines: boolean;
  showBestArrow: boolean;
  evalDepth: number;

  sample: MiddlegameSample | null;
  tree: MoveTreeState;
  playerColor: Color;
  orientation: Color;
  animateTransition: boolean;
  lastCaptured: { piece: TrackedPiece; key: number } | null;
  transientShapes: BoardShape[];

  feedbackByNodeId: Record<string, TrainingMoveFeedback>;
  evaluatingMove: boolean;
  botThinking: boolean;
  loadingPosition: boolean;
  revealGameMove: boolean;
  gameOver: GameOverInfo | null;
  error: string | null;

  sessionMoves: number;
  sessionTopMoves: number;
  sessionAccuracySum: number;
  positionsLoaded: number;

  setSource: (source: MiddlegameSource) => void;
  setSelectedDatabaseId: (id: string | null) => void;
  setSidePreference: (side: 'random' | 'w' | 'b') => void;
  setMoveWindow: (minMove: number, maxMove: number) => void;
  setEcoFilter: (eco: string) => void;
  setMinElo: (elo: number | null) => void;
  setMode: (mode: MiddlegameMode) => void;
  setBotId: (botId: string) => void;
  setShowLiveReview: (show: boolean) => void;
  setShowEngineLines: (show: boolean) => void;
  setShowBestArrow: (show: boolean) => void;
  setEvalDepth: (depth: number) => void;

  loadNextMiddlegame: (opts?: { accountId?: string | null }) => Promise<void>;
  loadMiddlegameFromPgn: (
    pgn: string,
    meta?: { white?: string; black?: string; opening?: string | null }
  ) => Promise<void>;

  makeTrainingMove: (
    from: Square,
    to: Square,
    promotion?: PieceSymbol,
    animate?: boolean
  ) => boolean;
  takebackMove: () => void;
  resetPosition: () => void;
  goToNode: (nodeId: string) => void;
  stepPrev: () => void;
  stepNext: () => void;
  jumpStart: () => void;
  jumpEnd: () => void;
  flipBoard: () => void;
  toggleTransientShape: (shape: BoardShape) => void;
  clearTransientShapes: () => void;
  toggleRevealGameMove: () => void;
  clearError: () => void;
}

const initialTree = createTreeFromFen();

export const useMiddlegameStore = create<MiddlegameStore>((set, get) => {
  const applySample = (sample: MiddlegameSample) => {
    sessionToken += 1;
    const headers = {
      White: sample.white,
      Black: sample.black,
      WhiteElo: sample.whiteElo ? String(sample.whiteElo) : undefined,
      BlackElo: sample.blackElo ? String(sample.blackElo) : undefined,
      ECO: sample.eco ?? undefined,
      Opening: sample.opening ?? undefined,
      Result: sample.result,
    };
    const nextTree = createTreeFromFen(sample.fen, headers);
    set((s) => ({
      sample,
      tree: nextTree,
      playerColor: sample.sideToMove,
      orientation: sample.sideToMove,
      animateTransition: false,
      lastCaptured: null,
      transientShapes: [],
      feedbackByNodeId: {},
      evaluatingMove: false,
      botThinking: false,
      loadingPosition: false,
      revealGameMove: false,
      gameOver: checkTerminal(sample.fen),
      error: null,
      positionsLoaded: s.positionsLoaded + 1,
    }));
  };

  const triggerBotReply = async (sid: number, targetFen: string) => {
    const state = get();
    if (state.mode !== 'bot' || state.gameOver) return;
    const bot = BOT_ROSTER.find((b) => b.id === state.botId) ?? BOT_ROSTER[3];
    set({ botThinking: true });

    try {
      const delayMs = usePreferencesStore.getState().botMoveDelayMs;
      const startTs = Date.now();
      const result = await getBotMove(null, targetFen, bot.elo);
      const elapsed = Date.now() - startTs;
      if (delayMs > elapsed) {
        await new Promise((r) => window.setTimeout(r, delayMs - elapsed));
      }

      if (sid !== sessionToken) return;
      const cur = get();
      if (cur.mode !== 'bot' || cur.gameOver) {
        set({ botThinking: false });
        return;
      }

      const activeNode = cur.tree.nodes[cur.tree.currentNodeId];
      if (!activeNode || activeNode.fen !== targetFen) {
        set({ botThinking: false });
        return;
      }

      const moved = playMove(cur.tree, {
        from: result.from,
        to: result.to,
        promotion: result.promotion ?? undefined,
      });
      if (!moved) {
        set({ botThinking: false });
        return;
      }

      const promotedTree = promoteChildToMainline(
        moved.tree,
        activeNode.id,
        moved.moveNode.id
      );
      const over = checkTerminal(moved.moveNode.fen);
      playNodeSound(moved.moveNode, over);

      set((prev) => ({
        tree: promotedTree,
        animateTransition: true,
        lastCaptured: moved.capturedTrackedPiece
          ? { piece: moved.capturedTrackedPiece, key: Date.now() }
          : prev.lastCaptured,
        transientShapes: [],
        botThinking: false,
        gameOver: over,
      }));
    } catch (e) {
      if (sid === sessionToken) {
        set({
          botThinking: false,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  };

  const triggerMoveReview = async (
    sid: number,
    nodeId: string,
    fenBefore: string,
    uci: string,
    ply: number
  ) => {
    set({ evaluatingMove: true });
    try {
      const depth = get().evalDepth;
      const feedback = await evaluateTrainingMove({
        fenBefore,
        uci,
        depth,
        ply,
      });
      if (sid !== sessionToken) return;

      set((prev) => {
        const alreadyRecorded = Boolean(prev.feedbackByNodeId[nodeId]);
        const node = prev.tree.nodes[nodeId];
        const nextNodes = node
          ? {
              ...prev.tree.nodes,
              [nodeId]: { ...node, classification: feedback.classification },
            }
          : prev.tree.nodes;

        return {
          evaluatingMove: false,
          tree: { ...prev.tree, nodes: nextNodes },
          feedbackByNodeId: {
            ...prev.feedbackByNodeId,
            [nodeId]: feedback,
          },
          sessionMoves: alreadyRecorded
            ? prev.sessionMoves
            : prev.sessionMoves + 1,
          sessionTopMoves: alreadyRecorded
            ? prev.sessionTopMoves
            : prev.sessionTopMoves + (isTopMoveClass(feedback) ? 1 : 0),
          sessionAccuracySum: alreadyRecorded
            ? prev.sessionAccuracySum
            : prev.sessionAccuracySum + feedback.accuracy,
        };
      });
    } catch (e) {
      if (sid === sessionToken) {
        set({
          evaluatingMove: false,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  };

  return {
    source: 'starter',
    selectedDatabaseId: null,
    sidePreference: 'random',
    minMove: 10,
    maxMove: 26,
    ecoFilter: '',
    minElo: null,

    mode: 'bot',
    botId: 'sven',
    showLiveReview: true,
    showEngineLines: true,
    showBestArrow: true,
    evalDepth: 13,

    sample: null,
    tree: initialTree,
    playerColor: 'w',
    orientation: 'w',
    animateTransition: false,
    lastCaptured: null,
    transientShapes: [],

    feedbackByNodeId: {},
    evaluatingMove: false,
    botThinking: false,
    loadingPosition: false,
    revealGameMove: false,
    gameOver: null,
    error: null,

    sessionMoves: 0,
    sessionTopMoves: 0,
    sessionAccuracySum: 0,
    positionsLoaded: 0,

    setSource: (source) => set({ source }),
    setSelectedDatabaseId: (id) => set({ selectedDatabaseId: id }),
    setSidePreference: (side) => {
      set({ sidePreference: side });
      void savePreference('middlegameSide', JSON.stringify(side));
    },
    setMoveWindow: (minMove, maxMove) =>
      set({
        minMove: Math.max(6, Math.min(40, minMove)),
        maxMove: Math.max(minMove, Math.min(60, maxMove)),
      }),
    setEcoFilter: (ecoFilter) => set({ ecoFilter }),
    setMinElo: (minElo) => set({ minElo }),
    setMode: (mode) => {
      set({ mode, botThinking: false });
      void savePreference('middlegameMode', JSON.stringify(mode));
    },
    setBotId: (botId) => {
      set({ botId });
      void savePreference('middlegameBotId', JSON.stringify(botId));
    },
    setShowLiveReview: (show) => {
      set({ showLiveReview: show });
      void savePreference('middlegameShowLiveReview', JSON.stringify(show));
    },
    setShowEngineLines: (show) => {
      set({ showEngineLines: show });
      void savePreference('middlegameShowEngineLines', JSON.stringify(show));
    },
    setShowBestArrow: (show) => {
      set({ showBestArrow: show });
      void savePreference('middlegameShowBestArrow', JSON.stringify(show));
    },
    setEvalDepth: (depth) => {
      const clamped = Math.max(8, Math.min(20, depth));
      set({ evalDepth: clamped });
      void savePreference('middlegameEvalDepth', JSON.stringify(clamped));
    },

    loadNextMiddlegame: async (opts) => {
      const s = get();
      set({ loadingPosition: true, error: null });
      try {
        const sample = await sampleMiddlegamePosition({
          source: s.source,
          databaseId: s.selectedDatabaseId,
          accountId: opts?.accountId ?? null,
          side: s.sidePreference,
          minMove: s.minMove,
          maxMove: s.maxMove,
          ecoFilter: s.ecoFilter,
          minElo: s.minElo,
        });
        applySample(sample);
      } catch (e) {
        set({
          loadingPosition: false,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    },

    loadMiddlegameFromPgn: async (pgn, meta) => {
      const s = get();
      set({ loadingPosition: true, error: null });
      try {
        const sample = await sampleMiddlegamePosition({
          source: 'explicit',
          side: s.sidePreference,
          minMove: s.minMove,
          maxMove: s.maxMove,
          explicitPgn: pgn,
          explicitWhite: meta?.white ?? null,
          explicitBlack: meta?.black ?? null,
          explicitOpening: meta?.opening ?? null,
        });
        applySample(sample);
      } catch (e) {
        set({
          loadingPosition: false,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    },

    makeTrainingMove: (from, to, promotion, animate = true) => {
      const s = get();
      if (!s.sample || s.botThinking || s.gameOver) return false;

      const curNode = s.tree.nodes[s.tree.currentNodeId];
      if (!curNode) return false;

      const turn: Color = curNode.fen.split(' ')[1] === 'b' ? 'b' : 'w';
      if (s.mode === 'bot' && turn !== s.playerColor) return false;

      const res = playMove(s.tree, { from, to, promotion });
      if (!res) {
        soundEngine.play('illegal');
        return false;
      }

      sessionToken += 1;
      const promotedTree = promoteChildToMainline(
        res.tree,
        curNode.id,
        res.moveNode.id
      );
      const over = checkTerminal(res.moveNode.fen);
      playNodeSound(res.moveNode, over);

      set((prev) => ({
        tree: promotedTree,
        animateTransition: animate,
        lastCaptured: res.capturedTrackedPiece
          ? { piece: res.capturedTrackedPiece, key: Date.now() }
          : prev.lastCaptured,
        transientShapes: [],
        evaluatingMove: false,
        gameOver: over,
        error: null,
      }));

      const sid = sessionToken;
      const shouldReview =
        s.showLiveReview &&
        (s.mode === 'self' || turn === s.playerColor) &&
        !s.feedbackByNodeId[res.moveNode.id];

      if (shouldReview && res.moveNode.uci) {
        void triggerMoveReview(
          sid,
          res.moveNode.id,
          curNode.fen,
          res.moveNode.uci,
          res.moveNode.ply
        );
      }

      const nextTurn: Color = res.moveNode.fen.split(' ')[1] === 'b' ? 'b' : 'w';
      if (s.mode === 'bot' && !over && nextTurn !== s.playerColor) {
        void triggerBotReply(sid, res.moveNode.fen);
      }

      return true;
    },

    takebackMove: () => {
      const s = get();
      if (s.tree.currentNodeId === s.tree.rootId) return;
      sessionToken += 1;

      let nextTree = s.tree;
      const firstBack = stepBackward(nextTree);
      nextTree = firstBack.tree;

      if (s.mode === 'bot' && nextTree.currentNodeId !== nextTree.rootId) {
        const nodeAtCursor = nextTree.nodes[nextTree.currentNodeId];
        const cursorTurn: Color =
          nodeAtCursor?.fen.split(' ')[1] === 'b' ? 'b' : 'w';
        if (cursorTurn !== s.playerColor) {
          nextTree = stepBackward(nextTree).tree;
        }
      }

      set({
        tree: nextTree,
        animateTransition: true,
        botThinking: false,
        evaluatingMove: false,
        gameOver: null,
      });
    },

    resetPosition: () => {
      const s = get();
      if (!s.sample) return;
      sessionToken += 1;
      const resetTree = createTreeFromFen(s.sample.fen, s.tree.headers);
      set({
        tree: resetTree,
        orientation: s.sample.sideToMove,
        animateTransition: false,
        lastCaptured: null,
        transientShapes: [],
        feedbackByNodeId: {},
        evaluatingMove: false,
        botThinking: false,
        revealGameMove: false,
        gameOver: checkTerminal(s.sample.fen),
        error: null,
      });
    },

    goToNode: (nodeId) => {
      const res = navigateTo(get().tree, nodeId);
      set({
        tree: res.tree,
        animateTransition: res.animate,
        gameOver: checkTerminal(
          res.tree.nodes[res.tree.currentNodeId]?.fen ?? ''
        ),
      });
    },

    stepPrev: () => {
      const res = stepBackward(get().tree);
      set({
        tree: res.tree,
        animateTransition: res.animate,
        gameOver: checkTerminal(
          res.tree.nodes[res.tree.currentNodeId]?.fen ?? ''
        ),
      });
    },

    stepNext: () => {
      const res = stepForward(get().tree);
      set({
        tree: res.tree,
        animateTransition: res.animate,
        gameOver: checkTerminal(
          res.tree.nodes[res.tree.currentNodeId]?.fen ?? ''
        ),
      });
    },

    jumpStart: () => {
      const res = goToStart(get().tree);
      set({
        tree: res.tree,
        animateTransition: res.animate,
        gameOver: checkTerminal(
          res.tree.nodes[res.tree.currentNodeId]?.fen ?? ''
        ),
      });
    },

    jumpEnd: () => {
      const res = goToEnd(get().tree);
      set({
        tree: res.tree,
        animateTransition: res.animate,
        gameOver: checkTerminal(
          res.tree.nodes[res.tree.currentNodeId]?.fen ?? ''
        ),
      });
    },

    flipBoard: () =>
      set((s) => ({
        orientation: s.orientation === 'w' ? 'b' : 'w',
        animateTransition: false,
      })),

    toggleTransientShape: (shape) =>
      set((s) => {
        const exists = s.transientShapes.some(
          (item) =>
            item.kind === shape.kind &&
            item.from === shape.from &&
            item.to === shape.to &&
            item.color === shape.color
        );
        return {
          transientShapes: exists
            ? s.transientShapes.filter(
                (item) =>
                  !(
                    item.kind === shape.kind &&
                    item.from === shape.from &&
                    item.to === shape.to &&
                    item.color === shape.color
                  )
              )
            : [...s.transientShapes, shape],
        };
      }),

    clearTransientShapes: () => set({ transientShapes: [] }),
    toggleRevealGameMove: () =>
      set((s) => ({ revealGameMove: !s.revealGameMove })),
    clearError: () => set({ error: null }),
  };
});
