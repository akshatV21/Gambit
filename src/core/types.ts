export type Color = 'w' | 'b';
export type PieceSymbol = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type Square =
  | 'a1' | 'b1' | 'c1' | 'd1' | 'e1' | 'f1' | 'g1' | 'h1'
  | 'a2' | 'b2' | 'c2' | 'd2' | 'e2' | 'f2' | 'g2' | 'h2'
  | 'a3' | 'b3' | 'c3' | 'd3' | 'e3' | 'f3' | 'g3' | 'h3'
  | 'a4' | 'b4' | 'c4' | 'd4' | 'e4' | 'f4' | 'g4' | 'h4'
  | 'a5' | 'b5' | 'c5' | 'd5' | 'e5' | 'f5' | 'g5' | 'h5'
  | 'a6' | 'b6' | 'c6' | 'd6' | 'e6' | 'f6' | 'g6' | 'h6'
  | 'a7' | 'b7' | 'c7' | 'd7' | 'e7' | 'f7' | 'g7' | 'h7'
  | 'a8' | 'b8' | 'c8' | 'd8' | 'e8' | 'f8' | 'g8' | 'h8';

export interface TrackedPiece {
  id: string;
  color: Color;
  type: PieceSymbol;
  square: Square;
}

export type ShapeColor = 'orange' | 'red' | 'green' | 'blue' | 'yellow';

export interface BoardShape {
  kind: 'arrow' | 'highlight';
  from: Square;
  to?: Square;
  color: ShapeColor;
}

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export interface MoveNode {
  id: string;
  parentId: string | null;
  childrenIds: string[];
  fen: string;
  pieces: TrackedPiece[];
  san: string | null;
  uci: string | null;
  from: Square | null;
  to: Square | null;
  color: Color | null;
  movedPiece: PieceSymbol | null;
  capturedPiece: PieceSymbol | null;
  promotion: PieceSymbol | null;
  flags: string;
  isCheck: boolean;
  isCheckmate: boolean;
  ply: number;
  moveNumber: number;
  comment: string;
  nags: number[];
  shapes: BoardShape[];
  classification?: MoveClassification;
}

export interface GameHeaders {
  Event?: string;
  Site?: string;
  Date?: string;
  Round?: string;
  White?: string;
  Black?: string;
  Result?: string;
  WhiteElo?: string;
  BlackElo?: string;
  ECO?: string;
  Opening?: string;
  FEN?: string;
  [key: string]: string | undefined;
}

export interface MoveTreeState {
  rootId: string;
  currentNodeId: string;
  nodes: Record<string, MoveNode>;
  headers: GameHeaders;
}

export type BoardThemeId = 'green' | 'walnut' | 'tournament' | 'icy' | 'slate';
export type PieceSetId = 'neo' | 'classic' | 'alpha';
export type AnimationSpeed = 'instant' | 'fast' | 'normal' | 'slow';

export interface BoardPreferences {
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  animationSpeed: AnimationSpeed;
  botMoveDelayMs: number;
  soundEnabled: boolean;
  soundVolume: number;
  showCoordinates: boolean;
  showLegalMoves: boolean;
  highlightLastMove: boolean;
  showEvalBar: boolean;
  sidebarCollapsed: boolean;
  reviewDepth: number;
  showBestMoveOnBoard: boolean;
  engineEnabled: boolean;
  showBestMoveArrow: boolean;
  showThreatArrow: boolean;
  playSelectedBotId: string;
  playChosenSide: 'w' | 'b' | 'random';
  playTimeControlId: string;
  playAssistMode: AssistMode;
  explorerSource: 'local' | 'masters' | 'lichess';
  puzzleMode: 'rated' | 'theme' | 'rush';
  puzzleTheme: string;
  puzzleRushVariant: '3m' | '5m' | 'survival';
  autoSyncOnStartup: boolean;
  middlegameMode: 'bot' | 'self';
  middlegameShowLiveReview: boolean;
  middlegameShowEngineLines: boolean;
  middlegameShowBestArrow: boolean;
  middlegameSide: 'random' | 'w' | 'b';
  middlegameBotId: string;
  middlegameEvalDepth: number;
}

export type NavSection =
  | 'analysis'
  | 'review'
  | 'play'
  | 'puzzles'
  | 'middlegame'
  | 'repertoire'
  | 'databases'
  | 'users'
  | 'engines'
  | 'settings';

export interface OpeningInfo {
  eco: string;
  name: string;
}

export interface PositionInfo {
  zobristHash: string;
  legalMovesCount: number;
  isCheck: boolean;
  isCheckmate: boolean;
  isStalemate: boolean;
  isInsufficientMaterial: boolean;
  turn: Color;
  materialDiff: number;
  opening: OpeningInfo | null;
}

export interface SystemInfo {
  os: string;
  arch: string;
  cpuCores: number;
  hasAvx2: boolean;
  hasBmi2: boolean;
  hasSse41: boolean;
  appVersion: string;
}

// ---------- Phase 2: Engine & Live Analysis Types ----------

