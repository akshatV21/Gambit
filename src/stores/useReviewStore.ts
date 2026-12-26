import { Chess } from 'chess.js';
import { create } from 'zustand';
import { CLASSIFICATION_META } from '@/core/classificationMeta';
import {
  exportTreeToPgn,
  goToEnd,
  goToStart,
  navigateTo,
  parsePgnToTree,
  playMove,
  stepBackward,
  stepForward,
} from '@/core/moveTree';
import { SAMPLE_GAMES } from '@/core/sampleGames';
import { soundEngine } from '@/core/soundEngine';
import {
  addAccount,
  cancelGameReview,
  deleteAccount,
  getAccountStats,
  getSyncedGame,
  listAccounts,
  listSyncedGames,
  onReviewProgress,
  onSyncProgress,
  runGameReview,
  savePreference,
  syncAccount,
} from '@/core/tauriBridge';
import type {
  AccountDetailedStats,
  AccountInfo,
  BoardShape,
  Color,
  GameReviewResult,
  MoveNode,
  MoveTreeState,
  PieceSymbol,
  ReviewedMove,
  ReviewProgressEvent,
  Square,
  SyncedGameSummary,
  SyncProgressEvent,
} from '@/core/types';

let reviewSeq = 0;
let reviewListenersReady = false;

function buildPlyNodeMap(tree: MoveTreeState): Record<number, string> {
  const map: Record<number, string> = {};
  let cursor = tree.nodes[tree.rootId];
  let ply = 0;
  if (cursor) map[0] = cursor.id;
  while (cursor && cursor.childrenIds.length > 0) {
    ply += 1;
    const next = tree.nodes[cursor.childrenIds[0]];
    if (!next) break;
    map[ply] = next.id;
    cursor = next;
  }
  return map;
}

function playNodeSound(tree: MoveTreeState) {
  const node = tree.nodes[tree.currentNodeId];
  if (!node || node.id === tree.rootId) return;
  if (node.isCheckmate) soundEngine.play('gameEnd');
  else if (node.isCheck) soundEngine.play('check');
  else if (node.promotion) soundEngine.play('promote');
  else if (node.flags.includes('k') || node.flags.includes('q'))
    soundEngine.play('castle');
  else if (node.capturedPiece || node.flags.includes('c') || node.flags.includes('e'))
    soundEngine.play('capture');
  else soundEngine.play('move');
}

export type DateRangePreset = '7d' | '30d' | '90d' | '1y' | 'all' | 'custom';

function computeDateBounds(
  preset: DateRangePreset,
  customFrom: string,
  customTo: string
): { fromTs: number | null; toTs: number | null } {
  if (preset === 'all') {
    return { fromTs: null, toTs: null };
  }
  if (preset === 'custom') {
    let fromTs: number | null = null;
    let toTs: number | null = null;
    if (customFrom.trim()) {
      const ms = new Date(`${customFrom.trim()}T00:00:00`).getTime();
      if (!Number.isNaN(ms)) fromTs = Math.floor(ms / 1000);
    }
    if (customTo.trim()) {
      const ms = new Date(`${customTo.trim()}T23:59:59`).getTime();
      if (!Number.isNaN(ms)) toTs = Math.floor(ms / 1000);
    }
    return { fromTs, toTs };
  }

  const daysMap: Record<Exclude<DateRangePreset, 'all' | 'custom'>, number> = {
    '7d': 7,
    '30d': 30,
    '90d': 90,
    '1y': 365,
  };
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    fromTs: nowSec - daysMap[preset] * 86400,
    toTs: null,
  };
}

