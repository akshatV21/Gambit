import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RightPanel } from '@/components/analysis/RightPanel';
import { BoardEditorModal } from '@/components/board/BoardEditorModal';
import { ChessBoard } from '@/components/board/ChessBoard';
import { EvalBar } from '@/components/board/EvalBar';
import { PlayerBar } from '@/components/board/PlayerBar';
import { Sidebar } from '@/components/layout/Sidebar';
import { TitleBar } from '@/components/layout/TitleBar';
import { EnginesPage } from '@/components/pages/EnginesPage';
import { SettingsPage } from '@/components/pages/SettingsPage';
import { DatabasesPage } from '@/components/databases/DatabasesPage';
import { PlayView } from '@/components/play/PlayView';
import { PuzzlesView } from '@/components/puzzles/PuzzlesView';
import { MiddlegameView } from '@/components/middlegame/MiddlegameView';
import { RepertoireView } from '@/components/repertoire/RepertoireView';
import { GameReviewView } from '@/components/review/GameReviewView';
import { UsersPage } from '@/components/users/UsersPage';
import { PageTransitionBar } from '@/components/ui/LoadingState';
import { parseUciMove } from '@/core/evalUtils';
import { getMaterialState } from '@/core/moveTree';
import { isTauri } from '@/core/tauriBridge';
import type { BoardShape } from '@/core/types';
import { useDatabaseStore } from '@/stores/useDatabaseStore';
import { useEngineStore } from '@/stores/useEngineStore';
import { useMiddlegameStore } from '@/stores/useMiddlegameStore';
import { usePlayStore } from '@/stores/usePlayStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { usePuzzleStore } from '@/stores/usePuzzleStore';
import { useReviewStore } from '@/stores/useReviewStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

