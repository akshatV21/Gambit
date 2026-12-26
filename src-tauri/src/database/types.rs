use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameDatabaseInfo {
    pub id: String,
    pub name: String,
    pub path: String,
    pub game_count: i64,
    pub file_size_bytes: u64,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseGameRow {
    pub id: i64,
    pub event: String,
    pub site: String,
    pub date: String,
    pub white: String,
    pub black: String,
    pub white_elo: Option<i32>,
    pub black_elo: Option<i32>,
    pub result: String,
    pub eco: Option<String>,
    pub opening: Option<String>,
    pub ply_count: i32,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GameQueryFilter {
    pub player: Option<String>,
    pub color: Option<String>,
    pub min_elo: Option<i32>,
    pub max_elo: Option<i32>,
    pub result: Option<String>,
    pub eco: Option<String>,
    pub position_fen: Option<String>,
    pub limit: Option<usize>,
    pub offset: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameQueryResult {
    pub games: Vec<DatabaseGameRow>,
    pub total_matching: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpeningStatRow {
    pub eco: String,
    pub opening: String,
    pub games: i64,
    pub wins: i64,
    pub draws: i64,
    pub losses: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerStatsResult {
    pub player_name: String,
    pub total_games: i64,
    pub white_wins: i64,
    pub white_draws: i64,
    pub white_losses: i64,
    pub black_wins: i64,
    pub black_draws: i64,
    pub black_losses: i64,
    pub top_openings_white: Vec<OpeningStatRow>,
    pub top_openings_black: Vec<OpeningStatRow>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbImportProgressEvent {
    pub database_id: String,
    pub imported_games: usize,
    pub skipped_games: usize,
    pub stage: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbImportResult {
    pub database_id: String,
    pub imported_games: usize,
    pub skipped_games: usize,
    pub total_games: i64,
}
