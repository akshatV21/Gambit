import { create } from 'zustand';
import { countPiecesInFen } from '@/core/explorerUtils';
import {
  createGameDatabase,
  deleteGameDatabase,
  getDatabaseGamePgn,
  getDatabasePlayerStats,
  importPgnToDatabase,
  importSyncedGamesToDatabase,
  listGameDatabases,
  onDbImportProgress,
  pickPgnFile,
  queryDatabaseGames,
  queryLocalExplorer,
  queryOnlineExplorer,
  queryTablebase,
  savePreference,
} from '@/core/tauriBridge';
import type {
  DatabaseGameRow,
  DbImportProgressEvent,
  ExplorerResult,
  GameDatabaseInfo,
  GameQueryFilter,
  PlayerStatsResult,
  TablebaseResult,
} from '@/core/types';

let dbListenersReady = false;
let explorerReqSeq = 0;

interface DatabaseStore {
  databases: GameDatabaseInfo[];
  selectedDatabaseId: string | null;
  loadingDatabases: boolean;
  importing: boolean;
  importProgress: DbImportProgressEvent | null;
  lastImportMessage: string | null;

  filter: GameQueryFilter;
  filterByBoardPosition: boolean;
  games: DatabaseGameRow[];
  totalMatching: number;
  loadingGames: boolean;

  playerStats: PlayerStatsResult | null;
  loadingStats: boolean;

  explorerSource: 'local' | 'masters' | 'lichess';
  explorerDatabaseId: string | null;
  explorerData: ExplorerResult | null;
  loadingExplorer: boolean;
  tablebaseData: TablebaseResult | null;
  loadingTablebase: boolean;

  error: string | null;

  initListeners: () => Promise<void>;
  loadDatabases: () => Promise<void>;
  selectDatabase: (id: string) => void;
  createDatabase: (name: string, seedMasterPack?: boolean) => Promise<void>;
  removeDatabase: (id: string) => Promise<void>;
  importPgnFileToSelected: () => Promise<void>;
  importSyncedToSelected: (accountId?: string | null) => Promise<void>;

  setFilter: (patch: Partial<GameQueryFilter>) => void;
  setFilterByBoardPosition: (enabled: boolean, currentFen?: string) => void;
  searchGames: (currentBoardFen?: string) => Promise<void>;
  fetchGamePgn: (gameId: number) => Promise<string | null>;
  fetchPlayerStats: (playerName: string) => Promise<void>;

  setExplorerSource: (
    source: 'local' | 'masters' | 'lichess',
    currentFen: string
  ) => void;
  setExplorerDatabaseId: (id: string, currentFen: string) => void;
  refreshExplorer: (fen: string) => Promise<void>;

  clearError: () => void;
}

