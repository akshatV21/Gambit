import { Chess } from 'chess.js';
import { create } from 'zustand';
import {
  BOT_ROSTER,
  computeBotWaitMs,
  computeFallbackBotMove,
  TIME_CONTROLS,
} from '@/core/bots';
import {
  createTreeFromFen,
  exportTreeToPgn,
  navigateTo,
  playMove,
  stepBackward,
} from '@/core/moveTree';
import { DEFAULT_FEN } from '@/core/pieceTracker';
import { soundEngine } from '@/core/soundEngine';
import { getBotMove, getHintMove, isTauri, savePreference } from '@/core/tauriBridge';
import type {
  AssistMode,
  BotProfile,
  Color,
  GameOverInfo,
  MoveNode,
  MoveTreeState,
  PieceSymbol,
  Square,
  TrackedPiece,
} from '@/core/types';
import { useEngineStore } from './useEngineStore';
import { usePreferencesStore } from './usePreferencesStore';

let playSessionSeq = 0;
let playCaptureSeq = 0;

function checkGameOver(fen: string): GameOverInfo | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) {
    const winner: Color = chess.turn() === 'w' ? 'b' : 'w';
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
      reason: 'Threefold Repetition',
      resultString: '1/2-1/2',
    };
  }
  if (chess.isInsufficientMaterial()) {
    return {
      winner: 'draw',
      reason: 'Insufficient Material',
      resultString: '1/2-1/2',
    };
  }
  if (chess.isDraw()) {
    return {
      winner: 'draw',
      reason: '50-Move Rule',
      resultString: '1/2-1/2',
    };
  }
  return null;
}

