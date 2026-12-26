use crate::chess::{analyze_position, PositionInfo};
use crate::database::importer::{import_pgn_file, seed_master_classics};
use crate::database::store::{
    count_games, get_game_pgn, init_database_file, insert_pgn_games_batch, query_games,
    query_local_opening_explorer, query_player_stats, sample_candidate_games,
};
use crate::database::types::{
    DbImportResult, GameDatabaseInfo, GameQueryFilter, GameQueryResult, PlayerStatsResult,
};
use crate::db::{
    AccountDetailedStats, AccountRecord, Database, GameDatabaseRecord, PuzzleRecord,
    RepertoireCardRecord, RepertoireRecord, RepertoireSummary, SyncedGameRecord,
    SyncedGameSummary,
};
use crate::engine::bot::{compute_bot_move, compute_hint_move, BotMoveResult};
use crate::engine::downloader::download_official_stockfish;
use crate::engine::manager::{analyze_threat, probe_engine, EngineManager};
use crate::engine::types::{EngineConfig, EngineOptions, ThreatResult};
use crate::explorer::online::{query_lichess_explorer, query_syzygy_tablebase};
use crate::explorer::types::{ExplorerResult, TablebaseResult};
use crate::review::analyzer::{run_game_review as execute_game_review, ReviewCoordinator};
use crate::review::types::GameReviewResult;
use crate::sync::chesscom::{fetch_chesscom_profile_and_ratings, sync_chesscom_games};
use crate::sync::lichess::{fetch_lichess_profile_and_ratings, sync_lichess_games};
use crate::sync::types::{AccountInfo, SyncResult};
use crate::training::fsrs::{
    extract_repertoire_cards_from_pgn, schedule_fsrs, STARTER_REPERTOIRES,
};
use crate::training::glicko::update_glicko2;
use crate::training::middlegame::{
    evaluate_training_move as run_training_move_eval, extract_middlegame_from_candidate,
    starter_middlegame_candidates, GamePgnCandidate, MiddlegameSample, TrainingMoveFeedback,
};
use crate::training::puzzles::{
    import_lichess_puzzle_csv, load_puzzle_profile, save_puzzle_profile, starter_puzzles,
    PuzzleProfile,
};
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};

pub struct AppState {
    pub db: Arc<Database>,
    pub engine_manager: Arc<EngineManager>,
    pub review_coordinator: Arc<ReviewCoordinator>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub os: String,
    pub arch: String,
    pub cpu_cores: usize,
    pub has_avx2: bool,
    pub has_bmi2: bool,
    pub has_sse41: bool,
    pub app_version: String,
}