export const useDatabaseStore = create<DatabaseStore>((set, get) => ({
  databases: [],
  selectedDatabaseId: null,
  loadingDatabases: false,
  importing: false,
  importProgress: null,
  lastImportMessage: null,

  filter: {
    player: '',
    color: 'any',
    result: 'all',
    eco: '',
    limit: 50,
    offset: 0,
  },
  filterByBoardPosition: false,
  games: [],
  totalMatching: 0,
  loadingGames: false,

  playerStats: null,
  loadingStats: false,

  explorerSource: 'masters',
  explorerDatabaseId: null,
  explorerData: null,
  loadingExplorer: false,
  tablebaseData: null,
  loadingTablebase: false,

  error: null,

  initListeners: async () => {
    if (dbListenersReady) return;
    dbListenersReady = true;
    await onDbImportProgress((prog) => {
      set({ importProgress: prog });
    });
  },

  loadDatabases: async () => {
    set({ loadingDatabases: true });
    try {
      const list = await listGameDatabases();
      const prevSel = get().selectedDatabaseId;
      const prevExp = get().explorerDatabaseId;
      const firstId = list[0]?.id ?? null;

      const selectedDatabaseId =
        prevSel && list.some((d) => d.id === prevSel) ? prevSel : firstId;
      const explorerDatabaseId =
        prevExp && list.some((d) => d.id === prevExp) ? prevExp : firstId;

      set({
        databases: list,
        selectedDatabaseId,
        explorerDatabaseId,
      });

      if (selectedDatabaseId && get().games.length === 0) {
        void get().searchGames();
      }
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      set({ loadingDatabases: false });
    }
  },

  selectDatabase: (id) => {
    set((s) => ({
      selectedDatabaseId: id,
      playerStats: null,
      filter: { ...s.filter, offset: 0 },
    }));
    void get().searchGames();
  },

  createDatabase: async (name, seedMasterPack = false) => {
    set({ error: null, lastImportMessage: null });
    try {
      const created = await createGameDatabase(name, seedMasterPack);
      await get().loadDatabases();
      set({
        selectedDatabaseId: created.id,
        explorerDatabaseId: created.id,
        lastImportMessage: seedMasterPack
          ? `Created "${created.name}" with ${created.gameCount} classic master games.`
          : `Created "${created.name}".`,
      });
      await get().searchGames();
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    }
  },

  removeDatabase: async (id) => {
    try {
      await deleteGameDatabase(id);
      set({ games: [], totalMatching: 0, playerStats: null });
      await get().loadDatabases();
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    }
  },

  importPgnFileToSelected: async () => {
    const dbId = get().selectedDatabaseId;
    if (!dbId) return;
    try {
      const path = await pickPgnFile();
      if (!path) return;
      set({ importing: true, importProgress: null, lastImportMessage: null, error: null });
      const res = await importPgnToDatabase(dbId, path);
      await get().loadDatabases();
      await get().searchGames();
      set({
        importing: false,
        importProgress: null,
        lastImportMessage: `Imported ${res.importedGames} games (${res.skippedGames} skipped). Total: ${res.totalGames}.`,
      });
    } catch (e) {
      set({
        importing: false,
        importProgress: null,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  importSyncedToSelected: async (accountId = null) => {
    const dbId = get().selectedDatabaseId;
    if (!dbId) return;
    set({ importing: true, lastImportMessage: null, error: null });
    try {
      const res = await importSyncedGamesToDatabase(dbId, accountId);
      await get().loadDatabases();
      await get().searchGames();
      set({
        importing: false,
        lastImportMessage: `Indexed ${res.importedGames} synced games into database. Total: ${res.totalGames}.`,
      });
    } catch (e) {
      set({
        importing: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  setFilter: (patch) => {
    set((s) => ({
      filter: {
        ...s.filter,
        ...patch,
        offset: patch.offset !== undefined ? patch.offset : 0,
      },
    }));
  },

  setFilterByBoardPosition: (enabled, currentFen) => {
    set({ filterByBoardPosition: enabled });
    void get().searchGames(currentFen);
  },

  searchGames: async (currentBoardFen) => {
    const { selectedDatabaseId, filter, filterByBoardPosition } = get();
    if (!selectedDatabaseId) {
      set({ games: [], totalMatching: 0 });
      return;
    }

    set({ loadingGames: true, error: null });
    try {
      const effectiveFilter: GameQueryFilter = {
        ...filter,
        positionFen:
          filterByBoardPosition && currentBoardFen
            ? currentBoardFen
            : undefined,
      };
      const res = await queryDatabaseGames(selectedDatabaseId, effectiveFilter);
      set({
        games: res.games,
        totalMatching: res.totalMatching,
        loadingGames: false,
      });
    } catch (e) {
      set({
        loadingGames: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  fetchGamePgn: async (gameId) => {
    const dbId = get().selectedDatabaseId;
    if (!dbId) return null;
    try {
      return await getDatabaseGamePgn(dbId, gameId);
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
      return null;
    }
  },

  fetchPlayerStats: async (playerName) => {
    const dbId = get().selectedDatabaseId;
    if (!dbId || !playerName.trim()) return;
    set({ loadingStats: true, error: null });
    try {
      const stats = await getDatabasePlayerStats(dbId, playerName.trim());
      set({ playerStats: stats, loadingStats: false });
    } catch (e) {
      set({
        loadingStats: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  setExplorerSource: (source, currentFen) => {
    set({ explorerSource: source, explorerData: null });
    void savePreference('explorerSource', JSON.stringify(source));
    void get().refreshExplorer(currentFen);
  },

  setExplorerDatabaseId: (id, currentFen) => {
    set({ explorerDatabaseId: id });
    if (get().explorerSource === 'local') {
      void get().refreshExplorer(currentFen);
    }
  },

  refreshExplorer: async (fen) => {
    explorerReqSeq += 1;
    const reqId = explorerReqSeq;
    const { explorerSource, explorerDatabaseId } = get();

    set({ loadingExplorer: true });

    const pieceCount = countPiecesInFen(fen);
    if (pieceCount <= 7) {
      set({ loadingTablebase: true });
      void queryTablebase(fen)
        .then((tb) => {
          if (reqId === explorerReqSeq) {
            set({ tablebaseData: tb, loadingTablebase: false });
          }
        })
        .catch(() => {
          if (reqId === explorerReqSeq) {
            set({ tablebaseData: null, loadingTablebase: false });
          }
        });
    } else {
      set({ tablebaseData: null, loadingTablebase: false });
    }

    try {
      let data: ExplorerResult;
      if (explorerSource === 'local') {
        if (!explorerDatabaseId) {
          if (reqId === explorerReqSeq) {
            set({ explorerData: null, loadingExplorer: false });
          }
          return;
        }
        data = await queryLocalExplorer(explorerDatabaseId, fen);
      } else {
        data = await queryOnlineExplorer(explorerSource, fen);
      }

      if (reqId === explorerReqSeq) {
        set({ explorerData: data, loadingExplorer: false });
      }
    } catch (e) {
      if (reqId === explorerReqSeq) {
        set({
          explorerData: null,
          loadingExplorer: false,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  },

  clearError: () => set({ error: null }),
}));
