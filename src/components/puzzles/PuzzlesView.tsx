import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Eye,
  FileUp,
  Flame,
  Lightbulb,
  Loader2,
  Play,
  Puzzle,
  SkipForward,
  Trophy,
  Zap,
} from 'lucide-react';
import { ChessBoard } from '@/components/board/ChessBoard';
import { PlayerBar } from '@/components/board/PlayerBar';
import { BoardLoadingOverlay, SkeletonRows } from '@/components/ui/LoadingState';
import { formatClockMs } from '@/core/bots';
import { parseUciMove } from '@/core/evalUtils';
import { getMaterialState } from '@/core/moveTree';
import { isTauri } from '@/core/tauriBridge';
import type { BoardShape } from '@/core/types';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { usePuzzleStore } from '@/stores/usePuzzleStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

const THEME_FILTERS = [
  { id: 'all', label: 'All Motifs' },
  { id: 'mateIn1', label: 'Mate in 1' },
  { id: 'mateIn2', label: 'Mate in 2' },
  { id: 'backRankMate', label: 'Back Rank' },
  { id: 'fork', label: 'Fork' },
  { id: 'pin', label: 'Pin' },
  { id: 'sacrifice', label: 'Sacrifice' },
  { id: 'promotion', label: 'Promotion' },
];

