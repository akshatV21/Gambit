import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Bot,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Compass,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Swords,
  Undo2,
} from 'lucide-react';
import { ChessBoard } from '@/components/board/ChessBoard';
import { EvalBar } from '@/components/board/EvalBar';
import { PlayerBar } from '@/components/board/PlayerBar';
import { BOT_ROSTER } from '@/core/bots';
import { CLASSIFICATION_META } from '@/core/classificationMeta';
import { formatNps, formatScoreDetailed, parseUciMove } from '@/core/evalUtils';
import { exportTreeToPgn, getMaterialState } from '@/core/moveTree';
import type { BoardShape, Color, MoveNode } from '@/core/types';
import { useDatabaseStore } from '@/stores/useDatabaseStore';
import { useEngineStore } from '@/stores/useEngineStore';
import {
  useMiddlegameStore,
  type MiddlegameSource,
} from '@/stores/useMiddlegameStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

function collectMainlineFromRoot(
  nodes: Record<string, MoveNode>,
  rootId: string
): MoveNode[] {
  const list: MoveNode[] = [];
  let cursor = nodes[rootId];
  while (cursor && cursor.childrenIds.length > 0) {
    const next = nodes[cursor.childrenIds[0]];
    if (!next) break;
    list.push(next);
    cursor = next;
  }
  return list;
}