function playSoundForNode(node: MoveNode, gameOver: GameOverInfo | null) {
  if (gameOver) {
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

interface PlayStore {
  selectedBotId: string;
  chosenSide: 'w' | 'b' | 'random';
  timeControlId: string;
  assistMode: AssistMode;
  customStartFen: string | null;

  phase: 'setup' | 'playing' | 'finished';
  playerColor: Color;
  orientation: Color;
  tree: MoveTreeState;
  animateTransition: boolean;
  lastCaptured: { piece: TrackedPiece; key: number } | null;
  transientShapes: {
    kind: 'arrow' | 'highlight';
    from: Square;
    to?: Square;
    color: 'orange' | 'red' | 'green' | 'blue' | 'yellow';
  }[];
  queuedPremove: { from: Square; to: Square } | null;
  hintArrow: { from: Square; to: Square; san: string } | null;

  botThinking: boolean;
  botMessage: string;
  whiteTimeMs: number | null;
  blackTimeMs: number | null;
  gameOver: GameOverInfo | null;
  liveEvalCp: number | null;
  error: string | null;

  setSelectedBotId: (id: string) => void;
  setChosenSide: (side: 'w' | 'b' | 'random') => void;
  setTimeControlId: (id: string) => void;
  setAssistMode: (mode: AssistMode) => void;
  clearCustomStartFen: () => void;

  startFromPosition: (fen: string) => void;
  startNewGame: () => void;
  rematch: () => void;
  returnToSetup: () => void;
  flipBoard: () => void;

  playPlayerMove: (
    from: Square,
    to: Square,
    promotion?: PieceSymbol,
    animate?: boolean
  ) => boolean;
  setQueuedPremove: (move: { from: Square; to: Square } | null) => void;
  requestHint: () => Promise<void>;
  takeback: () => void;
  resign: () => void;
  offerDraw: () => void;
  tickClock: (deltaMs: number) => void;

  previewNode: (nodeId: string) => void;
  jumpToLatest: () => void;
  toggleTransientShape: (shape: {
    kind: 'arrow' | 'highlight';
    from: Square;
    to?: Square;
    color: 'orange' | 'red' | 'green' | 'blue' | 'yellow';
  }) => void;
  clearTransientShapes: () => void;
  getCompletedPgn: () => string;
  clearError: () => void;
}

const initialBot = BOT_ROSTER[2]; // Chloe 1000 default
const initialTree = createTreeFromFen(DEFAULT_FEN, {
  White: 'You',
  Black: initialBot.name,
  Event: 'Casual Game vs Bot',
});

export const usePlayStore = create<PlayStore>((set, get) => {
  const getHeadNodeId = (tree: MoveTreeState): string => {
    let cur = tree.nodes[tree.rootId];
    while (cur && cur.childrenIds.length > 0) {
      cur = tree.nodes[cur.childrenIds[0]];
    }
    return cur?.id ?? tree.rootId;
  };

  const triggerBotTurn = async (sessionId: number) => {
    const state = get();
    if (state.phase !== 'playing' || sessionId !== playSessionSeq) return;

    const headId = getHeadNodeId(state.tree);
    const headNode = state.tree.nodes[headId];
    if (!headNode) return;

    const activeTurn: Color = headNode.fen.split(' ')[1] === 'b' ? 'b' : 'w';
    if (activeTurn === state.playerColor) return;

    const bot: BotProfile =
      BOT_ROSTER.find((b) => b.id === state.selectedBotId) ?? BOT_ROSTER[0];
    const activeEngineId = useEngineStore.getState().activeEngineId;
    const hasEngine = useEngineStore.getState().engines.length > 0;

    set({ botThinking: true, hintArrow: null });

    const startTime = Date.now();
    try {
      let moveRes;
      if (isTauri() && hasEngine) {
        moveRes = await getBotMove(activeEngineId, headNode.fen, bot.elo);
      } else {
        moveRes = computeFallbackBotMove(headNode.fen, bot.elo);
      }

      const elapsed = Date.now() - startTime;
      const configuredDelayMs = usePreferencesStore.getState().botMoveDelayMs;
      const waitMs = computeBotWaitMs(configuredDelayMs, elapsed);
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, waitMs));
      }

      if (sessionId !== playSessionSeq || get().phase !== 'playing') return;
      if (!moveRes) {
        set({ botThinking: false });
        return;
      }

      const latestState = get();
      const liveHeadId = getHeadNodeId(latestState.tree);
      const treeAtHead: MoveTreeState = {
        ...latestState.tree,
        currentNodeId: liveHeadId,
      };
      const played = playMove(treeAtHead, {
        from: moveRes.from,
        to: moveRes.to,
        promotion: moveRes.promotion ?? undefined,
      });

      if (!played) {
        set({ botThinking: false });
        return;
      }

      const over = checkGameOver(played.moveNode.fen);
      playSoundForNode(played.moveNode, over);

      const tc =
        TIME_CONTROLS.find((t) => t.id === latestState.timeControlId) ??
        TIME_CONTROLS[0];
      const incMs = tc.incrementSeconds * 1000;
      const botColor: Color = latestState.playerColor === 'w' ? 'b' : 'w';

      let nextW = latestState.whiteTimeMs;
      let nextB = latestState.blackTimeMs;
      if (!over && incMs > 0) {
        if (botColor === 'w' && nextW !== null) nextW += incMs;
        if (botColor === 'b' && nextB !== null) nextB += incMs;
      }

      playCaptureSeq += 1;
      const capturedGhost = played.capturedTrackedPiece
        ? { piece: played.capturedTrackedPiece, key: playCaptureSeq }
        : null;

      let nextMessage = latestState.botMessage;
      if (over) {
        nextMessage =
          over.winner === botColor
            ? `Good game! (${over.reason})`
            : over.winner === 'draw'
              ? `Well fought draw — ${over.reason}.`
              : `Nice win! You got me by ${over.reason.toLowerCase()}.`;
      } else if (played.moveNode.isCheck) {
        nextMessage = 'Check!';
      } else if (played.moveNode.capturedPiece) {
        nextMessage = `I'll take that ${played.moveNode.capturedPiece.toUpperCase()}!`;
      }

      const nextTree: MoveTreeState = over
        ? {
            ...played.tree,
            headers: {
              ...played.tree.headers,
              Result: over.resultString,
            },
          }
        : played.tree;

      set({
        tree: nextTree,
        animateTransition: true,
        lastCaptured: capturedGhost,
        botThinking: false,
        botMessage: nextMessage,
        whiteTimeMs: nextW,
        blackTimeMs: nextB,
        liveEvalCp: moveRes.evalCp ?? latestState.liveEvalCp,
        gameOver: over,
        phase: over ? 'finished' : 'playing',
      });

      // Execute queued premove if valid and game continues
      const premove = get().queuedPremove;
      if (!over && premove) {
        set({ queuedPremove: null });
        const chess = new Chess(played.moveNode.fen);
        const legal = chess.moves({ verbose: true });
        const match = legal.find(
          (m) => m.from === premove.from && m.to === premove.to
        );
        if (match) {
          get().playPlayerMove(
            premove.from,
            premove.to,
            match.promotion ? 'q' : undefined,
            true
          );
        }
      }
    } catch (e) {
      if (sessionId !== playSessionSeq) return;
      set({
        botThinking: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  };

  return {
    selectedBotId: initialBot.id,
    chosenSide: 'w',
    timeControlId: 'unlimited',
    assistMode: 'friendly',
    customStartFen: null,

    phase: 'setup',
    playerColor: 'w',
    orientation: 'w',
    tree: initialTree,
    animateTransition: false,
    lastCaptured: null,
    transientShapes: [],
    queuedPremove: null,
    hintArrow: null,

    botThinking: false,
    botMessage: initialBot.greeting,
    whiteTimeMs: null,
    blackTimeMs: null,
    gameOver: null,
    liveEvalCp: null,
    error: null,

    setSelectedBotId: (id) => {
      set({ selectedBotId: id });
      void savePreference('playSelectedBotId', JSON.stringify(id));
    },
    setChosenSide: (side) => {
      set({ chosenSide: side });
      void savePreference('playChosenSide', JSON.stringify(side));
    },
    setTimeControlId: (id) => {
      set({ timeControlId: id });
      void savePreference('playTimeControlId', JSON.stringify(id));
    },
    setAssistMode: (mode) => {
      set({ assistMode: mode });
      void savePreference('playAssistMode', JSON.stringify(mode));
    },
    clearCustomStartFen: () => set({ customStartFen: null }),

    startFromPosition: (fen) => {
      set({
        customStartFen: fen,
        phase: 'setup',
        queuedPremove: null,
        hintArrow: null,
        gameOver: null,
      });
    },

    startNewGame: () => {
      playSessionSeq += 1;
      const sid = playSessionSeq;
      const { selectedBotId, chosenSide, timeControlId, customStartFen } = get();
      const bot =
        BOT_ROSTER.find((b) => b.id === selectedBotId) ?? BOT_ROSTER[0];
      const playerColor: Color =
        chosenSide === 'random'
          ? Math.random() < 0.5
            ? 'w'
            : 'b'
          : chosenSide;

      const startFen = customStartFen ?? DEFAULT_FEN;
      const tree = createTreeFromFen(startFen, {
        Event: `Gambit vs ${bot.name}`,
        Site: 'Local',
        White: playerColor === 'w' ? 'You' : bot.name,
        Black: playerColor === 'b' ? 'You' : bot.name,
        WhiteElo: playerColor === 'w' ? undefined : String(bot.elo),
        BlackElo: playerColor === 'b' ? undefined : String(bot.elo),
        Result: '*',
      });

      const tc =
        TIME_CONTROLS.find((t) => t.id === timeControlId) ?? TIME_CONTROLS[0];
      const initMs = tc.initialSeconds > 0 ? tc.initialSeconds * 1000 : null;

      set({
        phase: 'playing',
        playerColor,
        orientation: playerColor,
        tree,
        animateTransition: false,
        lastCaptured: null,
        transientShapes: [],
        queuedPremove: null,
        hintArrow: null,
        botThinking: false,
        botMessage: bot.greeting,
        whiteTimeMs: initMs,
        blackTimeMs: initMs,
        gameOver: null,
        liveEvalCp: null,
        error: null,
      });

      soundEngine.play('move');

      const turn: Color = startFen.split(' ')[1] === 'b' ? 'b' : 'w';
      if (turn !== playerColor) {
        void triggerBotTurn(sid);
      }
    },

    rematch: () => {
      get().startNewGame();
    },

    returnToSetup: () => {
      playSessionSeq += 1;
      set({
        phase: 'setup',
        botThinking: false,
        queuedPremove: null,
        hintArrow: null,
        gameOver: null,
      });
    },

    flipBoard: () => {
      set((s) => ({
        orientation: s.orientation === 'w' ? 'b' : 'w',
        animateTransition: false,
      }));
    },

    playPlayerMove: (from, to, promotion, animate = true) => {
      const state = get();
      if (state.phase !== 'playing') return false;

      const headId = getHeadNodeId(state.tree);
      const headNode = state.tree.nodes[headId];
      if (!headNode) return false;

      const turn: Color = headNode.fen.split(' ')[1] === 'b' ? 'b' : 'w';
      if (turn !== state.playerColor) return false;

      const res = playMove(
        { ...state.tree, currentNodeId: headId },
        { from, to, promotion }
      );
      if (!res) {
        soundEngine.play('illegal');
        return false;
      }

      const over = checkGameOver(res.moveNode.fen);
      playSoundForNode(res.moveNode, over);

      const tc =
        TIME_CONTROLS.find((t) => t.id === state.timeControlId) ??
        TIME_CONTROLS[0];
      const incMs = tc.incrementSeconds * 1000;
      let nextW = state.whiteTimeMs;
      let nextB = state.blackTimeMs;
      if (!over && incMs > 0) {
        if (state.playerColor === 'w' && nextW !== null) nextW += incMs;
        if (state.playerColor === 'b' && nextB !== null) nextB += incMs;
      }

      playCaptureSeq += 1;
      const capturedGhost = res.capturedTrackedPiece
        ? { piece: res.capturedTrackedPiece, key: playCaptureSeq }
        : null;

      const nextTree: MoveTreeState = over
        ? {
            ...res.tree,
            headers: {
              ...res.tree.headers,
              Result: over.resultString,
            },
          }
        : res.tree;

      set({
        tree: nextTree,
        animateTransition: animate,
        lastCaptured: capturedGhost,
        transientShapes: [],
        hintArrow: null,
        queuedPremove: null,
        whiteTimeMs: nextW,
        blackTimeMs: nextB,
        gameOver: over,
        phase: over ? 'finished' : 'playing',
      });

      if (!over) {
        void triggerBotTurn(playSessionSeq);
      }
      return true;
    },

    setQueuedPremove: (move) => set({ queuedPremove: move }),

    requestHint: async () => {
      const state = get();
      if (state.phase !== 'playing' || state.assistMode === 'challenge') return;
      const headId = getHeadNodeId(state.tree);
      const headNode = state.tree.nodes[headId];
      if (!headNode) return;

      const activeEngineId = useEngineStore.getState().activeEngineId;
      const hasEngine = useEngineStore.getState().engines.length > 0;
      try {
        const res =
          isTauri() && hasEngine
            ? await getHintMove(activeEngineId, headNode.fen)
            : computeFallbackBotMove(headNode.fen, 2800);
        if (res) {
          set({
            hintArrow: { from: res.from, to: res.to, san: res.san },
            botMessage: `Hint: Consider ${res.san}!`,
          });
        }
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
      }
    },

    takeback: () => {
      const state = get();
      if (state.phase !== 'playing' || state.assistMode === 'challenge') return;
      playSessionSeq += 1;

      const headId = getHeadNodeId(state.tree);
      let nextTree: MoveTreeState = { ...state.tree, currentNodeId: headId };
      const headNode = nextTree.nodes[headId];
      if (!headNode || headNode.id === nextTree.rootId) return;

      const turn: Color = headNode.fen.split(' ')[1] === 'b' ? 'b' : 'w';
      if (turn === state.playerColor) {
        // Undo bot move + player move
        nextTree = stepBackward(nextTree).tree;
        if (nextTree.currentNodeId !== nextTree.rootId) {
          nextTree = stepBackward(nextTree).tree;
        }
      } else {
        // Undo just player's last move while bot was thinking
        nextTree = stepBackward(nextTree).tree;
      }

      // Prune children after the new currentNodeId so mainline stays clean
      const curNode = nextTree.nodes[nextTree.currentNodeId];
      if (curNode) {
        nextTree = {
          ...nextTree,
          nodes: {
            ...nextTree.nodes,
            [curNode.id]: { ...curNode, childrenIds: [] },
          },
        };
      }

      soundEngine.play('move');
      set({
        tree: nextTree,
        botThinking: false,
        queuedPremove: null,
        hintArrow: null,
        animateTransition: true,
        botMessage: 'Takeback granted — choose another move.',
      });
    },

    resign: () => {
      const state = get();
      if (state.phase !== 'playing') return;
      playSessionSeq += 1;
      const botColor: Color = state.playerColor === 'w' ? 'b' : 'w';
      const over: GameOverInfo = {
        winner: botColor,
        reason: 'Resignation',
        resultString: botColor === 'w' ? '1-0' : '0-1',
      };
      soundEngine.play('gameEnd');
      set({
        phase: 'finished',
        botThinking: false,
        queuedPremove: null,
        gameOver: over,
        botMessage: 'Good game! Want to review our moves?',
        tree: {
          ...state.tree,
          headers: { ...state.tree.headers, Result: over.resultString },
        },
      });
    },

    offerDraw: () => {
      const state = get();
      if (state.phase !== 'playing') return;
      const cp = state.liveEvalCp ?? 0;
      // Bot accepts draw if bot isn't clearly winning (> 1.2 pawns)
      const botWinningCp = state.playerColor === 'w' ? -cp : cp;
      if (botWinningCp <= 120) {
        playSessionSeq += 1;
        const over: GameOverInfo = {
          winner: 'draw',
          reason: 'Agreement',
          resultString: '1/2-1/2',
        };
        soundEngine.play('gameEnd');
        set({
          phase: 'finished',
          botThinking: false,
          queuedPremove: null,
          gameOver: over,
          botMessage: 'I accept the draw. Well played!',
          tree: {
            ...state.tree,
            headers: { ...state.tree.headers, Result: '1/2-1/2' },
          },
        });
      } else {
        set({ botMessage: 'I think I have more to play for here — draw declined.' });
      }
    },

    tickClock: (deltaMs) => {
      const state = get();
      if (state.phase !== 'playing') return;
      if (state.whiteTimeMs === null || state.blackTimeMs === null) return;

      const headId = getHeadNodeId(state.tree);
      const headNode = state.tree.nodes[headId];
      if (!headNode || headNode.ply === 0) return;

      const turn: Color = headNode.fen.split(' ')[1] === 'b' ? 'b' : 'w';
      if (turn === 'w') {
        const nextW = Math.max(0, state.whiteTimeMs - deltaMs);
        if (nextW === 0) {
          playSessionSeq += 1;
          const over: GameOverInfo = {
            winner: 'b',
            reason: 'Time Out',
            resultString: '0-1',
          };
          soundEngine.play('gameEnd');
          set({
            whiteTimeMs: 0,
            phase: 'finished',
            botThinking: false,
            gameOver: over,
            tree: {
              ...state.tree,
              headers: { ...state.tree.headers, Result: '0-1' },
            },
          });
        } else {
          set({ whiteTimeMs: nextW });
        }
      } else {
        const nextB = Math.max(0, state.blackTimeMs - deltaMs);
        if (nextB === 0) {
          playSessionSeq += 1;
          const over: GameOverInfo = {
            winner: 'w',
            reason: 'Time Out',
            resultString: '1-0',
          };
          soundEngine.play('gameEnd');
          set({
            blackTimeMs: 0,
            phase: 'finished',
            botThinking: false,
            gameOver: over,
            tree: {
              ...state.tree,
              headers: { ...state.tree.headers, Result: '1-0' },
            },
          });
        } else {
          set({ blackTimeMs: nextB });
        }
      }
    },

    previewNode: (nodeId) => {
      const { tree } = get();
      const res = navigateTo(tree, nodeId);
      set({ tree: res.tree, animateTransition: res.animate });
    },

    jumpToLatest: () => {
      const { tree } = get();
      const headId = getHeadNodeId(tree);
      const res = navigateTo(tree, headId);
      set({ tree: res.tree, animateTransition: res.animate });
    },

    toggleTransientShape: (shape) => {
      set((s) => {
        const exists = s.transientShapes.some(
          (x) =>
            x.kind === shape.kind &&
            x.from === shape.from &&
            x.to === shape.to &&
            x.color === shape.color
        );
        return {
          transientShapes: exists
            ? s.transientShapes.filter(
                (x) =>
                  !(
                    x.kind === shape.kind &&
                    x.from === shape.from &&
                    x.to === shape.to &&
                    x.color === shape.color
                  )
              )
            : [...s.transientShapes, shape],
        };
      });
    },

    clearTransientShapes: () => set({ transientShapes: [] }),

    getCompletedPgn: () => exportTreeToPgn(get().tree),

    clearError: () => set({ error: null }),
  };
});
