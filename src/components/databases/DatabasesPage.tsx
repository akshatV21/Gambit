import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Compass,
  Crosshair,
  Database,
  FileUp,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  SearchCheck,
  Sparkles,
  Swords,
  Trash2,
} from 'lucide-react';
import {
  computeWdlPercents,
  formatFileSize,
  formatGameCount,
} from '@/core/explorerUtils';
import { isTauri } from '@/core/tauriBridge';
import { SkeletonRows } from '@/components/ui/LoadingState';
import { useDatabaseStore } from '@/stores/useDatabaseStore';
import { useMiddlegameStore } from '@/stores/useMiddlegameStore';
import { useReviewStore } from '@/stores/useReviewStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

type DbWorkspaceTab = 'browser' | 'analytics';

export const DatabasesPage: React.FC = () => {
  const [newDbName, setNewDbName] = useState('');
  const [rightTab, setRightTab] = useState<DbWorkspaceTab>('browser');
  const [statsQuery, setStatsQuery] = useState('');

  const databases = useDatabaseStore((s) => s.databases);
  const selectedDatabaseId = useDatabaseStore((s) => s.selectedDatabaseId);
  const loadingDatabases = useDatabaseStore((s) => s.loadingDatabases);
  const importing = useDatabaseStore((s) => s.importing);
  const importProgress = useDatabaseStore((s) => s.importProgress);
  const lastImportMessage = useDatabaseStore((s) => s.lastImportMessage);
  const filter = useDatabaseStore((s) => s.filter);
  const filterByBoardPosition = useDatabaseStore(
    (s) => s.filterByBoardPosition
  );
  const games = useDatabaseStore((s) => s.games);
  const totalMatching = useDatabaseStore((s) => s.totalMatching);
  const loadingGames = useDatabaseStore((s) => s.loadingGames);
  const playerStats = useDatabaseStore((s) => s.playerStats);
  const loadingStats = useDatabaseStore((s) => s.loadingStats);
  const error = useDatabaseStore((s) => s.error);

  const loadDatabases = useDatabaseStore((s) => s.loadDatabases);
  const selectDatabase = useDatabaseStore((s) => s.selectDatabase);
  const createDatabase = useDatabaseStore((s) => s.createDatabase);
  const removeDatabase = useDatabaseStore((s) => s.removeDatabase);
  const importPgnFileToSelected = useDatabaseStore(
    (s) => s.importPgnFileToSelected
  );
  const importSyncedToSelected = useDatabaseStore(
    (s) => s.importSyncedToSelected
  );
  const setFilter = useDatabaseStore((s) => s.setFilter);
  const setFilterByBoardPosition = useDatabaseStore(
    (s) => s.setFilterByBoardPosition
  );
  const searchGames = useDatabaseStore((s) => s.searchGames);
  const fetchGamePgn = useDatabaseStore((s) => s.fetchGamePgn);
  const fetchPlayerStats = useDatabaseStore((s) => s.fetchPlayerStats);
  const clearError = useDatabaseStore((s) => s.clearError);

  const analysisTabs = useWorkspaceStore((s) => s.tabs);
  const activeAnalysisTabId = useWorkspaceStore((s) => s.activeTabId);
  const addAnalysisTab = useWorkspaceStore((s) => s.addTab);
  const setActiveSection = useWorkspaceStore((s) => s.setActiveSection);

  const loadPgnForReview = useReviewStore((s) => s.loadPgnForReview);
  const loadMiddlegameFromPgn = useMiddlegameStore(
    (s) => s.loadMiddlegameFromPgn
  );

  const activeAnalysisTab =
    analysisTabs.find((t) => t.id === activeAnalysisTabId) ?? analysisTabs[0];
  const activeBoardFen =
    activeAnalysisTab?.tree.nodes[activeAnalysisTab.tree.currentNodeId]?.fen;

  useEffect(() => {
    void loadDatabases();
  }, [loadDatabases]);

  const selectedDb =
    databases.find((d) => d.id === selectedDatabaseId) ?? null;

  const handleCreateDb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDbName.trim()) return;
    await createDatabase(newDbName.trim(), false);
    setNewDbName('');
  };

  const handleOpenInAnalysis = async (
    gameId: number,
    white: string,
    black: string
  ) => {
    const pgn = await fetchGamePgn(gameId);
    if (pgn) {
      addAnalysisTab({ type: 'pgn', data: pgn, title: `${white} vs ${black}` });
    }
  };

  const handleOpenInReview = async (gameId: number) => {
    const pgn = await fetchGamePgn(gameId);
    if (pgn) {
      loadPgnForReview(pgn, null);
      setActiveSection('review');
    }
  };

  const handlePracticeMiddlegame = async (
    gameId: number,
    white: string,
    black: string,
    opening: string | null
  ) => {
    const pgn = await fetchGamePgn(gameId);
    if (pgn) {
      await loadMiddlegameFromPgn(pgn, { white, black, opening });
      setActiveSection('middlegame');
    }
  };

  const pageSize = filter.limit ?? 50;
  const offset = filter.offset ?? 0;

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden p-4 gap-4">
      {/* Left Sidebar: Databases & Importer */}
      <div className="flex w-[340px] shrink-0 flex-col overflow-hidden rounded-[6px] border border-[#3d3a37] bg-[#262421]">
        <div className="border-b border-[#3d3a37] bg-[#211f1c] px-4 py-3">
          <div className="flex items-center gap-2">
            <Database className="h-4.5 w-4.5 text-[#81b64c]" />
            <h1 className="text-[15px] font-extrabold text-white">
              Local Databases
            </h1>
          </div>
          <p className="mt-0.5 text-[12px] text-[#9b9892]">
            Zobrist-indexed SQLite archives for instant position search.
          </p>
        </div>

        {/* Create New Database */}
        <div className="border-b border-[#3d3a37] bg-[#211f1c] p-3 space-y-2">
          <form onSubmit={(e) => void handleCreateDb(e)} className="flex gap-1.5">
            <input
              type="text"
              value={newDbName}
              onChange={(e) => setNewDbName(e.target.value)}
              placeholder="New database name..."
              className="min-w-0 flex-1 rounded border border-[#3d3a37] bg-[#262421] px-3 py-2 text-[13px] text-white placeholder-[#706d69] focus:border-[#81b64c] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newDbName.trim() || !isTauri()}
              className="inline-flex items-center gap-1 rounded bg-[#81b64c] px-3.5 py-2 text-[13px] font-bold text-white hover:bg-[#95bb4a] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Create
            </button>
          </form>

          <button
            type="button"
            disabled={!isTauri()}
            onClick={() => void createDatabase('Master Classics', true)}
            className="flex w-full items-center justify-center gap-1.5 rounded border border-[#45423e] bg-[#2b2926] py-2 text-[13px] font-semibold text-[#95bb4a] hover:border-[#81b64c] hover:text-white disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            Install Master Classics Pack
          </button>
        </div>

        {/* Database List */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          {loadingDatabases && databases.length === 0 ? (
            <SkeletonRows count={4} heightClass="h-14" />
          ) : databases.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[#8b8987]">
              No local databases yet. Create one above or install the Master
              Classics Pack.
            </div>
          ) : (
            databases.map((db) => {
              const active = db.id === selectedDatabaseId;
              return (
                <div
                  key={db.id}
                  onClick={() => selectDatabase(db.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') selectDatabase(db.id);
                  }}
                  className={`cursor-pointer rounded border p-3 transition-colors ${
                    active
                      ? 'border-[#81b64c] bg-[#302e2b]'
                      : 'border-[#3d3a37] bg-[#211f1c] hover:border-[#55514b]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13.5px] font-bold text-white">
                      {db.name}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void removeDatabase(db.id);
                      }}
                      title="Delete Database"
                      className="rounded p-1.5 text-[#8b8987] hover:bg-[#3d3a37] hover:text-[#fa6455]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[12px] text-[#9b9892] tabular-nums">
                    <span>{formatGameCount(db.gameCount)} games</span>
                    <span>{formatFileSize(db.fileSizeBytes)}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Import Actions for Selected DB */}
        {selectedDb && (
          <div className="border-t border-[#3d3a37] bg-[#211f1c] p-3 space-y-2">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#8b8987]">
              Import Into &quot;{selectedDb.name}&quot;
            </div>

            {importing ? (
              <div className="flex items-center gap-2 rounded bg-[#2b2926] px-3 py-2 text-xs font-semibold text-[#95bb4a]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>
                  Importing...{' '}
                  {importProgress ? `${importProgress.importedGames} games` : ''}
                </span>
              </div>
            ) : (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => void importPgnFileToSelected()}
                  className="flex w-full items-center justify-center gap-1.5 rounded bg-[#81b64c] py-2 text-[13px] font-bold text-white hover:bg-[#95bb4a]"
                >
                  <FileUp className="h-4 w-4" />
                  Import .PGN File...
                </button>
                <button
                  type="button"
                  onClick={() => void importSyncedToSelected(null)}
                  className="flex w-full items-center justify-center gap-1.5 rounded bg-[#2f2d2a] py-2 text-[13px] font-semibold text-[#e2dfd9] hover:bg-[#3d3a37]"
                >
                  <RefreshCw className="h-4 w-4 text-[#81b64c]" />
                  Index My Synced Games
                </button>
              </div>
            )}

            {lastImportMessage && (
              <div className="rounded bg-[#81b64c]/15 px-2.5 py-1.5 text-[11px] text-[#a7dc72]">
                {lastImportMessage}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Workspace: Game Browser & Player Analytics */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[6px] border border-[#3d3a37] bg-[#262421]">
        {/* Header Tabs */}
        <div className="flex items-center justify-between border-b border-[#3d3a37] bg-[#211f1c] px-4">
          <div className="flex items-center gap-4 text-[13px] font-bold">
            <button
              type="button"
              onClick={() => setRightTab('browser')}
              className={`flex items-center gap-1.5 border-b-2 py-3 transition-colors ${
                rightTab === 'browser'
                  ? 'border-[#81b64c] text-white'
                  : 'border-transparent text-[#8b8987] hover:text-white'
              }`}
            >
              <Search className="h-4 w-4" />
              Game Browser
              {selectedDb && (
                <span className="rounded bg-[#2f2d2a] px-2 py-0.5 text-[11px] text-[#bababa] tabular-nums">
                  {totalMatching}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setRightTab('analytics')}
              className={`flex items-center gap-1.5 border-b-2 py-3 transition-colors ${
                rightTab === 'analytics'
                  ? 'border-[#81b64c] text-white'
                  : 'border-transparent text-[#8b8987] hover:text-white'
              }`}
            >
              <BarChart3 className="h-4 w-4" />
              Player Analytics
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-4 mt-3 flex items-center justify-between rounded bg-[#fa412d]/15 px-3 py-2 text-xs text-[#ff8678]">
            <span>{error}</span>
            <button type="button" onClick={clearError} className="font-bold underline">
              Dismiss
            </button>
          </div>
        )}

        {rightTab === 'browser' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Search & Position Filter Toolbar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void searchGames(activeBoardFen);
              }}
              className="flex flex-wrap items-center gap-2 border-b border-[#3d3a37] bg-[#24221f] p-3 text-[13px]"
            >
              <input
                type="text"
                value={filter.player ?? ''}
                onChange={(e) => setFilter({ player: e.target.value })}
                placeholder="Player name..."
                className="w-40 rounded border border-[#3d3a37] bg-[#211f1c] px-3 py-2 text-white placeholder-[#706d69] focus:border-[#81b64c] focus:outline-none"
              />
              <select
                value={filter.color ?? 'any'}
                onChange={(e) => setFilter({ color: e.target.value })}
                className="rounded border border-[#3d3a37] bg-[#211f1c] px-2.5 py-2 font-semibold text-[#e2dfd9]"
              >
                <option value="any">Either Color</option>
                <option value="white">As White</option>
                <option value="black">As Black</option>
              </select>
              <input
                type="text"
                value={filter.eco ?? ''}
                onChange={(e) => setFilter({ eco: e.target.value })}
                placeholder="ECO / Opening..."
                className="w-36 rounded border border-[#3d3a37] bg-[#211f1c] px-3 py-2 text-white placeholder-[#706d69] focus:border-[#81b64c] focus:outline-none"
              />
              <select
                value={filter.result ?? 'all'}
                onChange={(e) => setFilter({ result: e.target.value })}
                className="rounded border border-[#3d3a37] bg-[#211f1c] px-2.5 py-2 font-semibold text-[#e2dfd9]"
              >
                <option value="all">All Results</option>
                <option value="1-0">1-0</option>
                <option value="0-1">0-1</option>
                <option value="1/2-1/2">1/2-1/2</option>
              </select>

              <button
                type="button"
                onClick={() =>
                  setFilterByBoardPosition(!filterByBoardPosition, activeBoardFen)
                }
                title="Filter games reaching the position currently on the Analysis Board"
                className={`inline-flex items-center gap-1.5 rounded border px-3 py-2 font-bold transition-colors ${
                  filterByBoardPosition
                    ? 'border-[#81b64c] bg-[#81b64c]/20 text-[#95bb4a]'
                    : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                }`}
              >
                <Crosshair className="h-4 w-4" />
                Board Position
              </button>

              <button
                type="submit"
                className="ml-auto inline-flex items-center gap-1.5 rounded bg-[#81b64c] px-4 py-2 font-bold text-white hover:bg-[#95bb4a]"
              >
                <Search className="h-4 w-4" />
                Search
              </button>
            </form>

            {/* Games Table */}
            <div className="flex-1 overflow-y-auto">
              {!selectedDb ? (
                <div className="py-16 text-center text-sm text-[#8b8987]">
                  Select or create a local database on the left to browse games.
                </div>
              ) : loadingGames ? (
                <div className="p-4 space-y-3">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-[#9b9892]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#81b64c]" />
                    Querying SQLite index...
                  </div>
                  <SkeletonRows count={8} heightClass="h-10" />
                </div>
              ) : games.length === 0 ? (
                <div className="py-16 text-center text-sm text-[#8b8987]">
                  No games match the current filters.
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead className="sticky top-0 bg-[#1e1c1a] text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
                    <tr>
                      <th className="px-3.5 py-2.5">White</th>
                      <th className="px-3.5 py-2.5">Black</th>
                      <th className="px-3.5 py-2.5 text-center">Res</th>
                      <th className="px-3.5 py-2.5">Opening</th>
                      <th className="px-3.5 py-2.5 text-right">Date</th>
                      <th className="px-3.5 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2d2b28]">
                    {games.map((g) => (
                      <tr
                        key={g.id}
                        className="transition-colors hover:bg-[#2c2a26]"
                      >
                        <td className="px-3.5 py-2.5 font-semibold text-white">
                          {g.white}
                          {g.whiteElo ? (
                            <span className="ml-1 text-[12px] font-normal text-[#8b8987] tabular-nums">
                              ({g.whiteElo})
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3.5 py-2.5 font-semibold text-[#e2dfd9]">
                          {g.black}
                          {g.blackElo ? (
                            <span className="ml-1 text-[12px] font-normal text-[#8b8987] tabular-nums">
                              ({g.blackElo})
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-bold text-[#bababa] tabular-nums">
                          {g.result}
                        </td>
                        <td className="max-w-[220px] truncate px-3.5 py-2.5 text-[#bababa]">
                          {g.eco ? (
                            <span className="mr-1.5 font-bold text-[#81b64c]">
                              {g.eco}
                            </span>
                          ) : null}
                          {g.opening || g.event}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-[#8b8987] tabular-nums">
                          {g.date}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleOpenInAnalysis(g.id, g.white, g.black)
                              }
                              title="Open in Analysis Board"
                              className="rounded bg-[#2f2d2a] px-2.5 py-1.5 text-[12px] font-semibold text-[#e2dfd9] hover:bg-[#81b64c] hover:text-white"
                            >
                              <Compass className="inline h-3.5 w-3.5 mr-1" />
                              Analyze
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOpenInReview(g.id)}
                              title="Open in Game Review"
                              className="rounded bg-[#2f2d2a] px-2.5 py-1.5 text-[12px] font-semibold text-[#95bb4a] hover:bg-[#81b64c] hover:text-white"
                            >
                              <SearchCheck className="inline h-3.5 w-3.5 mr-1" />
                              Review
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handlePracticeMiddlegame(
                                  g.id,
                                  g.white,
                                  g.black,
                                  g.opening
                                )
                              }
                              title="Skip to Middlegame in Trainer"
                              className="rounded bg-[#2f2d2a] px-2.5 py-1.5 text-[12px] font-semibold text-sky-300 hover:bg-[#81b64c] hover:text-white"
                            >
                              <Swords className="inline h-3.5 w-3.5 mr-1" />
                              Middlegame
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Pagination Footer */}
            {totalMatching > pageSize && (
              <div className="flex items-center justify-between border-t border-[#3d3a37] bg-[#211f1c] px-4 py-2 text-xs text-[#bababa] tabular-nums">
                <span>
                  Showing {offset + 1}–{Math.min(offset + pageSize, totalMatching)}{' '}
                  of {totalMatching}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={offset === 0}
                    onClick={() => {
                      setFilter({ offset: Math.max(0, offset - pageSize) });
                      void searchGames(activeBoardFen);
                    }}
                    className="rounded bg-[#2f2d2a] px-2.5 py-1 font-semibold hover:bg-[#3d3a37] disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={offset + pageSize >= totalMatching}
                    onClick={() => {
                      setFilter({ offset: offset + pageSize });
                      void searchGames(activeBoardFen);
                    }}
                    className="rounded bg-[#2f2d2a] px-2.5 py-1 font-semibold hover:bg-[#3d3a37] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Player Analytics Tab */
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchPlayerStats(statsQuery);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={statsQuery}
                onChange={(e) => setStatsQuery(e.target.value)}
                placeholder="Enter player name (e.g. Kasparov, Carlsen)..."
                className="flex-1 rounded border border-[#3d3a37] bg-[#211f1c] px-3 py-2 text-xs text-white placeholder-[#706d69] focus:border-[#81b64c] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!selectedDb || !statsQuery.trim() || loadingStats}
                className="inline-flex items-center gap-1.5 rounded bg-[#81b64c] px-4 py-2 text-xs font-bold text-white hover:bg-[#95bb4a] disabled:opacity-50"
              >
                {loadingStats ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BarChart3 className="h-3.5 w-3.5" />
                )}
                Analyze Player
              </button>
            </form>

            {playerStats && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3">
                    <div className="text-[11px] font-bold uppercase text-[#8b8987]">
                      Total Games
                    </div>
                    <div className="mt-1 text-xl font-black text-white tabular-nums">
                      {playerStats.totalGames}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3">
                    <div className="text-[11px] font-bold uppercase text-[#8b8987]">
                      As White (W/D/L)
                    </div>
                    <div className="mt-1 text-sm font-bold text-white tabular-nums">
                      {playerStats.whiteWins} / {playerStats.whiteDraws} /{' '}
                      {playerStats.whiteLosses}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3">
                    <div className="text-[11px] font-bold uppercase text-[#8b8987]">
                      As Black (W/D/L)
                    </div>
                    <div className="mt-1 text-sm font-bold text-white tabular-nums">
                      {playerStats.blackWins} / {playerStats.blackDraws} /{' '}
                      {playerStats.blackLosses}
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  {[
                    {
                      title: 'Top Openings as White',
                      rows: playerStats.topOpeningsWhite,
                    },
                    {
                      title: 'Top Openings as Black',
                      rows: playerStats.topOpeningsBlack,
                    },
                  ].map((panel) => (
                    <div
                      key={panel.title}
                      className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3 space-y-2"
                    >
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#8b8987]">
                        {panel.title}
                      </h3>
                      {panel.rows.length === 0 ? (
                        <div className="py-4 text-xs text-[#706d69]">
                          No games found.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {panel.rows.map((r) => {
                            const pcts = computeWdlPercents(
                              r.wins,
                              r.draws,
                              r.losses
                            );
                            return (
                              <div key={`${r.eco}-${r.opening}`} className="text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="truncate font-semibold text-white">
                                    <span className="mr-1.5 text-[#81b64c]">
                                      {r.eco}
                                    </span>
                                    {r.opening}
                                  </span>
                                  <span className="shrink-0 text-[11px] text-[#bababa] tabular-nums">
                                    {r.games} ({Math.round(pcts.whitePct)}% W)
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
