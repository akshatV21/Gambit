use crate::database::importer::MASTER_CLASSICS_PACK;
use crate::engine::manager::spawn_uci_command;
use crate::engine::types::{EngineConfig, EngineScore, PvLine};
use crate::engine::uci_parser::{parse_bestmove_line, parse_info_line, uci_to_san};
use crate::review::analyzer::extract_mainline_from_pgn;
use crate::review::classifier::{
    classify_move_and_coach, compute_move_accuracy, mover_win_pct, PositionEval,
};
use crate::review::types::MoveClassification;
use crate::sync::extract_pgn_header;
use serde::{Deserialize, Serialize};
use shakmaty::{
    fen::Fen, san::SanPlus, uci::UciMove, CastlingMode, Chess, Color, EnPassantMode, Position,
    Role,
};
use std::collections::BTreeMap;
use std::path::Path;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MiddlegameSample {
    pub fen: String,
    pub side_to_move: String,
    pub ply: usize,
    pub move_number: usize,
    pub source_label: String,
    pub white: String,
    pub black: String,
    pub white_elo: Option<i32>,
    pub black_elo: Option<i32>,
    pub eco: Option<String>,
    pub opening: Option<String>,
    pub result: String,
    pub last_move_uci: Option<String>,
    pub last_move_san: Option<String>,
    pub game_next_san: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrainingMoveFeedback {
    pub fen_before: String,
    pub fen_after: String,
    pub uci: String,
    pub san: String,
    pub from: String,
    pub to: String,
    pub classification: MoveClassification,
    pub accuracy: f64,
    pub win_pct_before: f64,
    pub win_pct_after: f64,
    pub win_pct_loss: f64,
    pub eval_before: EngineScore,
    pub eval_after: EngineScore,
    pub best_move_uci: Option<String>,
    pub best_move_san: Option<String>,
    pub best_pv_san: Vec<String>,
    pub top_moves: Vec<PvLine>,
    pub rank_in_top: Option<u32>,
    pub coach_title: String,
    pub coach_explanation: String,
}

#[derive(Debug, Clone)]
pub struct GamePgnCandidate {
    pub pgn: String,
    pub white: String,
    pub black: String,
    pub white_elo: Option<i32>,
    pub black_elo: Option<i32>,
    pub eco: Option<String>,
    pub opening: Option<String>,
    pub result: String,
    pub source_label: String,
}

fn non_pawn_material(pos: &Chess, color: Color) -> (i32, usize) {
    let mut mat = 0i32;
    let mut count = 0usize;
    for (_, piece) in pos.board().iter() {
        if piece.color == color && piece.role != Role::Pawn && piece.role != Role::King {
            count += 1;
            mat += match piece.role {
                Role::Knight | Role::Bishop => 3,
                Role::Rook => 5,
                Role::Queen => 9,
                Role::Pawn | Role::King => 0,
            };
        }
    }
    (mat, count)
}

/// Checks whether a position has rich enough non-pawn material to be a genuine middlegame.
pub fn is_middlegame_position(fen: &str) -> bool {
    let Ok(parsed) = fen.parse::<Fen>() else {
        return false;
    };
    let Ok(pos) = parsed.into_position::<Chess>(CastlingMode::Standard) else {
        return false;
    };
    if pos.is_game_over() {
        return false;
    }
    let (w_mat, w_cnt) = non_pawn_material(&pos, Color::White);
    let (b_mat, b_cnt) = non_pawn_material(&pos, Color::Black);
    w_mat >= 10 && b_mat >= 10 && (w_cnt + b_cnt) >= 6
}

pub fn extract_middlegame_from_candidate(
    cand: &GamePgnCandidate,
    desired_side: Option<&str>,
    min_move: usize,
    max_move: usize,
    seed: u64,
) -> Option<MiddlegameSample> {
    let (_initial_fen, plies) = extract_mainline_from_pgn(&cand.pgn).ok()?;
    let min_m = min_move.clamp(6, 40);
    let max_m = max_move.clamp(min_m, 60);
    let min_ply = (min_m - 1) * 2 + 1;
    let max_ply = max_m * 2;

    let desired_is_white = match desired_side {
        Some("w") => Some(true),
        Some("b") => Some(false),
        _ => None,
    };

    let matching: Vec<usize> = plies
        .iter()
        .enumerate()
        .filter_map(|(idx, p)| {
            if p.ply < min_ply || p.ply > max_ply {
                return None;
            }
            if let Some(want_w) = desired_is_white {
                if p.is_white != want_w {
                    return None;
                }
            }
            if !is_middlegame_position(&p.fen_before) {
                return None;
            }
            Some(idx)
        })
        .collect();

    if matching.is_empty() {
        return None;
    }

    let chosen_idx = matching[(seed as usize) % matching.len()];
    let target = &plies[chosen_idx];
    let prev = if chosen_idx > 0 {
        Some(&plies[chosen_idx - 1])
    } else {
        None
    };

    Some(MiddlegameSample {
        fen: target.fen_before.clone(),
        side_to_move: if target.is_white {
            "w".to_string()
        } else {
            "b".to_string()
        },
        ply: target.ply,
        move_number: target.move_number,
        source_label: cand.source_label.clone(),
        white: cand.white.clone(),
        black: cand.black.clone(),
        white_elo: cand.white_elo,
        black_elo: cand.black_elo,
        eco: cand.eco.clone(),
        opening: cand.opening.clone(),
        result: cand.result.clone(),
        last_move_uci: prev.map(|p| p.uci.clone()),
        last_move_san: prev.map(|p| p.san.clone()),
        game_next_san: Some(target.san.clone()),
    })
}

pub fn starter_middlegame_candidates() -> Vec<GamePgnCandidate> {
    MASTER_CLASSICS_PACK
        .iter()
        .filter_map(|&pgn| {
            let white = extract_pgn_header(pgn, "White").unwrap_or_else(|| "White".into());
            let black = extract_pgn_header(pgn, "Black").unwrap_or_else(|| "Black".into());
            let white_elo = extract_pgn_header(pgn, "WhiteElo").and_then(|s| s.parse().ok());
            let black_elo = extract_pgn_header(pgn, "BlackElo").and_then(|s| s.parse().ok());
            let eco = extract_pgn_header(pgn, "ECO");
            let opening = extract_pgn_header(pgn, "Opening");
            let result = extract_pgn_header(pgn, "Result").unwrap_or_else(|| "*".into());
            let cand = GamePgnCandidate {
                pgn: pgn.to_string(),
                white,
                black,
                white_elo,
                black_elo,
                eco,
                opening,
                result,
                source_label: "Master Classics".to_string(),
            };
            // Only keep games with real middlegames (skips short 17-move miniatures)
            extract_middlegame_from_candidate(&cand, None, 10, 26, 0).map(|_| cand)
        })
        .collect()
}

pub async fn evaluate_training_move(
    config: EngineConfig,
    fen_before: String,
    uci: String,
    depth: u32,
    ply: usize,
) -> Result<TrainingMoveFeedback, String> {
    let path = Path::new(&config.path);
    if !path.exists() {
        return Err(format!("Engine binary not found at {}", config.path));
    }

    let parsed_fen: Fen = fen_before
        .parse()
        .map_err(|e| format!("Invalid FEN before move: {e}"))?;
    let mut pos: Chess = parsed_fen
        .into_position(CastlingMode::Standard)
        .map_err(|e| format!("Illegal position before move: {e}"))?;
    let is_white = pos.turn() == Color::White;

    let uci_move: UciMove = uci
        .parse()
        .map_err(|e| format!("Invalid UCI move '{uci}': {e}"))?;
    let legal = uci_move
        .to_move(&pos)
        .map_err(|e| format!("Illegal move '{uci}': {e}"))?;
    let from = legal
        .from()
        .map(|s| s.to_string())
        .unwrap_or_else(|| uci.get(0..2).unwrap_or("").to_string());
    let to = legal.to().to_string();
    let san = SanPlus::from_move(pos.clone(), &legal).to_string();

    pos.play_unchecked(&legal);
    let fen_after = Fen::from_position(pos.clone(), EnPassantMode::Legal).to_string();
    let is_mate = pos.is_checkmate();
    let is_draw_terminal = pos.is_stalemate() || pos.is_insufficient_material();

    let d = depth.clamp(8, 20);
    let cores = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(4);
    let threads = (cores / 2).clamp(1, 4);

    let mut child = spawn_uci_command(path)
        .spawn()
        .map_err(|e| format!("Failed launching engine for move review: {e}"))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Engine stdin unavailable".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Engine stdout unavailable".to_string())?;
    let mut reader = BufReader::new(stdout).lines();

    let setup_before = format!(
        "uci\nsetoption name Threads value {threads}\nsetoption name Hash value 64\nsetoption name MultiPV value 3\nisready\nposition fen {fen_before}\ngo depth {d}\n"
    );
    stdin
        .write_all(setup_before.as_bytes())
        .await
        .map_err(|e| format!("Failed writing engine commands: {e}"))?;
    let _ = stdin.flush().await;

    let mut pv_before: BTreeMap<u32, PvLine> = BTreeMap::new();
    let mut bestmove_before: Option<String> = None;

    let _ = tokio::time::timeout(Duration::from_secs(6), async {
        while let Ok(Some(raw)) = reader.next_line().await {
            let trimmed = raw.trim();
            if let Some(bm) = parse_bestmove_line(trimmed) {
                bestmove_before = Some(bm);
                break;
            }
            if trimmed.starts_with("bestmove ") {
                break;
            }
            if let Some(pv) = parse_info_line(trimmed, &fen_before) {
                if pv.multipv <= 3 {
                    pv_before.insert(pv.multipv, pv);
                }
            }
        }
    })
    .await;

    let top_moves: Vec<PvLine> = pv_before.values().cloned().collect();
    let line1 = pv_before.get(&1).cloned();
    let line2 = pv_before.get(&2).cloned();
    let best_uci = line1
        .as_ref()
        .and_then(|l| l.pv_uci.first().cloned())
        .or(bestmove_before);

    let eval_before = PositionEval {
        best_score: line1
            .as_ref()
            .map(|l| l.score.clone())
            .unwrap_or(EngineScore {
                kind: "cp".to_string(),
                value: 0,
            }),
        second_score: line2.map(|l| l.score),
        best_move_uci: best_uci.clone(),
        best_pv_uci: line1
            .as_ref()
            .map(|l| l.pv_uci.clone())
            .unwrap_or_default(),
    };
    let best_pv_san = line1
        .as_ref()
        .map(|l| l.pv_san.clone())
        .unwrap_or_default();
    let best_move_san = best_uci
        .as_deref()
        .and_then(|u| uci_to_san(&fen_before, u));

    // Evaluate resulting position on the same Stockfish instance to reuse transposition table
    let eval_after_score = if is_mate {
        EngineScore {
            kind: "mate".to_string(),
            value: if is_white { 1 } else { -1 },
        }
    } else if is_draw_terminal {
        EngineScore {
            kind: "cp".to_string(),
            value: 0,
        }
    } else {
        let cmd_after = format!(
            "setoption name MultiPV value 1\nisready\nposition fen {fen_after}\ngo depth {d}\n"
        );
        let _ = stdin.write_all(cmd_after.as_bytes()).await;
        let _ = stdin.flush().await;

        let mut latest_score = EngineScore {
            kind: "cp".to_string(),
            value: 0,
        };
        let _ = tokio::time::timeout(Duration::from_secs(5), async {
            while let Ok(Some(raw)) = reader.next_line().await {
                let trimmed = raw.trim();
                if trimmed.starts_with("bestmove ") {
                    break;
                }
                if let Some(pv) = parse_info_line(trimmed, &fen_after) {
                    if pv.multipv == 1 {
                        latest_score = pv.score;
                    }
                }
            }
        })
        .await;
        latest_score
    };

    let _ = stdin.write_all(b"quit\n").await;
    let _ = stdin.flush().await;
    let _ = tokio::time::timeout(Duration::from_millis(200), child.wait()).await;
    let _ = child.kill().await;

    let eval_after = PositionEval {
        best_score: eval_after_score.clone(),
        second_score: None,
        best_move_uci: None,
        best_pv_uci: Vec::new(),
    };

    let (classification, _raw_acc, coach_title, coach_explanation, _tactical, _theme) =
        classify_move_and_coach(
            ply,
            is_white,
            &san,
            &uci,
            &fen_before,
            &fen_after,
            &eval_before,
            &eval_after,
            best_move_san.as_deref(),
        );

    let win_pct_before = mover_win_pct(&eval_before.best_score, is_white);
    let win_pct_after = mover_win_pct(&eval_after.best_score, is_white);
    let win_pct_loss = (win_pct_before - win_pct_after).max(0.0);

    let mut rank_in_top = top_moves
        .iter()
        .position(|pv| pv.pv_uci.first().is_some_and(|m| m == &uci))
        .map(|idx| (idx + 1) as u32);
    if rank_in_top.is_none() && best_uci.as_deref() == Some(uci.as_str()) {
        rank_in_top = Some(1);
    }

    Ok(TrainingMoveFeedback {
        fen_before,
        fen_after,
        uci,
        san,
        from,
        to,
        classification,
        accuracy: (compute_move_accuracy(win_pct_before, win_pct_after) * 10.0).round() / 10.0,
        win_pct_before: (win_pct_before * 10.0).round() / 10.0,
        win_pct_after: (win_pct_after * 10.0).round() / 10.0,
        win_pct_loss: (win_pct_loss * 10.0).round() / 10.0,
        eval_before: eval_before.best_score,
        eval_after: eval_after_score,
        best_move_uci: best_uci,
        best_move_san,
        best_pv_san,
        top_moves,
        rank_in_top,
        coach_title,
        coach_explanation,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn is_middlegame_position_accepts_middlegame_and_rejects_endgame() {
        // Rich Ruy Lopez middlegame
        assert!(is_middlegame_position(
            "r1bq1rk1/2p1bppp/p1np1n2/1p2p3/4P3/1BP2N2/PP1P1PPP/RNBQR1K1 w - - 0 10"
        ));
        // Rook + pawn endgame should be rejected
        assert!(!is_middlegame_position(
            "6k1/5ppp/8/8/8/5P2/4R1PP/2r3K1 w - - 0 35"
        ));
    }

    #[test]
    fn extract_middlegame_from_candidate_honors_requested_side() {
        let cands = starter_middlegame_candidates();
        assert!(!cands.is_empty());

        let w_sample =
            extract_middlegame_from_candidate(&cands[0], Some("w"), 10, 26, 3).unwrap();
        assert_eq!(w_sample.side_to_move, "w");
        assert!(is_middlegame_position(&w_sample.fen));
        assert!(w_sample.move_number >= 10 && w_sample.move_number <= 26);

        let b_sample =
            extract_middlegame_from_candidate(&cands[0], Some("b"), 10, 26, 3).unwrap();
        assert_eq!(b_sample.side_to_move, "b");
        assert!(is_middlegame_position(&b_sample.fen));
    }

    #[test]
    fn all_starter_middlegame_games_yield_valid_samples() {
        let cands = starter_middlegame_candidates();
        assert!(cands.len() >= 10);
        for c in &cands {
            let s = extract_middlegame_from_candidate(c, None, 10, 26, 1)
                .unwrap_or_else(|| panic!("No middlegame extracted for {} vs {}", c.white, c.black));
            assert!(is_middlegame_position(&s.fen));
        }
    }
}