export const MiddlegameView: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [boardSize, setBoardSize] = useState(560);
  const autoLoadedRef = useRef(false);

  const prefs = usePreferencesStore();
  const databases = useDatabaseStore((s) => s.databases);
  const analysis = useEngineStore((s) => s.analysis);
  const engines = useEngineStore((s) => s.engines);
  const analyzePosition = useEngineStore((s) => s.analyzePosition);
  const stopAnalysis = useEngineStore((s) => s.stopAnalysis);
  const addAnalysisTab = useWorkspaceStore((s) => s.addTab);
  const setActiveSection = useWorkspaceStore((s) => s.setActiveSection);

  const {
    source,
    selectedDatabaseId,
    sidePreference,
    minMove,
    maxMove,
    ecoFilter,
    mode,
    botId,
    showLiveReview,
    showEngineLines,
    showBestArrow,
    evalDepth,
    sample,
    tree,
    playerColor,
    orientation,
    animateTransition,
    lastCaptured,
    transientShapes,
    feedbackByNodeId,
    evaluatingMove,
    botThinking,
    loadingPosition,
    revealGameMove,
    gameOver,
    error,
    sessionMoves,
    sessionTopMoves,
    sessionAccuracySum,
    setSource,
    setSelectedDatabaseId,
    setSidePreference,
    setMoveWindow,
    setEcoFilter,
    setMode,
    setBotId,
    setShowLiveReview,
    setShowEngineLines,
    setShowBestArrow,
    setEvalDepth,
    loadNextMiddlegame,
    makeTrainingMove,
    takebackMove,
    resetPosition,
    goToNode,
    stepPrev,
    stepNext,
    jumpStart,
    jumpEnd,
    flipBoard,
    toggleTransientShape,
    clearTransientShapes,
    toggleRevealGameMove,
    clearError,
  } = useMiddlegameStore();

  const currentNode = tree.nodes[tree.currentNodeId];
  const activeBot = BOT_ROSTER.find((b) => b.id === botId) ?? BOT_ROSTER[3];

  // Pick a non-empty local database automatically when available, then load initial position
  useEffect(() => {
    if (!selectedDatabaseId && databases.length > 0) {
      const nonEmpty = databases.find((d) => d.gameCount > 0) ?? databases[0];
      setSelectedDatabaseId(nonEmpty.id);
      if (nonEmpty.gameCount > 0 && source === 'starter' && !sample) {
        setSource('database');
      }
    }
  }, [databases, sample, selectedDatabaseId, setSelectedDatabaseId, setSource, source]);

  useEffect(() => {
    if (autoLoadedRef.current || sample) return;
    autoLoadedRef.current = true;
    void loadNextMiddlegame();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Responsive board sizing
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const availH = rect.height - 122;
      const availW = rect.width - (showEngineLines ? 68 : 16);
      const raw = Math.floor(Math.min(availH, availW, 760));
      const snapped = Math.max(320, Math.floor(raw / 8) * 8);
      setBoardSize(snapped);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [showEngineLines]);

  // Live Multi-PV Engine Lines control (strictly gated by showEngineLines)
  useEffect(() => {
    if (showEngineLines && currentNode && !gameOver) {
      analyzePosition(currentNode.fen, true);
    } else {
      stopAnalysis();
    }
  }, [showEngineLines, currentNode?.fen, gameOver, analyzePosition, stopAnalysis]);

  // Ensure engine stops cleanly when leaving this view
  useEffect(() => {
    return () => {
      stopAnalysis();
    };
  }, [stopAnalysis]);

  // Keyboard navigation across played middlegame moves
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      switch (e.key) {
        case 'ArrowLeft':
          e.preventDefault();
          stepPrev();
          break;
        case 'ArrowRight':
          e.preventDefault();
          stepNext();
          break;
        case 'Home':
          e.preventDefault();
          jumpStart();
          break;
        case 'End':
          e.preventDefault();
          jumpEnd();
          break;
        case 'f':
        case 'F':
          if (!e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            flipBoard();
          }
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepPrev, stepNext, jumpStart, jumpEnd, flipBoard]);

  const material = useMemo(
    () => (currentNode ? getMaterialState(currentNode.fen) : null),
    [currentNode]
  );

  const freshAnalysis =
    showEngineLines && analysis && currentNode && analysis.fen === currentNode.fen
      ? analysis
      : null;

  const liveEngineScore = freshAnalysis?.lines[0]?.score ?? null;

  const exactNodeFeedback = currentNode
    ? feedbackByNodeId[currentNode.id] ?? null
    : null;

  const displayedFeedbackNode = useMemo(() => {
    if (!currentNode) return null;
    if (feedbackByNodeId[currentNode.id]) return currentNode;
    if (
      mode === 'bot' &&
      currentNode.parentId &&
      currentNode.color !== playerColor &&
      feedbackByNodeId[currentNode.parentId]
    ) {
      return tree.nodes[currentNode.parentId] ?? null;
    }
    return null;
  }, [currentNode, feedbackByNodeId, mode, playerColor, tree.nodes]);

  const currentFeedback = displayedFeedbackNode
    ? feedbackByNodeId[displayedFeedbackNode.id] ?? null
    : null;

  const engineShapes = useMemo<BoardShape[]>(() => {
    if (!showEngineLines || !showBestArrow || !freshAnalysis?.lines[0]?.pvUci[0]) {
      return [];
    }
    const parsed = parseUciMove(freshAnalysis.lines[0].pvUci[0]);
    if (!parsed) return [];
    return [
      {
        kind: 'arrow',
        from: parsed.from,
        to: parsed.to,
        color: 'green',
      },
    ];
  }, [showEngineLines, showBestArrow, freshAnalysis]);

  const lastMove = useMemo(() => {
    if (currentNode?.from && currentNode?.to) {
      return { from: currentNode.from, to: currentNode.to };
    }
    if (currentNode?.id === tree.rootId && sample?.lastMoveUci) {
      const parsed = parseUciMove(sample.lastMoveUci);
      if (parsed) return { from: parsed.from, to: parsed.to };
    }
    return null;
  }, [currentNode, sample?.lastMoveUci, tree.rootId]);

  const moveBadge = useMemo(() => {
    if (
      !showLiveReview ||
      !exactNodeFeedback ||
      !currentNode?.to
    ) {
      return null;
    }
    return {
      square: currentNode.to,
      classification: exactNodeFeedback.classification,
    };
  }, [showLiveReview, exactNodeFeedback, currentNode?.to]);

  const mainline = useMemo(
    () => collectMainlineFromRoot(tree.nodes, tree.rootId),
    [tree.nodes, tree.rootId]
  );

  const turn: Color = currentNode?.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const topColor: Color = orientation === 'w' ? 'b' : 'w';
  const bottomColor: Color = orientation;

  const renderPlayerBar = (color: Color) => {
    const isWhite = color === 'w';
    const isUser = color === playerColor;
    let label = isWhite ? sample?.white ?? 'White' : sample?.black ?? 'Black';
    let elo: string | undefined = isWhite
      ? sample?.whiteElo
        ? String(sample.whiteElo)
        : undefined
      : sample?.blackElo
      ? String(sample.blackElo)
      : undefined;
    let botAvatar: { emoji: string; accent: string } | null = null;

    if (mode === 'bot') {
      if (isUser) {
        label = 'You (Middlegame)';
        elo = undefined;
      } else {
        label = activeBot.name;
        elo = String(activeBot.elo);
        botAvatar = { emoji: activeBot.emoji, accent: activeBot.accentColor };
      }
    }

    return (
      <PlayerBar
        name={label}
        elo={elo}
        color={color}
        isTurn={turn === color}
        capturedPieces={
          material
            ? isWhite
              ? material.capturedByWhite
              : material.capturedByBlack
            : []
        }
        advantage={
          material
            ? isWhite
              ? Math.max(0, material.whiteAdvantage)
              : Math.max(0, -material.whiteAdvantage)
            : 0
        }
        pieceSet={prefs.pieceSet}
        widthPx={boardSize}
        botAvatar={botAvatar}
      />
    );
  };

  const handleAnalyzePosition = () => {
    const pgn = exportTreeToPgn(tree);
    addAnalysisTab({
      type: 'pgn',
      title: sample?.opening
        ? `MG: ${sample.opening}`
        : `${sample?.white ?? 'White'} vs ${sample?.black ?? 'Black'}`,
      data: pgn,
    });
    setActiveSection('analysis');
  };

  const handlePlayCandidateMove = (uci: string, isFromBeforePos: boolean) => {
    const parsed = parseUciMove(uci);
    if (!parsed) return;
    if (isFromBeforePos) {
      const targetParentId =
        displayedFeedbackNode?.parentId ?? currentNode?.parentId;
      if (targetParentId) {
        goToNode(targetParentId);
        useMiddlegameStore
          .getState()
          .makeTrainingMove(parsed.from, parsed.to, parsed.promotion, true);
        return;
      }
    }
    makeTrainingMove(parsed.from, parsed.to, parsed.promotion, true);
  };

  const topRatePct =
    sessionMoves > 0 ? Math.round((sessionTopMoves / sessionMoves) * 100) : null;
  const avgAccPct =
    sessionMoves > 0
      ? (sessionAccuracySum / sessionMoves).toFixed(1)
      : null;

  const feedbackMeta = currentFeedback
    ? CLASSIFICATION_META[currentFeedback.classification]
    : null;

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 overflow-hidden bg-[#302e2b] text-zinc-100">
      {/* Left Board Stage */}
      <div
        ref={stageRef}
        className="flex min-w-0 flex-1 items-center justify-center gap-3.5 overflow-hidden px-4 py-3"
      >
        {showEngineLines && currentNode && material && (
          <div className="flex items-center">
            <EvalBar
              evalPawns={material.whiteAdvantage}
              engineScore={liveEngineScore}
              isCheckmate={currentNode.isCheckmate}
              turn={turn}
              orientation={orientation}
              heightPx={boardSize}
            />
          </div>
        )}

        <div className="flex flex-col items-center justify-center gap-1.5">
          {renderPlayerBar(topColor)}

          {currentNode && (
            <ChessBoard
              fen={currentNode.fen}
              pieces={currentNode.pieces}
              orientation={orientation}
              lastMove={lastMove}
              animateTransition={animateTransition}
              lastCaptured={lastCaptured}
              persistedShapes={currentNode.shapes}
              transientShapes={transientShapes}
              engineShapes={engineShapes}
              moveBadge={moveBadge}
              interactive={!loadingPosition && !botThinking && !gameOver}
              playerColor={mode === 'bot' ? playerColor : null}
              boardTheme={prefs.boardTheme}
              pieceSet={prefs.pieceSet}
              animationSpeed={prefs.animationSpeed}
              showCoordinates={prefs.showCoordinates}
              showLegalMoves={prefs.showLegalMoves}
              highlightLastMove={prefs.highlightLastMove}
              sizePx={boardSize}
              onMove={makeTrainingMove}
              onToggleTransientShape={toggleTransientShape}
              onClearTransientShapes={clearTransientShapes}
            />
          )}

          {renderPlayerBar(bottomColor)}
        </div>
      </div>

      {/* Right Coaching & Trainer Panel */}
      <aside className="flex w-[420px] xl:w-[450px] shrink-0 flex-col border-l border-[#3d3a37] bg-[#262421]">
        {/* Header + Primary Actions */}
        <div className="border-b border-[#3d3a37] bg-[#211f1c] px-4 py-3 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Swords className="h-4 w-4 shrink-0 text-[#81b64c]" />
                <h1 className="truncate text-sm font-extrabold text-white">
                  {sample?.opening || 'Middlegame Trainer'}
                </h1>
                {sample?.eco && (
                  <span className="rounded bg-[#302e2b] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#9dd066]">
                    {sample.eco}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                {sample
                  ? `Move ${sample.moveNumber} • ${sample.sideToMove === 'w' ? 'White' : 'Black'} to move • ${sample.white} vs ${sample.black}`
                  : 'Load any middlegame and practice finding the best moves'}
              </p>
            </div>

            {sample && (
              <span className="shrink-0 rounded border border-[#3d3a37] bg-[#302e2b] px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                {sample.sourceLabel}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={loadingPosition}
              onClick={() => void loadNextMiddlegame()}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#81b64c] px-3 py-2 text-xs font-bold text-[#1a1816] transition hover:bg-[#91c75b] disabled:opacity-50"
            >
              {loadingPosition ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              Next Middlegame
            </button>
            <button
              type="button"
              title="Reset back to starting middlegame"
              disabled={!sample}
              onClick={resetPosition}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#3d3a37] bg-[#302e2b] px-2.5 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-500 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <button
              type="button"
              title="Flip board"
              onClick={flipBoard}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#3d3a37] bg-[#302e2b] px-2.5 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-500"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Open position in Analysis Board"
              disabled={!sample}
              onClick={handleAnalyzePosition}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#3d3a37] bg-[#302e2b] px-2.5 py-2 text-xs font-medium text-zinc-200 hover:border-[#81b64c] disabled:opacity-40"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Scrollable Config + Feedback + Engine Area */}
        <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
          {error && (
            <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={clearError}
                className="cursor-pointer text-[11px] text-rose-300 hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Source, Side & Mode Controls */}
          <div className="space-y-2.5 rounded-xl border border-[#3d3a37] bg-[#211f1c] p-3">
            {/* Source Row */}
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#1a1816] p-1">
              {(
                [
                  { id: 'database', label: 'Local DB' },
                  { id: 'synced', label: 'My Games' },
                  { id: 'starter', label: 'Classics' },
                ] as { id: MiddlegameSource; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSource(opt.id)}
                  className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                    source === opt.id
                      ? 'bg-[#81b64c] text-[#1a1816]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {source === 'database' && (
              <select
                value={selectedDatabaseId ?? ''}
                onChange={(e) => setSelectedDatabaseId(e.target.value || null)}
                className="w-full rounded-lg border border-[#3d3a37] bg-[#262421] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-[#81b64c] focus:outline-none"
              >
                {databases.length === 0 ? (
                  <option value="">No databases yet (create one on Databases page)</option>
                ) : (
                  databases.map((db) => (
                    <option key={db.id} value={db.id}>
                      {db.name} ({db.gameCount.toLocaleString()} games)
                    </option>
                  ))
                )}
              </select>
            )}

            {/* Mode + Side Row */}
            <div className="grid grid-cols-2 gap-2">
              <div className="flex rounded-lg bg-[#1a1816] p-1">
                <button
                  type="button"
                  onClick={() => setMode('bot')}
                  className={`flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-md py-1 text-[11px] font-semibold transition ${
                    mode === 'bot'
                      ? 'bg-[#302e2b] text-[#9dd066]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Bot className="h-3 w-3" />
                  vs Bot
                </button>
                <button
                  type="button"
                  onClick={() => setMode('self')}
                  className={`flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-md py-1 text-[11px] font-semibold transition ${
                    mode === 'self'
                      ? 'bg-[#302e2b] text-[#9dd066]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Compass className="h-3 w-3" />
                  Self
                </button>
              </div>

              <div className="flex rounded-lg bg-[#1a1816] p-1">
                {(['random', 'w', 'b'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSidePreference(s)}
                    className={`flex-1 cursor-pointer rounded-md py-1 text-[11px] font-semibold transition ${
                      sidePreference === s
                        ? 'bg-[#302e2b] text-[#9dd066]'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {s === 'random' ? 'Any' : s === 'w' ? 'White' : 'Black'}
                  </button>
                ))}
              </div>
            </div>

            {mode === 'bot' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-400">Opponent:</span>
                <select
                  value={botId}
                  onChange={(e) => setBotId(e.target.value)}
                  className="flex-1 rounded-lg border border-[#3d3a37] bg-[#262421] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-[#81b64c] focus:outline-none"
                >
                  {BOT_ROSTER.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.emoji} {b.name} ({b.elo})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Opening Filter & Move Window */}
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={ecoFilter}
                onChange={(e) => setEcoFilter(e.target.value)}
                placeholder="Opening / ECO (optional)"
                className="rounded-lg border border-[#3d3a37] bg-[#262421] px-2.5 py-1.5 text-[11px] text-zinc-100 placeholder-zinc-500 focus:border-[#81b64c] focus:outline-none"
              />
              <div className="flex items-center justify-end gap-1.5 text-[11px] text-zinc-400">
                <span>Moves</span>
                <input
                  type="number"
                  min={6}
                  max={40}
                  value={minMove}
                  onChange={(e) =>
                    setMoveWindow(Number(e.target.value) || 10, maxMove)
                  }
                  className="w-12 rounded border border-[#3d3a37] bg-[#262421] px-1.5 py-1 text-center text-zinc-100"
                />
                <span>–</span>
                <input
                  type="number"
                  min={minMove}
                  max={60}
                  value={maxMove}
                  onChange={(e) =>
                    setMoveWindow(minMove, Number(e.target.value) || 26)
                  }
                  className="w-12 rounded border border-[#3d3a37] bg-[#262421] px-1.5 py-1 text-center text-zinc-100"
                />
              </div>
            </div>
          </div>

          {/* Independent ON/OFF Feature Toggles */}
          <div className="rounded-xl border border-[#3d3a37] bg-[#211f1c] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                <Sparkles className="h-3.5 w-3.5 text-[#81b64c]" />
                Live Move Review
              </div>
              <button
                type="button"
                onClick={() => setShowLiveReview(!showLiveReview)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  showLiveReview
                    ? 'bg-[#81b64c] text-[#1a1816]'
                    : 'bg-[#302e2b] text-zinc-400'
                }`}
              >
                {showLiveReview ? (
                  <>
                    <Eye className="h-3 w-3" /> ON
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3 w-3" /> OFF
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                <Cpu className="h-3.5 w-3.5 text-sky-400" />
                Engine Lines & Eval Bar
              </div>
              <button
                type="button"
                onClick={() => setShowEngineLines(!showEngineLines)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  showEngineLines
                    ? 'bg-sky-400 text-[#1a1816]'
                    : 'bg-[#302e2b] text-zinc-400'
                }`}
              >
                {showEngineLines ? (
                  <>
                    <Eye className="h-3 w-3" /> ON
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3 w-3" /> OFF
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-[#3d3a37]/60 text-[11px] text-zinc-400">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showBestArrow}
                  disabled={!showEngineLines}
                  onChange={(e) => setShowBestArrow(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#81b64c] disabled:opacity-40"
                />
                <span>Best move arrow (green)</span>
              </label>
              <label className="flex items-center gap-1.5">
                <span>Review depth:</span>
                <select
                  value={evalDepth}
                  onChange={(e) => setEvalDepth(Number(e.target.value))}
                  className="rounded border border-[#3d3a37] bg-[#262421] px-1.5 py-0.5 text-[11px] text-zinc-200"
                >
                  {[10, 12, 13, 15, 17].map((d) => (
                    <option key={d} value={d}>
                      d{d}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {botThinking && (
            <div className="flex items-center gap-2 rounded-lg border border-[#3d3a37] bg-[#211f1c] px-3 py-2 text-xs text-zinc-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#81b64c]" />
              <span>{activeBot.name} is thinking...</span>
            </div>
          )}

          {gameOver && (
            <div className="rounded-xl border border-[#81b64c]/40 bg-[#81b64c]/15 px-3.5 py-2.5 text-xs">
              <div className="font-bold text-[#9dd066]">
                {gameOver.winner === 'draw'
                  ? `Draw — ${gameOver.reason}`
                  : `${gameOver.winner === 'w' ? 'White' : 'Black'} wins — ${gameOver.reason}`}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-300">
                Click Next Middlegame to practice another position, or Reset to replay.
              </div>
            </div>
          )}

          {/* Live Move Review Panel */}
          {showLiveReview ? (
            <div className="rounded-xl border border-[#3d3a37] bg-[#211f1c] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-zinc-400">
                    Live Move Review
                  </span>
                  {displayedFeedbackNode && currentFeedback && (
                    <span className="rounded bg-[#302e2b] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-200">
                      {displayedFeedbackNode.color === 'w'
                        ? `${displayedFeedbackNode.moveNumber}.`
                        : `${displayedFeedbackNode.moveNumber}...`}
                      {currentFeedback.san}
                    </span>
                  )}
                </div>
                {evaluatingMove && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#9dd066]">
                    <Loader2 className="h-3 w-3 animate-spin" /> Evaluating move...
                  </span>
                )}
              </div>

              {!currentFeedback && !evaluatingMove ? (
                <p className="text-xs text-zinc-400">
                  Make your middlegame move on the board to see move accuracy, rank
                  among Stockfish&apos;s top choices, and instant coaching feedback.
                </p>
              ) : currentFeedback && feedbackMeta ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded px-2 py-0.5 text-xs font-bold"
                        style={{
                          backgroundColor: feedbackMeta.colorHex,
                          color: feedbackMeta.textColorHex,
                        }}
                      >
                        {feedbackMeta.glyph} {feedbackMeta.label}
                      </span>
                      {currentFeedback.rankInTop ? (
                        <span className="rounded bg-[#81b64c]/20 px-2 py-0.5 text-[11px] font-semibold text-[#9dd066]">
                          #{currentFeedback.rankInTop} Engine Choice
                        </span>
                      ) : (
                        <span className="rounded bg-[#302e2b] px-2 py-0.5 text-[11px] text-zinc-400">
                          Outside Top 3
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-xs font-bold text-zinc-100">
                      {currentFeedback.accuracy.toFixed(1)}% acc
                    </span>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-zinc-100">
                      {currentFeedback.coachTitle}
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-zinc-300">
                      {currentFeedback.coachExplanation}
                    </p>
                  </div>

                  <div className="flex items-center justify-between rounded-lg bg-[#1a1816] px-2.5 py-1.5 text-[11px] text-zinc-400">
                    <span>
                      Eval: {formatScoreDetailed(currentFeedback.evalBefore)} →{' '}
                      <strong className="text-zinc-200">
                        {formatScoreDetailed(currentFeedback.evalAfter)}
                      </strong>
                    </span>
                    <span>
                      Win%: {currentFeedback.winPctBefore.toFixed(0)}% →{' '}
                      {currentFeedback.winPctAfter.toFixed(0)}%
                    </span>
                  </div>

                  {currentFeedback.topMoves.length > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span>Top candidate moves in that position:</span>
                        {feedbackMeta.isMistakeOrWorse && (
                          <button
                            type="button"
                            onClick={takebackMove}
                            className="cursor-pointer font-semibold text-[#9dd066] hover:underline"
                          >
                            Retry move
                          </button>
                        )}
                      </div>
                      <div className="space-y-1">
                        {currentFeedback.topMoves.map((pv) => (
                          <button
                            key={pv.multipv}
                            type="button"
                            onClick={() =>
                              pv.pvUci[0] &&
                              handlePlayCandidateMove(pv.pvUci[0], true)
                            }
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-[#3d3a37]/80 bg-[#262421] px-2.5 py-1.5 text-left text-[11px] hover:border-[#81b64c]"
                          >
                            <div className="min-w-0 truncate">
                              <span className="mr-1.5 font-mono text-zinc-500">
                                #{pv.multipv}
                              </span>
                              <span className="font-semibold text-zinc-100">
                                {pv.pvSan.slice(0, 5).join(' ')}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono font-semibold text-[#9dd066]">
                              {formatScoreDetailed(pv.score)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-lg border border-dashed border-[#3d3a37] bg-[#211f1c]/50 px-3 py-2 text-xs text-zinc-500">
              <span>Live Move Review is paused</span>
              <button
                type="button"
                onClick={() => setShowLiveReview(true)}
                className="cursor-pointer text-[#9dd066] hover:underline"
              >
                Enable
              </button>
            </div>
          )}

          {/* Live Stockfish Multi-PV Lines */}
          {showEngineLines ? (
            <div className="rounded-xl border border-[#3d3a37] bg-[#211f1c] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-zinc-400">
                  Engine Lines (Live)
                </span>
                {engines.length === 0 ? (
                  <span className="text-[11px] text-amber-400">
                    Install Stockfish on Engines page
                  </span>
                ) : freshAnalysis ? (
                  <span className="font-mono text-[11px] text-zinc-400">
                    d{freshAnalysis.depth} • {formatNps(freshAnalysis.nps)}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
                    <Loader2 className="h-3 w-3 animate-spin" /> Calculating...
                  </span>
                )}
              </div>

              {freshAnalysis && freshAnalysis.lines.length > 0 && (
                <div className="space-y-1">
                  {freshAnalysis.lines.map((line) => (
                    <button
                      key={line.multipv}
                      type="button"
                      onClick={() =>
                        line.pvUci[0] &&
                        handlePlayCandidateMove(line.pvUci[0], false)
                      }
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-[#3d3a37]/70 bg-[#262421] px-2.5 py-1.5 text-left text-[11px] hover:border-sky-400"
                    >
                      <span className="min-w-0 truncate font-mono text-zinc-200">
                        {line.pvSan.slice(0, 6).join(' ')}
                      </span>
                      <span className="shrink-0 rounded bg-[#302e2b] px-1.5 py-0.5 font-mono font-bold text-sky-300">
                        {formatScoreDetailed(line.score)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-lg border border-dashed border-[#3d3a37] bg-[#211f1c]/50 px-3 py-2 text-xs text-zinc-500">
              <span>Engine lines & eval bar hidden (blind practice)</span>
              <button
                type="button"
                onClick={() => setShowEngineLines(true)}
                className="cursor-pointer text-sky-400 hover:underline"
              >
                Show
              </button>
            </div>
          )}

          {/* Moves Played + Original Game Reveal */}
          <div className="rounded-xl border border-[#3d3a37] bg-[#211f1c] p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-300">Played Moves</span>
              {sample?.gameNextSan && (
                <button
                  type="button"
                  onClick={toggleRevealGameMove}
                  className="cursor-pointer text-[11px] text-zinc-400 hover:text-white"
                >
                  {revealGameMove
                    ? `Master played: ${sample.gameNextSan}`
                    : 'Reveal game move'}
                </button>
              )}
            </div>

            {mainline.length === 0 ? (
              <p className="text-[11px] text-zinc-500">
                No moves played from this position yet.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1">
                {mainline.map((node) => {
                  const fb = feedbackByNodeId[node.id];
                  const meta = fb ? CLASSIFICATION_META[fb.classification] : null;
                  const active = node.id === tree.currentNodeId;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => goToNode(node.id)}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 font-mono text-[11px] transition ${
                        active
                          ? 'bg-[#81b64c] font-bold text-[#1a1816]'
                          : 'bg-[#302e2b] text-zinc-200 hover:bg-[#3d3a37]'
                      }`}
                    >
                      <span>
                        {node.color === 'w'
                          ? `${node.moveNumber}.`
                          : `${node.moveNumber}...`}
                        {node.san}
                      </span>
                      {meta && showLiveReview && (
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: meta.colorHex }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Navigation & Takeback Controls */}
            <div className="flex items-center justify-between pt-1 border-t border-[#3d3a37]/60">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={jumpStart}
                  disabled={tree.currentNodeId === tree.rootId}
                  className="cursor-pointer rounded bg-[#302e2b] p-1.5 text-zinc-300 hover:bg-[#3d3a37] disabled:opacity-40"
                >
                  <ChevronsLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={stepPrev}
                  disabled={tree.currentNodeId === tree.rootId}
                  className="cursor-pointer rounded bg-[#302e2b] p-1.5 text-zinc-300 hover:bg-[#3d3a37] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={stepNext}
                  disabled={!(currentNode && currentNode.childrenIds.length > 0)}
                  className="cursor-pointer rounded bg-[#302e2b] p-1.5 text-zinc-300 hover:bg-[#3d3a37] disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={jumpEnd}
                  disabled={!(currentNode && currentNode.childrenIds.length > 0)}
                  className="cursor-pointer rounded bg-[#302e2b] p-1.5 text-zinc-300 hover:bg-[#3d3a37] disabled:opacity-40"
                >
                  <ChevronsRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={takebackMove}
                disabled={tree.currentNodeId === tree.rootId}
                className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#302e2b] px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-[#3d3a37] disabled:opacity-40"
              >
                <Undo2 className="h-3 w-3" />
                Takeback
              </button>
            </div>
          </div>
        </div>

        {/* Footer Session Metrics */}
        <footer className="grid grid-cols-3 border-t border-[#3d3a37] bg-[#211f1c] px-3 py-2 text-center">
          <div>
            <div className="text-[10px] uppercase text-zinc-500">Reviewed</div>
            <div className="text-xs font-bold text-zinc-100">{sessionMoves}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-zinc-500">Top-3 Rate</div>
            <div className="text-xs font-bold text-[#9dd066]">
              {topRatePct !== null ? `${topRatePct}%` : '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-zinc-500">Avg Accuracy</div>
            <div className="text-xs font-bold text-sky-300">
              {avgAccPct !== null ? `${avgAccPct}%` : '—'}
            </div>
          </div>
        </footer>
      </aside>
    </div>
  );
};