#[tauri::command]
pub fn get_system_info() -> SystemInfo {
    let cpu_cores = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4);

    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    let (has_avx2, has_bmi2, has_sse41) = (
        std::is_x86_feature_detected!("avx2"),
        std::is_x86_feature_detected!("bmi2"),
        std::is_x86_feature_detected!("sse4.1"),
    );

    #[cfg(not(any(target_arch = "x86", target_arch = "x86_64")))]
    let (has_avx2, has_bmi2, has_sse41) = (false, false, false);

    SystemInfo {
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        cpu_cores,
        has_avx2,
        has_bmi2,
        has_sse41,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

#[tauri::command]
pub fn get_position_info(fen: String) -> Result<PositionInfo, String> {
    analyze_position(&fen)
}

#[tauri::command]
pub fn load_preferences(state: State<'_, AppState>) -> Result<HashMap<String, String>, String> {
    state.db.get_all_preferences()
}

#[tauri::command]
pub fn save_preference(
    state: State<'_, AppState>,
    key: String,
    value: String,
) -> Result<(), String> {
    state.db.set_preference(&key, &value)
}

// ---------- Engine Commands (Phase 2) ----------

fn resolve_engine_config(db: &Database, engine_id: Option<String>) -> Result<EngineConfig, String> {
    let record = match engine_id {
        Some(id) => db.get_engine(&id)?,
        None => db.get_default_engine()?,
    }
    .ok_or_else(|| {
        "No chess engine configured. Install Stockfish or add a UCI engine.".to_string()
    })?;

    Ok(EngineConfig::from_record(record))
}

#[tauri::command]
pub fn list_engines(state: State<'_, AppState>) -> Result<Vec<EngineConfig>, String> {
    let records = state.db.list_engines()?;
    Ok(records.into_iter().map(EngineConfig::from_record).collect())
}

#[tauri::command]
pub async fn add_custom_engine(
    state: State<'_, AppState>,
    path: String,
) -> Result<EngineConfig, String> {
    let engine_path = Path::new(&path);
    let (uci_name, _author) = probe_engine(engine_path).await?;
    let existing = state.db.list_engines()?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    let config = EngineConfig {
        id: uuid::Uuid::new_v4().to_string(),
        name: uci_name,
        path,
        version: "Custom".to_string(),
        is_default: existing.is_empty(),
        options: EngineOptions::default(),
        created_at: now,
    };
    state.db.upsert_engine(&config.to_record())?;
    Ok(config)
}

#[tauri::command]
pub fn update_engine_options(
    state: State<'_, AppState>,
    engine_id: String,
    options: EngineOptions,
) -> Result<EngineConfig, String> {
    let mut config = resolve_engine_config(&state.db, Some(engine_id))?;
    config.options = options;
    state.db.upsert_engine(&config.to_record())?;
    Ok(config)
}

#[tauri::command]
pub fn set_default_engine(state: State<'_, AppState>, engine_id: String) -> Result<(), String> {
    state.db.set_default_engine(&engine_id)
}

#[tauri::command]
pub fn delete_engine(state: State<'_, AppState>, engine_id: String) -> Result<(), String> {
    state.engine_manager.stop_analysis();
    state.db.delete_engine(&engine_id)
}

#[tauri::command]
pub async fn download_stockfish(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<EngineConfig, String> {
    let config = download_official_stockfish(&app).await?;
    state.db.upsert_engine(&config.to_record())?;
    Ok(config)
}

#[tauri::command]
pub fn start_engine_analysis(
    app: AppHandle,
    state: State<'_, AppState>,
    engine_id: Option<String>,
    fen: String,
    request_id: u64,
) -> Result<(), String> {
    let config = resolve_engine_config(&state.db, engine_id)?;
    state
        .engine_manager
        .start_analysis(app, config, fen, request_id)
}

#[tauri::command]
pub fn stop_engine_analysis(state: State<'_, AppState>) {
    state.engine_manager.stop_analysis();
}

#[tauri::command]
pub async fn analyze_threat_move(
    state: State<'_, AppState>,
    engine_id: Option<String>,
    fen: String,
) -> Result<ThreatResult, String> {
    let config = resolve_engine_config(&state.db, engine_id)?;
    analyze_threat(config, fen).await
}

// ---------- Account Sync & Game Review Commands (Phase 3) ----------

#[tauri::command]
pub fn list_accounts(state: State<'_, AppState>) -> Result<Vec<AccountInfo>, String> {
    let rows = state.db.list_accounts()?;
    Ok(rows
        .into_iter()
        .map(|(rec, count)| AccountInfo::from_record(rec, count))
        .collect())
}

#[tauri::command]
pub async fn add_account(
    state: State<'_, AppState>,
    platform: String,
    username: String,
) -> Result<AccountInfo, String> {
    let plat = platform.trim().to_lowercase();
    let (canonical_name, avatar, ratings) = match plat.as_str() {
        "chesscom" => fetch_chesscom_profile_and_ratings(&username).await?,
        "lichess" => fetch_lichess_profile_and_ratings(&username).await?,
        _ => return Err(format!("Unsupported platform '{platform}'")),
    };

    let id = format!("{plat}:{}", canonical_name.to_lowercase());
    let ratings_json = serde_json::to_string(&ratings).unwrap_or_else(|_| "{}".into());

    let existing_count = state.db.get_account_game_count(&id).unwrap_or(0);
    let existing = state.db.get_account(&id)?;

    let rec = AccountRecord {
        id: id.clone(),
        platform: plat,
        username: canonical_name,
        avatar_url: avatar,
        ratings_json,
        last_synced: existing.and_then(|e| e.last_synced),
    };
    state.db.upsert_account(&rec)?;
    Ok(AccountInfo::from_record(rec, existing_count))
}

#[tauri::command]
pub async fn sync_account(
    app: AppHandle,
    state: State<'_, AppState>,
    account_id: String,
    max_months: Option<usize>,
    full_history: Option<bool>,
) -> Result<SyncResult, String> {
    let mut rec = state
        .db
        .get_account(&account_id)?
        .ok_or_else(|| format!("Account '{account_id}' not found"))?;

    let is_full = full_history.unwrap_or(false) || matches!(max_months, Some(0));

    let games = match rec.platform.as_str() {
        "chesscom" => {
            // Refresh profile & ratings too
            if let Ok((name, avatar, ratings)) =
                fetch_chesscom_profile_and_ratings(&rec.username).await
            {
                rec.username = name;
                rec.avatar_url = avatar;
                rec.ratings_json =
                    serde_json::to_string(&ratings).unwrap_or(rec.ratings_json.clone());
            }
            let months_arg = if is_full {
                None
            } else {
                Some(max_months.unwrap_or(3))
            };
            sync_chesscom_games(&app, &rec.id, &rec.username, months_arg).await?
        }
        "lichess" => {
            if let Ok((name, avatar, ratings)) =
                fetch_lichess_profile_and_ratings(&rec.username).await
            {
                rec.username = name;
                rec.avatar_url = avatar;
                rec.ratings_json =
                    serde_json::to_string(&ratings).unwrap_or(rec.ratings_json.clone());
            }
            if is_full {
                sync_lichess_games(&app, &rec.id, &rec.username, 2000, None).await?
            } else {
                sync_lichess_games(&app, &rec.id, &rec.username, 150, rec.last_synced).await?
            }
        }
        other => return Err(format!("Unsupported platform '{other}'")),
    };

    let newly_imported = state.db.upsert_synced_games(&games)?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    rec.last_synced = Some(now);
    state.db.upsert_account(&rec)?;

    let total_games = state.db.get_account_game_count(&rec.id)?;
    Ok(SyncResult {
        account: AccountInfo::from_record(rec, total_games),
        newly_imported,
        total_games,
    })
}

#[tauri::command]
pub fn delete_account(state: State<'_, AppState>, account_id: String) -> Result<(), String> {
    state.db.delete_account(&account_id)
}

#[tauri::command]
pub fn list_synced_games(
    state: State<'_, AppState>,
    account_id: Option<String>,
    time_class: Option<String>,
    search: Option<String>,
    from_ts: Option<i64>,
    to_ts: Option<i64>,
    limit: Option<usize>,
    offset: Option<usize>,
) -> Result<Vec<SyncedGameSummary>, String> {
    state.db.list_synced_games(
        account_id.as_deref(),
        time_class.as_deref(),
        search.as_deref(),
        from_ts,
        to_ts,
        limit.unwrap_or(100),
        offset.unwrap_or(0),
    )
}

#[tauri::command]
pub fn get_synced_game(
    state: State<'_, AppState>,
    game_id: String,
) -> Result<Option<SyncedGameRecord>, String> {
    state.db.get_synced_game(&game_id)
}

#[tauri::command]
pub fn get_account_stats(
    state: State<'_, AppState>,
    account_id: Option<String>,
    time_class: Option<String>,
    from_ts: Option<i64>,
    to_ts: Option<i64>,
) -> Result<AccountDetailedStats, String> {
    state.db.compute_account_stats(
        account_id.as_deref(),
        time_class.as_deref(),
        from_ts,
        to_ts,
    )
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn run_game_review(
    app: AppHandle,
    state: State<'_, AppState>,
    pgn: String,
    depth: Option<u32>,
    engine_id: Option<String>,
    game_id: Option<String>,
    white_elo: Option<i32>,
    black_elo: Option<i32>,
    review_id: u64,
) -> Result<GameReviewResult, String> {
    let config = resolve_engine_config(&state.db, engine_id)?;
    let active_token = state.review_coordinator.start_token(review_id);

    // Pause live analysis engine if running so Game Review workers get full CPU
    state.engine_manager.stop_analysis();

    let result = execute_game_review(
        app,
        config,
        pgn,
        depth.unwrap_or(14),
        review_id,
        active_token,
        white_elo,
        black_elo,
    )
    .await?;

    if let Some(ref gid) = game_id {
        if let Ok(json) = serde_json::to_string(&result) {
            let _ = state.db.save_game_review(
                gid,
                &json,
                result.white_accuracy,
                result.black_accuracy,
            );
        }
    }

    Ok(result)
}

#[tauri::command]
pub fn cancel_game_review(state: State<'_, AppState>) {
    state.review_coordinator.cancel();
}

// ---------- Local Game Databases & Opening Explorer Commands (Phase 4) ----------

fn to_database_info(rec: GameDatabaseRecord) -> GameDatabaseInfo {
    let size = std::fs::metadata(&rec.path).map(|m| m.len()).unwrap_or(0);
    GameDatabaseInfo {
        id: rec.id,
        name: rec.name,
        path: rec.path,
        game_count: rec.game_count,
        file_size_bytes: size,
        created_at: rec.created_at,
    }
}

#[tauri::command]
pub fn list_game_databases(state: State<'_, AppState>) -> Result<Vec<GameDatabaseInfo>, String> {
    let records = state.db.list_game_databases()?;
    Ok(records.into_iter().map(to_database_info).collect())
}

#[tauri::command]
pub async fn create_game_database(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    seed_master_pack: Option<bool>,
) -> Result<GameDatabaseInfo, String> {
    let clean_name = name.trim();
    if clean_name.is_empty() {
        return Err("Database name cannot be empty.".to_string());
    }

    let id = uuid::Uuid::new_v4().to_string();
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed resolving app data dir: {e}"))?;
    let db_dir = app_data_dir.join("databases");
    let db_path = db_dir.join(format!("{id}.db3"));

    let seed = seed_master_pack.unwrap_or(false);
    let db_path_clone = db_path.clone();
    let game_count = tokio::task::spawn_blocking(move || -> Result<i64, String> {
        let conn = init_database_file(&db_path_clone)?;
        drop(conn);
        if seed {
            let (_, _, total) = seed_master_classics(&db_path_clone)?;
            Ok(total)
        } else {
            Ok(0)
        }
    })
    .await
    .map_err(|e| format!("Database creation panicked: {e}"))??;

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    let rec = GameDatabaseRecord {
        id,
        name: clean_name.to_string(),
        path: db_path.to_string_lossy().to_string(),
        game_count,
        created_at: now,
    };
    state.db.upsert_game_database(&rec)?;
    Ok(to_database_info(rec))
}

#[tauri::command]
pub fn delete_game_database(
    state: State<'_, AppState>,
    database_id: String,
) -> Result<(), String> {
    if let Some(rec) = state.db.get_game_database(&database_id)? {
        let p = Path::new(&rec.path);
        let _ = std::fs::remove_file(p);
        let _ = std::fs::remove_file(format!("{}-wal", rec.path));
        let _ = std::fs::remove_file(format!("{}-shm", rec.path));
    }
    state.db.delete_game_database(&database_id)
}

#[tauri::command]
pub async fn import_pgn_to_database(
    app: AppHandle,
    state: State<'_, AppState>,
    database_id: String,
    pgn_path: String,
) -> Result<DbImportResult, String> {
    let rec = state
        .db
        .get_game_database(&database_id)?
        .ok_or_else(|| format!("Database '{database_id}' not found"))?;

    let db_id_clone = database_id.clone();
    let db_path = Path::new(&rec.path).to_path_buf();
    let pgn_file = Path::new(&pgn_path).to_path_buf();

    let (imported, skipped, total_games) = tokio::task::spawn_blocking(move || {
        import_pgn_file(&app, &db_id_clone, &db_path, &pgn_file)
    })
    .await
    .map_err(|e| format!("PGN import task panicked: {e}"))??;

    state
        .db
        .update_game_database_count(&database_id, total_games)?;

    Ok(DbImportResult {
        database_id,
        imported_games: imported,
        skipped_games: skipped,
        total_games,
    })
}

#[tauri::command]
pub async fn import_synced_games_to_database(
    state: State<'_, AppState>,
    database_id: String,
    account_id: Option<String>,
) -> Result<DbImportResult, String> {
    let rec = state
        .db
        .get_game_database(&database_id)?
        .ok_or_else(|| format!("Database '{database_id}' not found"))?;

    let pgns = state.db.get_synced_pgns(account_id.as_deref())?;
    let db_path = Path::new(&rec.path).to_path_buf();

    let (imported, skipped, total_games) = tokio::task::spawn_blocking(move || {
        let mut conn = init_database_file(&db_path)?;
        let (imp, skip) = insert_pgn_games_batch(&mut conn, &pgns)?;
        let total = count_games(&conn)?;
        Ok::<(usize, usize, i64), String>((imp, skip, total))
    })
    .await
    .map_err(|e| format!("Synced import task panicked: {e}"))??;

    state
        .db
        .update_game_database_count(&database_id, total_games)?;

    Ok(DbImportResult {
        database_id,
        imported_games: imported,
        skipped_games: skipped,
        total_games,
    })
}

#[tauri::command]
pub async fn query_database_games(
    state: State<'_, AppState>,
    database_id: String,
    filter: GameQueryFilter,
) -> Result<GameQueryResult, String> {
    let rec = state
        .db
        .get_game_database(&database_id)?
        .ok_or_else(|| format!("Database '{database_id}' not found"))?;
    let db_path = Path::new(&rec.path).to_path_buf();

    tokio::task::spawn_blocking(move || query_games(&db_path, &filter))
        .await
        .map_err(|e| format!("Query task panicked: {e}"))?
}

#[tauri::command]
pub fn get_database_game_pgn(
    state: State<'_, AppState>,
    database_id: String,
    game_id: i64,
) -> Result<Option<String>, String> {
    let rec = state
        .db
        .get_game_database(&database_id)?
        .ok_or_else(|| format!("Database '{database_id}' not found"))?;
    get_game_pgn(Path::new(&rec.path), game_id)
}

#[tauri::command]
pub async fn get_database_player_stats(
    state: State<'_, AppState>,
    database_id: String,
    player_name: String,
) -> Result<PlayerStatsResult, String> {
    let rec = state
        .db
        .get_game_database(&database_id)?
        .ok_or_else(|| format!("Database '{database_id}' not found"))?;
    let db_path = Path::new(&rec.path).to_path_buf();

    tokio::task::spawn_blocking(move || query_player_stats(&db_path, &player_name))
        .await
        .map_err(|e| format!("Player stats task panicked: {e}"))?
}

#[tauri::command]
pub async fn query_local_explorer(
    state: State<'_, AppState>,
    database_id: String,
    fen: String,
) -> Result<ExplorerResult, String> {
    let rec = state
        .db
        .get_game_database(&database_id)?
        .ok_or_else(|| format!("Database '{database_id}' not found"))?;
    let db_path = Path::new(&rec.path).to_path_buf();

    tokio::task::spawn_blocking(move || query_local_opening_explorer(&db_path, &fen))
        .await
        .map_err(|e| format!("Local explorer task panicked: {e}"))?
}

#[tauri::command]
pub async fn query_online_explorer(
    source: String,
    fen: String,
) -> Result<ExplorerResult, String> {
    query_lichess_explorer(&source, &fen).await
}

#[tauri::command]
pub async fn query_tablebase(fen: String) -> Result<Option<TablebaseResult>, String> {
    query_syzygy_tablebase(&fen).await
}

// ---------- Play vs Bots Commands (Phase 5) ----------

#[tauri::command]
pub async fn get_bot_move(
    state: State<'_, AppState>,
    engine_id: Option<String>,
    fen: String,
    target_elo: u32,
    think_time_ms: Option<u32>,
) -> Result<BotMoveResult, String> {
    let config = resolve_engine_config(&state.db, engine_id)?;
    compute_bot_move(config, fen, target_elo, think_time_ms).await
}

#[tauri::command]
pub async fn get_hint_move(
    state: State<'_, AppState>,
    engine_id: Option<String>,
    fen: String,
) -> Result<BotMoveResult, String> {
    let config = resolve_engine_config(&state.db, engine_id)?;
    compute_hint_move(config, fen).await
}

// ---------- Repertoire FSRS & Offline Puzzles Commands (Phase 6) ----------

fn now_epoch_sec() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

#[tauri::command]
pub fn list_repertoires(state: State<'_, AppState>) -> Result<Vec<RepertoireSummary>, String> {
    state.db.list_repertoires(now_epoch_sec())
}

#[tauri::command]
pub fn create_repertoire(
    state: State<'_, AppState>,
    name: String,
    color: String,
    description: Option<String>,
    pgn: Option<String>,
    preset_id: Option<String>,
) -> Result<RepertoireSummary, String> {
    let preset = preset_id
        .as_deref()
        .and_then(|pid| STARTER_REPERTOIRES.iter().find(|p| p.id == pid));

    let final_name = preset
        .map(|p| p.name.to_string())
        .unwrap_or_else(|| name.trim().to_string());
    if final_name.is_empty() {
        return Err("Repertoire name cannot be empty.".to_string());
    }

    let final_color = preset
        .map(|p| p.color.to_string())
        .unwrap_or_else(|| if color == "b" { "b".into() } else { "w".into() });
    let final_desc = preset
        .map(|p| p.description.to_string())
        .or(description)
        .unwrap_or_default();
    let final_pgn = preset
        .map(|p| p.pgn.to_string())
        .or(pgn)
        .unwrap_or_else(|| "*".to_string());

    let now = now_epoch_sec();
    let id = uuid::Uuid::new_v4().to_string();
    let rec = RepertoireRecord {
        id: id.clone(),
        name: final_name,
        color: final_color.clone(),
        description: final_desc,
        pgn: final_pgn.clone(),
        created_at: now,
        updated_at: now,
    };

    state.db.upsert_repertoire(&rec)?;
    let cards = extract_repertoire_cards_from_pgn(&final_pgn, &final_color)?;
    state.db.sync_repertoire_cards(&id, &cards, now)?;

    state
        .db
        .list_repertoires(now)?
        .into_iter()
        .find(|r| r.id == id)
        .ok_or_else(|| "Failed to load created repertoire".to_string())
}

#[tauri::command]
pub fn save_repertoire_pgn(
    state: State<'_, AppState>,
    repertoire_id: String,
    pgn: String,
) -> Result<RepertoireSummary, String> {
    let mut rec = state
        .db
        .get_repertoire(&repertoire_id)?
        .ok_or_else(|| format!("Repertoire '{repertoire_id}' not found"))?;
    let now = now_epoch_sec();
    rec.pgn = pgn.clone();
    rec.updated_at = now;
    state.db.upsert_repertoire(&rec)?;

    let cards = extract_repertoire_cards_from_pgn(&pgn, &rec.color)?;
    state
        .db
        .sync_repertoire_cards(&repertoire_id, &cards, now)?;

    state
        .db
        .list_repertoires(now)?
        .into_iter()
        .find(|r| r.id == repertoire_id)
        .ok_or_else(|| "Failed loading updated repertoire".to_string())
}

#[tauri::command]
pub fn delete_repertoire(
    state: State<'_, AppState>,
    repertoire_id: String,
) -> Result<(), String> {
    state.db.delete_repertoire(&repertoire_id)
}

#[tauri::command]
pub fn get_repertoire_cards(
    state: State<'_, AppState>,
    repertoire_id: String,
    due_only: Option<bool>,
) -> Result<Vec<RepertoireCardRecord>, String> {
    let due_before = if due_only.unwrap_or(false) {
        Some(now_epoch_sec())
    } else {
        None
    };
    state.db.list_repertoire_cards(&repertoire_id, due_before)
}

#[tauri::command]
pub fn review_repertoire_card(
    state: State<'_, AppState>,
    card_id: String,
    grade: u8,
) -> Result<RepertoireCardRecord, String> {
    let card = state
        .db
        .get_repertoire_card(&card_id)?
        .ok_or_else(|| format!("Repertoire card '{card_id}' not found"))?;
    let now = now_epoch_sec();
    let upd = schedule_fsrs(
        card.stability,
        card.difficulty,
        card.reps,
        card.lapses,
        card.last_reviewed,
        now,
        grade,
    );
    state.db.update_repertoire_card_fsrs(
        &card_id,
        upd.stability,
        upd.difficulty,
        upd.reps,
        upd.lapses,
        upd.due_at,
        now,
    )?;
    state
        .db
        .get_repertoire_card(&card_id)?
        .ok_or_else(|| "Failed reloading updated card".to_string())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PuzzleStatsInfo {
    pub total_puzzles: i64,
    pub profile: PuzzleProfile,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PuzzleSubmitResult {
    pub profile: PuzzleProfile,
    pub rating_delta: i32,
}

fn ensure_puzzles_seeded(db: &Database) -> Result<i64, String> {
    let count = db.count_puzzles()?;
    if count == 0 {
        let starter = starter_puzzles();
        db.insert_puzzles_batch(&starter)?;
        return db.count_puzzles();
    }
    Ok(count)
}

#[tauri::command]
pub fn get_puzzle_stats(state: State<'_, AppState>) -> Result<PuzzleStatsInfo, String> {
    let total_puzzles = ensure_puzzles_seeded(&state.db)?;
    let profile = load_puzzle_profile(&state.db);
    Ok(PuzzleStatsInfo {
        total_puzzles,
        profile,
    })
}

#[tauri::command]
pub async fn import_puzzle_csv(
    app: AppHandle,
    state: State<'_, AppState>,
    csv_path: String,
) -> Result<usize, String> {
    let db = Arc::clone(&state.db);
    let path = Path::new(&csv_path).to_path_buf();
    tokio::task::spawn_blocking(move || import_lichess_puzzle_csv(&app, &db, &path))
        .await
        .map_err(|e| format!("Puzzle CSV import panicked: {e}"))?
}

#[tauri::command]
pub fn get_next_puzzle(
    state: State<'_, AppState>,
    theme: Option<String>,
    min_rating: Option<i32>,
    max_rating: Option<i32>,
    exclude_ids: Option<Vec<String>>,
) -> Result<Option<PuzzleRecord>, String> {
    ensure_puzzles_seeded(&state.db)?;
    let profile = load_puzzle_profile(&state.db);
    let center = profile.rating.round() as i32;
    let min_r = min_rating.unwrap_or((center - 280).max(400));
    let max_r = max_rating.unwrap_or((center + 280).min(3200));
    let excludes = exclude_ids.unwrap_or_default();
    state
        .db
        .query_next_puzzle(min_r, max_r, theme.as_deref(), &excludes)
}

#[tauri::command]
pub fn get_puzzle_rush_batch(
    state: State<'_, AppState>,
    count: Option<usize>,
) -> Result<Vec<PuzzleRecord>, String> {
    ensure_puzzles_seeded(&state.db)?;
    state.db.query_puzzle_rush_batch(count.unwrap_or(50))
}

#[tauri::command]
pub fn submit_puzzle_result(
    state: State<'_, AppState>,
    puzzle_id: String,
    solved: bool,
) -> Result<PuzzleSubmitResult, String> {
    state.db.record_puzzle_attempt(&puzzle_id, solved)?;
    let puzzle_rating = state
        .db
        .get_puzzle_rating(&puzzle_id)?
        .unwrap_or(1200) as f64;
    let mut profile = load_puzzle_profile(&state.db);
    let prev_round = profile.rating.round() as i32;

    let (next_r, next_rd, next_vol) = update_glicko2(
        profile.rating,
        profile.rd,
        profile.volatility,
        puzzle_rating,
        90.0,
        if solved { 1.0 } else { 0.0 },
    );

    profile.rating = next_r;
    profile.rd = next_rd;
    profile.volatility = next_vol;
    if solved {
        profile.solved_total += 1;
        profile.streak_current += 1;
        if profile.streak_current > profile.streak_best {
            profile.streak_best = profile.streak_current;
        }
    } else {
        profile.streak_current = 0;
    }

    save_puzzle_profile(&state.db, &profile)?;
    let rating_delta = (next_r.round() as i32) - prev_round;

    Ok(PuzzleSubmitResult {
        profile,
        rating_delta,
    })
}

#[tauri::command]
pub fn save_puzzle_rush_score(
    state: State<'_, AppState>,
    mode: String,
    score: i32,
) -> Result<PuzzleProfile, String> {
    let mut profile = load_puzzle_profile(&state.db);
    match mode.as_str() {
        "3m" if score > profile.rush_3m_best => profile.rush_3m_best = score,
        "5m" if score > profile.rush_5m_best => profile.rush_5m_best = score,
        "survival" if score > profile.rush_survival_best => profile.rush_survival_best = score,
        _ => {}
    }
    save_puzzle_profile(&state.db, &profile)?;
    Ok(profile)
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn sample_middlegame_position(
    state: State<'_, AppState>,
    source: String,
    database_id: Option<String>,
    account_id: Option<String>,
    side: Option<String>,
    min_move: Option<usize>,
    max_move: Option<usize>,
    eco_filter: Option<String>,
    min_elo: Option<i32>,
    explicit_pgn: Option<String>,
    explicit_white: Option<String>,
    explicit_black: Option<String>,
    explicit_opening: Option<String>,
) -> Result<MiddlegameSample, String> {
    let min_m = min_move.unwrap_or(10).clamp(6, 40);
    let max_m = max_move.unwrap_or(26).clamp(min_m, 60);
    let desired_side = side
        .as_deref()
        .map(str::trim)
        .filter(|s| *s == "w" || *s == "b")
        .map(str::to_string);

    let seed = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| (d.as_nanos() as u64) ^ (d.as_secs().wrapping_mul(2654435761)))
        .unwrap_or(17);

    if source == "explicit" {
        let pgn = explicit_pgn
            .filter(|p| !p.trim().is_empty())
            .ok_or_else(|| "No PGN provided for explicit middlegame extraction.".to_string())?;
        let cand = GamePgnCandidate {
            pgn,
            white: explicit_white.unwrap_or_else(|| "White".to_string()),
            black: explicit_black.unwrap_or_else(|| "Black".to_string()),
            white_elo: None,
            black_elo: None,
            eco: None,
            opening: explicit_opening,
            result: "*".to_string(),
            source_label: "Selected Game".to_string(),
        };
        return extract_middlegame_from_candidate(
            &cand,
            desired_side.as_deref(),
            min_m,
            max_m,
            seed,
        )
        .or_else(|| {
            // Fall back to wider middlegame window for short/unusual explicit games
            extract_middlegame_from_candidate(&cand, desired_side.as_deref(), 6, 45, seed)
        })
        .ok_or_else(|| {
            "No qualifying middlegame position found in that game (it may end too early).".to_string()
        });
    }

    let candidates: Vec<GamePgnCandidate> = match source.as_str() {
        "database" => {
            let db_id = database_id
                .ok_or_else(|| "Please select a local database first.".to_string())?;
            let rec = state
                .db
                .get_game_database(&db_id)?
                .ok_or_else(|| format!("Database '{db_id}' not found."))?;
            let db_path = Path::new(&rec.path).to_path_buf();
            let db_name = rec.name.clone();
            let min_ply = (min_m * 2) as i32;
            let eco_c = eco_filter.clone();
            let rows = tokio::task::spawn_blocking(move || {
                sample_candidate_games(&db_path, min_ply, eco_c.as_deref(), min_elo, 25)
            })
            .await
            .map_err(|e| format!("Middlegame DB sampler panicked: {e}"))??;

            if rows.is_empty() {
                return Err(format!(
                    "No games matching your filters were found in '{db_name}'. Import a PGN file on the Databases page or clear the ECO/Elo filter."
                ));
            }
            rows.into_iter()
                .map(|(pgn, white, black, white_elo, black_elo, eco, opening, result)| {
                    GamePgnCandidate {
                        pgn,
                        white,
                        black,
                        white_elo,
                        black_elo,
                        eco,
                        opening,
                        result,
                        source_label: format!("DB: {db_name}"),
                    }
                })
                .collect()
        }
        "synced" => {
            let rows = state.db.sample_synced_games_for_middlegame(
                account_id.as_deref(),
                eco_filter.as_deref(),
                25,
            )?;
            if rows.is_empty() {
                return Err(
                    "No synced games found. Link & sync an account on the Users page first."
                        .to_string(),
                );
            }
            rows.into_iter()
                .map(|g| GamePgnCandidate {
                    pgn: g.pgn,
                    white: g.white,
                    black: g.black,
                    white_elo: g.white_elo,
                    black_elo: g.black_elo,
                    eco: g.eco,
                    opening: g.opening_name,
                    result: g.result,
                    source_label: "Your Synced Games".to_string(),
                })
                .collect()
        }
        _ => {
            let mut list = starter_middlegame_candidates();
            if let Some(ref f) = eco_filter {
                let q = f.trim().to_ascii_lowercase();
                if !q.is_empty() {
                    let filtered: Vec<GamePgnCandidate> = list
                        .iter()
                        .filter(|c| {
                            c.eco
                                .as_deref()
                                .unwrap_or("")
                                .to_ascii_lowercase()
                                .contains(&q)
                                || c.opening
                                    .as_deref()
                                    .unwrap_or("")
                                    .to_ascii_lowercase()
                                    .contains(&q)
                        })
                        .cloned()
                        .collect();
                    if !filtered.is_empty() {
                        list = filtered;
                    }
                }
            }
            list
        }
    };

    if candidates.is_empty() {
        return Err("No candidate games available to sample a middlegame from.".to_string());
    }

    let start = (seed as usize) % candidates.len();
    for offset in 0..candidates.len() {
        let idx = (start + offset) % candidates.len();
        let move_seed = seed.wrapping_add((offset as u64).wrapping_mul(31));
        if let Some(sample) = extract_middlegame_from_candidate(
            &candidates[idx],
            desired_side.as_deref(),
            min_m,
            max_m,
            move_seed,
        ) {
            return Ok(sample);
        }
    }

    Err("None of the sampled games contained a valid middlegame in the selected move range. Try widening the move range or clearing filters.".to_string())
}

#[tauri::command]
pub async fn evaluate_training_move(
    state: State<'_, AppState>,
    engine_id: Option<String>,
    fen_before: String,
    uci: String,
    depth: Option<u32>,
    ply: Option<usize>,
) -> Result<TrainingMoveFeedback, String> {
    let config = resolve_engine_config(&state.db, engine_id)?;
    run_training_move_eval(config, fen_before, uci, depth.unwrap_or(13), ply.unwrap_or(20)).await
}
