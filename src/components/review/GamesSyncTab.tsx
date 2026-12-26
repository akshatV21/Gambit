import React, { useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Loader2,
  RefreshCw,
  Search,
  SearchCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { getSyncedGame, isTauri } from '@/core/tauriBridge';
import { SkeletonRows } from '@/components/ui/LoadingState';
import { useReviewStore } from '@/stores/useReviewStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

interface GamesSyncTabProps {
  onOpenedGame: () => void;
}

export const GamesSyncTab: React.FC<GamesSyncTabProps> = ({ onOpenedGame }) => {
  const [platform, setPlatform] = useState<'chesscom' | 'lichess'>('chesscom');
  const [username, setUsername] = useState('');

  const accounts = useReviewStore((s) => s.accounts);
  const selectedAccountId = useReviewStore((s) => s.selectedAccountId);
  const syncedGames = useReviewStore((s) => s.syncedGames);
  const loadingAccounts = useReviewStore((s) => s.loadingAccounts);
  const loadingSyncedGames = useReviewStore((s) => s.loadingSyncedGames);
  const timeClassFilter = useReviewStore((s) => s.timeClassFilter);
  const searchQuery = useReviewStore((s) => s.searchQuery);
  const syncingAccountId = useReviewStore((s) => s.syncingAccountId);
  const syncProgress = useReviewStore((s) => s.syncProgress);
  const addingAccount = useReviewStore((s) => s.addingAccount);

  const setSelectedAccountId = useReviewStore((s) => s.setSelectedAccountId);
  const setTimeClassFilter = useReviewStore((s) => s.setTimeClassFilter);
  const setSearchQuery = useReviewStore((s) => s.setSearchQuery);
  const connectAccount = useReviewStore((s) => s.connectAccount);
  const syncAccountNow = useReviewStore((s) => s.syncAccountNow);
  const removeAccount = useReviewStore((s) => s.removeAccount);
  const openSyncedGameForReview = useReviewStore(
    (s) => s.openSyncedGameForReview
  );

  const addAnalysisTab = useWorkspaceStore((s) => s.addTab);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || addingAccount) return;
    await connectAccount(platform, username.trim());
    setUsername('');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Connect Account Form */}
      <form
        onSubmit={(e) => void handleAdd(e)}
        className="border-b border-[#3d3a37] bg-[#211f1c] p-3 space-y-2"
      >
        <div className="grid grid-cols-2 gap-1.5 text-[13px] font-bold">
          <button
            type="button"
            onClick={() => setPlatform('chesscom')}
            className={`rounded py-2 transition-colors ${
              platform === 'chesscom'
                ? 'bg-[#81b64c] text-white'
                : 'bg-[#2b2926] text-[#bababa] hover:text-white'
            }`}
          >
            Chess.com
          </button>
          <button
            type="button"
            onClick={() => setPlatform('lichess')}
            className={`rounded py-2 transition-colors ${
              platform === 'lichess'
                ? 'bg-[#81b64c] text-white'
                : 'bg-[#2b2926] text-[#bababa] hover:text-white'
            }`}
          >
            Lichess
          </button>
        </div>

        <div className="flex gap-1.5">
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={
              platform === 'chesscom'
                ? 'Chess.com username (e.g. Hikaru)'
                : 'Lichess username'
            }
            className="min-w-0 flex-1 rounded border border-[#3d3a37] bg-[#262421] px-3 py-2 text-[13px] text-white placeholder-[#706d69] focus:border-[#81b64c] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!username.trim() || addingAccount || !isTauri()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded bg-[#81b64c] px-3.5 py-2 text-[13px] font-bold text-white transition-colors hover:bg-[#95bb4a] disabled:opacity-50"
          >
            {addingAccount ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            Link
          </button>
        </div>
      </form>

      {/* Connected Accounts Strip */}
      {loadingAccounts && accounts.length === 0 ? (
        <div className="border-b border-[#3d3a37] bg-[#24221f] p-3">
          <SkeletonRows count={2} heightClass="h-12" />
        </div>
      ) : accounts.length > 0 ? (
        <div className="border-b border-[#3d3a37] bg-[#24221f] p-2.5 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
            <span>Linked Accounts ({accounts.length})</span>
            {selectedAccountId && (
              <button
                type="button"
                onClick={() => setSelectedAccountId(null)}
                className="text-[#81b64c] hover:underline"
              >
                Show All
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            {accounts.map((acc) => {
              const isSyncing = syncingAccountId === acc.id;
              const isSel = selectedAccountId === acc.id;
              return (
                <div
                  key={acc.id}
                  onClick={() =>
                    setSelectedAccountId(isSel ? null : acc.id)
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setSelectedAccountId(isSel ? null : acc.id);
                    }
                  }}
                  className={`cursor-pointer rounded border p-2.5 transition-colors ${
                    isSel
                      ? 'border-[#81b64c] bg-[#2e2c28]'
                      : 'border-[#3d3a37] bg-[#211f1c] hover:border-[#55514b]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-[#383531] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#e2dfd9]">
                          {acc.platform === 'chesscom' ? 'Chess.com' : 'Lichess'}
                        </span>
                        <span className="truncate text-[13.5px] font-bold text-white">
                          {acc.username}
                        </span>
                        <span className="text-[12px] text-[#8b8987] tabular-nums">
                          ({acc.gameCount})
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-2 text-[11.5px] text-[#9b9892] tabular-nums">
                        {acc.ratings.rapid && <span>Rapid {acc.ratings.rapid}</span>}
                        {acc.ratings.blitz && <span>Blitz {acc.ratings.blitz}</span>}
                        {acc.ratings.bullet && <span>Bullet {acc.ratings.bullet}</span>}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={(e) => {
                          e.stopPropagation();
                          void syncAccountNow(acc.id);
                        }}
                        title="Sync recent games"
                        className="rounded p-2 text-[#bababa] hover:bg-[#383531] hover:text-[#81b64c]"
                      >
                        <RefreshCw
                          className={`h-4 w-4 ${isSyncing ? 'animate-spin text-[#81b64c]' : ''}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void removeAccount(acc.id);
                        }}
                        title="Remove account"
                        className="rounded p-2 text-[#bababa] hover:bg-[#383531] hover:text-[#fa6455]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {isSyncing && syncProgress && (
                    <div className="mt-1.5 text-[11.5px] text-[#95bb4a] tabular-nums">
                      Syncing... {syncProgress.fetchedGames} games fetched
                      {syncProgress.archivesTotal > 0
                        ? ` (${syncProgress.archivesDone}/${syncProgress.archivesTotal} months)`
                        : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Filters */}
      <div className="flex items-center gap-1.5 border-b border-[#3d3a37] bg-[#211f1c] px-3 py-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#706d69]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter player or opening..."
            className="w-full rounded border border-[#3d3a37] bg-[#262421] py-1.5 pl-8 pr-2.5 text-[13px] text-white placeholder-[#706d69] focus:border-[#81b64c] focus:outline-none"
          />
        </div>
        <select
          value={timeClassFilter}
          onChange={(e) => setTimeClassFilter(e.target.value)}
          className="rounded border border-[#3d3a37] bg-[#262421] px-2.5 py-1.5 text-[13px] font-semibold text-[#d8d5cf] focus:border-[#81b64c] focus:outline-none"
        >
          <option value="all">All</option>
          <option value="rapid">Rapid</option>
          <option value="blitz">Blitz</option>
          <option value="bullet">Bullet</option>
        </select>
      </div>

      {/* Games List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {loadingSyncedGames ? (
          <SkeletonRows count={5} heightClass="h-20" />
        ) : syncedGames.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[#8b8987]">
            {isTauri()
              ? 'Link a Chess.com or Lichess username above to download and review your games locally.'
              : 'Account syncing runs inside the Gambit desktop app.'}
          </div>
        ) : (
          syncedGames.map((g) => (
            <div
              key={g.id}
              className="rounded border border-[#3d3a37] bg-[#211f1c] p-3 transition-colors hover:border-[#55514b]"
            >
              <div className="flex items-center justify-between gap-2 text-[13.5px]">
                <div className="min-w-0 font-bold text-white truncate">
                  {g.white}
                  {g.whiteElo ? (
                    <span className="ml-1 font-normal text-[#8b8987] tabular-nums">
                      ({g.whiteElo})
                    </span>
                  ) : null}{' '}
                  <span className="text-[#706d69]">vs</span> {g.black}
                  {g.blackElo ? (
                    <span className="ml-1 font-normal text-[#8b8987] tabular-nums">
                      ({g.blackElo})
                    </span>
                  ) : null}
                </div>
                <span className="shrink-0 rounded bg-[#2f2d2a] px-2 py-0.5 text-[11.5px] font-extrabold text-[#e2dfd9] tabular-nums">
                  {g.result}
                </span>
              </div>

              <div className="mt-1 flex items-center justify-between gap-2 text-[12px] text-[#9b9892]">
                <span className="truncate">
                  <span className="capitalize">{g.timeClass}</span>
                  {g.openingName ? ` · ${g.openingName}` : ''}
                </span>
                <span className="shrink-0 tabular-nums">
                  {g.playedAt > 0
                    ? new Date(g.playedAt * 1000).toLocaleDateString()
                    : ''}
                </span>
              </div>

              {g.hasReview && (
                <div className="mt-1.5 flex items-center gap-2 text-[11.5px] font-bold text-[#95bb4a] tabular-nums">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    Reviewed · W {g.whiteAccuracy?.toFixed(1)}% / B{' '}
                    {g.blackAccuracy?.toFixed(1)}%
                  </span>
                </div>
              )}

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void openSyncedGameForReview(g.id, !g.hasReview);
                    onOpenedGame();
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-[#81b64c] py-1.5 text-[12.5px] font-bold text-white transition-colors hover:bg-[#95bb4a]"
                >
                  <SearchCheck className="h-4 w-4" />
                  {g.hasReview ? 'Open Review' : 'Review'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const full = await getSyncedGame(g.id);
                    if (full) {
                      addAnalysisTab({
                        type: 'pgn',
                        data: full.pgn,
                        title: `${full.white} vs ${full.black}`,
                      });
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded bg-[#2f2d2a] px-3 py-1.5 text-[12.5px] font-semibold text-[#d8d5cf] hover:bg-[#3d3a37] hover:text-white"
                  title="Open in Analysis Board"
                >
                  <Compass className="h-4 w-4" />
                  Analyze
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
