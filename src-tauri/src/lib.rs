pub mod chess;
pub mod commands;
pub mod database;
pub mod db;
pub mod engine;
pub mod explorer;
pub mod review;
pub mod sync;
pub mod training;

use commands::AppState;
use db::Database;
use engine::manager::EngineManager;
use review::analyzer::ReviewCoordinator;
use std::sync::Arc;
use tauri::{Manager, RunEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
            let db_path = app_data_dir.join("gambit.db");
            let db = Database::init(&db_path)?;
            let engine_manager = Arc::new(EngineManager::new());
            let review_coordinator = Arc::new(ReviewCoordinator::new());
            app.manage(AppState {
                db: Arc::new(db),
                engine_manager,
                review_coordinator,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_system_info,
            commands::get_position_info,
            commands::load_preferences,
            commands::save_preference,
            commands::list_engines,
            commands::add_custom_engine,
            commands::update_engine_options,
            commands::set_default_engine,
            commands::delete_engine,
            commands::download_stockfish,
            commands::start_engine_analysis,
            commands::stop_engine_analysis,
            commands::analyze_threat_move,
            commands::list_accounts,
            commands::add_account,
            commands::sync_account,
            commands::delete_account,
            commands::list_synced_games,
            commands::get_synced_game,
            commands::get_account_stats,
            commands::run_game_review,
            commands::cancel_game_review,
            commands::list_game_databases,
            commands::create_game_database,
            commands::delete_game_database,
            commands::import_pgn_to_database,
            commands::import_synced_games_to_database,
            commands::query_database_games,
            commands::get_database_game_pgn,
            commands::get_database_player_stats,
            commands::query_local_explorer,
            commands::query_online_explorer,
            commands::query_tablebase,
            commands::get_bot_move,
            commands::get_hint_move,
            commands::list_repertoires,
            commands::create_repertoire,
            commands::save_repertoire_pgn,
            commands::delete_repertoire,
            commands::get_repertoire_cards,
            commands::review_repertoire_card,
            commands::get_puzzle_stats,
            commands::import_puzzle_csv,
            commands::get_next_puzzle,
            commands::get_puzzle_rush_batch,
            commands::submit_puzzle_result,
            commands::save_puzzle_rush_score,
            commands::sample_middlegame_position,
            commands::evaluate_training_move,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Gambit");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<AppState>() {
                state.review_coordinator.cancel();
                state.engine_manager.shutdown();
            }
        }
    });
}
