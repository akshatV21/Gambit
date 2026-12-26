import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Compass,
  FastForward,
  GitBranch,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  SearchCheck,
  Sparkles,
  Square as StopIcon,
  Undo2,
  UserCheck,
} from 'lucide-react';
import { ChessBoard } from '@/components/board/ChessBoard';
import { EvalBar } from '@/components/board/EvalBar';
import { PlayerBar } from '@/components/board/PlayerBar';
import {
  CLASSIFICATION_DISPLAY_ORDER,
  CLASSIFICATION_META,
} from '@/core/classificationMeta';
import {
  formatNps,
  formatScoreDetailed,
  parseUciMove,
} from '@/core/evalUtils';
import { exportTreeToPgn, getMaterialState } from '@/core/moveTree';
import { isTauri } from '@/core/tauriBridge';
import type { BoardShape, ReviewedMove } from '@/core/types';
import { useEngineStore } from '@/stores/useEngineStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useReviewStore } from '@/stores/useReviewStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { CoachCard } from './CoachCard';
import { EvalGraph } from './EvalGraph';
import { GamesSyncTab } from './GamesSyncTab';

type ReviewPanelTab = 'review' | 'games' | 'moves';

export const GameReviewView: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [boardSize, setBoardSize] = useState(560);
  const [panelTab, setPanelTab] = useState<ReviewPanelTab>('review');

  const prefs = usePreferencesStore();
  const engines = useEngineStore((s) => s.engines);
  const liveAnalysis = useEngineStore((s) => s.analysis);
  const analyzePosition = useEngineStore((s) => s.analyzePosition);
  const stopAnalysis = useEngineStore((s) => s.stopAnalysis);
  const setHoverPreviewUci = useEngineStore((s) => s.setHoverPreviewUci);
  const hoverPreviewArrow = useEngineStore((s) => s.hoverPreviewArrow);

  const analysisTabs = useWorkspaceStore((s) => s.tabs);
  const activeAnalysisTabId = useWorkspaceStore((s) => s.activeTabId);
  const setActiveSection = useWorkspaceStore((s) => s.setActiveSection);

  const accounts = useReviewStore((s) => s.accounts);
  const tree = useReviewStore((s) => s.tree);
  const plyToNodeId = useReviewStore((s) => s.plyToNodeId);
  const hasUserLoadedGame = useReviewStore((s) => s.hasUserLoadedGame);
  const fetchingLatestGame = useReviewStore((s) => s.fetchingLatestGame);
  const orientation = useReviewStore((s) => s.orientation);
  const animateTransition = useReviewStore((s) => s.animateTransition);
  const transientShapes = useReviewStore((s) => s.transientShapes);
  const review = useReviewStore((s) => s.review);
  const reviewing = useReviewStore((s) => s.reviewing);
  const reviewProgress = useReviewStore((s) => s.reviewProgress);
  const reviewDepth = useReviewStore((s) => s.reviewDepth);
  const showBestMoveOnBoard = useReviewStore((s) => s.showBestMoveOnBoard);
  const retryMode = useReviewStore((s) => s.retryMode);
  const retryTargetPly = useReviewStore((s) => s.retryTargetPly);
  const retryStatus = useReviewStore((s) => s.retryStatus);
  const retryFeedback = useReviewStore((s) => s.retryFeedback);
  const retryShowHint = useReviewStore((s) => s.retryShowHint);
  const error = useReviewStore((s) => s.error);

  const loadAccounts = useReviewStore((s) => s.loadAccounts);
  const loadSyncedGames = useReviewStore((s) => s.loadSyncedGames);
  const setReviewDepth = useReviewStore((s) => s.setReviewDepth);
  const setShowBestMoveOnBoard = useReviewStore((s) => s.setShowBestMoveOnBoard);
  const loadPgnForReview = useReviewStore((s) => s.loadPgnForReview);
  const fetchAndReviewLatestGame = useReviewStore(
    (s) => s.fetchAndReviewLatestGame
  );
  const startReview = useReviewStore((s) => s.startReview);
  const stopReview = useReviewStore((s) => s.stopReview);
  const playReviewMove = useReviewStore((s) => s.playReviewMove);
  const returnToMainline = useReviewStore((s) => s.returnToMainline);
  const goToPly = useReviewStore((s) => s.goToPly);
  const stepNext = useReviewStore((s) => s.stepNext);
  const stepPrev = useReviewStore((s) => s.stepPrev);
  const jumpStart = useReviewStore((s) => s.jumpStart);
  const jumpEnd = useReviewStore((s) => s.jumpEnd);
  const jumpNextKeyMoment = useReviewStore((s) => s.jumpNextKeyMoment);
  const flipBoard = useReviewStore((s) => s.flipBoard);
  const toggleTransientShape = useReviewStore((s) => s.toggleTransientShape);
  const clearTransientShapes = useReviewStore((s) => s.clearTransientShapes);
  const startRetryMistakes = useReviewStore((s) => s.startRetryMistakes);
  const attemptRetryMove = useReviewStore((s) => s.attemptRetryMove);
  const revealRetryAnswer = useReviewStore((s) => s.revealRetryAnswer);
  const nextRetryMistake = useReviewStore((s) => s.nextRetryMistake);
  const exitRetryMode = useReviewStore((s) => s.exitRetryMode);
  const clearError = useReviewStore((s) => s.clearError);

  useEffect(() => {
    void loadAccounts();
    void loadSyncedGames();
  }, [loadAccounts, loadSyncedGames]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const availH = rect.height - 122;
      const availW = rect.width - (prefs.showEvalBar ? 68 : 16);
      const raw = Math.floor(Math.min(availH, availW, 780));
      setBoardSize(Math.max(320, Math.floor(raw / 8) * 8));
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [prefs.showEvalBar]);

  // Keyboard navigation inside Game Review
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPrev();
      } else if (e.key === 'Home') {
        e.preventDefault();
        jumpStart();
      } else if (e.key === 'End') {
        e.preventDefault();
        jumpEnd();
      } else if (e.key === 'f' || e.key === 'F') {
        if (!e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          flipBoard();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flipBoard, jumpEnd, jumpStart, stepNext, stepPrev]);

  const currentNode = tree.nodes[tree.currentNodeId];
  const currentPly = currentNode?.ply ?? 0;
  const isOnMainline = plyToNodeId[currentPly] === currentNode.id;
  const isExploringVariation = !isOnMainline;

  // Trigger live Stockfish analysis when freely exploring moves off the mainline
  useEffect(() => {
    if (isExploringVariation && !reviewing && engines.length > 0 && currentNode) {
      analyzePosition(currentNode.fen, true);
    } else {
      stopAnalysis();
    }
  }, [
    analyzePosition,
    currentNode?.fen,
    engines.length,
    isExploringVariation,
    reviewing,
    stopAnalysis,
  ]);

  // Ensure variation Stockfish stops cleanly if leaving Game Review
  useEffect(() => {
    return () => {
      stopAnalysis();
    };
  }, [stopAnalysis]);

  const freshLiveAnalysis =
    isExploringVariation &&
    liveAnalysis &&
    liveAnalysis.fen === currentNode.fen
      ? liveAnalysis
      : null;

  const currentReviewedMove: ReviewedMove | null = useMemo(() => {
    if (!review || currentPly === 0 || isExploringVariation) return null;
    return review.moves.find((m) => m.ply === currentPly) ?? null;
  }, [currentPly, isExploringVariation, review]);

  const material = useMemo(
    () => getMaterialState(currentNode.fen),
    [currentNode.fen]
  );

  const evalScore = useMemo(() => {
    if (isExploringVariation) {
      return freshLiveAnalysis?.lines[0]?.score ?? null;
    }
    if (currentReviewedMove) return currentReviewedMove.evalAfter;
    if (review && review.moves.length > 0 && currentPly === 0) {
      return review.moves[0].evalBefore;
    }
    return null;
  }, [
    currentPly,
    currentReviewedMove,
    freshLiveAnalysis,
    isExploringVariation,
    review,
  ]);

  const engineShapes = useMemo<BoardShape[]>(() => {
    const shapes: BoardShape[] = [];
    if (isExploringVariation) {
      if (freshLiveAnalysis?.lines[0]?.pvUci[0]) {
        const parsed = parseUciMove(freshLiveAnalysis.lines[0].pvUci[0]);
        if (parsed) {
          shapes.push({
            kind: 'arrow',
            from: parsed.from,
            to: parsed.to,
            color: 'green',
          });
        }
      }
      if (hoverPreviewArrow) {
        shapes.push({
          kind: 'arrow',
          from: hoverPreviewArrow.from,
          to: hoverPreviewArrow.to,
          color: 'blue',
        });
      }
      return shapes;
    }

    if (retryMode && retryShowHint && review && retryTargetPly !== null) {
      const target = review.moves.find((m) => m.ply === retryTargetPly);
      if (target?.bestMoveUci) {
        const parsed = parseUciMove(target.bestMoveUci);
        if (parsed) {
          shapes.push({
            kind: 'arrow',
            from: parsed.from,
            to: parsed.to,
            color: 'green',
          });
        }
      }
      return shapes;
    }

    if (
      !retryMode &&
      showBestMoveOnBoard &&
      currentReviewedMove?.bestMoveUci &&
      CLASSIFICATION_META[currentReviewedMove.classification]?.isMistakeOrWorse
    ) {
      const parsed = parseUciMove(currentReviewedMove.bestMoveUci);
      if (parsed) {
        shapes.push({
          kind: 'arrow',
          from: parsed.from,
          to: parsed.to,
          color: 'green',
        });
      }
    }
    return shapes;
  }, [
    currentReviewedMove,
    freshLiveAnalysis,
    hoverPreviewArrow,
    isExploringVariation,
    retryMode,
    retryShowHint,
    retryTargetPly,
    review,
    showBestMoveOnBoard,
  ]);

  const moveBadge = useMemo(() => {
    if (retryMode || isExploringVariation || !currentReviewedMove || !currentNode.to)
      return null;
    return {
      square: currentNode.to,
      classification: currentReviewedMove.classification,
    };
  }, [currentNode.to, currentReviewedMove, isExploringVariation, retryMode]);

  const handleLoadFromAnalysis = () => {
    const tab =
      analysisTabs.find((t) => t.id === activeAnalysisTabId) ?? analysisTabs[0];
    if (!tab) return;
    const pgn = exportTreeToPgn(tab.tree);
    loadPgnForReview(pgn, null);
    setPanelTab('review');
  };

  const turn = currentNode.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const topColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor = orientation;
  const whiteName = tree.headers.White ?? 'White';
  const blackName = tree.headers.Black ?? 'Black';
  const whiteElo = tree.headers.WhiteElo;
  const blackElo = tree.headers.BlackElo;

  const renderPlayerBar = (color: 'w' | 'b') => {
    const isWhite = color === 'w';
    return (
      <PlayerBar
        name={isWhite ? whiteName : blackName}
        elo={isWhite ? whiteElo : blackElo}
        color={color}
        isTurn={turn === color}
        capturedPieces={
          isWhite ? material.capturedByWhite : material.capturedByBlack
        }
        advantage={
          isWhite
            ? Math.max(0, material.whiteAdvantage)
            : Math.max(0, -material.whiteAdvantage)
        }
        pieceSet={prefs.pieceSet}
        widthPx={boardSize}
      />
    );
  };

  const lastMove =
    currentNode.from && currentNode.to
      ? { from: currentNode.from, to: currentNode.to }
      : null;

  // Group reviewed moves into pairs for the Moves sub-tab
  const moveRows = useMemo(() => {
    if (!review) return [];
    const pairs: {
      moveNumber: number;
      white?: ReviewedMove;
      black?: ReviewedMove;
    }[] = [];
    for (const m of review.moves) {
      if (m.color === 'w') {
        pairs.push({ moveNumber: m.moveNumber, white: m });
      } else {
        const last = pairs[pairs.length - 1];
        if (last && !last.black && last.moveNumber === m.moveNumber) {
          last.black = m;
        } else {
          pairs.push({ moveNumber: m.moveNumber, black: m });
        }
      }
    }
    return pairs;
  }, [review]);

  return (
    <main className="flex min-h-0 flex-1 items-center justify-center gap-4 px-4 py-3 overflow-hidden">
      {/* Left Board Stage */}
      <div
        ref={stageRef}
        onWheel={(e) => {
          if (Math.abs(e.deltaY) < 10) return;
          if (e.deltaY > 0) stepNext();
          else stepPrev();
        }}
        className="flex h-full min-w-0 flex-1 items-center justify-center gap-3 overflow-hidden"
      >
        {prefs.showEvalBar && (
          <EvalBar
            evalPawns={material.whiteAdvantage}
            engineScore={evalScore}
            isCheckmate={currentNode.isCheckmate}
            turn={turn}
            orientation={orientation}
            heightPx={boardSize}
          />
        )}

        <div className="flex flex-col items-center justify-center gap-1.5">
          {renderPlayerBar(topColor)}

          <ChessBoard
            fen={currentNode.fen}
            pieces={currentNode.pieces}
            orientation={orientation}
            lastMove={lastMove}
            animateTransition={animateTransition}
            lastCaptured={null}
            persistedShapes={currentNode.shapes}
            transientShapes={transientShapes}
            engineShapes={engineShapes}
            moveBadge={moveBadge}
            boardTheme={prefs.boardTheme}
            pieceSet={prefs.pieceSet}
            animationSpeed={prefs.animationSpeed}
            showCoordinates={prefs.showCoordinates}
            showLegalMoves={prefs.showLegalMoves}
            highlightLastMove={prefs.highlightLastMove}
            sizePx={boardSize}
            onMove={(from, to, promo, anim) => {
              if (retryMode) {
                return attemptRetryMove(from, to, promo);
              }
              return playReviewMove(from, to, promo, anim);
            }}
            onToggleTransientShape={toggleTransientShape}
            onClearTransientShapes={clearTransientShapes}
          />

          {renderPlayerBar(bottomColor)}
        </div>
      </div>

      {/* Right Game Review Panel */}
      <aside className="flex h-full w-[436px] shrink-0 flex-col overflow-hidden rounded-[6px] border border-[#3d3a37] bg-[#262421] shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
        {/* Header */}
        <div className="border-b border-[#3d3a37] bg-[#211f1c] px-4 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <SearchCheck className="h-4.5 w-4.5 shrink-0 text-[#81b64c]" />
              <span className="truncate text-[15px] font-extrabold text-white">
                Game Review
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {accounts.length > 0 && (
                <button
                  type="button"
                  disabled={reviewing || fetchingLatestGame}
                  onClick={() => void fetchAndReviewLatestGame()}
                  title="Sync & review your latest Chess.com / Lichess game"
                  className="inline-flex items-center gap-1.5 rounded bg-[#2f2d2a] px-2.5 py-1.5 text-[12px] font-semibold text-[#e2dfd9] hover:bg-[#3d3a37] hover:text-white disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 text-[#81b64c] ${fetchingLatestGame ? 'animate-spin' : ''}`}
                  />
                  Latest
                </button>
              )}
              <button
                type="button"
                onClick={handleLoadFromAnalysis}
                title="Import game currently open in Analysis Board"
                className="inline-flex items-center gap-1.5 rounded bg-[#2f2d2a] px-2.5 py-1.5 text-[12px] font-semibold text-[#d8d5cf] hover:bg-[#3d3a37] hover:text-white"
              >
                <Compass className="h-3.5 w-3.5 text-[#81b64c]" />
                From Analysis
              </button>
            </div>
          </div>
          {(review?.openingName || tree.headers.Opening) && (
            <div className="mt-1 flex items-center gap-1.5 text-[12px] text-[#9b9892]">
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#81b64c]" />
              <span className="truncate">
                {review?.openingEco ? `${review.openingEco} · ` : ''}
                {review?.openingName ?? tree.headers.Opening}
              </span>
            </div>
          )}
        </div>

        {/* Sub-Tabs */}
        <div className="grid grid-cols-3 border-b border-[#3d3a37] bg-[#211f1c] text-[13px] font-bold">
          <button
            type="button"
            onClick={() => setPanelTab('review')}
            className={`flex items-center justify-center gap-1.5 py-3 transition-colors ${
              panelTab === 'review'
                ? 'border-b-2 border-[#81b64c] bg-[#262421] text-white'
                : 'text-[#8b8987] hover:text-[#d0cdc6]'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            Review
          </button>
          <button
            type="button"
            onClick={() => setPanelTab('games')}
            className={`flex items-center justify-center gap-1.5 py-3 transition-colors ${
              panelTab === 'games'
                ? 'border-b-2 border-[#81b64c] bg-[#262421] text-white'
                : 'text-[#8b8987] hover:text-[#d0cdc6]'
            }`}
          >
            <UserCheck className="h-4 w-4" />
            My Games
          </button>
          <button
            type="button"
            onClick={() => setPanelTab('moves')}
            className={`flex items-center justify-center gap-1.5 py-3 transition-colors ${
              panelTab === 'moves'
                ? 'border-b-2 border-[#81b64c] bg-[#262421] text-white'
                : 'text-[#8b8987] hover:text-[#d0cdc6]'
            }`}
          >
            Moves
          </button>
        </div>

        {error && (
          <div className="mx-3 mt-2 flex items-center justify-between gap-2 rounded bg-[#fa412d]/15 px-2.5 py-1.5 text-[11px] text-[#ff8678]">
            <span className="truncate">{error}</span>
            <button
              type="button"
              onClick={clearError}
              className="shrink-0 font-bold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Tab Body */}
        {panelTab === 'games' ? (
          <GamesSyncTab onOpenedGame={() => setPanelTab('review')} />
        ) : panelTab === 'moves' ? (
          <div className="flex-1 overflow-y-auto p-2.5">
            {!review ? (
              <div className="py-10 text-center text-[13px] text-[#8b8987]">
                Run Game Review to see move-by-move accuracy and classifications.
              </div>
            ) : (
              <div className="space-y-0.5">
                {moveRows.map((row, idx) => (
                  <div
                    key={row.moveNumber}
                    className={`grid grid-cols-[40px_1fr_1fr] items-center rounded px-1 py-0.5 text-[14px] ${
                      idx % 2 === 1 ? 'bg-[#2b2926]/55' : ''
                    }`}
                  >
                    <span className="pr-2 text-right text-[13px] font-medium text-[#7e7b76] tabular-nums">
                      {row.moveNumber}.
                    </span>
                    {[row.white, row.black].map((m, sideIdx) => {
                      if (!m) return <div key={sideIdx} />;
                      const meta = CLASSIFICATION_META[m.classification];
                      const active = m.ply === currentPly;
                      return (
                        <button
                          key={m.ply}
                          type="button"
                          onClick={() => goToPly(m.ply)}
                          className={`flex items-center justify-between rounded px-2.5 py-1.5 text-left font-semibold transition-colors ${
                            active
                              ? 'bg-[#48443f] text-white shadow-[inset_0_-2px_0_#81b64c]'
                              : 'text-[#d8d5cf] hover:bg-[#35322e]'
                          }`}
                        >
                          <span>{m.san}</span>
                          <span
                            className="inline-flex h-4.5 min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-black"
                            style={{
                              backgroundColor: meta.colorHex,
                              color: meta.textColorHex,
                            }}
                          >
                            {meta.glyph}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
            {/* Run Review Control Bar */}
            <div className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3 space-y-2">
              <div className="flex items-center gap-2">
                <select
                  value={reviewDepth}
                  disabled={reviewing}
                  onChange={(e) =>
                    setReviewDepth(parseInt(e.target.value, 10))
                  }
                  className="rounded border border-[#3d3a37] bg-[#262421] px-2.5 py-2 text-[13px] font-semibold text-[#e2dfd9] focus:border-[#81b64c] focus:outline-none"
                >
                  <option value={12}>Fast (D12)</option>
                  <option value={14}>Balanced (D14)</option>
                  <option value={18}>Deep (D18)</option>
                </select>

                {reviewing ? (
                  <button
                    type="button"
                    onClick={stopReview}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-[#ca3431] py-2 text-[13px] font-bold text-white hover:bg-[#e04340]"
                  >
                    <StopIcon className="h-4 w-4" />
                    Cancel Review
                  </button>
                ) : fetchingLatestGame ? (
                  <button
                    type="button"
                    disabled
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-[#81b64c]/70 py-2 text-[13px] font-bold text-white"
                  >
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Fetching Latest Game...
                  </button>
                ) : engines.length === 0 && isTauri() ? (
                  <button
                    type="button"
                    onClick={() => setActiveSection('engines')}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-[#35322e] py-2 text-[13px] font-bold text-[#95bb4a] hover:bg-[#423f3a]"
                  >
                    Install Stockfish First
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!isTauri()}
                    onClick={() => {
                      if (!hasUserLoadedGame && accounts.length > 0 && !review) {
                        void fetchAndReviewLatestGame();
                      } else {
                        void startReview();
                      }
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-[#81b64c] py-2 text-[13px] font-bold text-white shadow-sm transition-colors hover:bg-[#95bb4a] disabled:opacity-50"
                  >
                    <Play className="h-4 w-4" />
                    {!hasUserLoadedGame && accounts.length > 0 && !review
                      ? 'Review Latest Game'
                      : review
                        ? 'Re-run Review'
                        : 'Start Game Review'}
                  </button>
                )}
              </div>

              {reviewing && reviewProgress && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[#d8d5cf] tabular-nums">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="h-3 w-3 animate-spin text-[#81b64c]" />
                      Analyzing {reviewProgress.currentSan}
                    </span>
                    <span>
                      {reviewProgress.completedPlies}/{reviewProgress.totalPlies} (
                      {reviewProgress.percent.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#383531]">
                    <div
                      className="h-full bg-[#81b64c] transition-all duration-150"
                      style={{ width: `${Math.max(4, reviewProgress.percent)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {review && (
              <>
                {/* Chess.com-Style Accuracy & Estimated Elo Comparison */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-lg bg-[#eceae4] p-3 text-center text-[#262421] shadow-sm">
                    <div className="truncate text-[11px] font-bold text-[#5c5954]">
                      {whiteName}
                    </div>
                    <div className="mt-0.5 text-2xl font-black tracking-tight tabular-nums">
                      {review.whiteAccuracy.toFixed(1)}
                    </div>
                    <div className="mt-0.5 text-[10.5px] font-bold text-[#5c5954] tabular-nums">
                      Est. Elo {review.whiteEstimatedElo}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#3d3a37] bg-[#1a1917] p-3 text-center text-white shadow-sm">
                    <div className="truncate text-[11px] font-bold text-[#9b9892]">
                      {blackName}
                    </div>
                    <div className="mt-0.5 text-2xl font-black tracking-tight tabular-nums">
                      {review.blackAccuracy.toFixed(1)}
                    </div>
                    <div className="mt-0.5 text-[10.5px] font-bold text-[#9b9892] tabular-nums">
                      Est. Elo {review.blackEstimatedElo}
                    </div>
                  </div>
                </div>

                {/* Evaluation Graph */}
                <EvalGraph
                  moves={review.moves}
                  currentPly={currentPly}
                  onSelectPly={goToPly}
                />

                {/* Live Variation Explorer or Offline Coach Speech Bubble */}
                {isExploringVariation ? (
                  <div className="rounded-lg border border-[#81b64c]/50 bg-[#211f1c] p-3.5 space-y-2.5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <GitBranch className="h-4 w-4 text-[#81b64c]" />
                        <span className="text-[13.5px] font-extrabold text-white">
                          Exploring Variation
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={stepPrev}
                          className="inline-flex items-center gap-1 rounded bg-[#2f2d2a] px-2.5 py-1 text-[12px] font-semibold text-[#e2dfd9] hover:bg-[#3d3a37]"
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                          Undo
                        </button>
                        <button
                          type="button"
                          onClick={returnToMainline}
                          className="inline-flex items-center gap-1 rounded bg-[#81b64c] px-2.5 py-1 text-[12px] font-bold text-white hover:bg-[#95bb4a]"
                        >
                          Back to Game
                        </button>
                      </div>
                    </div>

                    {engines.length === 0 ? (
                      <div className="text-[12px] text-[#8b8987]">
                        Install Stockfish on the Engines page for live variation lines.
                      </div>
                    ) : freshLiveAnalysis ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11.5px] text-[#9b9892] tabular-nums">
                          <span>
                            {freshLiveAnalysis.engineName} · Depth{' '}
                            {freshLiveAnalysis.depth} ·{' '}
                            {formatNps(freshLiveAnalysis.nps)}
                          </span>
                          {freshLiveAnalysis.isRunning && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#81b64c]" />
                          )}
                        </div>
                        <div className="divide-y divide-[#2d2b28] rounded border border-[#3d3a37] bg-[#1b1917]">
                          {freshLiveAnalysis.lines.slice(0, 3).map((line) => {
                            const whiteFavored =
                              line.score.kind === 'mate'
                                ? line.score.value > 0
                                : line.score.value >= 0;
                            const firstUci = line.pvUci[0] ?? null;
                            return (
                              <button
                                key={line.multipv}
                                type="button"
                                onMouseEnter={() => setHoverPreviewUci(firstUci)}
                                onMouseLeave={() => setHoverPreviewUci(null)}
                                onClick={() => {
                                  if (!firstUci) return;
                                  const parsed = parseUciMove(firstUci);
                                  if (parsed) {
                                    setHoverPreviewUci(null);
                                    playReviewMove(
                                      parsed.from,
                                      parsed.to,
                                      parsed.promotion,
                                      true
                                    );
                                  }
                                }}
                                className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition-colors hover:bg-[#2b2926]"
                              >
                                <span
                                  className={`inline-flex w-[52px] shrink-0 items-center justify-center rounded-[3px] px-1.5 py-0.5 text-[11.5px] font-extrabold tabular-nums ${
                                    whiteFavored
                                      ? 'bg-[#f0f0ec] text-[#262421]'
                                      : 'bg-[#383531] text-[#f0f0ec]'
                                  }`}
                                >
                                  {formatScoreDetailed(line.score)}
                                </span>
                                <span className="truncate text-[12.5px] font-medium text-[#cfccc5] tabular-nums">
                                  {line.pvSan.slice(0, 8).join(' ')}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-[12px] text-[#9b9892]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#81b64c]" />
                        Calculating variation lines...
                      </div>
                    )}
                  </div>
                ) : (
                  <CoachCard
                    move={currentReviewedMove}
                    retryMode={retryMode}
                    retryStatus={retryStatus}
                    retryFeedback={retryFeedback}
                    showBestMoveOnBoard={showBestMoveOnBoard}
                    onToggleBestMoveOnBoard={() =>
                      setShowBestMoveOnBoard(!showBestMoveOnBoard)
                    }
                    onStartRetry={startRetryMistakes}
                    onRevealRetry={revealRetryAnswer}
                    onNextRetry={nextRetryMistake}
                    onExitRetry={exitRetryMode}
                  />
                )}

                {/* Retry Mistakes CTA */}
                {!retryMode && (
                  <button
                    type="button"
                    onClick={startRetryMistakes}
                    className="flex w-full items-center justify-center gap-2 rounded-md border border-[#45423e] bg-[#211f1c] py-2.5 text-[13px] font-bold text-white transition-colors hover:border-[#81b64c] hover:bg-[#2c2a26]"
                  >
                    <RotateCcw className="h-4 w-4 text-[#81b64c]" />
                    Retry Mistakes
                  </button>
                )}

                {/* Classification Breakdown Table */}
                <div className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3">
                  <div className="mb-1.5 grid grid-cols-[1fr_48px_48px] px-1 text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
                    <span>Classification</span>
                    <span className="text-center">W</span>
                    <span className="text-center">B</span>
                  </div>
                  <div className="space-y-1">
                    {CLASSIFICATION_DISPLAY_ORDER.map((key) => {
                      const wCount = review.whiteCounts[key];
                      const bCount = review.blackCounts[key];
                      if (wCount === 0 && bCount === 0) return null;
                      const meta = CLASSIFICATION_META[key];
                      return (
                        <div
                          key={key}
                          className="grid grid-cols-[1fr_48px_48px] items-center rounded px-1.5 py-1.5 text-[13px]"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full text-[10px] font-black"
                              style={{
                                backgroundColor: meta.colorHex,
                                color: meta.textColorHex,
                              }}
                            >
                              {meta.glyph}
                            </span>
                            <span className="font-semibold text-[#e2dfd9]">
                              {meta.label}
                            </span>
                          </div>
                          <span className="text-center font-bold text-white tabular-nums">
                            {wCount}
                          </span>
                          <span className="text-center font-bold text-[#bababa] tabular-nums">
                            {bCount}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Bottom Review Transport Bar */}
        <div className="border-t border-[#3d3a37] bg-[#211f1c] px-3 py-2.5">
          <div className="grid grid-cols-6 gap-1.5">
            <button
              type="button"
              onClick={flipBoard}
              title="Flip Board (F)"
              className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#bababa] hover:bg-[#3d3a37] hover:text-white"
            >
              <ArrowLeftRight className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={jumpStart}
              title="First Move (Home)"
              className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#bababa] hover:bg-[#3d3a37] hover:text-white"
            >
              <ChevronsLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={stepPrev}
              title="Previous Move (←)"
              className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#bababa] hover:bg-[#3d3a37] hover:text-white"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={stepNext}
              title="Next Move (→)"
              className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#bababa] hover:bg-[#3d3a37] hover:text-white"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={jumpEnd}
              title="Last Move (End)"
              className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#bababa] hover:bg-[#3d3a37] hover:text-white"
            >
              <ChevronsRight className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={!review}
              onClick={jumpNextKeyMoment}
              title="Next Key Moment"
              className="flex h-11 items-center justify-center rounded-[5px] bg-[#81b64c] text-white hover:bg-[#95bb4a] disabled:opacity-40"
            >
              <FastForward className="h-5 w-5" />
            </button>
          </div>
        </div>
      </aside>
    </main>
  );
};