export interface EngineOptions {
  threads: number;
  hashMb: number;
  multiPv: number;
  showWdl: boolean;
  syzygyPath: string | null;
}

export interface EngineConfig {
  id: string;
  name: string;
  path: string;
  version: string;
  isDefault: boolean;
  options: EngineOptions;
  createdAt: number;
}

export interface EngineScore {
  kind: 'cp' | 'mate';
  /** Positive = White ahead, negative = Black ahead */
  value: number;
}

export interface WdlInfo {
  win: number;
  draw: number;
  loss: number;
}

export interface PvLine {
  multipv: number;
  depth: number;
  seldepth: number;
  score: EngineScore;
  wdl: WdlInfo | null;
  nodes: number;
  nps: number;
  timeMs: number;
  pvUci: string[];
  pvSan: string[];
}

export interface AnalysisUpdateEvent {
  requestId: number;
  fen: string;
  engineId: string;
  engineName: string;
  depth: number;
  nodes: number;
  nps: number;
  lines: PvLine[];
  bestMove: string | null;
  isRunning: boolean;
}

export interface ThreatResult {
  fen: string;
  threatUci: string | null;
  threatSan: string | null;
}

export interface DownloadProgressEvent {
  stage: 'fetching' | 'downloading' | 'extracting' | 'verifying' | 'complete' | string;
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number;
}

// ---------- Phase 3: Account Sync & Game Review Types ----------

export interface AccountRatings {
  rapid: number | null;
  blitz: number | null;
  bullet: number | null;
  daily: number | null;
}

export interface AccountInfo {
  id: string;
  platform: 'chesscom' | 'lichess' | string;
  username: string;
  avatarUrl: string | null;
  ratings: AccountRatings;
  lastSynced: number | null;
  gameCount: number;
}

export interface SyncProgressEvent {
  accountId: string;
  stage: string;
  fetchedGames: number;
  archivesDone: number;
  archivesTotal: number;
}

export interface SyncResult {
  account: AccountInfo;
  newlyImported: number;
  totalGames: number;
}

export interface SyncedGameSummary {
  id: string;
  accountId: string;
  platform: string;
  url: string | null;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  result: string;
  timeClass: string;
  timeControl: string | null;
  eco: string | null;
  openingName: string | null;
  playedAt: number;
  hasReview: boolean;
  whiteAccuracy: number | null;
  blackAccuracy: number | null;
}

export interface SyncedGameFull extends SyncedGameSummary {
  pgn: string;
  reviewJson: string | null;
}

export interface AccountOpeningStat {
  eco: string;
  opening: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  avgAccuracy: number | null;
}

export interface TimeClassStat {
  timeClass: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  currentRating: number | null;
  peakRating: number | null;
}

export interface RatingPoint {
  playedAt: number;
  rating: number;
  timeClass: string;
  result: string;
}

export interface AccountDetailedStats {
  totalGames: number;
  wins: number;
  draws: number;
  losses: number;
  whiteWins: number;
  whiteDraws: number;
  whiteLosses: number;
  blackWins: number;
  blackDraws: number;
  blackLosses: number;
  reviewedCount: number;
  avgAccuracy: number | null;
  avgAccuracyWhite: number | null;
  avgAccuracyBlack: number | null;
  currentStreak: number;
  bestWinStreak: number;
  recentForm: string[];
  byTimeClass: TimeClassStat[];
  ratingHistory: RatingPoint[];
  topOpeningsWhite: AccountOpeningStat[];
  topOpeningsBlack: AccountOpeningStat[];
}

export interface ClassificationCounts {
  brilliant: number;
  great: number;
  best: number;
  excellent: number;
  good: number;
  book: number;
  inaccuracy: number;
  mistake: number;
  miss: number;
  blunder: number;
}

export interface ReviewedMove {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  fenBefore: string;
  fenAfter: string;
  evalBefore: EngineScore;
  evalAfter: EngineScore;
  winPctBefore: number;
  winPctAfter: number;
  accuracy: number;
  classification: MoveClassification;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  bestPvSan: string[];
  coachTitle: string;
  coachExplanation: string;
  openingName: string | null;
}

export interface GameReviewResult {
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteEstimatedElo: number;
  blackEstimatedElo: number;
  whiteCounts: ClassificationCounts;
  blackCounts: ClassificationCounts;
  moves: ReviewedMove[];
  openingEco: string | null;
  openingName: string | null;
  depth: number;
  engineName: string;
}

export interface ReviewProgressEvent {
  reviewId: number;
  completedPlies: number;
  totalPlies: number;
  percent: number;
  currentSan: string;
}

// ---------- Phase 4: Local Game Databases & Opening Explorer Types ----------

export interface GameDatabaseInfo {
  id: string;
  name: string;
  path: string;
  gameCount: number;
  fileSizeBytes: number;
  createdAt: number;
}

export interface DatabaseGameRow {
  id: number;
  event: string;
  site: string;
  date: string;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  result: string;
  eco: string | null;
  opening: string | null;
  plyCount: number;
}