export const App: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [boardSize, setBoardSize] = useState(560);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const firstRenderRef = useRef(true);
  const appliedPersistedConfigRef = useRef(false);

  const hydratePrefs = usePreferencesStore((s) => s.hydrate);
  const prefs = usePreferencesStore();

  const initEngineListeners = useEngineStore((s) => s.initListeners);
  const loadEngines = useEngineStore((s) => s.loadEngines);
  const initReviewListeners = useReviewStore((s) => s.initListeners);
  const initDatabaseListeners = useDatabaseStore((s) => s.initListeners);
  const loadDatabases = useDatabaseStore((s) => s.loadDatabases);
  const initPuzzleListeners = usePuzzleStore((s) => s.initListeners);
  const engineEnabled = useEngineStore((s) => s.engineEnabled);
  const showBestMoveArrow = useEngineStore((s) => s.showBestMoveArrow);
  const showThreatArrow = useEngineStore((s) => s.showThreatArrow);
  const analysis = useEngineStore((s) => s.analysis);
  const threatMove = useEngineStore((s) => s.threatMove);
  const hoverPreviewArrow = useEngineStore((s) => s.hoverPreviewArrow);
  const analyzePosition = useEngineStore((s) => s.analyzePosition);
  const stopAnalysis = useEngineStore((s) => s.stopAnalysis);

  const activeSection = useWorkspaceStore((s) => s.activeSection);
  const tabs = useWorkspaceStore((s) => s.tabs);
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const autoPlayActive = useWorkspaceStore((s) => s.autoPlayActive);
  const boardEditorOpen = useWorkspaceStore((s) => s.boardEditorOpen);
  const setAutoPlay = useWorkspaceStore((s) => s.setAutoPlay);
  const setBoardEditorOpen = useWorkspaceStore((s) => s.setBoardEditorOpen);
  const makeMove = useWorkspaceStore((s) => s.makeMove);
  const stepNext = useWorkspaceStore((s) => s.stepNext);
  const stepPrev = useWorkspaceStore((s) => s.stepPrev);
  const jumpStart = useWorkspaceStore((s) => s.jumpStart);
  const jumpEnd = useWorkspaceStore((s) => s.jumpEnd);
  const cycleVariation = useWorkspaceStore((s) => s.cycleVariation);
  const flipBoard = useWorkspaceStore((s) => s.flipBoard);
  const toggleTransientShape = useWorkspaceStore(
    (s) => s.toggleTransientShape
  );
  const clearTransientShapes = useWorkspaceStore(
    (s) => s.clearTransientShapes
  );
  const refreshPositionInfo = useWorkspaceStore((s) => s.refreshPositionInfo);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const currentNode = activeTab.tree.nodes[activeTab.tree.currentNodeId];

  // Hydrate persistent SQLite preferences & engine/database lists on boot
  useEffect(() => {
    void hydratePrefs();
    void initEngineListeners().then(() => loadEngines());
    void initReviewListeners();
    void initDatabaseListeners().then(() => loadDatabases());
    void initPuzzleListeners();
    if (currentNode) {
      void refreshPositionInfo(activeTab.id, currentNode.fen);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restore persisted store configurations & auto-sync accounts once preferences hydrate
  useEffect(() => {
    if (!prefs.hydrated || appliedPersistedConfigRef.current) return;
    appliedPersistedConfigRef.current = true;

    useEngineStore.setState({
      engineEnabled: prefs.engineEnabled,
      showBestMoveArrow: prefs.showBestMoveArrow,
      showThreatArrow: prefs.showThreatArrow,
    });
    useReviewStore.setState({
      reviewDepth: prefs.reviewDepth,
      showBestMoveOnBoard: prefs.showBestMoveOnBoard,
    });
    usePlayStore.setState({
      selectedBotId: prefs.playSelectedBotId,
      chosenSide: prefs.playChosenSide,
      timeControlId: prefs.playTimeControlId,
      assistMode: prefs.playAssistMode,
    });
    useDatabaseStore.setState({
      explorerSource: prefs.explorerSource,
    });
    usePuzzleStore.setState({
      mode: prefs.puzzleMode,
      selectedTheme: prefs.puzzleTheme,
      rushVariant: prefs.puzzleRushVariant,
    });
    useMiddlegameStore.setState({
      mode: prefs.middlegameMode,
      showLiveReview: prefs.middlegameShowLiveReview,
      showEngineLines: prefs.middlegameShowEngineLines,
      showBestArrow: prefs.middlegameShowBestArrow,
      sidePreference: prefs.middlegameSide,
      botId: prefs.middlegameBotId,
      evalDepth: prefs.middlegameEvalDepth,
    });

    const reviewStore = useReviewStore.getState();
    if (isTauri()) {
      if (prefs.autoSyncOnStartup) {
        void reviewStore.syncAllAccountsOnStartup();
      } else {
        void reviewStore
          .loadAccounts()
          .then(() =>
            Promise.all([
              reviewStore.loadSyncedGames(),
              reviewStore.loadAccountStats(),
            ])
          );
      }
    }
  }, [prefs]);

  // Trigger live Stockfish analysis on the active Analysis Board, and pause when away
  useEffect(() => {
    if (engineEnabled && activeSection === 'analysis' && currentNode) {
      analyzePosition(currentNode.fen);
    } else if (
      engineEnabled &&
      activeSection !== 'analysis' &&
      activeSection !== 'review' &&
      activeSection !== 'middlegame'
    ) {
      stopAnalysis();
    }
  }, [
    engineEnabled,
    activeSection,
    currentNode?.fen,
    analyzePosition,
    stopAnalysis,
  ]);

  // Page transition loader bar
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    setIsTransitioning(true);
    const id = window.setTimeout(() => setIsTransitioning(false), 180);
    return () => window.clearTimeout(id);
  }, [activeSection]);

  // Responsive board sizing so board + eval bar + player bars never overflow vertically
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const availH = rect.height - 122;
      const availW = rect.width - (prefs.showEvalBar ? 68 : 16);
      const raw = Math.floor(Math.min(availH, availW, 780));
      const snapped = Math.max(320, Math.floor(raw / 8) * 8);
      setBoardSize(snapped);
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [prefs.showEvalBar, activeSection]);

  // Global keyboard shortcuts (arrows, Home/End, f to flip, Space auto-play)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (activeSection !== 'analysis') return;

      switch (e.key) {
        case 'ArrowRight':
          e.preventDefault();
          stepNext();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          stepPrev();
          break;
        case 'ArrowUp':
          e.preventDefault();
          cycleVariation('prev');
          break;
        case 'ArrowDown':
          e.preventDefault();
          cycleVariation('next');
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
        case ' ':
          e.preventDefault();
          setAutoPlay(!autoPlayActive);
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSection,
    autoPlayActive,
    cycleVariation,
    flipBoard,
    jumpEnd,
    jumpStart,
    setAutoPlay,
    stepNext,
    stepPrev,
  ]);

  // Auto-play timer
  useEffect(() => {
    if (!autoPlayActive) return;
    const timer = window.setInterval(() => {
      const moved = stepNext();
      if (!moved) {
        setAutoPlay(false);
      }
    }, 850);
    return () => window.clearInterval(timer);
  }, [autoPlayActive, setAutoPlay, stepNext]);

  const handleBoardWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaY) < 10) return;
    if (e.deltaY > 0) {
      stepNext();
    } else {
      stepPrev();
    }
  };

  const material = useMemo(
    () => getMaterialState(currentNode.fen),
    [currentNode.fen]
  );

  // Live engine eval score & board arrows (Best Move, Hover Preview, Threat)
  const freshAnalysis =
    engineEnabled && analysis && analysis.fen === currentNode.fen
      ? analysis
      : null;

  const liveEngineScore = freshAnalysis?.lines[0]?.score ?? null;

  const engineShapes = useMemo<BoardShape[]>(() => {
    if (!engineEnabled) return [];
    const shapes: BoardShape[] = [];

    if (showBestMoveArrow && freshAnalysis?.lines[0]?.pvUci[0]) {
      const parsed = parseUciMove(freshAnalysis.lines[0].pvUci[0]);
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

    if (showThreatArrow && threatMove) {
      shapes.push({
        kind: 'arrow',
        from: threatMove.from,
        to: threatMove.to,
        color: 'red',
      });
    }

    return shapes;
  }, [
    engineEnabled,
    freshAnalysis,
    hoverPreviewArrow,
    showBestMoveArrow,
    showThreatArrow,
    threatMove,
  ]);

  const turn = currentNode.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const topColor = activeTab.orientation === 'w' ? 'b' : 'w';
  const bottomColor = activeTab.orientation;

  const whiteName = activeTab.tree.headers.White ?? 'White';
  const blackName = activeTab.tree.headers.Black ?? 'Black';
  const whiteElo = activeTab.tree.headers.WhiteElo;
  const blackElo = activeTab.tree.headers.BlackElo;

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

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#302e2b] text-white">
      <TitleBar />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar />

        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <PageTransitionBar active={isTransitioning} />

          <div
            key={activeSection}
            className="flex min-h-0 flex-1 overflow-hidden animate-[viewFadeIn_150ms_ease-out]"
          >
            {activeSection === 'analysis' ? (
              <main className="flex min-h-0 flex-1 items-center justify-center gap-4 px-4 py-3 overflow-hidden">
                {/* Board + Eval Bar + Player Bars Stage */}
                <div
                  ref={stageRef}
                  onWheel={handleBoardWheel}
                  className="flex h-full min-w-0 flex-1 items-center justify-center gap-3.5 overflow-hidden"
                >
                  {prefs.showEvalBar && (
                    <div className="flex items-center">
                      <EvalBar
                        evalPawns={material.whiteAdvantage}
                        engineScore={liveEngineScore}
                        isCheckmate={currentNode.isCheckmate}
                        turn={turn}
                        orientation={activeTab.orientation}
                        heightPx={boardSize}
                      />
                    </div>
                  )}

                  <div className="flex flex-col items-center justify-center gap-1.5">
                    {renderPlayerBar(topColor)}

                    <ChessBoard
                      fen={currentNode.fen}
                      pieces={currentNode.pieces}
                      orientation={activeTab.orientation}
                      lastMove={lastMove}
                      animateTransition={activeTab.animateTransition}
                      lastCaptured={activeTab.lastCaptured}
                      persistedShapes={currentNode.shapes}
                      transientShapes={activeTab.transientShapes}
                      engineShapes={engineShapes}
                      boardTheme={prefs.boardTheme}
                      pieceSet={prefs.pieceSet}
                      animationSpeed={prefs.animationSpeed}
                      showCoordinates={prefs.showCoordinates}
                      showLegalMoves={prefs.showLegalMoves}
                      highlightLastMove={prefs.highlightLastMove}
                      sizePx={boardSize}
                      onMove={makeMove}
                      onToggleTransientShape={toggleTransientShape}
                      onClearTransientShapes={clearTransientShapes}
                    />

                    {renderPlayerBar(bottomColor)}
                  </div>
                </div>

                {/* Right Analysis & Move Tree Panel */}
                <RightPanel />
              </main>
            ) : activeSection === 'review' ? (
              <GameReviewView />
            ) : activeSection === 'play' ? (
              <PlayView />
            ) : activeSection === 'puzzles' ? (
              <PuzzlesView />
            ) : activeSection === 'middlegame' ? (
              <MiddlegameView />
            ) : activeSection === 'repertoire' ? (
              <RepertoireView />
            ) : activeSection === 'databases' ? (
              <DatabasesPage />
            ) : activeSection === 'users' ? (
              <UsersPage />
            ) : activeSection === 'engines' ? (
              <EnginesPage />
            ) : (
              <SettingsPage />
            )}
          </div>
        </div>
      </div>

      {boardEditorOpen && currentNode && (
        <BoardEditorModal
          initialFen={currentNode.fen}
          onClose={() => setBoardEditorOpen(false)}
        />
      )}
    </div>
  );
};
export default App;
