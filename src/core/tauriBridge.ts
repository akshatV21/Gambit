import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';
import { Chess } from 'chess.js';
import type {
  AccountDetailedStats,
  AccountInfo,
  AnalysisUpdateEvent,
  BotMoveResult,
  DbImportProgressEvent,
  DbImportResult,
  DownloadProgressEvent,
  EngineConfig,
  EngineOptions,
  ExplorerResult,
  GameDatabaseInfo,
  GameQueryFilter,
  GameQueryResult,
  GameReviewResult,
  MiddlegameSample,
  PlayerStatsResult,
  PositionInfo,
  PuzzleImportProgressEvent,
  PuzzleItem,
  PuzzleProfile,
  PuzzleStatsInfo,
  PuzzleSubmitResult,
  RepertoireCard,
  RepertoireSummary,
  ReviewProgressEvent,
  SyncProgressEvent,
  SyncResult,
  SyncedGameFull,
  SyncedGameSummary,
  SystemInfo,
  TablebaseResult,
  ThreatResult,
  TrainingMoveFeedback,
} from './types';

export function isTauri(): boolean {
  return (
    typeof window !== 'undefined' &&
    '__TAURI_INTERNALS__' in window
  );
}

export async function getSystemInfo(): Promise<SystemInfo> {
  if (!isTauri()) {
    return {
      os: 'web-preview',
      arch: 'x86_64',
      cpuCores: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
      hasAvx2: true,
      hasBmi2: false,
      hasSse41: true,
      appVersion: '0.1.0',
    };
  }
  return invoke<SystemInfo>('get_system_info');
}

export async function getPositionInfo(fen: string): Promise<PositionInfo> {
  if (!isTauri()) {
    const chess = new Chess(fen);
    return {
      zobristHash: 'web-preview',
      legalMovesCount: chess.moves().length,
      isCheck: chess.inCheck(),
      isCheckmate: chess.isCheckmate(),
      isStalemate: chess.isStalemate(),
      isInsufficientMaterial: chess.isInsufficientMaterial(),
      turn: chess.turn(),
      materialDiff: 0,
      opening: null,
    };
  }
  return invoke<PositionInfo>('get_position_info', { fen });
}

export async function loadPreferences(): Promise<Record<string, string>> {
  if (!isTauri()) {
    const raw = localStorage.getItem('gambit.preferences');
    if (!raw) return {};
    try {
      return JSON.parse(raw) as Record<string, string>;
    } catch {
      return {};
    }
  }
  return invoke<Record<string, string>>('load_preferences');
}

export async function savePreference(key: string, value: string): Promise<void> {
  if (!isTauri()) {
    const current = await loadPreferences();
    current[key] = value;
    localStorage.setItem('gambit.preferences', JSON.stringify(current));
    return;
  }
  await invoke<void>('save_preference', { key, value });
}

// ---------- Phase 2: Engine IPC & Event Listeners ----------

export async function listEngines(): Promise<EngineConfig[]> {
  if (!isTauri()) return [];
  return invoke<EngineConfig[]>('list_engines');
}

export async function addCustomEngine(path: string): Promise<EngineConfig> {
  if (!isTauri()) {
    throw new Error('Custom UCI engines require the Gambit desktop app.');
  }
  return invoke<EngineConfig>('add_custom_engine', { path });
}

export async function updateEngineOptions(
  engineId: string,
  options: EngineOptions
): Promise<EngineConfig> {
  if (!isTauri()) {
    throw new Error('Engine configuration requires the Gambit desktop app.');
  }
  return invoke<EngineConfig>('update_engine_options', { engineId, options });
}

export async function setDefaultEngine(engineId: string): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('set_default_engine', { engineId });
}

export async function deleteEngine(engineId: string): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('delete_engine', { engineId });
}

export async function downloadStockfish(): Promise<EngineConfig> {
  if (!isTauri()) {
    throw new Error('Stockfish download requires the Gambit desktop app.');
  }
  return invoke<EngineConfig>('download_stockfish');
}

