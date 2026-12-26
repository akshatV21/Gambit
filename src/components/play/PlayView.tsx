import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bot,
  Compass,
  Flag,
  Handshake,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  SearchCheck,
  Sparkles,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import { ChessBoard } from '@/components/board/ChessBoard';
import { EvalBar } from '@/components/board/EvalBar';
import { PlayerBar } from '@/components/board/PlayerBar';
import { BOT_DELAY_PRESETS, BOT_ROSTER, TIME_CONTROLS } from '@/core/bots';
import { getMaterialState } from '@/core/moveTree';
import type { AssistMode, BoardShape, MoveNode } from '@/core/types';
import { useEngineStore } from '@/stores/useEngineStore';
import { usePlayStore } from '@/stores/usePlayStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useReviewStore } from '@/stores/useReviewStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

export const PlayView: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [boardSize, setBoardSize] = useState(560);

  const prefs = usePreferencesStore();
  const hasEngine = useEngineStore((s) => s.engines.length > 0);
  const setActiveSection = useWorkspaceStore((s) => s.setActiveSection);
  const addAnalysisTab = useWorkspaceStore((s) => s.addTab);
  const loadPgnForReview = useReviewStore((s) => s.loadPgnForReview);
  const startReview = useReviewStore((s) => s.startReview);

  const selectedBotId = usePlayStore((s) => s.selectedBotId);
  const chosenSide = usePlayStore((s) => s.chosenSide);
  const timeControlId = usePlayStore((s) => s.timeControlId);
  const assistMode = usePlayStore((s) => s.assistMode);
  const customStartFen = usePlayStore((s) => s.customStartFen);

  const phase = usePlayStore((s) => s.phase);
  const playerColor = usePlayStore((s) => s.playerColor);
  const orientation = usePlayStore((s) => s.orientation);
  const tree = usePlayStore((s) => s.tree);
  const animateTransition = usePlayStore((s) => s.animateTransition);
  const lastCaptured = usePlayStore((s) => s.lastCaptured);
  const transientShapes = usePlayStore((s) => s.transientShapes);
  const queuedPremove = usePlayStore((s) => s.queuedPremove);
  const hintArrow = usePlayStore((s) => s.hintArrow);
  const botThinking = usePlayStore((s) => s.botThinking);
  const botMessage = usePlayStore((s) => s.botMessage);
  const whiteTimeMs = usePlayStore((s) => s.whiteTimeMs);
  const blackTimeMs = usePlayStore((s) => s.blackTimeMs);
  const gameOver = usePlayStore((s) => s.gameOver);
  const liveEvalCp = usePlayStore((s) => s.liveEvalCp);
  const error = usePlayStore((s) => s.error);

  const setSelectedBotId = usePlayStore((s) => s.setSelectedBotId);
  const setChosenSide = usePlayStore((s) => s.setChosenSide);
  const setTimeControlId = usePlayStore((s) => s.setTimeControlId);
  const setAssistMode = usePlayStore((s) => s.setAssistMode);
  const clearCustomStartFen = usePlayStore((s) => s.clearCustomStartFen);
  const startNewGame = usePlayStore((s) => s.startNewGame);
  const rematch = usePlayStore((s) => s.rematch);
  const returnToSetup = usePlayStore((s) => s.returnToSetup);
  const flipBoard = usePlayStore((s) => s.flipBoard);
  const playPlayerMove = usePlayStore((s) => s.playPlayerMove);
  const setQueuedPremove = usePlayStore((s) => s.setQueuedPremove);
  const requestHint = usePlayStore((s) => s.requestHint);
  const takeback = usePlayStore((s) => s.takeback);
  const resign = usePlayStore((s) => s.resign);
  const offerDraw = usePlayStore((s) => s.offerDraw);
  const tickClock = usePlayStore((s) => s.tickClock);
  const previewNode = usePlayStore((s) => s.previewNode);
  const toggleTransientShape = usePlayStore((s) => s.toggleTransientShape);
  const clearTransientShapes = usePlayStore((s) => s.clearTransientShapes);
  const getCompletedPgn = usePlayStore((s) => s.getCompletedPgn);
  const clearError = usePlayStore((s) => s.clearError);

  const activeBot =
    BOT_ROSTER.find((b) => b.id === selectedBotId) ?? BOT_ROSTER[0];

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const showBar =
        prefs.showEvalBar &&
        (assistMode === 'assisted' || phase === 'finished');
      const availH = rect.height - 122;
      const availW = rect.width - (showBar ? 68 : 16);
      const raw = Math.floor(Math.min(availH, availW, 780));
      setBoardSize(Math.max(320, Math.floor(raw / 8) * 8));
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [assistMode, phase, prefs.showEvalBar]);

  // 100ms precision clock ticker
  useEffect(() => {
    if (phase !== 'playing') return;
    if (whiteTimeMs === null || blackTimeMs === null) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      tickClock(dt);
    }, 100);
    return () => window.clearInterval(id);
  }, [blackTimeMs, phase, tickClock, whiteTimeMs]);

  const currentNode = tree.nodes[tree.currentNodeId];
  const material = useMemo(
    () => getMaterialState(currentNode.fen),
    [currentNode.fen]
  );

  // Move list pairs for live view
  const moveRows = useMemo(() => {
    const pairs: {
      moveNumber: number;
      white?: MoveNode;
      black?: MoveNode;
    }[] = [];
    let cur = tree.nodes[tree.rootId];
    while (cur && cur.childrenIds.length > 0) {
      const next = tree.nodes[cur.childrenIds[0]];
      if (!next) break;
      if (next.color === 'w') {
        pairs.push({ moveNumber: next.moveNumber, white: next });
      } else {
        const last = pairs[pairs.length - 1];
        if (last && !last.black && last.moveNumber === next.moveNumber) {
          last.black = next;
        } else {
          pairs.push({ moveNumber: next.moveNumber, black: next });
        }
      }
      cur = next;
    }
    return pairs;
  }, [tree]);

  const turn = currentNode.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const topColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor = orientation;
  const botColor = playerColor === 'w' ? 'b' : 'w';
  const showClocks =
    phase !== 'setup' && whiteTimeMs !== null && blackTimeMs !== null;
  const showEvalBar =
    prefs.showEvalBar &&
    (assistMode === 'assisted' || phase === 'finished');

  const engineShapes = useMemo<BoardShape[]>(() => {
    if (!hintArrow) return [];
    return [
      {
        kind: 'arrow',
        from: hintArrow.from,
        to: hintArrow.to,
        color: 'green',
      },
    ];
  }, [hintArrow]);

  const renderPlayerBar = (color: 'w' | 'b') => {
    const isBot = phase !== 'setup' && color === botColor;
    const isWhite = color === 'w';
    return (
      <PlayerBar
        name={isBot ? activeBot.name : 'You'}
        elo={isBot ? String(activeBot.elo) : undefined}
        color={color}
        isTurn={phase === 'playing' && turn === color}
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
        clockMs={isWhite ? whiteTimeMs : blackTimeMs}
        showClock={showClocks}
        botAvatar={
          isBot
            ? { emoji: activeBot.emoji, accent: activeBot.accentColor }
            : null
        }
      />
    );
  };

  const lastMove =
    currentNode.from && currentNode.to
      ? { from: currentNode.from, to: currentNode.to }
      : null;

  const handleReviewGame = () => {
    const pgn = getCompletedPgn();
    loadPgnForReview(pgn, null);
    setActiveSection('review');
    void startReview();
  };

  const handleAnalyzeGame = () => {
    const pgn = getCompletedPgn();
    addAnalysisTab({
      type: 'pgn',
      data: pgn,
      title: `You vs ${activeBot.name}`,
    });
  };

  return (
    <main className="flex min-h-0 flex-1 items-center justify-center gap-4 px-4 py-3 overflow-hidden">
      {/* Left Board Stage */}
      <div
        ref={stageRef}
        className="flex h-full min-w-0 flex-1 items-center justify-center gap-3 overflow-hidden"
      >
        {showEvalBar && (
          <EvalBar
            evalPawns={material.whiteAdvantage}
            engineScore={
              liveEvalCp !== null ? { kind: 'cp', value: liveEvalCp } : null
            }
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
            lastCaptured={lastCaptured}
            persistedShapes={currentNode.shapes}
            transientShapes={transientShapes}
            engineShapes={engineShapes}
            interactive={phase === 'playing'}
            playerColor={phase === 'playing' ? playerColor : null}
            queuedPremove={queuedPremove}
            onSetPremove={setQueuedPremove}
            boardTheme={prefs.boardTheme}
            pieceSet={prefs.pieceSet}
            animationSpeed={prefs.animationSpeed}
            showCoordinates={prefs.showCoordinates}
            showLegalMoves={prefs.showLegalMoves}
            highlightLastMove={prefs.highlightLastMove}
            sizePx={boardSize}
            onMove={(from, to, promo, anim) =>
              playPlayerMove(from, to, promo, anim)
            }
            onToggleTransientShape={toggleTransientShape}
            onClearTransientShapes={clearTransientShapes}
          />

          {renderPlayerBar(bottomColor)}
        </div>
      </div>

      {/* Right Play Panel */}
      <aside className="flex h-full w-[440px] shrink-0 flex-col overflow-hidden rounded-[6px] border border-[#3d3a37] bg-[#262421] shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
        {/* Header */}
        <div className="border-b border-[#3d3a37] bg-[#211f1c] px-4 py-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot className="h-4.5 w-4.5 text-[#81b64c]" />
              <span className="text-[15px] font-extrabold text-white">
                Play vs Bots
              </span>
            </div>
            <span className="rounded bg-[#2f2d2a] px-2.5 py-0.5 text-[11.5px] font-bold text-[#bababa]">
              {hasEngine ? 'Stockfish Powered' : 'Heuristic Preview'}
            </span>
          </div>
        </div>

        {error && (
          <div className="mx-3 mt-2 flex items-center justify-between rounded bg-[#fa412d]/15 px-3 py-2 text-[12.5px] text-[#ff8678]">
            <span className="truncate">{error}</span>
            <button type="button" onClick={clearError} className="font-bold underline">
              Dismiss
            </button>
          </div>
        )}

        {phase === 'setup' ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {customStartFen && (
                <div className="flex items-center justify-between gap-2 rounded border border-[#81b64c]/60 bg-[#81b64c]/15 px-3 py-1.5 text-[12.5px] text-[#c7e6a3]">
                  <span className="font-semibold">
                    Starting from Custom Position
                  </span>
                  <button
                    type="button"
                    onClick={clearCustomStartFen}
                    title="Reset to standard starting position"
                    className="rounded p-0.5 hover:bg-black/20"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Selected Bot Card */}
              <div className="flex items-center gap-3 rounded-lg border border-[#3d3a37] bg-[#211f1c] p-2.5">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-2xl shadow"
                  style={{ backgroundColor: activeBot.accentColor }}
                >
                  {activeBot.emoji}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-extrabold text-white">
                      {activeBot.name}
                    </span>
                    <span className="rounded bg-[#35322e] px-2 py-0.5 text-[11.5px] font-bold text-[#95bb4a] tabular-nums">
                      {activeBot.elo}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[12.5px] text-[#9b9892]">
                    {activeBot.tagline}
                  </p>
                </div>
              </div>

              {/* Bot Selector Grid */}
              <div>
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
                  Choose Opponent
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {BOT_ROSTER.map((b) => {
                    const sel = b.id === selectedBotId;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedBotId(b.id)}
                        className={`flex items-center gap-2 rounded-[5px] border px-2.5 py-1.5 text-left transition-colors ${
                          sel
                            ? 'border-[#81b64c] bg-[#302e2b] text-white'
                            : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:border-[#55514b] hover:text-white'
                        }`}
                      >
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-sm"
                          style={{ backgroundColor: b.accentColor }}
                        >
                          {b.emoji}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-bold leading-tight">
                            {b.name}
                          </div>
                          <div className="text-[11.5px] text-[#8b8987] tabular-nums leading-tight">
                            Elo {b.elo}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Side Selection & Assist Mode */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
                    Play As
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-[12px] font-bold">
                    {[
                      { id: 'w' as const, label: '♔ W', title: 'White' },
                      { id: 'random' as const, label: '🎲', title: 'Random' },
                      { id: 'b' as const, label: '♚ B', title: 'Black' },
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        title={s.title}
                        onClick={() => setChosenSide(s.id)}
                        className={`rounded border py-1.5 transition-colors ${
                          chosenSide === s.id
                            ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                            : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
                    Mode
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-[11.5px] font-bold">
                    {(
                      [
                        { id: 'challenge', label: 'Hard' },
                        { id: 'friendly', label: 'Friendly' },
                        { id: 'assisted', label: 'Assist' },
                      ] as { id: AssistMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setAssistMode(m.id)}
                        className={`rounded border py-1.5 transition-colors ${
                          assistMode === m.id
                            ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                            : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Time Control */}
              <div>
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
                  Time Control
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[12.5px] font-semibold">
                  {TIME_CONTROLS.map((tc) => (
                    <button
                      key={tc.id}
                      type="button"
                      onClick={() => setTimeControlId(tc.id)}
                      className={`rounded border py-1.5 tabular-nums transition-colors ${
                        timeControlId === tc.id
                          ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                          : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                      }`}
                    >
                      {tc.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bot Reply Delay */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
                  <span>Bot Move Delay</span>
                  <span className="text-[#95bb4a] tabular-nums">
                    {(prefs.botMoveDelayMs / 1000).toFixed(1)}s
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1 text-[12px] font-semibold">
                  {BOT_DELAY_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        prefs.setPreference('botMoveDelayMs', preset.ms)
                      }
                      className={`rounded border py-1.5 transition-colors ${
                        Math.abs(prefs.botMoveDelayMs - preset.ms) <= 100
                          ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                          : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Play CTA */}
            <div className="border-t border-[#3d3a37] bg-[#211f1c] p-3">
              <button
                type="button"
                onClick={startNewGame}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#81b64c] py-3 text-[15px] font-extrabold text-white shadow-md transition-colors hover:bg-[#95bb4a]"
              >
                <Play className="h-4.5 w-4.5 fill-current" />
                Play vs {activeBot.name}
              </button>
            </div>
          </div>
        ) : (
          /* Active Game / Post-Game Panel */
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* Bot Speech Bubble */}
            <div className="border-b border-[#3d3a37] bg-[#211f1c] p-3.5">
              <div className="flex items-start gap-3">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-xl shadow"
                  style={{ backgroundColor: activeBot.accentColor }}
                >
                  {activeBot.emoji}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-extrabold text-white">
                      {activeBot.name} ({activeBot.elo})
                    </span>
                    {botThinking && (
                      <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#95bb4a]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Thinking...
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[13px] text-[#cfccc5]">{botMessage}</p>
                </div>
              </div>
            </div>

            {/* Game Over Summary Card */}
            {phase === 'finished' && gameOver && (
              <div className="border-b border-[#3d3a37] bg-[#1e1c1a] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Trophy
                      className={`h-5 w-5 ${
                        gameOver.winner === playerColor
                          ? 'text-[#f7c045]'
                          : gameOver.winner === 'draw'
                            ? 'text-[#bababa]'
                            : 'text-[#8b8987]'
                      }`}
                    />
                    <div>
                      <div className="text-[15px] font-extrabold text-white">
                        {gameOver.winner === playerColor
                          ? 'You Won!'
                          : gameOver.winner === 'draw'
                            ? 'Draw'
                            : `${activeBot.name} Won`}
                      </div>
                      <div className="text-[12px] text-[#9b9892]">
                        by {gameOver.reason} ({gameOver.resultString})
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[13px] font-bold">
                  <button
                    type="button"
                    onClick={handleReviewGame}
                    className="col-span-3 flex items-center justify-center gap-1.5 rounded bg-[#81b64c] py-2.5 text-white shadow hover:bg-[#95bb4a]"
                  >
                    <SearchCheck className="h-4 w-4" />
                    Game Review
                  </button>
                  <button
                    type="button"
                    onClick={handleAnalyzeGame}
                    className="flex items-center justify-center gap-1.5 rounded bg-[#2f2d2a] py-2 text-[#e2dfd9] hover:bg-[#3d3a37]"
                  >
                    <Compass className="h-4 w-4 text-[#81b64c]" />
                    Analyze
                  </button>
                  <button
                    type="button"
                    onClick={rematch}
                    className="flex items-center justify-center gap-1.5 rounded bg-[#2f2d2a] py-2 text-[#e2dfd9] hover:bg-[#3d3a37]"
                  >
                    <RotateCcw className="h-4 w-4 text-[#81b64c]" />
                    Rematch
                  </button>
                  <button
                    type="button"
                    onClick={returnToSetup}
                    className="flex items-center justify-center gap-1.5 rounded bg-[#2f2d2a] py-2 text-[#e2dfd9] hover:bg-[#3d3a37]"
                  >
                    <Sparkles className="h-4 w-4 text-[#81b64c]" />
                    New Bot
                  </button>
                </div>
              </div>
            )}

            {/* Move List */}
            <div className="flex-1 overflow-y-auto p-2.5">
              {moveRows.length === 0 ? (
                <div className="py-10 text-center text-[13px] text-[#8b8987]">
                  Make your opening move on the board!
                </div>
              ) : (
                <div className="space-y-0.5 text-[14px]">
                  {moveRows.map((row, idx) => (
                    <div
                      key={row.moveNumber}
                      className={`grid grid-cols-[40px_1fr_1fr] items-center rounded px-1 py-0.5 ${
                        idx % 2 === 1 ? 'bg-[#2b2926]/55' : ''
                      }`}
                    >
                      <span className="pr-2 text-right text-[13px] font-medium text-[#7e7b76] tabular-nums">
                        {row.moveNumber}.
                      </span>
                      {[row.white, row.black].map((m, i) =>
                        m ? (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => previewNode(m.id)}
                            className={`rounded px-2.5 py-1.5 text-left font-semibold transition-colors ${
                              tree.currentNodeId === m.id
                                ? 'bg-[#48443f] text-white shadow-[inset_0_-2px_0_#81b64c]'
                                : 'text-[#d8d5cf] hover:bg-[#35322e]'
                            }`}
                          >
                            {m.san}
                          </button>
                        ) : (
                          <div key={i} />
                        )
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Bottom Controls */}
            <div className="border-t border-[#3d3a37] bg-[#211f1c] px-3 py-2.5">
              <div className="grid grid-cols-5 gap-1.5 text-[12.5px] font-semibold">
                <button
                  type="button"
                  disabled={phase !== 'playing' || assistMode === 'challenge'}
                  onClick={() => void requestHint()}
                  title="Get Engine Hint"
                  className="flex h-11 items-center justify-center gap-1.5 rounded-[5px] bg-[#2f2d2a] text-[#e2dfd9] hover:bg-[#3d3a37] disabled:opacity-40"
                >
                  <Lightbulb className="h-4 w-4 text-[#f7c045]" />
                  Hint
                </button>
                <button
                  type="button"
                  disabled={phase !== 'playing' || assistMode === 'challenge'}
                  onClick={takeback}
                  title="Takeback Move"
                  className="flex h-11 items-center justify-center gap-1.5 rounded-[5px] bg-[#2f2d2a] text-[#e2dfd9] hover:bg-[#3d3a37] disabled:opacity-40"
                >
                  <Undo2 className="h-4 w-4" />
                  Undo
                </button>
                <button
                  type="button"
                  onClick={flipBoard}
                  title="Flip Board"
                  className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#e2dfd9] hover:bg-[#3d3a37]"
                >
                  <ArrowLeftRight className="h-4.5 w-4.5" />
                </button>
                <button
                  type="button"
                  disabled={phase !== 'playing'}
                  onClick={offerDraw}
                  title="Offer Draw"
                  className="flex h-11 items-center justify-center gap-1.5 rounded-[5px] bg-[#2f2d2a] text-[#e2dfd9] hover:bg-[#3d3a37] disabled:opacity-40"
                >
                  <Handshake className="h-4 w-4" />
                  Draw
                </button>
                <button
                  type="button"
                  onClick={phase === 'playing' ? resign : returnToSetup}
                  title={phase === 'playing' ? 'Resign Game' : 'New Game Setup'}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-[5px] bg-[#2f2d2a] text-[#ff8678] hover:bg-[#3d3a37]"
                >
                  <Flag className="h-4 w-4" />
                  {phase === 'playing' ? 'Resign' : 'Setup'}
                </button>
              </div>
            </div>
          </div>
        )}
      </aside>
    </main>
  );
};
