use crate::db::EngineRecord;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineOptions {
    pub threads: u32,
    pub hash_mb: u32,
    pub multi_pv: u32,
    pub show_wdl: bool,
    pub syzygy_path: Option<String>,
}

impl Default for EngineOptions {
    fn default() -> Self {
        let cores = std::thread::available_parallelism()
            .map(|n| n.get() as u32)
            .unwrap_or(4);
        Self {
            threads: (cores / 2).clamp(1, 8),
            hash_mb: 128,
            multi_pv: 3,
            show_wdl: true,
            syzygy_path: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineConfig {
    pub id: String,
    pub name: String,
    pub path: String,
    pub version: String,
    pub is_default: bool,
    pub options: EngineOptions,
    pub created_at: i64,
}

impl EngineConfig {
    pub fn from_record(rec: EngineRecord) -> Self {
        let options = serde_json::from_str::<EngineOptions>(&rec.options_json)
            .unwrap_or_default();
        Self {
            id: rec.id,
            name: rec.name,
            path: rec.path,
            version: rec.version,
            is_default: rec.is_default,
            options,
            created_at: rec.created_at,
        }
    }

    pub fn to_record(&self) -> EngineRecord {
        EngineRecord {
            id: self.id.clone(),
            name: self.name.clone(),
            path: self.path.clone(),
            version: self.version.clone(),
            is_default: self.is_default,
            options_json: serde_json::to_string(&self.options).unwrap_or_else(|_| "{}".into()),
            created_at: self.created_at,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EngineScore {
    /// "cp" or "mate" (always from White's perspective)
    pub kind: String,
    /// Centipawns or mate-in-N plies/moves (positive = White winning, negative = Black winning)
    pub value: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WdlInfo {
    /// Permille (0..=1000), always from White's perspective
    pub win: u32,
    pub draw: u32,
    pub loss: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PvLine {
    pub multipv: u32,
    pub depth: u32,
    pub seldepth: u32,
    pub score: EngineScore,
    pub wdl: Option<WdlInfo>,
    pub nodes: u64,
    pub nps: u64,
    pub time_ms: u64,
    pub pv_uci: Vec<String>,
    pub pv_san: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisUpdateEvent {
    pub request_id: u64,
    pub fen: String,
    pub engine_id: String,
    pub engine_name: String,
    pub depth: u32,
    pub nodes: u64,
    pub nps: u64,
    pub lines: Vec<PvLine>,
    pub best_move: Option<String>,
    pub is_running: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreatResult {
    pub fen: String,
    pub threat_uci: Option<String>,
    pub threat_san: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressEvent {
    pub stage: String,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: f32,
}