export async function startEngineAnalysis(
  engineId: string | null,
  fen: string,
  requestId: number
): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('start_engine_analysis', { engineId, fen, requestId });
}

export async function stopEngineAnalysis(): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('stop_engine_analysis');
}

export async function analyzeThreatMove(
  engineId: string | null,
  fen: string
): Promise<ThreatResult | null> {
  if (!isTauri()) return null;
  return invoke<ThreatResult>('analyze_threat_move', { engineId, fen });
}

export async function pickEngineBinary(): Promise<string | null> {
  if (!isTauri()) return null;
  const selected = await open({
    multiple: false,
    title: 'Select UCI Chess Engine Binary',
    filters: [
      { name: 'Executable', extensions: ['exe'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  return typeof selected === 'string' ? selected : null;
}

export async function onAnalysisUpdate(
  cb: (event: AnalysisUpdateEvent) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<AnalysisUpdateEvent>('engine:analysis-update', (e) => {
    cb(e.payload);
  });
}

export async function onDownloadProgress(
  cb: (event: DownloadProgressEvent) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<DownloadProgressEvent>('engine:download-progress', (e) => {
    cb(e.payload);
  });
}

export async function onEngineError(
  cb: (message: string) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<string>('engine:error', (e) => {
    cb(e.payload);
  });
}

// ---------- Phase 3: Account Sync & Game Review IPC ----------

export async function listAccounts(): Promise<AccountInfo[]> {
  if (!isTauri()) return [];
  return invoke<AccountInfo[]>('list_accounts');
}

export async function addAccount(
  platform: 'chesscom' | 'lichess',
  username: string
): Promise<AccountInfo> {
  if (!isTauri()) {
    throw new Error('Account sync requires the Gambit desktop app.');
  }
  return invoke<AccountInfo>('add_account', { platform, username });
}

export async function syncAccount(
  accountId: string,
  maxMonths?: number,
  fullHistory?: boolean
): Promise<SyncResult> {
  if (!isTauri()) {
    throw new Error('Account sync requires the Gambit desktop app.');
  }
  return invoke<SyncResult>('sync_account', {
    accountId,
    maxMonths: maxMonths ?? null,
    fullHistory: fullHistory ?? false,
  });
}

export async function deleteAccount(accountId: string): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('delete_account', { accountId });
}

export async function listSyncedGames(params: {
  accountId?: string | null;
  timeClass?: string | null;
  search?: string | null;
  fromTs?: number | null;
  toTs?: number | null;
  limit?: number;
  offset?: number;
}): Promise<SyncedGameSummary[]> {
  if (!isTauri()) return [];
  return invoke<SyncedGameSummary[]>('list_synced_games', {
    accountId: params.accountId ?? null,
    timeClass: params.timeClass ?? null,
    search: params.search ?? null,
    fromTs: params.fromTs ?? null,
    toTs: params.toTs ?? null,
    limit: params.limit ?? 100,
    offset: params.offset ?? 0,
  });
}

export async function getSyncedGame(
  gameId: string
): Promise<SyncedGameFull | null> {
  if (!isTauri()) return null;
  return invoke<SyncedGameFull | null>('get_synced_game', { gameId });
}

export async function getAccountStats(
  accountId?: string | null,
  timeClass?: string | null,
  fromTs?: number | null,
  toTs?: number | null
): Promise<AccountDetailedStats> {
  if (!isTauri()) {
    return {
      totalGames: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      whiteWins: 0,
      whiteDraws: 0,
      whiteLosses: 0,
      blackWins: 0,
      blackDraws: 0,
      blackLosses: 0,
      reviewedCount: 0,
      avgAccuracy: null,
      avgAccuracyWhite: null,
      avgAccuracyBlack: null,
      currentStreak: 0,
      bestWinStreak: 0,
      recentForm: [],
      byTimeClass: [],
      ratingHistory: [],
      topOpeningsWhite: [],
      topOpeningsBlack: [],
    };
  }
  return invoke<AccountDetailedStats>('get_account_stats', {
    accountId: accountId ?? null,
    timeClass: timeClass ?? null,
    fromTs: fromTs ?? null,
    toTs: toTs ?? null,
  });
}

export async function runGameReview(params: {
  pgn: string;
  depth?: number;
  engineId?: string | null;
  gameId?: string | null;
  whiteElo?: number | null;
  blackElo?: number | null;
  reviewId: number;
}): Promise<GameReviewResult> {
  if (!isTauri()) {
    throw new Error('Stockfish Game Review requires the Gambit desktop app.');
  }
  return invoke<GameReviewResult>('run_game_review', {
    pgn: params.pgn,
    depth: params.depth ?? 14,
    engineId: params.engineId ?? null,
    gameId: params.gameId ?? null,
    whiteElo: params.whiteElo ?? null,
    blackElo: params.blackElo ?? null,
    reviewId: params.reviewId,
  });
}

export async function cancelGameReview(): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('cancel_game_review');
}

export async function onReviewProgress(
  cb: (event: ReviewProgressEvent) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<ReviewProgressEvent>('review:progress', (e) => {
    cb(e.payload);
  });
}

export async function onSyncProgress(
  cb: (event: SyncProgressEvent) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<SyncProgressEvent>('sync:progress', (e) => {
    cb(e.payload);
  });
}

// ---------- Phase 4: Local Databases & Opening Explorer IPC ----------

export async function listGameDatabases(): Promise<GameDatabaseInfo[]> {
  if (!isTauri()) return [];
  return invoke<GameDatabaseInfo[]>('list_game_databases');
}

export async function createGameDatabase(
  name: string,
  seedMasterPack = false
): Promise<GameDatabaseInfo> {
  if (!isTauri()) {
    throw new Error('Local databases require the Gambit desktop app.');
  }
  return invoke<GameDatabaseInfo>('create_game_database', {
    name,
    seedMasterPack,
  });
}

export async function deleteGameDatabase(databaseId: string): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('delete_game_database', { databaseId });
}

export async function pickPgnFile(): Promise<string | null> {
  if (!isTauri()) return null;
  const selected = await open({
    multiple: false,
    title: 'Select PGN File to Import',
    filters: [
      { name: 'PGN Chess Games', extensions: ['pgn'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  return typeof selected === 'string' ? selected : null;
}

export async function importPgnToDatabase(
  databaseId: string,
  pgnPath: string
): Promise<DbImportResult> {
  if (!isTauri()) {
    throw new Error('PGN import requires the Gambit desktop app.');
  }
  return invoke<DbImportResult>('import_pgn_to_database', {
    databaseId,
    pgnPath,
  });
}

export async function importSyncedGamesToDatabase(
  databaseId: string,
  accountId?: string | null
): Promise<DbImportResult> {
  if (!isTauri()) {
    throw new Error('Synced import requires the Gambit desktop app.');
  }
  return invoke<DbImportResult>('import_synced_games_to_database', {
    databaseId,
    accountId: accountId ?? null,
  });
}

export async function queryDatabaseGames(
  databaseId: string,
  filter: GameQueryFilter
): Promise<GameQueryResult> {
  if (!isTauri()) return { games: [], totalMatching: 0 };
  return invoke<GameQueryResult>('query_database_games', {
    databaseId,
    filter,
  });
}

export async function getDatabaseGamePgn(
  databaseId: string,
  gameId: number
): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string | null>('get_database_game_pgn', {
    databaseId,
    gameId,
  });
}

export async function getDatabasePlayerStats(
  databaseId: string,
  playerName: string
): Promise<PlayerStatsResult> {
  if (!isTauri()) {
    throw new Error('Player stats require the Gambit desktop app.');
  }
  return invoke<PlayerStatsResult>('get_database_player_stats', {
    databaseId,
    playerName,
  });
}

export async function queryLocalExplorer(
  databaseId: string,
  fen: string
): Promise<ExplorerResult> {
  if (!isTauri()) {
    return {
      source: 'local',
      openingEco: null,
      openingName: null,
      totalGames: 0,
      white: 0,
      draws: 0,
      black: 0,
      moves: [],
      topGames: [],
    };
  }
  return invoke<ExplorerResult>('query_local_explorer', { databaseId, fen });
}

export async function queryOnlineExplorer(
  source: 'masters' | 'lichess',
  fen: string
): Promise<ExplorerResult> {
  if (!isTauri()) {
    throw new Error('Online Opening Explorer requires the Gambit desktop app.');
  }
  return invoke<ExplorerResult>('query_online_explorer', { source, fen });
}

export async function queryTablebase(
  fen: string
): Promise<TablebaseResult | null> {
  if (!isTauri()) return null;
  return invoke<TablebaseResult | null>('query_tablebase', { fen });
}

export async function onDbImportProgress(
  cb: (event: DbImportProgressEvent) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<DbImportProgressEvent>('db:import-progress', (e) => {
    cb(e.payload);
  });
}

// ---------- Phase 5: Play vs Bots IPC ----------

export async function getBotMove(
  engineId: string | null,
  fen: string,
  targetElo: number,
  thinkTimeMs?: number
): Promise<BotMoveResult> {
  if (!isTauri()) {
    throw new Error('Stockfish bot moves require the Gambit desktop app.');
  }
  return invoke<BotMoveResult>('get_bot_move', {
    engineId,
    fen,
    targetElo,
    thinkTimeMs: thinkTimeMs ?? null,
  });
}

export async function getHintMove(
  engineId: string | null,
  fen: string
): Promise<BotMoveResult> {
  if (!isTauri()) {
    throw new Error('Engine hints require the Gambit desktop app.');
  }
  return invoke<BotMoveResult>('get_hint_move', { engineId, fen });
}

// ---------- Phase 6: Repertoire FSRS & Puzzles IPC ----------

export async function listRepertoires(): Promise<RepertoireSummary[]> {
  if (!isTauri()) return [];
  return invoke<RepertoireSummary[]>('list_repertoires');
}

export async function createRepertoire(params: {
  name: string;
  color: 'w' | 'b';
  description?: string;
  pgn?: string;
  presetId?: string;
}): Promise<RepertoireSummary> {
  if (!isTauri()) {
    throw new Error('Repertoire storage requires the Gambit desktop app.');
  }
  return invoke<RepertoireSummary>('create_repertoire', {
    name: params.name,
    color: params.color,
    description: params.description ?? null,
    pgn: params.pgn ?? null,
    presetId: params.presetId ?? null,
  });
}

export async function saveRepertoirePgn(
  repertoireId: string,
  pgn: string
): Promise<RepertoireSummary> {
  if (!isTauri()) {
    throw new Error('Repertoire storage requires the Gambit desktop app.');
  }
  return invoke<RepertoireSummary>('save_repertoire_pgn', {
    repertoireId,
    pgn,
  });
}

export async function deleteRepertoire(repertoireId: string): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('delete_repertoire', { repertoireId });
}

export async function getRepertoireCards(
  repertoireId: string,
  dueOnly = false
): Promise<RepertoireCard[]> {
  if (!isTauri()) return [];
  return invoke<RepertoireCard[]>('get_repertoire_cards', {
    repertoireId,
    dueOnly,
  });
}

export async function reviewRepertoireCard(
  cardId: string,
  grade: 1 | 2 | 3 | 4
): Promise<RepertoireCard> {
  if (!isTauri()) {
    throw new Error('FSRS review requires the Gambit desktop app.');
  }
  return invoke<RepertoireCard>('review_repertoire_card', { cardId, grade });
}

export async function getPuzzleStats(): Promise<PuzzleStatsInfo> {
  if (!isTauri()) {
    return {
      totalPuzzles: 0,
      profile: {
        rating: 1200,
        rd: 220,
        volatility: 0.06,
        solvedTotal: 0,
        streakCurrent: 0,
        streakBest: 0,
        rush3mBest: 0,
        rush5mBest: 0,
        rushSurvivalBest: 0,
      },
    };
  }
  return invoke<PuzzleStatsInfo>('get_puzzle_stats');
}

export async function pickCsvFile(): Promise<string | null> {
  if (!isTauri()) return null;
  const selected = await open({
    multiple: false,
    title: 'Select Lichess Puzzle CSV',
    filters: [
      { name: 'CSV Files', extensions: ['csv'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  return typeof selected === 'string' ? selected : null;
}

export async function importPuzzleCsv(csvPath: string): Promise<number> {
  if (!isTauri()) {
    throw new Error('Puzzle import requires the Gambit desktop app.');
  }
  return invoke<number>('import_puzzle_csv', { csvPath });
}

export async function getNextPuzzle(params: {
  theme?: string | null;
  minRating?: number;
  maxRating?: number;
  excludeIds?: string[];
}): Promise<PuzzleItem | null> {
  if (!isTauri()) return null;
  return invoke<PuzzleItem | null>('get_next_puzzle', {
    theme: params.theme ?? null,
    minRating: params.minRating ?? null,
    maxRating: params.maxRating ?? null,
    excludeIds: params.excludeIds ?? null,
  });
}

export async function getPuzzleRushBatch(
  count = 50
): Promise<PuzzleItem[]> {
  if (!isTauri()) return [];
  return invoke<PuzzleItem[]>('get_puzzle_rush_batch', { count });
}

export async function submitPuzzleResult(
  puzzleId: string,
  solved: boolean
): Promise<PuzzleSubmitResult> {
  if (!isTauri()) {
    throw new Error('Puzzle submission requires the Gambit desktop app.');
  }
  return invoke<PuzzleSubmitResult>('submit_puzzle_result', {
    puzzleId,
    solved,
  });
}

export async function savePuzzleRushScore(
  mode: '3m' | '5m' | 'survival',
  score: number
): Promise<PuzzleProfile> {
  if (!isTauri()) {
    throw new Error('Saving Puzzle Rush score requires the Gambit desktop app.');
  }
  return invoke<PuzzleProfile>('save_puzzle_rush_score', { mode, score });
}

export async function onPuzzleImportProgress(
  cb: (event: PuzzleImportProgressEvent) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<PuzzleImportProgressEvent>('puzzles:import-progress', (e) => {
    cb(e.payload);
  });
}

// ---------- Middlegame Trainer IPC ----------

export async function sampleMiddlegamePosition(params: {
  source: 'database' | 'synced' | 'starter' | 'explicit';
  databaseId?: string | null;
  accountId?: string | null;
  side?: 'random' | 'w' | 'b' | null;
  minMove?: number;
  maxMove?: number;
  ecoFilter?: string | null;
  minElo?: number | null;
  explicitPgn?: string | null;
  explicitWhite?: string | null;
  explicitBlack?: string | null;
  explicitOpening?: string | null;
}): Promise<MiddlegameSample> {
  if (!isTauri()) {
    throw new Error('Middlegame Trainer requires the Gambit desktop app.');
  }
  return invoke<MiddlegameSample>('sample_middlegame_position', {
    source: params.source,
    databaseId: params.databaseId ?? null,
    accountId: params.accountId ?? null,
    side: params.side === 'random' ? null : (params.side ?? null),
    minMove: params.minMove ?? 10,
    maxMove: params.maxMove ?? 26,
    ecoFilter: params.ecoFilter?.trim() ? params.ecoFilter.trim() : null,
    minElo: params.minElo ?? null,
    explicitPgn: params.explicitPgn ?? null,
    explicitWhite: params.explicitWhite ?? null,
    explicitBlack: params.explicitBlack ?? null,
    explicitOpening: params.explicitOpening ?? null,
  });
}

export async function evaluateTrainingMove(params: {
  engineId?: string | null;
  fenBefore: string;
  uci: string;
  depth?: number;
  ply?: number;
}): Promise<TrainingMoveFeedback> {
  if (!isTauri()) {
    throw new Error('Move evaluation requires the Gambit desktop app.');
  }
  return invoke<TrainingMoveFeedback>('evaluate_training_move', {
    engineId: params.engineId ?? null,
    fenBefore: params.fenBefore,
    uci: params.uci,
    depth: params.depth ?? 13,
    ply: params.ply ?? 20,
  });
}
