import React, { useEffect } from 'react';
import {
  BookOpen,
  Compass,
  Database,
  Globe,
  Loader2,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { parseUciMove } from '@/core/evalUtils';
import {
  computeWdlPercents,
  countPiecesInFen,
  formatGameCount,
} from '@/core/explorerUtils';
import { isTauri } from '@/core/tauriBridge';
import { SkeletonRows } from '@/components/ui/LoadingState';
import { useDatabaseStore } from '@/stores/useDatabaseStore';
import { useEngineStore } from '@/stores/useEngineStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

interface OpeningExplorerPanelProps {
  currentFen: string;
}

export const OpeningExplorerPanel: React.FC<OpeningExplorerPanelProps> = ({
  currentFen,
}) => {
  const databases = useDatabaseStore((s) => s.databases);
  const explorerSource = useDatabaseStore((s) => s.explorerSource);
  const explorerDatabaseId = useDatabaseStore((s) => s.explorerDatabaseId);
  const explorerData = useDatabaseStore((s) => s.explorerData);
  const loadingExplorer = useDatabaseStore((s) => s.loadingExplorer);
  const tablebaseData = useDatabaseStore((s) => s.tablebaseData);
  const loadingTablebase = useDatabaseStore((s) => s.loadingTablebase);

  const setExplorerSource = useDatabaseStore((s) => s.setExplorerSource);
  const setExplorerDatabaseId = useDatabaseStore(
    (s) => s.setExplorerDatabaseId
  );
  const refreshExplorer = useDatabaseStore((s) => s.refreshExplorer);
  const createDatabase = useDatabaseStore((s) => s.createDatabase);

  const setHoverPreviewUci = useEngineStore((s) => s.setHoverPreviewUci);
  const makeMove = useWorkspaceStore((s) => s.makeMove);
  const addTab = useWorkspaceStore((s) => s.addTab);

  useEffect(() => {
    void refreshExplorer(currentFen);
  }, [currentFen, refreshExplorer]);

  const pieceCount = countPiecesInFen(currentFen);

  const renderWdlBar = (white: number, draws: number, black: number) => {
    const { whitePct, drawPct, blackPct } = computeWdlPercents(
      white,
      draws,
      black
    );
    return (
      <div
        className="flex h-4.5 w-full overflow-hidden rounded-[4px] border border-[#3d3a37] text-[10.5px] font-bold leading-none select-none"
        title={`White ${whitePct}% · Draw ${drawPct}% · Black ${blackPct}%`}
      >
        {whitePct > 0 && (
          <div
            className="flex items-center justify-center bg-[#eeece6] text-[#262421] tabular-nums"
            style={{ width: `${whitePct}%` }}
          >
            {whitePct >= 18 ? `${Math.round(whitePct)}%` : ''}
          </div>
        )}
        {drawPct > 0 && (
          <div
            className="flex items-center justify-center bg-[#787570] text-white tabular-nums"
            style={{ width: `${drawPct}%` }}
          >
            {drawPct >= 18 ? `${Math.round(drawPct)}%` : ''}
          </div>
        )}
        {blackPct > 0 && (
          <div
            className="flex items-center justify-center bg-[#23211e] text-[#e5e2dc] tabular-nums"
            style={{ width: `${blackPct}%` }}
          >
            {blackPct >= 18 ? `${Math.round(blackPct)}%` : ''}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden text-[13px]">
      {/* Source Switcher */}
      <div className="border-b border-[#3d3a37] bg-[#211f1c] p-3 space-y-2">
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { id: 'local' as const, label: 'Local DB', icon: Database },
            { id: 'masters' as const, label: 'Masters', icon: Trophy },
            { id: 'lichess' as const, label: 'Lichess', icon: Globe },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = explorerSource === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setExplorerSource(tab.id, currentFen)}
                className={`flex items-center justify-center gap-1.5 rounded py-2 text-[13px] font-bold transition-colors ${
                  active
                    ? 'bg-[#81b64c] text-white'
                    : 'bg-[#2b2926] text-[#bababa] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {explorerSource === 'local' && (
          <div className="flex items-center gap-1.5">
            {databases.length > 0 ? (
              <select
                value={explorerDatabaseId ?? ''}
                onChange={(e) =>
                  setExplorerDatabaseId(e.target.value, currentFen)
                }
                className="w-full rounded border border-[#3d3a37] bg-[#262421] px-3 py-2 text-[13px] font-semibold text-white focus:border-[#81b64c] focus:outline-none"
              >
                {databases.map((db) => (
                  <option key={db.id} value={db.id}>
                    {db.name} ({db.gameCount} games)
                  </option>
                ))}
              </select>
            ) : isTauri() ? (
              <button
                type="button"
                onClick={() => void createDatabase('Master Classics', true)}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-dashed border-[#81b64c]/60 bg-[#262421] py-2 text-[13px] font-bold text-[#95bb4a] hover:bg-[#2f2d2a]"
              >
                <Sparkles className="h-4 w-4" />
                Create Master Classics Local DB
              </button>
            ) : (
              <div className="text-[12px] text-[#8b8987]">
                Local DBs require desktop mode.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
        {/* Syzygy 7-man Tablebase */}
        {pieceCount <= 7 && (
          <div className="rounded border border-[#45423e] bg-[#211f1c] p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-extrabold uppercase tracking-wider text-[10.5px] text-[#81b64c]">
                Syzygy 7-Man Tablebase
              </span>
              {loadingTablebase ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#81b64c]" />
              ) : tablebaseData ? (
                <span className="rounded bg-[#2f2d2a] px-1.5 py-0.5 text-[10.5px] font-bold uppercase text-white tabular-nums">
                  {tablebaseData.category}
                  {tablebaseData.dtz !== null ? ` · DTZ ${tablebaseData.dtz}` : ''}
                </span>
              ) : null}
            </div>

            {tablebaseData && tablebaseData.moves.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tablebaseData.moves.slice(0, 8).map((m) => (
                  <button
                    key={m.uci}
                    type="button"
                    onMouseEnter={() => setHoverPreviewUci(m.uci)}
                    onMouseLeave={() => setHoverPreviewUci(null)}
                    onClick={() => {
                      const parsed = parseUciMove(m.uci);
                      if (parsed) {
                        setHoverPreviewUci(null);
                        makeMove(parsed.from, parsed.to, parsed.promotion, true);
                      }
                    }}
                    className="rounded border border-[#3d3a37] bg-[#2a2825] px-2 py-1 text-[11px] font-bold text-white hover:border-[#81b64c]"
                  >
                    {m.san}{' '}
                    <span className="text-[10px] font-normal text-[#9b9892]">
                      ({m.category})
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Loading or Empty */}
        {loadingExplorer ? (
          <div className="space-y-3 py-2">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#9b9892]">
              <Loader2 className="h-4 w-4 animate-spin text-[#81b64c]" />
              <span>Searching positions...</span>
            </div>
            <SkeletonRows count={6} heightClass="h-8" />
          </div>
        ) : !explorerData ? (
          <div className="py-10 text-center text-[#8b8987]">
            {explorerSource === 'local'
              ? 'Select or create a local database to explore.'
              : 'Connect in the Gambit desktop app to query live Masters & Lichess data.'}
          </div>
        ) : (
          <>
            {/* Opening summary */}
            {(explorerData.openingName || explorerData.totalGames > 0) && (
              <div className="rounded border border-[#3d3a37] bg-[#211f1c] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 font-bold text-white">
                    <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#81b64c]" />
                    <span className="truncate">
                      {explorerData.openingEco
                        ? `${explorerData.openingEco} · `
                        : ''}
                      {explorerData.openingName ?? 'Position Stats'}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] font-semibold text-[#9b9892] tabular-nums">
                    {formatGameCount(explorerData.totalGames)} games
                  </span>
                </div>
                {explorerData.totalGames > 0 &&
                  renderWdlBar(
                    explorerData.white,
                    explorerData.draws,
                    explorerData.black
                  )}
              </div>
            )}

            {/* Move Continuations Table */}
            {explorerData.moves.length === 0 ? (
              <div className="py-6 text-center text-[#8b8987]">
                No games found in this source for the current position.
              </div>
            ) : (
              <div className="overflow-hidden rounded border border-[#3d3a37] bg-[#211f1c]">
                <div className="grid grid-cols-[72px_62px_1fr] border-b border-[#3d3a37] bg-[#1b1a18] px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
                  <span>Move</span>
                  <span className="text-right pr-2">Games</span>
                  <span>W / D / B</span>
                </div>
                <div className="divide-y divide-[#2d2b28]">
                  {explorerData.moves.map((m) => (
                    <button
                      key={m.uci}
                      type="button"
                      onMouseEnter={() => setHoverPreviewUci(m.uci)}
                      onMouseLeave={() => setHoverPreviewUci(null)}
                      onClick={() => {
                        const parsed = parseUciMove(m.uci);
                        if (parsed) {
                          setHoverPreviewUci(null);
                          makeMove(
                            parsed.from,
                            parsed.to,
                            parsed.promotion,
                            true
                          );
                        }
                      }}
                      className="grid w-full grid-cols-[72px_62px_1fr] items-center px-3 py-2 text-left text-[13.5px] transition-colors hover:bg-[#2c2a26]"
                    >
                      <span className="font-bold text-white">{m.san}</span>
                      <span className="pr-2 text-right text-[12px] font-semibold text-[#bababa] tabular-nums">
                        {formatGameCount(m.total)}
                      </span>
                      {renderWdlBar(m.white, m.draws, m.black)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Top Games */}
            {explorerData.topGames.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#8b8987]">
                  Notable Games
                </div>
                {explorerData.topGames.map((g) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-2 rounded border border-[#3d3a37] bg-[#211f1c] p-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold text-white">
                        {g.white} vs {g.black}
                      </div>
                      <div className="text-[11.5px] text-[#9b9892] tabular-nums">
                        {g.result}
                        {g.year ? ` · ${g.year}` : ''}
                        {g.whiteElo && g.blackElo
                          ? ` · ${g.whiteElo}/${g.blackElo}`
                          : ''}
                      </div>
                    </div>
                    {g.pgn && (
                      <button
                        type="button"
                        onClick={() =>
                          addTab({
                            type: 'pgn',
                            data: g.pgn!,
                            title: `${g.white} vs ${g.black}`,
                          })
                        }
                        title="Open in Analysis Board"
                        className="shrink-0 rounded bg-[#2f2d2a] p-2 text-[#81b64c] hover:bg-[#3d3a37]"
                      >
                        <Compass className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
