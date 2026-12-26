use crate::db::AccountRecord;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AccountRatings {
    pub rapid: Option<i32>,
    pub blitz: Option<i32>,
    pub bullet: Option<i32>,
    pub daily: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountInfo {
    pub id: String,
    pub platform: String,
    pub username: String,
    pub avatar_url: Option<String>,
    pub ratings: AccountRatings,
    pub last_synced: Option<i64>,
    pub game_count: i64,
}

impl AccountInfo {
    pub fn from_record(rec: AccountRecord, game_count: i64) -> Self {
        let ratings = serde_json::from_str::<AccountRatings>(&rec.ratings_json)
            .unwrap_or_default();
        Self {
            id: rec.id,
            platform: rec.platform,
            username: rec.username,
            avatar_url: rec.avatar_url,
            ratings,
            last_synced: rec.last_synced,
            game_count,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncProgressEvent {
    pub account_id: String,
    pub stage: String,
    pub fetched_games: usize,
    pub archives_done: usize,
    pub archives_total: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub account: AccountInfo,
    pub newly_imported: usize,
    pub total_games: i64,
}
