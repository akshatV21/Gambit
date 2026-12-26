import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Eraser,
  FileText,
  Grid2X2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { exportTreeToPgn } from '@/core/moveTree';
import { SAMPLE_GAMES } from '@/core/sampleGames';
import { BOARD_THEMES } from '@/core/themes';
import type {
  AnimationSpeed,
  BoardThemeId,
  PieceSetId,
} from '@/core/types';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { usePlayStore } from '@/stores/usePlayStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { EngineLinesPanel } from './EngineLinesPanel';
import { MoveList } from './MoveList';
import { OpeningExplorerPanel } from './OpeningExplorerPanel';

type PanelTab = 'moves' | 'explorer' | 'import' | 'board';

const NAG_CONTROLS = [
  { nag: 3, label: '!!', title: 'Brilliant' },
  { nag: 1, label: '!', title: 'Good Move' },
  { nag: 5, label: '!?', title: 'Interesting' },
  { nag: 6, label: '?!', title: 'Dubious' },
  { nag: 2, label: '?', title: 'Mistake' },
  { nag: 4, label: '??', title: 'Blunder' },
];

export const RightPanel: React.FC = () => {
  const [panelTab, setPanelTab] = useState<PanelTab>('moves');
  const [fenInput, setFenInput] = useState('');
  const [pgnInput, setPgnInput] = useState('');
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const tabs = useWorkspaceStore((s) => s.tabs);
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const autoPlayActive = useWorkspaceStore((s) => s.autoPlayActive);
  const requestImportTabNonce = useWorkspaceStore(
    (s) => s.requestImportTabNonce
  );
  const setAutoPlay = useWorkspaceStore((s) => s.setAutoPlay);
  const setBoardEditorOpen = useWorkspaceStore((s) => s.setBoardEditorOpen);
  const goToNode = useWorkspaceStore((s) => s.goToNode);
  const stepNext = useWorkspaceStore((s) => s.stepNext);
  const stepPrev = useWorkspaceStore((s) => s.stepPrev);
  const jumpStart = useWorkspaceStore((s) => s.jumpStart);
  const jumpEnd = useWorkspaceStore((s) => s.jumpEnd);
  const flipBoard = useWorkspaceStore((s) => s.flipBoard);
  const resetBoard = useWorkspaceStore((s) => s.resetBoard);
  const setActiveSection = useWorkspaceStore((s) => s.setActiveSection);
  const startBotFromPosition = usePlayStore((s) => s.startFromPosition);
  const loadFen = useWorkspaceStore((s) => s.loadFen);
  const loadPgn = useWorkspaceStore((s) => s.loadPgn);
  const loadSampleGame = useWorkspaceStore((s) => s.loadSampleGame);
  const promoteNode = useWorkspaceStore((s) => s.promoteNode);
  const makeNodeMainline = useWorkspaceStore((s) => s.makeNodeMainline);
  const deleteNodeBranch = useWorkspaceStore((s) => s.deleteNodeBranch);
  const updateComment = useWorkspaceStore((s) => s.updateComment);
  const toggleNag = useWorkspaceStore((s) => s.toggleNag);
  const clearAllShapes = useWorkspaceStore((s) => s.clearAllShapesOnCurrentNode);

  const prefs = usePreferencesStore();

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const tree = activeTab.tree;
  const currentNode = tree.nodes[tree.currentNodeId];
  const posInfo = activeTab.positionInfo;

  useEffect(() => {
    if (requestImportTabNonce > 0) {
      setPanelTab('import');
    }
  }, [requestImportTabNonce]);

  const showToast = (msg: string) => {
    setErrorMsg(null);
    setStatusFeedback(msg);
    window.setTimeout(() => setStatusFeedback(null), 2000);
  };

  const handleCopyFen = async () => {
    if (!currentNode) return;
    await navigator.clipboard.writeText(currentNode.fen);
    showToast('FEN copied');
  };

  const handleCopyPgn = async () => {
    const pgn = exportTreeToPgn(tree);
    await navigator.clipboard.writeText(pgn);
    showToast('PGN copied');
  };

  const handleLoadFen = () => {
    if (!fenInput.trim()) return;
    try {
      loadFen(fenInput);
      setFenInput('');
      setPanelTab('moves');
      showToast('FEN loaded');
    } catch {
      setErrorMsg('Invalid FEN string.');
    }
  };

  const handleLoadPgn = () => {
    if (!pgnInput.trim()) return;
    try {
      loadPgn(pgnInput);
      setPgnInput('');
      setPanelTab('moves');
      showToast('PGN loaded');
    } catch {
      setErrorMsg('Could not parse PGN.');
    }
  };

  const openingLabel = posInfo?.opening
    ? `${posInfo.opening.eco} · ${posInfo.opening.name}`
    : tree.headers.ECO && tree.headers.Opening
      ? `${tree.headers.ECO} · ${tree.headers.Opening}`
      : 'Starting / Custom Position';

  const statusPill = posInfo?.isCheckmate
    ? 'Checkmate'
    : posInfo?.isStalemate
      ? 'Stalemate'
      : posInfo?.isInsufficientMaterial
        ? 'Draw (Material)'
        : posInfo?.isCheck
          ? 'Check'
          : null;

  return (
    <aside className="flex h-full w-[432px] shrink-0 flex-col overflow-hidden rounded-[6px] border border-[#3d3a37] bg-[#262421] shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
      {/* Header: Opening & Game Status */}
      <div className="border-b border-[#3d3a37] bg-[#211f1c] px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <BookOpen className="h-4 w-4 shrink-0 text-[#81b64c]" />
            <span className="truncate text-[13px] font-semibold text-[#e2dfd9]">
              {openingLabel}
            </span>
          </div>
          {statusPill && (
            <span
              className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                posInfo?.isCheckmate || posInfo?.isCheck
                  ? 'bg-[#fa412d]/20 text-[#ff7364]'
                  : 'bg-[#45423e] text-[#d0cdc6]'
              }`}
            >
              {statusPill}
            </span>
          )}
        </div>
      </div>

      {/* Live Multi-PV Engine Lines Panel */}
      {currentNode && <EngineLinesPanel currentFen={currentNode.fen} />}

      {/* Sub-Tabs */}
      <div className="grid grid-cols-4 border-b border-[#3d3a37] bg-[#211f1c] text-[13px] font-bold">
        <button
          type="button"
          onClick={() => setPanelTab('moves')}
          className={`flex items-center justify-center gap-1.5 py-3 transition-colors ${
            panelTab === 'moves'
              ? 'border-b-2 border-[#81b64c] bg-[#262421] text-white'
              : 'text-[#8b8987] hover:text-[#d0cdc6]'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          Moves
        </button>
        <button
          type="button"
          onClick={() => setPanelTab('explorer')}
          className={`flex items-center justify-center gap-1.5 py-3 transition-colors ${
            panelTab === 'explorer'
              ? 'border-b-2 border-[#81b64c] bg-[#262421] text-white'
              : 'text-[#8b8987] hover:text-[#d0cdc6]'
          }`}
        >
          <BookOpen className="h-4 w-4" />
          Explorer
        </button>
        <button
          type="button"
          onClick={() => setPanelTab('import')}
          className={`flex items-center justify-center gap-1.5 py-3 transition-colors ${
            panelTab === 'import'
              ? 'border-b-2 border-[#81b64c] bg-[#262421] text-white'
              : 'text-[#8b8987] hover:text-[#d0cdc6]'
          }`}
        >
          <FileText className="h-4 w-4" />
          Import
        </button>
        <button
          type="button"
          onClick={() => setPanelTab('board')}
          className={`flex items-center justify-center gap-1.5 py-3 transition-colors ${
            panelTab === 'board'
              ? 'border-b-2 border-[#81b64c] bg-[#262421] text-white'
              : 'text-[#8b8987] hover:text-[#d0cdc6]'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          Board
        </button>
      </div>

      {/* Tab Body */}
      {panelTab === 'explorer' && currentNode && (
        <OpeningExplorerPanel currentFen={currentNode.fen} />
      )}

      {panelTab === 'moves' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <MoveList
            tree={tree}
            onSelectNode={goToNode}
            onPromoteVariation={promoteNode}
            onMakeMainline={makeNodeMainline}
            onDeleteFromHere={deleteNodeBranch}
          />

          {/* Current Move Annotation Bar (NAGs + Comment) */}
          {currentNode && (
            <div className="border-t border-[#3d3a37] bg-[#211f1c] p-3 space-y-2">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  {currentNode.id !== tree.rootId &&
                    NAG_CONTROLS.map((n) => {
                      const active = currentNode.nags.includes(n.nag);
                      return (
                        <button
                          key={n.nag}
                          type="button"
                          onClick={() => toggleNag(currentNode.id, n.nag)}
                          title={n.title}
                          className={`rounded px-2 py-1 text-[13px] font-extrabold transition-colors ${
                            active
                              ? 'bg-[#81b64c] text-white'
                              : 'bg-[#2f2d2a] text-[#bababa] hover:bg-[#3d3a37] hover:text-white'
                          }`}
                        >
                          {n.label}
                        </button>
                      );
                    })}
                </div>
                <button
                  type="button"
                  onClick={clearAllShapes}
                  title="Clear arrows & highlights on this move"
                  className="flex items-center gap-1.5 rounded bg-[#2f2d2a] px-2.5 py-1 text-[12.5px] font-semibold text-[#bababa] transition-colors hover:bg-[#3d3a37] hover:text-white"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Clear
                </button>
              </div>
              <textarea
                rows={2}
                value={currentNode.comment}
                onChange={(e) => updateComment(currentNode.id, e.target.value)}
                placeholder="Add annotation comment for this move..."
                className="w-full resize-none rounded border border-[#3d3a37] bg-[#262421] px-3 py-2 text-[13px] text-[#e5e2dc] placeholder-[#706d69] focus:border-[#81b64c] focus:outline-none"
              />
            </div>
          )}
        </div>
      )}

      {panelTab === 'import' && (
        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-[13px]">
          {statusFeedback && (
            <div className="flex items-center gap-2 rounded bg-[#81b64c]/20 px-3 py-2 text-[#a7dc72]">
              <Check className="h-4 w-4" />
              {statusFeedback}
            </div>
          )}
          {errorMsg && (
            <div className="rounded bg-[#fa412d]/20 px-3 py-2 text-[#ff8678]">
              {errorMsg}
            </div>
          )}

          {/* Quick Sample Master Games */}
          <div>
            <h3 className="mb-2 text-[11.5px] font-bold uppercase tracking-wider text-[#8b8987]">
              Master Sample Games
            </h3>
            <div className="space-y-2">
              {SAMPLE_GAMES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    loadSampleGame(g.id);
                    setPanelTab('moves');
                  }}
                  className="flex w-full flex-col rounded border border-[#3d3a37] bg-[#211f1c] px-3.5 py-2.5 text-left transition-colors hover:border-[#81b64c] hover:bg-[#2c2a26]"
                >
                  <span className="font-semibold text-white">{g.title}</span>
                  <span className="text-[12px] text-[#9b9892]">{g.subtitle}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Load / Copy FEN */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[11.5px] font-bold uppercase tracking-wider text-[#8b8987]">
                FEN Position
              </h3>
              <button
                type="button"
                onClick={handleCopyFen}
                className="flex items-center gap-1.5 text-[12px] font-semibold text-[#81b64c] hover:underline"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Current FEN
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={fenInput}
                onChange={(e) => setFenInput(e.target.value)}
                placeholder="Paste FEN string..."
                className="min-w-0 flex-1 rounded border border-[#3d3a37] bg-[#211f1c] px-3 py-2 text-[13px] text-white placeholder-[#706d69] focus:border-[#81b64c] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleLoadFen}
                className="rounded bg-[#81b64c] px-4 py-2 font-bold text-white transition-colors hover:bg-[#95bb4a]"
              >
                Load
              </button>
            </div>
          </div>

          {/* Load / Copy PGN */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[11.5px] font-bold uppercase tracking-wider text-[#8b8987]">
                PGN Game
              </h3>
              <button
                type="button"
                onClick={handleCopyPgn}
                className="flex items-center gap-1.5 text-[12px] font-semibold text-[#81b64c] hover:underline"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Game PGN
              </button>
            </div>
            <textarea
              rows={4}
              value={pgnInput}
              onChange={(e) => setPgnInput(e.target.value)}
              placeholder="Paste PGN (headers, variations, comments, arrows)..."
              className="w-full rounded border border-[#3d3a37] bg-[#211f1c] p-3 text-[13px] text-white placeholder-[#706d69] focus:border-[#81b64c] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleLoadPgn}
              className="w-full rounded bg-[#81b64c] py-2.5 text-[13.5px] font-bold text-white transition-colors hover:bg-[#95bb4a]"
            >
              Import PGN
            </button>
          </div>

          <button
            type="button"
            onClick={() => setBoardEditorOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded border border-[#45423e] bg-[#211f1c] py-2.5 text-[13.5px] font-bold text-[#e2dfd9] transition-colors hover:border-[#81b64c] hover:text-white"
          >
            <Grid2X2 className="h-4 w-4 text-[#81b64c]" />
            Open Board Editor
          </button>
        </div>
      )}

      {panelTab === 'board' && (
        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-[13px]">
          {/* Board Themes */}
          <div>
            <h3 className="mb-2 text-[11.5px] font-bold uppercase tracking-wider text-[#8b8987]">
              Board Theme
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
                const t = BOARD_THEMES[id];
                const active = prefs.boardTheme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => prefs.setPreference('boardTheme', id)}
                    className={`flex items-center gap-2.5 rounded border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-[#81b64c] bg-[#33302c] text-white'
                        : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:border-[#5b5752]'
                    }`}
                  >
                    <div className="grid h-7 w-7 shrink-0 grid-cols-2 grid-rows-2 overflow-hidden rounded-[3px]">
                      <span style={{ backgroundColor: t.light }} />
                      <span style={{ backgroundColor: t.dark }} />
                      <span style={{ backgroundColor: t.dark }} />
                      <span style={{ backgroundColor: t.light }} />
                    </div>
                    <span className="truncate font-semibold">{t.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Piece Sets */}
          <div>
            <h3 className="mb-2 text-[11.5px] font-bold uppercase tracking-wider text-[#8b8987]">
              Piece Set
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {(['neo', 'classic', 'alpha'] as PieceSetId[]).map((setId) => (
                <button
                  key={setId}
                  type="button"
                  onClick={() => prefs.setPreference('pieceSet', setId)}
                  className={`rounded border py-2.5 text-center font-semibold capitalize transition-colors ${
                    prefs.pieceSet === setId
                      ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                      : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                  }`}
                >
                  {setId}
                </button>
              ))}
            </div>
          </div>

          {/* Animation Speed */}
          <div>
            <h3 className="mb-2 text-[11.5px] font-bold uppercase tracking-wider text-[#8b8987]">
              Piece Animation
            </h3>
            <div className="grid grid-cols-4 gap-2">
              {(['instant', 'fast', 'normal', 'slow'] as AnimationSpeed[]).map(
                (spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => prefs.setPreference('animationSpeed', spd)}
                    className={`rounded border py-2 text-center font-semibold capitalize transition-colors ${
                      prefs.animationSpeed === spd
                        ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                        : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                    }`}
                  >
                    {spd}
                  </button>
                )
              )}
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-2 border-t border-[#3d3a37] pt-3">
            {[
              { key: 'showCoordinates', label: 'Show Board Coordinates' },
              { key: 'showLegalMoves', label: 'Show Legal Move Indicators' },
              { key: 'highlightLastMove', label: 'Highlight Last Move' },
              { key: 'showEvalBar', label: 'Show Evaluation Bar' },
              { key: 'soundEnabled', label: 'Enable Move Sounds' },
            ].map((item) => {
              const k = item.key as
                | 'showCoordinates'
                | 'showLegalMoves'
                | 'highlightLastMove'
                | 'showEvalBar'
                | 'soundEnabled';
              const checked = prefs[k];
              return (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-center justify-between rounded bg-[#211f1c] px-3.5 py-2.5 text-[#d8d5cf] hover:bg-[#2c2a26]"
                >
                  <span className="font-medium">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => prefs.setPreference(k, e.target.checked)}
                    className="h-4.5 w-4.5 accent-[#81b64c]"
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom Transport Controls (Chess.com style) */}
      <div className="border-t border-[#3d3a37] bg-[#211f1c] px-3 py-2.5">
        <div className="grid grid-cols-8 gap-1.5">
          <button
            type="button"
            onClick={flipBoard}
            title="Flip Board (F)"
            className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#bababa] transition-colors hover:bg-[#3d3a37] hover:text-white"
          >
            <ArrowLeftRight className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={jumpStart}
            title="First Move (Home)"
            className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#bababa] transition-colors hover:bg-[#3d3a37] hover:text-white"
          >
            <ChevronsLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={stepPrev}
            title="Previous Move (←)"
            className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#bababa] transition-colors hover:bg-[#3d3a37] hover:text-white"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setAutoPlay(!autoPlayActive)}
            title="Auto-Play (Space)"
            className={`flex h-11 items-center justify-center rounded-[5px] transition-colors ${
              autoPlayActive
                ? 'bg-[#81b64c] text-white'
                : 'bg-[#2f2d2a] text-[#bababa] hover:bg-[#3d3a37] hover:text-white'
            }`}
          >
            {autoPlayActive ? (
              <Pause className="h-5 w-5" />
            ) : (
              <Play className="h-5 w-5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => stepNext()}
            title="Next Move (→)"
            className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#bababa] transition-colors hover:bg-[#3d3a37] hover:text-white"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={jumpEnd}
            title="Last Move (End)"
            className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#bababa] transition-colors hover:bg-[#3d3a37] hover:text-white"
          >
            <ChevronsRight className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={resetBoard}
            title="Reset Board"
            className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#bababa] transition-colors hover:bg-[#3d3a37] hover:text-white"
          >
            <RotateCcw className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (currentNode) {
                startBotFromPosition(currentNode.fen);
                setActiveSection('play');
              }
            }}
            title="Finish vs Bot from this position"
            className="flex h-11 items-center justify-center rounded-[5px] bg-[#2f2d2a] text-[#81b64c] transition-colors hover:bg-[#3d3a37] hover:text-white"
          >
            <Bot className="h-5 w-5" />
          </button>
        </div>
      </div>
    </aside>
  );
};