interface ReviewStore {
  accounts: AccountInfo[];
  selectedAccountId: string | null;
  syncedGames: SyncedGameSummary[];
  loadingAccounts: boolean;
  loadingSyncedGames: boolean;
  loadingMoreSyncedGames: boolean;
  hasMoreSyncedGames: boolean;
  timeClassFilter: string;
  searchQuery: string;
  syncingAccountId: string | null;
  syncProgress: SyncProgressEvent | null;
  addingAccount: boolean;
  syncingAll: boolean;
  startupSyncDone: boolean;
  fetchingLatestGame: boolean;
  hasUserLoadedGame: boolean;
  accountStats: AccountDetailedStats | null;
  loadingAccountStats: boolean;
  statsTimeClass: string;
  dateRangePreset: DateRangePreset;
  customFromDate: string;
  customToDate: string;

  activeGameId: string | null;
  activePgn: string;
  tree: MoveTreeState;
  plyToNodeId: Record<number, string>;
  orientation: Color;
  animateTransition: boolean;
  transientShapes: BoardShape[];

  review: GameReviewResult | null;
  reviewing: boolean;
  reviewProgress: ReviewProgressEvent | null;
  reviewDepth: number;
  showBestMoveOnBoard: boolean;

  retryMode: boolean;
  retryTargetPly: number | null;
  retryStatus: 'prompt' | 'correct' | 'wrong' | 'revealed';
  retryFeedback: string | null;
  retryShowHint: boolean;

  error: string | null;

  initListeners: () => Promise<void>;
  loadAccounts: () => Promise<void>;
  loadSyncedGames: () => Promise<void>;
  loadMoreSyncedGames: () => Promise<void>;
  setSelectedAccountId: (id: string | null) => void;
  setTimeClassFilter: (tc: string) => void;
  setSearchQuery: (q: string) => void;
  setReviewDepth: (depth: number) => void;
  setShowBestMoveOnBoard: (show: boolean) => void;
  setStatsTimeClass: (tc: string) => void;
  setDateRangePreset: (preset: DateRangePreset) => void;
  setCustomDateRange: (fromDate: string, toDate: string) => void;
  loadAccountStats: (accountId?: string | null, timeClass?: string) => Promise<void>;

  connectAccount: (platform: 'chesscom' | 'lichess', username: string) => Promise<void>;
  syncAccountNow: (accountId: string, fullHistory?: boolean) => Promise<void>;
  syncAllAccountsOnStartup: () => Promise<void>;
  removeAccount: (accountId: string) => Promise<void>;

  loadPgnForReview: (pgn: string, gameId?: string | null) => void;
  openSyncedGameForReview: (gameId: string, autoStartReview?: boolean) => Promise<void>;
  fetchAndReviewLatestGame: () => Promise<void>;
  startReview: (engineId?: string | null) => Promise<void>;
  stopReview: () => void;

  // Navigation & Free Exploration
  playReviewMove: (from: Square, to: Square, promotion?: PieceSymbol, animate?: boolean) => boolean;
  returnToMainline: () => void;
  goToPly: (ply: number) => void;
  goToNode: (nodeId: string) => void;
  stepNext: () => void;
  stepPrev: () => void;
  jumpStart: () => void;
  jumpEnd: () => void;
  jumpNextKeyMoment: () => void;
  flipBoard: () => void;
  toggleTransientShape: (shape: BoardShape) => void;
  clearTransientShapes: () => void;

  // Retry mistakes drill
  startRetryMistakes: () => void;
  attemptRetryMove: (from: Square, to: Square, promotion?: PieceSymbol) => boolean;
  revealRetryAnswer: () => void;
  nextRetryMistake: () => void;
  exitRetryMode: () => void;

  clearError: () => void;
}

const initialSample = SAMPLE_GAMES[0];
const initialTree = parsePgnToTree(initialSample.pgn);

