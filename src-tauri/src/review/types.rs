use crate::engine::types::EngineScore;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum MoveClassification {
    Brilliant,
    Great,
    Best,
    Excellent,
    Good,
    Book,
    Inaccuracy,
    Mistake,
    Miss,
    Blunder,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ClassificationCounts {
    pub brilliant: u32,
    pub great: u32,
    pub best: u32,
    pub excellent: u32,
    pub good: u32,
    pub book: u32,
    pub inaccuracy: u32,
    pub mistake: u32,
    pub miss: u32,
    pub blunder: u32,
}

impl ClassificationCounts {
    pub fn increment(&mut self, c: MoveClassification) {
        match c {
            MoveClassification::Brilliant => self.brilliant += 1,
            MoveClassification::Great => self.great += 1,
            MoveClassification::Best => self.best += 1,
            MoveClassification::Excellent => self.excellent += 1,
            MoveClassification::Good => self.good += 1,
            MoveClassification::Book => self.book += 1,
            MoveClassification::Inaccuracy => self.inaccuracy += 1,
            MoveClassification::Mistake => self.mistake += 1,
            MoveClassification::Miss => self.miss += 1,
            MoveClassification::Blunder => self.blunder += 1,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewedMove {
    pub ply: usize,
    pub move_number: usize,
    pub color: String,
    pub san: String,
    pub uci: String,
    pub from: String,
    pub to: String,
    pub fen_before: String,
    pub fen_after: String,
    pub eval_before: EngineScore,
    pub eval_after: EngineScore,
    /// Win probability (0..100) from White's perspective
    pub win_pct_before: f64,
    /// Win probability (0..100) from White's perspective
    pub win_pct_after: f64,
    pub accuracy: f64,
    pub classification: MoveClassification,
    pub best_move_uci: Option<String>,
    pub best_move_san: Option<String>,
    pub best_pv_san: Vec<String>,
    pub coach_title: String,
    pub coach_explanation: String,
    pub opening_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameReviewResult {
    pub white_accuracy: f64,
    pub black_accuracy: f64,
    pub white_estimated_elo: u32,
    pub black_estimated_elo: u32,
    pub white_counts: ClassificationCounts,
    pub black_counts: ClassificationCounts,
    pub moves: Vec<ReviewedMove>,
    pub opening_eco: Option<String>,
    pub opening_name: Option<String>,
    pub depth: u32,
    pub engine_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewProgressEvent {
    pub review_id: u64,
    pub completed_plies: usize,
    pub total_plies: usize,
    pub percent: f32,
    pub current_san: String,
}