export const PuzzlesView: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [boardSize, setBoardSize] = useState(560);

  const prefs = usePreferencesStore();
  const addAnalysisTab = useWorkspaceStore((s) => s.addTab);

  const mode = usePuzzleStore((s) => s.mode);
  const selectedTheme = usePuzzleStore((s) => s.selectedTheme);
  const stats = usePuzzleStore((s) => s.stats);
  const activePuzzle = usePuzzleStore((s) => s.activePuzzle);
  const puzzleMoves = usePuzzleStore((s) => s.puzzleMoves);
  const stepIdx = usePuzzleStore((s) => s.stepIdx);
  const fen = usePuzzleStore((s) => s.fen);
  const pieces = usePuzzleStore((s) => s.pieces);
  const orientation = usePuzzleStore((s) => s.orientation);
  const lastMove = usePuzzleStore((s) => s.lastMove);
  const animateTransition = usePuzzleStore((s) => s.animateTransition);
  const status = usePuzzleStore((s) => s.status);
  const feedback = usePuzzleStore((s) => s.feedback);
  const lastRatingDelta = usePuzzleStore((s) => s.lastRatingDelta);
  const showHint = usePuzzleStore((s) => s.showHint);
  const rushVariant = usePuzzleStore((s) => s.rushVariant);
  const rushActive = usePuzzleStore((s) => s.rushActive);
  const rushFinished = usePuzzleStore((s) => s.rushFinished);
  const rushTimeMs = usePuzzleStore((s) => s.rushTimeMs);
  const rushStrikes = usePuzzleStore((s) => s.rushStrikes);
  const rushScore = usePuzzleStore((s) => s.rushScore);
  const rushHistory = usePuzzleStore((s) => s.rushHistory);
  const importing = usePuzzleStore((s) => s.importing);
  const importProgress = usePuzzleStore((s) => s.importProgress);
  const error = usePuzzleStore((s) => s.error);

  const loadStatsAndInitialPuzzle = usePuzzleStore(
    (s) => s.loadStatsAndInitialPuzzle
  );
  const setMode = usePuzzleStore((s) => s.setMode);
  const setSelectedTheme = usePuzzleStore((s) => s.setSelectedTheme);
  const loadNextPuzzle = usePuzzleStore((s) => s.loadNextPuzzle);
  const attemptPuzzleMove = usePuzzleStore((s) => s.attemptPuzzleMove);
  const revealHint = usePuzzleStore((s) => s.revealHint);
  const showSolution = usePuzzleStore((s) => s.showSolution);
  const setRushVariant = usePuzzleStore((s) => s.setRushVariant);
  const startPuzzleRush = usePuzzleStore((s) => s.startPuzzleRush);
  const tickRushClock = usePuzzleStore((s) => s.tickRushClock);
  const stopPuzzleRush = usePuzzleStore((s) => s.stopPuzzleRush);
  const importCsv = usePuzzleStore((s) => s.importCsv);
  const clearError = usePuzzleStore((s) => s.clearError);

  useEffect(() => {
    void loadStatsAndInitialPuzzle();
  }, [loadStatsAndInitialPuzzle]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const raw = Math.floor(Math.min(rect.height - 122, rect.width - 20, 780));
      setBoardSize(Math.max(320, Math.floor(raw / 8) * 8));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!rushActive || rushTimeMs === null) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      tickRushClock(dt);
    }, 100);
    return () => window.clearInterval(id);
  }, [rushActive, rushTimeMs, tickRushClock]);

  const material = useMemo(() => getMaterialState(fen), [fen]);
  const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';

  const engineShapes = useMemo<BoardShape[]>(() => {
    if (!showHint || stepIdx >= puzzleMoves.length) return [];
    const parsed = parseUciMove(puzzleMoves[stepIdx]);
    if (!parsed) return [];
    return [{ kind: 'highlight', from: parsed.from, color: 'green' }];
  }, [puzzleMoves, showHint, stepIdx]);

  const renderPlayerBar = (color: 'w' | 'b') => {
    const isWhite = color === 'w';
    return (
      <PlayerBar
        name={
          color === orientation
            ? 'Your Turn'
            : activePuzzle
              ? `Puzzle #${activePuzzle.id}`
              : 'Opponent'
        }
        elo={
          color !== orientation && activePuzzle
            ? String(activePuzzle.rating)
            : undefined
        }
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

  return (
    <main className="flex min-h-0 flex-1 items-center justify-center gap-4 px-4 py-3 overflow-hidden">
      {/* Left Board Stage */}
      <div
        ref={stageRef}
        className="flex h-full min-w-0 flex-1 items-center justify-center overflow-hidden"
      >
        <div className="flex flex-col items-center justify-center gap-1.5">
          {renderPlayerBar(orientation === 'w' ? 'b' : 'w')}

          <div className="relative">
            <ChessBoard
              fen={fen}
              pieces={pieces}
              orientation={orientation}
              lastMove={lastMove}
              animateTransition={animateTransition}
              lastCaptured={null}
              persistedShapes={[]}
              transientShapes={[]}
              engineShapes={engineShapes}
              interactive={status === 'playing'}
              playerColor={status === 'playing' ? orientation : null}
              boardTheme={prefs.boardTheme}
              pieceSet={prefs.pieceSet}
              animationSpeed={prefs.animationSpeed}
              showCoordinates={prefs.showCoordinates}
              showLegalMoves={prefs.showLegalMoves}
              highlightLastMove={prefs.highlightLastMove}
              sizePx={boardSize}
              onMove={(from, to, promo) => attemptPuzzleMove(from, to, promo)}
              onToggleTransientShape={() => {}}
              onClearTransientShapes={() => {}}
            />
            {status === 'loading' && (
              <BoardLoadingOverlay label="Loading puzzle..." />
            )}
          </div>

          {renderPlayerBar(orientation)}
        </div>
      </div>

      {/* Right Puzzles Panel */}
      <aside className="flex h-full w-[436px] shrink-0 flex-col overflow-hidden rounded-[6px] border border-[#3d3a37] bg-[#262421] shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
        {/* Header */}
        <div className="border-b border-[#3d3a37] bg-[#211f1c] px-4 py-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Puzzle className="h-4.5 w-4.5 text-[#81b64c]" />
              <span className="text-[15px] font-extrabold text-white">
                Tactical Puzzles
              </span>
            </div>
            {stats && (
              <span className="text-[12px] font-semibold text-[#8b8987] tabular-nums">
                {stats.totalPuzzles.toLocaleString()} local puzzles
              </span>
            )}
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 border-b border-[#3d3a37] bg-[#211f1c] text-[13px] font-bold">
          {[
            { id: 'rated' as const, label: 'Rated' },
            { id: 'theme' as const, label: 'Themes' },
            { id: 'rush' as const, label: 'Puzzle Rush' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`py-3 transition-colors ${
                mode === m.id
                  ? 'border-b-2 border-[#81b64c] bg-[#262421] text-white'
                  : 'text-[#8b8987] hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mx-3 mt-2 flex items-center justify-between rounded bg-[#fa412d]/15 px-2.5 py-1.5 text-[11px] text-[#ff8678]">
            <span className="truncate">{error}</span>
            <button type="button" onClick={clearError} className="font-bold underline">
              Dismiss
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          {/* Glicko-2 Rating Banner */}
          {stats && mode !== 'rush' && (
            <div className="flex items-center justify-between rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#8b8987]">
                  Puzzle Rating
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black text-white tabular-nums">
                    {Math.round(stats.profile.rating)}
                  </span>
                  {lastRatingDelta !== null && (
                    <span
                      className={`text-xs font-extrabold tabular-nums ${
                        lastRatingDelta >= 0 ? 'text-[#95bb4a]' : 'text-[#fa6455]'
                      }`}
                    >
                      {lastRatingDelta >= 0
                        ? `+${lastRatingDelta}`
                        : lastRatingDelta}
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right">
                <div className="flex items-center justify-end gap-1 text-xs font-bold text-[#f7c045] tabular-nums">
                  <Flame className="h-3.5 w-3.5" />
                  Streak {stats.profile.streakCurrent}
                </div>
                <div className="text-[11px] text-[#8b8987] tabular-nums">
                  Solved: {stats.profile.solvedTotal}
                </div>
              </div>
            </div>
          )}

          {/* Theme Filter Chips */}
          {mode === 'theme' && (
            <div className="flex flex-wrap gap-1.5">
              {THEME_FILTERS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTheme(t.id)}
                  className={`rounded-full border px-3 py-1.5 text-[12.5px] font-bold transition-colors ${
                    selectedTheme === t.id
                      ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                      : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          {/* Puzzle Rush Controls */}
          {mode === 'rush' && (
            <div className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3.5 space-y-3">
              {!rushActive ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-sm font-extrabold text-white">
                      <Zap className="h-4 w-4 text-[#f7c045]" />
                      Puzzle Rush
                    </span>
                    {rushFinished && (
                      <span className="rounded bg-[#81b64c]/20 px-2 py-0.5 text-xs font-extrabold text-[#95bb4a] tabular-nums">
                        Score: {rushScore}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-xs font-bold">
                    {[
                      { id: '3m' as const, label: '3 Min', best: stats?.profile.rush3mBest ?? 0 },
                      { id: '5m' as const, label: '5 Min', best: stats?.profile.rush5mBest ?? 0 },
                      { id: 'survival' as const, label: 'Survival', best: stats?.profile.rushSurvivalBest ?? 0 },
                    ].map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setRushVariant(v.id)}
                        className={`rounded border p-2 text-center transition-colors ${
                          rushVariant === v.id
                            ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                            : 'border-[#3d3a37] bg-[#262421] text-[#bababa]'
                        }`}
                      >
                        <div>{v.label}</div>
                        <div className="mt-0.5 text-[10px] text-[#8b8987] tabular-nums">
                          Best: {v.best}
                        </div>
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={!isTauri()}
                    onClick={() => void startPuzzleRush()}
                    className="flex w-full items-center justify-center gap-2 rounded bg-[#81b64c] py-2.5 text-xs font-extrabold text-white hover:bg-[#95bb4a] disabled:opacity-50"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Start Puzzle Rush
                  </button>
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Trophy className="h-5 w-5 text-[#f7c045]" />
                      <span className="text-2xl font-black text-white tabular-nums">
                        {rushScore}
                      </span>
                    </div>
                    {rushTimeMs !== null && (
                      <span
                        className={`rounded px-2.5 py-1 text-base font-black tabular-nums ${
                          rushTimeMs < 20_000
                            ? 'bg-[#ca3431] text-white'
                            : 'bg-[#2f2d2a] text-white'
                        }`}
                      >
                        {formatClockMs(rushTimeMs)}
                      </span>
                    )}
                    <div className="flex gap-1 text-sm font-black">
                      {[0, 1, 2].map((i) => (
                        <span
                          key={i}
                          className={`flex h-6 w-6 items-center justify-center rounded border ${
                            i < rushStrikes
                              ? 'border-[#ca3431] bg-[#ca3431]/25 text-[#ff7364]'
                              : 'border-[#3d3a37] bg-[#262421] text-[#5e5b57]'
                          }`}
                        >
                          ×
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={stopPuzzleRush}
                    className="w-full rounded bg-[#2f2d2a] py-1.5 text-xs font-semibold text-[#ff8678] hover:bg-[#3d3a37]"
                  >
                    End Run
                  </button>
                </div>
              )}

              {rushHistory.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {rushHistory.map((h, i) => (
                    <span
                      key={`${h.id}-${i}`}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                        h.solved
                          ? 'bg-[#81b64c]/25 text-[#95bb4a]'
                          : 'bg-[#ca3431]/25 text-[#ff7364]'
                      }`}
                    >
                      {h.solved ? '✓' : '×'} {h.rating}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Active Puzzle Feedback Card */}
          {(mode !== 'rush' || rushActive) && (
            <div className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3.5 space-y-3">
              {!activePuzzle && status === 'loading' ? (
                <SkeletonRows count={2} heightClass="h-10" />
              ) : (
                <>
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="font-bold text-[#9b9892]">
                      {activePuzzle
                        ? `Target Rating: ${activePuzzle.rating}`
                        : 'Loading...'}
                    </span>
                    {activePuzzle?.themes && (
                      <span className="truncate max-w-[190px] text-[11.5px] text-[#81b64c]">
                        {activePuzzle.themes.split(' ').slice(0, 2).join(' · ')}
                      </span>
                    )}
                  </div>

                  <div
                    className={`flex items-center gap-2 rounded p-3 text-[13.5px] font-bold ${
                      status === 'solved'
                        ? 'bg-[#81b64c]/20 text-[#95bb4a]'
                        : status === 'failed'
                          ? 'bg-[#ca3431]/20 text-[#ff8678]'
                          : 'bg-[#2b2926] text-white'
                    }`}
                  >
                    {status === 'solved' && <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />}
                    <span>{feedback}</span>
                  </div>

                  {mode !== 'rush' && (
                    <div className="grid grid-cols-2 gap-2 text-[13px] font-bold">
                      {status === 'playing' ? (
                        <>
                          <button
                            type="button"
                            onClick={revealHint}
                            className="flex items-center justify-center gap-1.5 rounded bg-[#2f2d2a] py-2.5 text-[#e2dfd9] hover:bg-[#3d3a37]"
                          >
                            <Lightbulb className="h-4 w-4 text-[#f7c045]" />
                            Hint
                          </button>
                          <button
                            type="button"
                            onClick={showSolution}
                            className="flex items-center justify-center gap-1.5 rounded bg-[#2f2d2a] py-2.5 text-[#e2dfd9] hover:bg-[#3d3a37]"
                          >
                            <Eye className="h-4 w-4 text-[#81b64c]" />
                            Solution
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => void loadNextPuzzle()}
                            className="flex items-center justify-center gap-1.5 rounded bg-[#81b64c] py-2.5 text-white hover:bg-[#95bb4a]"
                          >
                            <SkipForward className="h-4 w-4" />
                            Next Puzzle
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              addAnalysisTab({
                                type: 'fen',
                                data: fen,
                                title: `Puzzle #${activePuzzle?.id ?? ''}`,
                              })
                            }
                            className="flex items-center justify-center gap-1.5 rounded bg-[#2f2d2a] py-2.5 text-[#e2dfd9] hover:bg-[#3d3a37]"
                          >
                            <Compass className="h-4 w-4 text-[#81b64c]" />
                            Analyze
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Import Lichess CSV */}
          <div className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
              Expand Offline Puzzle Library
            </div>
            {importing ? (
              <div className="flex items-center gap-2 text-xs font-semibold text-[#95bb4a]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>
                  Importing puzzles...{' '}
                  {importProgress ? `${importProgress.imported.toLocaleString()}` : ''}
                </span>
              </div>
            ) : (
              <button
                type="button"
                disabled={!isTauri()}
                onClick={() => void importCsv()}
                className="flex w-full items-center justify-center gap-1.5 rounded bg-[#2f2d2a] py-2.5 text-[13px] font-semibold text-[#e2dfd9] hover:bg-[#3d3a37] disabled:opacity-50"
              >
                <FileUp className="h-4 w-4 text-[#81b64c]" />
                Import Lichess Puzzle CSV...
              </button>
            )}
          </div>
        </div>
      </aside>
    </main>
  );
};
