use crate::db::{Database, PuzzleRecord};
use serde::{Deserialize, Serialize};
use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::Path;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PuzzleProfile {
    pub rating: f64,
    pub rd: f64,
    pub volatility: f64,
    pub solved_total: i64,
    pub streak_current: i64,
    pub streak_best: i64,
    pub rush_3m_best: i32,
    pub rush_5m_best: i32,
    pub rush_survival_best: i32,
}

impl Default for PuzzleProfile {
    fn default() -> Self {
        Self {
            rating: 1200.0,
            rd: 220.0,
            volatility: 0.06,
            solved_total: 0,
            streak_current: 0,
            streak_best: 0,
            rush_3m_best: 0,
            rush_5m_best: 0,
            rush_survival_best: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PuzzleImportProgressEvent {
    pub imported: usize,
    pub stage: String,
}

/// Curated tactical puzzle collection covering 700..2200 ratings and classic motifs.
/// Convention: `moves[0]` is opponent's last move (animated on puzzle load); `moves[1..]` is the forced solution.
pub fn starter_puzzles() -> Vec<PuzzleRecord> {
    let raw: &[(&str, &str, &str, i32, &str)] = &[
        // Mate in 1 & Back Rank
        ("pz_01", "6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1", "g8f8 d1d8", 720, "mateIn1 backRankMate"),
        ("pz_02", "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 3 3", "d7d6 f3f7", 760, "mateIn1"),
        ("pz_03", "6k1/pp3ppp/8/8/8/8/PP3PPP/2R3K1 b - - 0 1", "g8f8 c1c8", 740, "mateIn1 backRankMate"),
        ("pz_04", "4r1k1/5ppp/8/8/8/2B5/5PPP/5RK1 w - - 0 1", "f1e1 e8e1", 790, "mateIn1 backRankMate"),
        ("pz_05", "6k1/5ppp/8/8/8/8/4QPPP/6K1 b - - 0 1", "g8f8 e2e8", 820, "mateIn1 backRankMate"),
        ("pz_06", "r4rk1/5ppp/8/8/8/2N5/5PPP/R3R1K1 b - - 0 1", "f8e8 e1e8", 850, "mateIn1 backRankMate"),
        ("pz_07", "6k1/5ppp/8/8/2B5/5Q2/6PP/6K1 b - - 0 1", "g8h8 f3a8", 880, "mateIn1 backRankMate"),
        ("pz_08", "r2q1rk1/ppp2ppp/2n5/3np3/2B5/5Q2/PPPP1PPP/RNB2RK1 b - - 0 8", "c6d4 f3d5", 980, "fork"),
        // Knight & Queen Forks
        ("pz_09", "r1bqk2r/pppp1ppp/2n2n2/4p3/1bB1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 4 4", "e1g1 b4c3", 950, "capture"),
        ("pz_10", "4k3/8/8/8/3r4/8/2N5/4K3 b - - 0 1", "e8e7 c2d4", 890, "capture"),
        ("pz_11", "r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 4 4", "f8c5 g5f7", 1080, "fork"),
        ("pz_12", "4k3/5ppp/8/8/8/3N4/5PPP/3q2K1 w - - 0 1", "d3e1 d1e1", 920, "mateIn1"),
        ("pz_13", "r2qk2r/ppp2ppp/2n1bn2/3pp3/4P3/2NP1N2/PPP2PPP/R1BQKB1R w KQkq - 0 6", "e4d5 f6d5", 1040, "capture"),
        ("pz_14", "3rk3/8/8/8/8/4N3/4P3/4K3 b - - 0 1", "d8d2 e1d2", 940, "capture"),
        // Pins & Skewers
        ("pz_15", "4k3/8/8/8/4r3/8/4Q3/4K3 b - - 0 1", "e8d7 e2e4", 910, "pin"),
        ("pz_16", "2r3k1/5ppp/8/8/8/2B5/5PPP/3R2K1 b - - 0 1", "c8c3 d1d8", 1020, "backRankMate mateIn1"),
        ("pz_17", "4k3/r7/8/8/8/8/8/1R2K3 b - - 0 1", "e8d7 b1b7", 990, "skewer"),
        ("pz_18", "3qk3/8/8/8/8/8/3R4/4K3 b - - 0 1", "d8d2 e1d2", 960, "capture"),
        // Multi-move Mates & Deflections
        ("pz_19", "6k1/5ppp/8/8/8/8/1R3PPP/3R2K1 b - - 0 1", "g8f8 d1d8 f8e7 b2b7", 1180, "mateIn2"),
        ("pz_20", "r4rk1/5ppp/8/8/8/8/5PPP/2R1R1K1 b - - 0 1", "f8e8 e1e8 a8e8 c1e1", 1260, "backRankMate deflection"),
        ("pz_21", "3r2k1/5ppp/8/8/8/8/5PPP/2QR2K1 b - - 0 1", "d8d1 c1d1 g8f8 d1d8", 1310, "backRankMate mateIn2"),
        ("pz_22", "r2q1rk1/ppp2ppp/2n5/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 b - - 0 8", "c6a5 c4f7 f8f7 f3e5", 1380, "sacrifice fork"),
        // Pawn Promotion & Endgames
        ("pz_23", "8/3P4/8/8/8/4k3/8/4K3 b - - 0 1", "e3d3 d7d8q", 860, "promotion endgame"),
        ("pz_24", "8/1P6/8/8/8/k7/8/2K5 b - - 0 1", "a3b3 b7b8q", 840, "promotion endgame"),
        ("pz_25", "8/5P2/8/4k3/8/8/4K3/8 b - - 0 1", "e5e4 f7f8q", 870, "promotion endgame"),
        // Discovered Attacks & Skewers
        ("pz_26", "4k3/4r3/8/8/8/8/4B3/4R1K1 b - - 0 1", "e7e2 e1e2", 1050, "pin"),
        ("pz_27", "r3k3/8/8/8/8/8/4B3/4R1K1 b - - 0 1", "e8f7 e2h5", 1340, "discoveredAttack"),
        ("pz_28", "6k1/5p1p/6p1/8/8/1B6/5PPP/4R1K1 b - - 0 1", "g8g7 e1e7", 1220, "attack"),
        ("pz_29", "4r1k1/pp3ppp/8/8/8/2B5/PP3PPP/3R2K1 b - - 0 1", "e8e1 d1e1", 1120, "capture"),
        ("pz_30", "r1b2rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 b - - 0 6", "f6g4 h2h3", 1150, "defense"),
    ];

    raw.iter()
        .map(|&(id, fen, moves, rating, themes)| PuzzleRecord {
            id: id.to_string(),
            fen: fen.to_string(),
            moves: moves.to_string(),
            rating,
            themes: themes.to_string(),
            solved_count: 0,
            failed_count: 0,
        })
        .collect()
}

pub fn load_puzzle_profile(db: &Database) -> PuzzleProfile {
    if let Ok(prefs) = db.get_all_preferences() {
        if let Some(raw) = prefs.get("puzzle_profile") {
            if let Ok(profile) = serde_json::from_str::<PuzzleProfile>(raw) {
                return profile;
            }
        }
    }
    PuzzleProfile::default()
}

pub fn save_puzzle_profile(db: &Database, profile: &PuzzleProfile) -> Result<(), String> {
    let json = serde_json::to_string(profile)
        .map_err(|e| format!("Failed serializing puzzle profile: {e}"))?;
    db.set_preference("puzzle_profile", &json)
}

/// Streams a Lichess puzzle CSV (`PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,...`)
/// and batch-inserts puzzles into SQLite.
pub fn import_lichess_puzzle_csv(
    app: &AppHandle,
    db: &Database,
    csv_path: &Path,
) -> Result<usize, String> {
    let file =
        File::open(csv_path).map_err(|e| format!("Failed opening CSV file: {e}"))?;
    let reader = BufReader::with_capacity(128 * 1024, file);

    let mut batch: Vec<PuzzleRecord> = Vec::with_capacity(500);
    let mut total_imported = 0usize;

    for (idx, line_res) in reader.lines().enumerate() {
        let line = line_res.map_err(|e| format!("CSV read error: {e}"))?;
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if idx == 0 && trimmed.starts_with("PuzzleId") {
            continue;
        }

        let cols: Vec<&str> = trimmed.split(',').collect();
        if cols.len() < 4 {
            continue;
        }
        let id = cols[0].trim();
        let fen = cols[1].trim();
        let moves = cols[2].trim();
        let Ok(rating) = cols[3].trim().parse::<i32>() else {
            continue;
        };
        let themes = cols.get(7).map(|s| s.trim()).unwrap_or("");

        if id.is_empty() || fen.is_empty() || moves.is_empty() {
            continue;
        }

        batch.push(PuzzleRecord {
            id: id.to_string(),
            fen: fen.to_string(),
            moves: moves.to_string(),
            rating,
            themes: themes.to_string(),
            solved_count: 0,
            failed_count: 0,
        });

        if batch.len() >= 500 {
            total_imported += db.insert_puzzles_batch(&batch)?;
            batch.clear();
            let _ = app.emit(
                "puzzles:import-progress",
                PuzzleImportProgressEvent {
                    imported: total_imported,
                    stage: "importing".to_string(),
                },
            );
        }
    }

    if !batch.is_empty() {
        total_imported += db.insert_puzzles_batch(&batch)?;
    }

    let _ = app.emit(
        "puzzles:import-progress",
        PuzzleImportProgressEvent {
            imported: total_imported,
            stage: "complete".to_string(),
        },
    );

    Ok(total_imported)
}

#[cfg(test)]
mod tests {
    use super::*;
    use shakmaty::{fen::Fen, uci::UciMove, CastlingMode, Chess, Position};

    #[test]
    fn all_starter_puzzles_are_strictly_legal() {
        let puzzles = starter_puzzles();
        assert!(puzzles.len() >= 25);

        for p in puzzles {
            let parsed_fen: Fen = p
                .fen
                .parse()
                .unwrap_or_else(|e| panic!("Invalid FEN in {}: {e}", p.id));
            let mut pos: Chess = parsed_fen
                .into_position(CastlingMode::Standard)
                .unwrap_or_else(|e| panic!("Illegal position in {}: {e}", p.id));

            let move_list: Vec<&str> = p.moves.split_whitespace().collect();
            assert!(
                move_list.len() >= 2,
                "Puzzle {} must have at least setup move + 1 solution move",
                p.id
            );

            for uci_str in move_list {
                let uci: UciMove = uci_str
                    .parse()
                    .unwrap_or_else(|e| panic!("Bad UCI '{uci_str}' in {}: {e}", p.id));
                let legal = uci
                    .to_move(&pos)
                    .unwrap_or_else(|e| panic!("Illegal move '{uci_str}' in {}: {e}", p.id));
                pos.play_unchecked(&legal);
            }
        }
    }
}