export interface GameQueryFilter {
  player?: string | null;
  color?: 'any' | 'white' | 'black' | string | null;
  minElo?: number | null;
  maxElo?: number | null;
  result?: string | null;
  eco?: string | null;
  positionFen?: string | null;
  limit?: number;
  offset?: number;
}

export interface GameQueryResult {
  games: DatabaseGameRow[];
  totalMatching: number;
}

export interface OpeningStatRow {
  eco: string;
  opening: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface PlayerStatsResult {
  playerName: string;
  totalGames: number;
  whiteWins: number;
  whiteDraws: number;
  whiteLosses: number;
  blackWins: number;
  blackDraws: number;
  blackLosses: number;
  topOpeningsWhite: OpeningStatRow[];
  topOpeningsBlack: OpeningStatRow[];
}

export interface DbImportProgressEvent {
  databaseId: string;
  importedGames: number;
  skippedGames: number;
  stage: string;
}

export interface DbImportResult {
  databaseId: string;
  importedGames: number;
  skippedGames: number;
  totalGames: number;
}

export interface ExplorerMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  total: number;
  averageRating: number | null;
}

export interface ExplorerTopGame {
  id: string;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  result: string;
  year: number | null;
  pgn: string | null;
}

export interface ExplorerResult {
  source: string;
  openingEco: string | null;
  openingName: string | null;
  totalGames: number;
  white: number;
  draws: number;
  black: number;
  moves: ExplorerMove[];
  topGames: ExplorerTopGame[];
}

export interface TablebaseMove {
  uci: string;
  san: string;
  category: string;
  dtz: number | null;
  dtm: number | null;
}

export interface TablebaseResult {
  category: string;
  dtz: number | null;
  dtm: number | null;
  checkmate: boolean;
  stalemate: boolean;
  moves: TablebaseMove[];
}

// ---------- Phase 5: Play vs Bots Types ----------

export interface BotMoveResult {
  uci: string;
  san: string;
  from: Square;
  to: Square;
  promotion: PieceSymbol | null;
  evalCp: number | null;
}

export type BotTier =
  | 'beginner'
  | 'intermediate'
  | 'advanced'
  | 'master'
  | 'maximum';

export interface BotProfile {
  id: string;
  name: string;
  elo: number;
  tier: BotTier;
  emoji: string;
  accentColor: string;
  tagline: string;
  greeting: string;
}

export interface TimeControlPreset {
  id: string;
  label: string;
  category: 'unlimited' | 'bullet' | 'blitz' | 'rapid';
  initialSeconds: number;
  incrementSeconds: number;
}

export type AssistMode = 'challenge' | 'friendly' | 'assisted';

export interface GameOverInfo {
  winner: Color | 'draw';
  reason: string;
  resultString: '1-0' | '0-1' | '1/2-1/2';
}

// ---------- Phase 6: Repertoire FSRS & Puzzles Types ----------

export interface RepertoireSummary {
  id: string;
  name: string;
  color: Color;
  description: string;
  pgn: string;
  createdAt: number;
  updatedAt: number;
  totalCards: number;
  dueCards: number;
  masteredCards: number;
}

export interface RepertoireCard {
  id: string;
  repertoireId: string;
  fen: string;
  expectedUci: string;
  expectedSan: string;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  dueAt: number;
  lastReviewed: number | null;
}

export interface PuzzleItem {
  id: string;
  fen: string;
  moves: string;
  rating: number;
  themes: string;
  solvedCount: number;
  failedCount: number;
}

export interface PuzzleProfile {
  rating: number;
  rd: number;
  volatility: number;
  solvedTotal: number;
  streakCurrent: number;
  streakBest: number;
  rush3mBest: number;
  rush5mBest: number;
  rushSurvivalBest: number;
}

export interface PuzzleStatsInfo {
  totalPuzzles: number;
  profile: PuzzleProfile;
}

export interface PuzzleSubmitResult {
  profile: PuzzleProfile;
  ratingDelta: number;
}

export interface PuzzleImportProgressEvent {
  imported: number;
  stage: string;
}

export interface AnalysisTab {
  id: string;
  title: string;
  tree: MoveTreeState;
  orientation: Color;
  animateTransition: boolean;
  transientShapes: BoardShape[];
  lastCaptured: { piece: TrackedPiece; key: number } | null;
  positionInfo: PositionInfo | null;
}

// ---------- Middlegame Trainer Types ----------

export interface MiddlegameSample {
  fen: string;
  sideToMove: Color;
  ply: number;
  moveNumber: number;
  sourceLabel: string;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  eco: string | null;
  opening: string | null;
  result: string;
  lastMoveUci: string | null;
  lastMoveSan: string | null;
  gameNextSan: string | null;
}

export interface TrainingMoveFeedback {
  fenBefore: string;
  fenAfter: string;
  uci: string;
  san: string;
  from: Square;
  to: Square;
  classification: MoveClassification;
  accuracy: number;
  winPctBefore: number;
  winPctAfter: number;
  winPctLoss: number;
  evalBefore: EngineScore;
  evalAfter: EngineScore;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  bestPvSan: string[];
  topMoves: PvLine[];
  rankInTop: number | null;
  coachTitle: string;
  coachExplanation: string;
}
