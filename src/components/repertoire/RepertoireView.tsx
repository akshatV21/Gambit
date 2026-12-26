import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookMarked,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  GraduationCap,
  Lightbulb,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { MoveList } from '@/components/analysis/MoveList';
import { ChessBoard } from '@/components/board/ChessBoard';
import { PlayerBar } from '@/components/board/PlayerBar';
import { SkeletonRows } from '@/components/ui/LoadingState';
import { parseUciMove } from '@/core/evalUtils';
import { getMaterialState } from '@/core/moveTree';
import { isTauri } from '@/core/tauriBridge';
import type { BoardShape } from '@/core/types';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import {
  STARTER_PRESETS,
  useRepertoireStore,
} from '@/stores/useRepertoireStore';

export const RepertoireView: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [boardSize, setBoardSize] = useState(560);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<'w' | 'b'>('w');

  const prefs = usePreferencesStore();

  const repertoires = useRepertoireStore((s) => s.repertoires);
  const selectedId = useRepertoireStore((s) => s.selectedId);
  const mode = useRepertoireStore((s) => s.mode);
  const editTree = useRepertoireStore((s) => s.editTree);
  const editOrientation = useRepertoireStore((s) => s.editOrientation);
  const drillCards = useRepertoireStore((s) => s.drillCards);
  const drillIdx = useRepertoireStore((s) => s.drillIdx);
  const drillPieces = useRepertoireStore((s) => s.drillPieces);
  const drillStatus = useRepertoireStore((s) => s.drillStatus);
  const drillFeedback = useRepertoireStore((s) => s.drillFeedback);
  const drillShowHint = useRepertoireStore((s) => s.drillShowHint);
  const drillSessionDone = useRepertoireStore((s) => s.drillSessionDone);
  const loading = useRepertoireStore((s) => s.loading);
  const saving = useRepertoireStore((s) => s.saving);
  const hasUnsavedChanges = useRepertoireStore((s) => s.hasUnsavedChanges);
  const saveNotice = useRepertoireStore((s) => s.saveNotice);
  const error = useRepertoireStore((s) => s.error);

  const loadRepertoires = useRepertoireStore((s) => s.loadRepertoires);
  const createNewRepertoire = useRepertoireStore((s) => s.createNewRepertoire);
  const removeRepertoire = useRepertoireStore((s) => s.removeRepertoire);
  const openEditMode = useRepertoireStore((s) => s.openEditMode);
  const backToLibrary = useRepertoireStore((s) => s.backToLibrary);
  const playEditMove = useRepertoireStore((s) => s.playEditMove);
  const goToEditNode = useRepertoireStore((s) => s.goToEditNode);
  const jumpEditStart = useRepertoireStore((s) => s.jumpEditStart);
  const stepEditNext = useRepertoireStore((s) => s.stepEditNext);
  const stepEditPrev = useRepertoireStore((s) => s.stepEditPrev);
  const promoteEditNode = useRepertoireStore((s) => s.promoteEditNode);
  const makeMainlineEditNode = useRepertoireStore((s) => s.makeMainlineEditNode);
  const deleteEditNode = useRepertoireStore((s) => s.deleteEditNode);
  const saveEditTree = useRepertoireStore((s) => s.saveEditTree);
  const clearSaveNotice = useRepertoireStore((s) => s.clearSaveNotice);
  const startDrill = useRepertoireStore((s) => s.startDrill);
  const attemptDrillMove = useRepertoireStore((s) => s.attemptDrillMove);
  const gradeDrillCard = useRepertoireStore((s) => s.gradeDrillCard);
  const revealDrillHint = useRepertoireStore((s) => s.revealDrillHint);
  const clearError = useRepertoireStore((s) => s.clearError);

  useEffect(() => {
    void loadRepertoires();
  }, [loadRepertoires]);

  useEffect(() => {
    if (mode !== 'edit') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepEditPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepEditNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, stepEditNext, stepEditPrev]);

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

  const currentEditNode = editTree.nodes[editTree.currentNodeId];
  const currentDrillCard = drillCards[drillIdx] ?? null;

  const activeFen =
    mode === 'drill' && currentDrillCard
      ? currentDrillCard.fen
      : currentEditNode.fen;
  const activePieces =
    mode === 'drill' ? drillPieces : currentEditNode.pieces;
  const activeOrientation =
    mode === 'library' ? 'w' : editOrientation;

  const material = useMemo(() => getMaterialState(activeFen), [activeFen]);
  const turn = activeFen.split(' ')[1] === 'b' ? 'b' : 'w';

  const engineShapes = useMemo<BoardShape[]>(() => {
    if (mode !== 'drill' || !drillShowHint || !currentDrillCard) return [];
    const parsed = parseUciMove(currentDrillCard.expectedUci);
    if (!parsed) return [];
    return [{ kind: 'arrow', from: parsed.from, to: parsed.to, color: 'green' }];
  }, [currentDrillCard, drillShowHint, mode]);

  const activeRep = repertoires.find((r) => r.id === selectedId) ?? null;

  const renderPlayerBar = (color: 'w' | 'b') => {
    const isWhite = color === 'w';
    return (
      <PlayerBar
        name={
          mode === 'drill' && color === activeOrientation
            ? 'Your Repertoire'
            : isWhite
              ? 'White'
              : 'Black'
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
          {renderPlayerBar(activeOrientation === 'w' ? 'b' : 'w')}

          <ChessBoard
            fen={activeFen}
            pieces={activePieces}
            orientation={activeOrientation}
            lastMove={
              mode === 'edit' && currentEditNode.from && currentEditNode.to
                ? { from: currentEditNode.from, to: currentEditNode.to }
                : null
            }
            animateTransition={false}
            lastCaptured={null}
            persistedShapes={[]}
            transientShapes={[]}
            engineShapes={engineShapes}
            interactive={mode !== 'library'}
            boardTheme={prefs.boardTheme}
            pieceSet={prefs.pieceSet}
            animationSpeed={prefs.animationSpeed}
            showCoordinates={prefs.showCoordinates}
            showLegalMoves={prefs.showLegalMoves}
            highlightLastMove={prefs.highlightLastMove}
            sizePx={boardSize}
            onMove={(from, to, promo) => {
              if (mode === 'drill') {
                return attemptDrillMove(from, to, promo);
              }
              if (mode === 'edit') {
                return playEditMove(from, to, promo);
              }
              return false;
            }}
            onToggleTransientShape={() => {}}
            onClearTransientShapes={() => {}}
          />

          {renderPlayerBar(activeOrientation)}
        </div>
      </div>

      {/* Right Repertoire Panel */}
      <aside className="flex h-full w-[436px] shrink-0 flex-col overflow-hidden rounded-[6px] border border-[#3d3a37] bg-[#262421] shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
        {/* Header */}
        <div className="border-b border-[#3d3a37] bg-[#211f1c] px-4 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {mode !== 'library' && (
                <button
                  type="button"
                  onClick={backToLibrary}
                  className="rounded p-1.5 text-[#bababa] hover:bg-[#35322e] hover:text-white"
                  title="Back to Repertoires"
                >
                  <ArrowLeft className="h-4.5 w-4.5" />
                </button>
              )}
              <BookMarked className="h-4.5 w-4.5 shrink-0 text-[#81b64c]" />
              <span className="truncate text-[15px] font-extrabold text-white">
                {mode === 'library'
                  ? 'Opening Repertoire'
                  : activeRep?.name ?? 'Repertoire'}
              </span>
            </div>
            {mode !== 'library' && activeRep && (
              <span className="rounded bg-[#2f2d2a] px-2.5 py-0.5 text-[11.5px] font-bold text-[#bababa]">
                {activeRep.color === 'w' ? 'White' : 'Black'}
              </span>
            )}
          </div>
        </div>

        {error && (
          <div className="mx-3 mt-2 flex items-center justify-between rounded bg-[#fa412d]/15 px-2.5 py-1.5 text-[11px] text-[#ff8678]">
            <span className="truncate">{error}</span>
            <button type="button" onClick={clearError} className="font-bold underline">
              Dismiss
            </button>
          </div>
        )}

        {mode === 'library' && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {/* Create Repertoire Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newName.trim()) return;
                void createNewRepertoire({
                  name: newName.trim(),
                  color: newColor,
                });
                setNewName('');
              }}
              className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3 space-y-2"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
                New Repertoire
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Caro-Kann Defense"
                  className="min-w-0 flex-1 rounded border border-[#3d3a37] bg-[#262421] px-3 py-2 text-[13px] text-white placeholder-[#706d69] focus:border-[#81b64c] focus:outline-none"
                />
                <select
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value as 'w' | 'b')}
                  className="rounded border border-[#3d3a37] bg-[#262421] px-2.5 py-2 text-[13px] font-bold text-white"
                >
                  <option value="w">White</option>
                  <option value="b">Black</option>
                </select>
                <button
                  type="submit"
                  disabled={!newName.trim() || !isTauri()}
                  className="inline-flex items-center gap-1 rounded bg-[#81b64c] px-3.5 py-2 text-[13px] font-bold text-white hover:bg-[#95bb4a] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Add
                </button>
              </div>
            </form>

            {/* Starter Presets */}
            <div className="space-y-1.5">
              <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#8b8987]">
                Starter Presets (1-Click)
              </div>
              <div className="grid gap-1.5">
                {STARTER_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!isTauri()}
                    onClick={() =>
                      void createNewRepertoire({
                        name: p.name,
                        color: p.color,
                        presetId: p.id,
                      })
                    }
                    className="flex items-center justify-between rounded border border-[#3d3a37] bg-[#211f1c] px-3.5 py-2.5 text-left text-[13px] transition-colors hover:border-[#81b64c] disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2 font-semibold text-white">
                      <Sparkles className="h-4 w-4 text-[#81b64c]" />
                      {p.name}
                    </span>
                    <span className="rounded bg-[#2f2d2a] px-2 py-0.5 text-[11px] font-bold text-[#bababa]">
                      {p.color === 'w' ? 'White' : 'Black'}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* User Repertoires */}
            <div className="space-y-2">
              <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#8b8987]">
                Your Repertoires ({repertoires.length})
              </div>
              {loading && repertoires.length === 0 ? (
                <SkeletonRows count={3} heightClass="h-24" />
              ) : repertoires.length === 0 ? (
                <div className="rounded border border-dashed border-[#3d3a37] py-8 text-center text-[13px] text-[#8b8987]">
                  Create a repertoire or load a starter preset above.
                </div>
              ) : (
                repertoires.map((rep) => {
                  const pct =
                    rep.totalCards > 0
                      ? Math.round((rep.masteredCards / rep.totalCards) * 100)
                      : 0;
                  return (
                    <div
                      key={rep.id}
                      className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-[15px] font-bold text-white">
                              {rep.name}
                            </span>
                            <span className="rounded bg-[#2f2d2a] px-2 py-0.5 text-[11px] font-bold text-[#bababa]">
                              {rep.color === 'w' ? 'White' : 'Black'}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[12px] text-[#9b9892] tabular-nums">
                            {rep.totalCards} moves · {rep.dueCards} due · {pct}% mastered
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void removeRepertoire(rep.id)}
                          className="rounded p-1.5 text-[#8b8987] hover:bg-[#35322e] hover:text-[#fa6455]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#383531]">
                        <div
                          className="h-full bg-[#81b64c]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[13px] font-bold">
                        <button
                          type="button"
                          onClick={() => void startDrill(rep.id, true)}
                          className="flex items-center justify-center gap-1.5 rounded bg-[#81b64c] py-2 text-white hover:bg-[#95bb4a]"
                        >
                          <GraduationCap className="h-4 w-4" />
                          Drill ({rep.dueCards > 0 ? `${rep.dueCards} due` : 'All'})
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditMode(rep.id)}
                          className="rounded bg-[#2f2d2a] py-2 text-[#e2dfd9] hover:bg-[#3d3a37]"
                        >
                          Edit Lines
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {mode === 'edit' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-[#3d3a37] bg-[#24221f] px-3.5 py-2 text-[12px]">
              <span className="font-medium text-[#bababa] tabular-nums">
                {activeRep?.totalCards ?? 0} card
                {(activeRep?.totalCards ?? 0) === 1 ? '' : 's'} ·{' '}
                {activeRep?.dueCards ?? 0} due
              </span>
              {hasUnsavedChanges ? (
                <span className="rounded bg-[#e6912c]/20 px-2 py-0.5 text-[11px] font-bold text-[#f7c045]">
                  Unsaved changes
                </span>
              ) : (
                <span className="rounded bg-[#81b64c]/15 px-2 py-0.5 text-[11px] font-bold text-[#95bb4a]">
                  Synced
                </span>
              )}
            </div>
            <MoveList
              tree={editTree}
              onSelectNode={goToEditNode}
              onPromoteVariation={promoteEditNode}
              onMakeMainline={makeMainlineEditNode}
              onDeleteFromHere={deleteEditNode}
            />
            {saveNotice && (
              <div
                className={`mx-2.5 mb-2 flex items-start justify-between gap-2 rounded border px-3 py-2 text-[12px] font-semibold ${
                  saveNotice.tone === 'success'
                    ? 'border-[#81b64c]/50 bg-[#81b64c]/15 text-[#c7e6a3]'
                    : 'border-[#e6912c]/50 bg-[#e6912c]/15 text-[#f7c045]'
                }`}
              >
                <div className="flex items-start gap-2">
                  {saveNotice.tone === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#81b64c]" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#f7c045]" />
                  )}
                  <span>{saveNotice.message}</span>
                </div>
                <button
                  type="button"
                  onClick={clearSaveNotice}
                  className="rounded p-0.5 opacity-80 hover:bg-black/20 hover:opacity-100"
                  title="Dismiss"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <div className="border-t border-[#3d3a37] bg-[#211f1c] p-2.5">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={jumpEditStart}
                  title="Jump to start"
                  className="flex h-10 w-10 items-center justify-center rounded bg-[#2f2d2a] text-[#bababa] hover:bg-[#3d3a37] hover:text-white"
                >
                  <ChevronsLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={stepEditPrev}
                  title="Previous move (Left Arrow)"
                  className="flex h-10 w-10 items-center justify-center rounded bg-[#2f2d2a] text-[#bababa] hover:bg-[#3d3a37] hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={stepEditNext}
                  title="Next move (Right Arrow)"
                  className="flex h-10 w-10 items-center justify-center rounded bg-[#2f2d2a] text-[#bababa] hover:bg-[#3d3a37] hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveEditTree()}
                  className={`flex h-10 flex-1 items-center justify-center gap-1.5 rounded text-[13px] font-bold text-white transition-colors disabled:opacity-50 ${
                    saveNotice?.tone === 'success' && !hasUnsavedChanges
                      ? 'bg-[#6b9e3d] hover:bg-[#81b64c]'
                      : 'bg-[#81b64c] hover:bg-[#95bb4a]'
                  }`}
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : saveNotice?.tone === 'success' && !hasUnsavedChanges ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  {saving
                    ? 'Saving...'
                    : saveNotice?.tone === 'success' && !hasUnsavedChanges
                      ? 'Saved & Synced'
                      : 'Save & Sync FSRS Cards'}
                </button>
                {activeRep && (
                  <button
                    type="button"
                    disabled={saving || (!hasUnsavedChanges && activeRep.totalCards === 0)}
                    onClick={() => void startDrill(activeRep.id, true)}
                    title="Save & drill FSRS flashcards now"
                    className="flex h-10 items-center justify-center gap-1.5 rounded bg-[#2f2d2a] px-3 text-[13px] font-bold text-[#e2dfd9] hover:bg-[#3d3a37] hover:text-white disabled:opacity-40"
                  >
                    <GraduationCap className="h-4 w-4 text-[#81b64c]" />
                    Drill
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {mode === 'drill' && (
          <div className="flex flex-1 flex-col justify-between p-4">
            {drillSessionDone ? (
              <div className="my-auto rounded-xl border border-[#3d3a37] bg-[#211f1c] p-6 text-center space-y-3">
                <CheckCircle2 className="mx-auto h-10 w-10 text-[#81b64c]" />
                <h2 className="text-lg font-extrabold text-white">
                  Session Complete!
                </h2>
                <p className="text-xs text-[#bababa]">
                  You reviewed {drillCards.length} repertoire positions with FSRS scheduling.
                </p>
                <button
                  type="button"
                  onClick={backToLibrary}
                  className="w-full rounded bg-[#81b64c] py-2 text-xs font-bold text-white hover:bg-[#95bb4a]"
                >
                  Back to Repertoires
                </button>
              </div>
            ) : currentDrillCard ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-[#9b9892] tabular-nums">
                  <span>
                    Card {drillIdx + 1} of {drillCards.length}
                  </span>
                  <span>
                    Reps: {currentDrillCard.reps} · Stability:{' '}
                    {currentDrillCard.stability.toFixed(1)}d
                  </span>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#383531]">
                  <div
                    className="h-full bg-[#81b64c] transition-all"
                    style={{
                      width: `${((drillIdx + 1) / drillCards.length) * 100}%`,
                    }}
                  />
                </div>

                <div className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-4 space-y-3">
                  <p
                    className={`text-xs font-semibold leading-relaxed ${
                      drillStatus === 'correct'
                        ? 'text-[#95bb4a]'
                        : drillStatus === 'wrong'
                          ? 'text-[#ff8678]'
                          : 'text-[#e5e2dc]'
                    }`}
                  >
                    {drillFeedback}
                  </p>

                  {drillStatus !== 'correct' ? (
                    <button
                      type="button"
                      onClick={revealDrillHint}
                      className="inline-flex items-center gap-1.5 rounded bg-[#2f2d2a] px-3 py-1.5 text-xs font-semibold text-[#e2dfd9] hover:bg-[#3d3a37]"
                    >
                      <Lightbulb className="h-3.5 w-3.5 text-[#f7c045]" />
                      Hint
                    </button>
                  ) : (
                    <div className="grid grid-cols-4 gap-1.5 pt-1 text-xs font-bold">
                      {[
                        { grade: 1 as const, label: 'Again', cls: 'bg-[#ca3431]' },
                        { grade: 2 as const, label: 'Hard', cls: 'bg-[#e6912c]' },
                        { grade: 3 as const, label: 'Good', cls: 'bg-[#81b64c]' },
                        { grade: 4 as const, label: 'Easy', cls: 'bg-[#1baca6]' },
                      ].map((g) => (
                        <button
                          key={g.grade}
                          type="button"
                          onClick={() => void gradeDrillCard(g.grade)}
                          className={`rounded py-2 text-white shadow transition-opacity hover:opacity-90 ${g.cls}`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            <button
              type="button"
              onClick={backToLibrary}
              className="rounded bg-[#2f2d2a] py-2 text-xs font-semibold text-[#bababa] hover:bg-[#3d3a37] hover:text-white"
            >
              End Drill
            </button>
          </div>
        )}
      </aside>
    </main>
  );
};