export const useReviewStore = create<ReviewStore>((set, get) => ({
  accounts: [],
  selectedAccountId: null,
  syncedGames: [],
  loadingAccounts: false,
  loadingSyncedGames: false,
  loadingMoreSyncedGames: false,
  hasMoreSyncedGames: false,
  timeClassFilter: 'all',
  searchQuery: '',
  syncingAccountId: null,
  syncProgress: null,
  addingAccount: false,
  syncingAll: false,
  startupSyncDone: false,
  fetchingLatestGame: false,
  hasUserLoadedGame: false,
  accountStats: null,
  loadingAccountStats: false,
  statsTimeClass: 'all',
  dateRangePreset: 'all',
  customFromDate: '',
  customToDate: '',

  activeGameId: null,
  activePgn: initialSample.pgn,
  tree: initialTree,
  plyToNodeId: buildPlyNodeMap(initialTree),
  orientation: 'w',
  animateTransition: false,
  transientShapes: [],

  review: null,
  reviewing: false,
  reviewProgress: null,
  reviewDepth: 14,
  showBestMoveOnBoard: true,

  retryMode: false,
  retryTargetPly: null,
  retryStatus: 'prompt',
  retryFeedback: null,
  retryShowHint: false,

  error: null,

  initListeners: async () => {
    if (reviewListenersReady) return;
    reviewListenersReady = true;

    await onReviewProgress((prog) => {
      if (prog.reviewId !== reviewSeq) return;
      set({ reviewProgress: prog });
    });

    await onSyncProgress((prog) => {
      set({ syncProgress: prog });
    });
  },

  loadAccounts: async () => {
    set({ loadingAccounts: true });
    try {
      const accounts = await listAccounts();
      set({ accounts });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      set({ loadingAccounts: false });
    }
  },

  loadSyncedGames: async () => {
    const {
      selectedAccountId,
      timeClassFilter,
      searchQuery,
      dateRangePreset,
      customFromDate,
      customToDate,
    } = get();
    const { fromTs, toTs } = computeDateBounds(
      dateRangePreset,
      customFromDate,
      customToDate
    );
    const PAGE_SIZE = 200;
    set({ loadingSyncedGames: true });
    try {
      const syncedGames = await listSyncedGames({
        accountId: selectedAccountId,
        timeClass: timeClassFilter,
        search: searchQuery,
        fromTs,
        toTs,
        limit: PAGE_SIZE,
        offset: 0,
      });
      set({
        syncedGames,
        hasMoreSyncedGames: syncedGames.length === PAGE_SIZE,
      });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      set({ loadingSyncedGames: false });
    }
  },

  loadMoreSyncedGames: async () => {
    const {
      selectedAccountId,
      timeClassFilter,
      searchQuery,
      dateRangePreset,
      customFromDate,
      customToDate,
      syncedGames,
      loadingMoreSyncedGames,
      hasMoreSyncedGames,
    } = get();
    if (loadingMoreSyncedGames || !hasMoreSyncedGames) return;

    const { fromTs, toTs } = computeDateBounds(
      dateRangePreset,
      customFromDate,
      customToDate
    );
    const PAGE_SIZE = 200;
    set({ loadingMoreSyncedGames: true });
    try {
      const nextBatch = await listSyncedGames({
        accountId: selectedAccountId,
        timeClass: timeClassFilter,
        search: searchQuery,
        fromTs,
        toTs,
        limit: PAGE_SIZE,
        offset: syncedGames.length,
      });
      const seen = new Set(syncedGames.map((g) => g.id));
      const merged = [...syncedGames];
      for (const g of nextBatch) {
        if (!seen.has(g.id)) {
          seen.add(g.id);
          merged.push(g);
        }
      }
      set({
        syncedGames: merged,
        hasMoreSyncedGames: nextBatch.length === PAGE_SIZE,
      });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      set({ loadingMoreSyncedGames: false });
    }
  },

  setSelectedAccountId: (id) => {
    set({ selectedAccountId: id });
    void get().loadSyncedGames();
    void get().loadAccountStats(id, get().statsTimeClass);
  },

  setTimeClassFilter: (tc) => {
    set({ timeClassFilter: tc });
    void get().loadSyncedGames();
  },

  setSearchQuery: (q) => {
    set({ searchQuery: q });
    void get().loadSyncedGames();
  },

  setReviewDepth: (depth) => {
    set({ reviewDepth: depth });
    void savePreference('reviewDepth', JSON.stringify(depth));
  },

  setShowBestMoveOnBoard: (show) => {
    set({ showBestMoveOnBoard: show });
    void savePreference('showBestMoveOnBoard', JSON.stringify(show));
  },

  setStatsTimeClass: (tc) => {
    set({ statsTimeClass: tc });
    void get().loadAccountStats(get().selectedAccountId, tc);
  },

  setDateRangePreset: (preset) => {
    set({ dateRangePreset: preset });
    void get().loadAccountStats();
    void get().loadSyncedGames();
  },

  setCustomDateRange: (fromDate, toDate) => {
    set({
      dateRangePreset: 'custom',
      customFromDate: fromDate,
      customToDate: toDate,
    });
    void get().loadAccountStats();
    void get().loadSyncedGames();
  },

  loadAccountStats: async (accountId = get().selectedAccountId, timeClass = get().statsTimeClass) => {
    const { dateRangePreset, customFromDate, customToDate } = get();
    const { fromTs, toTs } = computeDateBounds(
      dateRangePreset,
      customFromDate,
      customToDate
    );
    set({ loadingAccountStats: true });
    try {
      const accountStats = await getAccountStats(
        accountId,
        timeClass,
        fromTs,
        toTs
      );
      set({ accountStats, loadingAccountStats: false });
    } catch (e) {
      set({
        loadingAccountStats: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  connectAccount: async (platform, username) => {
    set({ addingAccount: true, error: null });
    try {
      const account = await addAccount(platform, username);
      await get().loadAccounts();
      set({ addingAccount: false, selectedAccountId: account.id });
      await get().syncAccountNow(account.id, true);
    } catch (e) {
      set({
        addingAccount: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  syncAccountNow: async (accountId, fullHistory = false) => {
    set({ syncingAccountId: accountId, syncProgress: null, error: null });
    try {
      await syncAccount(accountId, fullHistory ? 0 : 3, fullHistory);
      await get().loadAccounts();
      await get().loadSyncedGames();
      await get().loadAccountStats();
      set({ syncingAccountId: null, syncProgress: null });
    } catch (e) {
      set({
        syncingAccountId: null,
        syncProgress: null,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  syncAllAccountsOnStartup: async () => {
    if (get().startupSyncDone || get().syncingAll) return;
    set({ startupSyncDone: true, syncingAll: true });
    try {
      const list = await listAccounts();
      set({ accounts: list });
      for (const acc of list) {
        try {
          set({ syncingAccountId: acc.id });
          await syncAccount(acc.id, 1);
        } catch {
          // Silently ignore transient offline failures on background startup sync
        }
      }
      await get().loadAccounts();
      await get().loadSyncedGames();
      await get().loadAccountStats();
    } finally {
      set({ syncingAll: false, syncingAccountId: null, syncProgress: null });
    }
  },

  removeAccount: async (accountId) => {
    try {
      await deleteAccount(accountId);
      const nextSelected =
        get().selectedAccountId === accountId ? null : get().selectedAccountId;
      set({ selectedAccountId: nextSelected });
      await get().loadAccounts();
      await get().loadSyncedGames();
      await get().loadAccountStats(nextSelected, get().statsTimeClass);
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    }
  },

  loadPgnForReview: (pgn, gameId = null) => {
    const parsed = parsePgnToTree(pgn);
    set({
      hasUserLoadedGame: true,
      activeGameId: gameId,
      activePgn: pgn,
      tree: parsed,
      plyToNodeId: buildPlyNodeMap(parsed),
      review: null,
      reviewing: false,
      reviewProgress: null,
      animateTransition: false,
      transientShapes: [],
      retryMode: false,
      retryTargetPly: null,
      error: null,
    });
  },

  openSyncedGameForReview: async (gameId, autoStartReview = false) => {
    set({ error: null });
    try {
      const full = await getSyncedGame(gameId);
      if (!full) return;

      const parsed = parsePgnToTree(full.pgn);
      let cachedReview: GameReviewResult | null = null;
      if (full.reviewJson) {
        try {
          cachedReview = JSON.parse(full.reviewJson) as GameReviewResult;
        } catch {
          cachedReview = null;
        }
      }

      // Orient board toward the synced account's side if recognizable
      const acc = get().accounts.find((a) => a.id === full.accountId);
      let orientation: Color = 'w';
      if (
        acc &&
        full.black.toLowerCase() === acc.username.toLowerCase()
      ) {
        orientation = 'b';
      }

      set({
        hasUserLoadedGame: true,
        activeGameId: full.id,
        activePgn: full.pgn,
        tree: parsed,
        plyToNodeId: buildPlyNodeMap(parsed),
        orientation,
        review: cachedReview,
        reviewing: false,
        reviewProgress: null,
        animateTransition: false,
        transientShapes: [],
        retryMode: false,
        retryTargetPly: null,
      });

      if (!cachedReview && autoStartReview) {
        await get().startReview();
      }
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    }
  },

  fetchAndReviewLatestGame: async () => {
    set({ fetchingLatestGame: true, error: null });
    try {
      let accounts = get().accounts;
      if (accounts.length === 0) {
        accounts = await listAccounts();
        set({ accounts });
      }
      if (accounts.length === 0) {
        set({
          fetchingLatestGame: false,
          error:
            'No account linked yet. Add your Chess.com or Lichess account on the Users page first.',
        });
        return;
      }

      const target =
        accounts.find((a) => a.id === get().selectedAccountId) ??
        accounts.find((a) => a.platform === 'chesscom') ??
        accounts[0];

      try {
        await syncAccount(target.id, 1);
      } catch {
        // Fall back to already-cached local games if offline or rate-limited
      }

      const freshGames = await listSyncedGames({
        accountId: target.id,
        timeClass: 'all',
        search: '',
        limit: 5,
        offset: 0,
      });
      await get().loadAccounts();
      await get().loadSyncedGames();
      await get().loadAccountStats();

      if (freshGames.length === 0) {
        set({
          fetchingLatestGame: false,
          error: `No games found yet for ${target.username}.`,
        });
        return;
      }

      set({ fetchingLatestGame: false });
      await get().openSyncedGameForReview(freshGames[0].id, true);
    } catch (e) {
      set({
        fetchingLatestGame: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  startReview: async (engineId = null) => {
    const { activePgn, activeGameId, reviewDepth, tree } = get();
    const pgnToReview = activePgn.trim() || exportTreeToPgn(tree);
    reviewSeq += 1;
    const currentSeq = reviewSeq;

    const whiteElo = tree.headers.WhiteElo
      ? parseInt(tree.headers.WhiteElo, 10) || null
      : null;
    const blackElo = tree.headers.BlackElo
      ? parseInt(tree.headers.BlackElo, 10) || null
      : null;

    set({
      reviewing: true,
      reviewProgress: {
        reviewId: currentSeq,
        completedPlies: 0,
        totalPlies: Object.keys(get().plyToNodeId).length - 1,
        percent: 0,
        currentSan: 'Starting...',
      },
      error: null,
      retryMode: false,
    });

    try {
      const result = await runGameReview({
        pgn: pgnToReview,
        depth: reviewDepth,
        engineId,
        gameId: activeGameId,
        whiteElo,
        blackElo,
        reviewId: currentSeq,
      });

      if (currentSeq !== reviewSeq) return;
      set({
        review: result,
        reviewing: false,
        reviewProgress: null,
      });
      if (activeGameId) {
        void get().loadSyncedGames();
        void get().loadAccountStats();
      }
    } catch (e) {
      if (currentSeq !== reviewSeq) return;
      set({
        reviewing: false,
        reviewProgress: null,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  stopReview: () => {
    reviewSeq += 1;
    void cancelGameReview();
    set({ reviewing: false, reviewProgress: null });
  },

  playReviewMove: (from, to, promotion, animate = true) => {
    const { tree } = get();
    const res = playMove(tree, { from, to, promotion });
    if (!res) {
      soundEngine.play('illegal');
      return false;
    }
    playNodeSound(res.tree);
    set({
      tree: res.tree,
      animateTransition: animate,
      transientShapes: [],
    });
    return true;
  },

  returnToMainline: () => {
    const { tree, plyToNodeId } = get();
    let cursor: MoveNode | undefined = tree.nodes[tree.currentNodeId];
    while (cursor && plyToNodeId[cursor.ply] !== cursor.id) {
      cursor = cursor.parentId ? tree.nodes[cursor.parentId] : undefined;
    }
    const targetId = cursor?.id ?? tree.rootId;
    const res = navigateTo(tree, targetId);
    set({
      tree: res.tree,
      animateTransition: false,
      transientShapes: [],
    });
  },

  goToPly: (ply) => {
    const { plyToNodeId, tree } = get();
    const nodeId = plyToNodeId[ply];
    if (!nodeId) return;
    const res = navigateTo(tree, nodeId);
    if (res.animate) playNodeSound(res.tree);
    set({
      tree: res.tree,
      animateTransition: res.animate,
      transientShapes: [],
    });
  },

  goToNode: (nodeId) => {
    const { tree } = get();
    const res = navigateTo(tree, nodeId);
    if (res.animate) playNodeSound(res.tree);
    set({
      tree: res.tree,
      animateTransition: res.animate,
      transientShapes: [],
    });
  },

  stepNext: () => {
    const { tree } = get();
    const res = stepForward(tree);
    if (!res.movedNode) return;
    playNodeSound(res.tree);
    set({
      tree: res.tree,
      animateTransition: res.animate,
      transientShapes: [],
    });
  },

  stepPrev: () => {
    const { tree } = get();
    const res = stepBackward(tree);
    if (res.tree.currentNodeId === tree.currentNodeId) return;
    soundEngine.play('move');
    set({
      tree: res.tree,
      animateTransition: res.animate,
      transientShapes: [],
    });
  },

  jumpStart: () => {
    const { tree } = get();
    const res = goToStart(tree);
    set({
      tree: res.tree,
      animateTransition: res.animate,
      transientShapes: [],
    });
  },

  jumpEnd: () => {
    const { tree } = get();
    const res = goToEnd(tree);
    set({
      tree: res.tree,
      animateTransition: res.animate,
      transientShapes: [],
    });
  },

  jumpNextKeyMoment: () => {
    const { review, tree } = get();
    if (!review) return;
    const currentPly = tree.nodes[tree.currentNodeId]?.ply ?? 0;
    const keyMove =
      review.moves.find(
        (m) =>
          m.ply > currentPly &&
          (m.classification === 'brilliant' ||
            m.classification === 'great' ||
            m.classification === 'miss' ||
            m.classification === 'mistake' ||
            m.classification === 'blunder')
      ) ??
      review.moves.find(
        (m) =>
          m.classification === 'brilliant' ||
          m.classification === 'great' ||
          m.classification === 'miss' ||
          m.classification === 'mistake' ||
          m.classification === 'blunder'
      );

    if (keyMove) {
      get().goToPly(keyMove.ply);
    }
  },

  flipBoard: () => {
    set((s) => ({
      orientation: s.orientation === 'w' ? 'b' : 'w',
      animateTransition: false,
    }));
  },

  toggleTransientShape: (shape) => {
    set((s) => {
      const exists = s.transientShapes.some(
        (x) =>
          x.kind === shape.kind &&
          x.from === shape.from &&
          x.to === shape.to &&
          x.color === shape.color
      );
      const next = exists
        ? s.transientShapes.filter(
            (x) =>
              !(
                x.kind === shape.kind &&
                x.from === shape.from &&
                x.to === shape.to &&
                x.color === shape.color
              )
          )
        : [
            ...s.transientShapes.filter(
              (x) =>
                !(
                  x.kind === shape.kind &&
                  x.from === shape.from &&
                  x.to === shape.to
                )
            ),
            shape,
          ];
      return { transientShapes: next };
    });
  },

  clearTransientShapes: () => set({ transientShapes: [] }),

  startRetryMistakes: () => {
    const { review, tree } = get();
    if (!review) return;
    const currentPly = tree.nodes[tree.currentNodeId]?.ply ?? 0;
    const mistakes = review.moves.filter(
      (m) => CLASSIFICATION_META[m.classification]?.isMistakeOrWorse && m.bestMoveUci
    );
    if (mistakes.length === 0) {
      set({ error: 'No mistakes or blunders found in this game!' });
      return;
    }

    const target: ReviewedMove =
      mistakes.find((m) => m.ply >= currentPly) ?? mistakes[0];

    // Step to the position RIGHT BEFORE the mistake (ply - 1)
    get().goToPly(target.ply - 1);
    set({
      retryMode: true,
      retryTargetPly: target.ply,
      retryStatus: 'prompt',
      retryFeedback: `You played ${target.san} (${CLASSIFICATION_META[target.classification].label}). Find the best move!`,
      retryShowHint: false,
      orientation: target.color,
    });
  },

  attemptRetryMove: (from, to, promotion) => {
    const { review, retryTargetPly, retryMode } = get();
    if (!retryMode || !review || retryTargetPly === null) return false;

    const target = review.moves.find((m) => m.ply === retryTargetPly);
    if (!target || !target.bestMoveUci) return false;

    const chess = new Chess(target.fenBefore);
    let played;
    try {
      played = chess.move({ from, to, promotion });
    } catch {
      soundEngine.play('illegal');
      return false;
    }
    if (!played) {
      soundEngine.play('illegal');
      return false;
    }

    const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
    if (uci === target.bestMoveUci) {
      soundEngine.play('promote');
      set({
        retryStatus: 'correct',
        retryFeedback: `Correct! ${target.bestMoveSan ?? uci} was the best move.`,
        retryShowHint: false,
      });
      return true;
    }

    soundEngine.play('illegal');
    set({
      retryStatus: 'wrong',
      retryFeedback: `${played.san} isn't the top move here — try again or use a hint!`,
    });
    return false;
  },

  revealRetryAnswer: () => {
    const { review, retryTargetPly } = get();
    if (!review || retryTargetPly === null) return;
    const target = review.moves.find((m) => m.ply === retryTargetPly);
    if (!target) return;
    set({
      retryStatus: 'revealed',
      retryShowHint: true,
      retryFeedback: `Best move was ${target.bestMoveSan ?? target.bestMoveUci}. ${target.coachExplanation}`,
    });
  },

  nextRetryMistake: () => {
    const { review, retryTargetPly } = get();
    if (!review) return;
    const mistakes = review.moves.filter(
      (m) => CLASSIFICATION_META[m.classification]?.isMistakeOrWorse && m.bestMoveUci
    );
    if (mistakes.length === 0) {
      get().exitRetryMode();
      return;
    }
    const idx = mistakes.findIndex((m) => m.ply === retryTargetPly);
    const next = mistakes[(idx + 1) % mistakes.length];
    get().goToPly(next.ply - 1);
    set({
      retryTargetPly: next.ply,
      retryStatus: 'prompt',
      retryFeedback: `You played ${next.san} (${CLASSIFICATION_META[next.classification].label}). Find the best move!`,
      retryShowHint: false,
      orientation: next.color,
    });
  },

  exitRetryMode: () => {
    set({
      retryMode: false,
      retryTargetPly: null,
      retryStatus: 'prompt',
      retryFeedback: null,
      retryShowHint: false,
    });
  },

  clearError: () => set({ error: null }),
}));
