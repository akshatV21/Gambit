use super::types::MoveClassification;
use crate::chess::eco::lookup_opening;
use crate::engine::types::EngineScore;
use shakmaty::{
    fen::Fen, uci::UciMove, CastlingMode, Chess, Color, Position, Role, Square,
};

#[derive(Debug, Clone)]
pub struct PositionEval {
    pub best_score: EngineScore,
    pub second_score: Option<EngineScore>,
    pub best_move_uci: Option<String>,
    pub best_pv_uci: Vec<String>,
}

/// Converts a centipawn/mate score (White's perspective) to White's expected win probability [0..100].
pub fn score_to_white_win_pct(score: &EngineScore) -> f64 {
    if score.kind == "mate" {
        if score.value > 0 {
            return 100.0;
        }
        if score.value < 0 {
            return 0.0;
        }
        return 50.0;
    }
    let win_prob = 2.0 / (1.0 + (-0.00368208 * score.value as f64).exp()) - 1.0;
    (50.0 + 50.0 * win_prob).clamp(0.0, 100.0)
}

pub fn mover_win_pct(score: &EngineScore, is_white: bool) -> f64 {
    let w = score_to_white_win_pct(score);
    if is_white {
        w
    } else {
        100.0 - w
    }
}

/// Chess.com / Lichess exponential move accuracy formula from mover win-percentage loss.
pub fn compute_move_accuracy(win_before: f64, win_after: f64) -> f64 {
    let diff = (win_before - win_after).max(0.0);
    (103.1668 * (-0.04354 * diff).exp() - 3.1669).clamp(0.0, 100.0)
}

/// Computes overall game accuracy [0.0..=100.0] weighted between arithmetic and stabilized mean.
pub fn compute_game_accuracy(move_accuracies: &[f64]) -> f64 {
    if move_accuracies.is_empty() {
        return 100.0;
    }
    let n = move_accuracies.len() as f64;
    let arith = move_accuracies.iter().sum::<f64>() / n;
    let rms_inv = (move_accuracies
        .iter()
        .map(|&a| {
            let clamped = a.max(8.0);
            1.0 / (clamped * clamped)
        })
        .sum::<f64>()
        / n)
        .sqrt();
    let harmonic_ish = (1.0 / rms_inv).min(100.0);
    let combined = (0.65 * arith + 0.35 * harmonic_ish).clamp(0.0, 100.0);
    (combined * 10.0).round() / 10.0
}

pub fn estimate_game_elo(accuracy: f64, baseline_elo: Option<i32>) -> u32 {
    let acc_est = if accuracy >= 96.0 {
        2600.0 + (accuracy - 96.0) * 100.0
    } else if accuracy >= 88.0 {
        1800.0 + (accuracy - 88.0) * 100.0
    } else if accuracy >= 75.0 {
        1100.0 + (accuracy - 75.0) * (700.0 / 13.0)
    } else {
        400.0 + (accuracy / 75.0) * 700.0
    };

    let blended = match baseline_elo {
        Some(elo) if elo > 0 => 0.65 * acc_est + 0.35 * (elo as f64),
        _ => acc_est,
    };
    (blended.round() as i32).clamp(400, 3000) as u32
}

fn role_value(role: Role) -> i32 {
    match role {
        Role::Pawn => 1,
        Role::Knight | Role::Bishop => 3,
        Role::Rook => 5,
        Role::Queen => 9,
        Role::King => 0,
    }
}

fn role_name(role: Role) -> &'static str {
    match role {
        Role::Pawn => "pawn",
        Role::Knight => "knight",
        Role::Bishop => "bishop",
        Role::Rook => "rook",
        Role::Queen => "queen",
        Role::King => "king",
    }
}

fn side_material(pos: &Chess, color: Color) -> i32 {
    pos.board()
        .iter()
        .filter(|(_, p)| p.color == color)
        .map(|(_, p)| role_value(p.role))
        .sum()
}

fn parse_chess(fen: &str) -> Option<Chess> {
    let parsed: Fen = fen.parse().ok()?;
    parsed.into_position(CastlingMode::Standard).ok()
}

fn extract_eco_prefix(fen: &str) -> Option<String> {
    let mut parts = fen.split_whitespace();
    match (parts.next(), parts.next(), parts.next()) {
        (Some(p), Some(t), Some(c)) => Some(format!("{p} {t} {c}")),
        _ => None,
    }
}

/// Detects whether the move leaves a non-pawn piece hanging/sacrificed on `to` or elsewhere.
fn is_tactical_sacrifice(pos_before: &Chess, pos_after: &Chess, uci: &str, mover: Color) -> bool {
    let Ok(uci_move) = uci.parse::<UciMove>() else {
        return false;
    };
    let Ok(legal) = uci_move.to_move(pos_before) else {
        return false;
    };
    let to_sq = legal.to();
    let Some(moved_piece) = pos_after.board().piece_at(to_sq) else {
        return false;
    };
    if moved_piece.role == Role::Pawn || moved_piece.role == Role::King {
        return false;
    }

    let opponent = !mover;
    let attacked_by_opp = pos_after
        .board()
        .attacks_to(to_sq, opponent, pos_after.board().occupied());
    if attacked_by_opp.is_empty() {
        return false;
    }

    let defenders = pos_after
        .board()
        .attacks_to(to_sq, mover, pos_after.board().occupied());

    // Either completely undefended (e.g. Qxh6+ / Rxd4!) OR attacked by a lower-value piece!
    if defenders.is_empty() {
        return true;
    }
    let min_attacker_val = attacked_by_opp
        .into_iter()
        .filter_map(|sq| pos_after.board().piece_at(sq))
        .map(|p| role_value(p.role))
        .min()
        .unwrap_or(99);

    min_attacker_val < role_value(moved_piece.role)
}

/// Finds the highest-value non-pawn piece of `mover` left undefended and attacked by opponent.
fn find_hanging_piece(pos_after: &Chess, mover: Color) -> Option<(Role, Square)> {
    let opp = !mover;
    let occ = pos_after.board().occupied();
    let mut worst: Option<(i32, Role, Square)> = None;

    for (sq, piece) in pos_after.board().iter() {
        if piece.color != mover || piece.role == Role::King || piece.role == Role::Pawn {
            continue;
        }
        let attackers = pos_after.board().attacks_to(sq, opp, occ);
        if attackers.is_empty() {
            continue;
        }
        let defenders = pos_after.board().attacks_to(sq, mover, occ);
        let val = role_value(piece.role);
        let min_att = attackers
            .into_iter()
            .filter_map(|asq| pos_after.board().piece_at(asq))
            .map(|p| role_value(p.role))
            .min()
            .unwrap_or(99);

        if defenders.is_empty() || min_att < val {
            if worst.is_none_or(|(wv, _, _)| val > wv) {
                worst = Some((val, piece.role, sq));
            }
        }
    }

    worst.map(|(_, role, sq)| (role, sq))
}

#[allow(clippy::too_many_arguments)]
pub fn classify_move_and_coach(
    ply: usize,
    is_white: bool,
    san: &str,
    uci: &str,
    fen_before: &str,
    fen_after: &str,
    eval_before: &PositionEval,
    eval_after: &PositionEval,
    best_move_san: Option<&str>,
) -> (
    MoveClassification,
    f64,
    String,
    String,
    Option<String>,
    Option<String>,
) {
    let win_before = mover_win_pct(&eval_before.best_score, is_white);
    let win_after = mover_win_pct(&eval_after.best_score, is_white);
    let win_diff = (win_before - win_after).max(0.0);
    let accuracy = compute_move_accuracy(win_before, win_after);

    let is_best_uci = eval_before
        .best_move_uci
        .as_deref()
        .is_some_and(|b| b == uci);

    let pos_before = parse_chess(fen_before);
    let pos_after = parse_chess(fen_after);
    let mover_color = if is_white { Color::White } else { Color::Black };

    // Opening book lookup
    let opening_info = extract_eco_prefix(fen_after).and_then(|k| lookup_opening(&k));

    let delivered_mate = pos_after.as_ref().is_some_and(|p| p.is_checkmate());
    let missed_mate = eval_before.best_score.kind == "mate"
        && ((is_white && eval_before.best_score.value > 0)
            || (!is_white && eval_before.best_score.value < 0))
        && eval_after.best_score.kind != "mate";

    let allowed_mate = eval_after.best_score.kind == "mate"
        && ((is_white && eval_after.best_score.value < 0)
            || (!is_white && eval_after.best_score.value > 0))
        && eval_before.best_score.kind != "mate";

    let sacrifice = match (&pos_before, &pos_after) {
        (Some(pb), Some(pa)) => {
            let mat_dropped = side_material(pa, mover_color) < side_material(pb, mover_color);
            is_tactical_sacrifice(pb, pa, uci, mover_color) || (mat_dropped && is_best_uci)
        }
        _ => false,
    };

    let only_move = if is_best_uci {
        if let Some(ref sec) = eval_before.second_score {
            let sec_win = mover_win_pct(sec, is_white);
            (win_before - sec_win) >= 12.0 && win_before >= 42.0
        } else {
            false
        }
    } else {
        false
    };

    // Determine classification
    let classification = if delivered_mate {
        if sacrifice {
            MoveClassification::Brilliant
        } else if is_best_uci {
            MoveClassification::Best
        } else {
            MoveClassification::Excellent
        }
    } else if ply <= 14 && opening_info.is_some() && win_diff <= 6.5 {
        MoveClassification::Book
    } else if sacrifice && win_diff <= 1.5 && win_after >= 45.0 && win_before < 92.0 && is_best_uci {
        MoveClassification::Brilliant
    } else if only_move && win_diff <= 1.5 {
        MoveClassification::Great
    } else if is_best_uci || win_diff <= 0.6 {
        MoveClassification::Best
    } else if win_diff <= 2.8 {
        MoveClassification::Excellent
    } else if win_diff <= 5.8 {
        MoveClassification::Good
    } else if win_diff <= 11.0 {
        MoveClassification::Inaccuracy
    } else if missed_mate || (win_before >= 68.0 && win_diff >= 11.5 && win_after >= 43.0) {
        MoveClassification::Miss
    } else if win_diff <= 19.5 && !allowed_mate {
        MoveClassification::Mistake
    } else {
        MoveClassification::Blunder
    };

    // Build Offline Coach title & explanation
    let best_hint = best_move_san.unwrap_or("the engine top choice");
    let (title, explanation) = match classification {
        MoveClassification::Book => {
            let name = opening_info
                .as_ref()
                .map(|o| format!("{} ({})", o.name, o.eco))
                .unwrap_or_else(|| "theory".to_string());
            (
                format!("{san} is a book move"),
                format!("Standard opening theory in the {name}."),
            )
        }
        MoveClassification::Brilliant => (
            format!("{san} is Brilliant!"),
            "A bold tactical sacrifice that maintains or strengthens your advantage and puts maximum pressure on your opponent.".to_string(),
        ),
        MoveClassification::Great => (
            format!("{san} is a Great Move!"),
            "You found the only move in a critical position to keep the advantage.".to_string(),
        ),
        MoveClassification::Best => {
            if delivered_mate {
                (
                    format!("{san} delivers checkmate!"),
                    "Game over — a clean finishing blow.".to_string(),
                )
            } else {
                (
                    format!("{san} is the best move"),
                    "Matches the engine's top recommendation in this position.".to_string(),
                )
            }
        }
        MoveClassification::Excellent => (
            format!("{san} is excellent"),
            "Very strong continuation that keeps virtually all of the position's potential.".to_string(),
        ),
        MoveClassification::Good => (
            format!("{san} is good"),
            if !is_best_uci && best_move_san.is_some() {
                format!("A solid choice, though {best_hint} was slightly sharper.")
            } else {
                "A reasonable, playable move.".to_string()
            },
        ),
        MoveClassification::Inaccuracy => (
            format!("{san} is an inaccuracy"),
            format!("This lets some advantage slip. {best_hint} was more accurate here."),
        ),
        MoveClassification::Miss => {
            if missed_mate {
                (
                    format!("{san} missed a forced checkmate"),
                    format!("{best_hint} would have forced checkmate!"),
                )
            } else {
                (
                    format!("{san} missed a winning opportunity"),
                    format!("There was a much stronger continuation starting with {best_hint}."),
                )
            }
        }
        MoveClassification::Mistake => {
            let hanging_msg = pos_after
                .as_ref()
                .and_then(|pa| find_hanging_piece(pa, mover_color))
                .map(|(role, sq)| {
                    format!(" This leaves your {} on {sq} vulnerable.", role_name(role))
                })
                .unwrap_or_default();
            (
                format!("{san} is a mistake"),
                format!(
                    "This noticeably worsens your position.{hanging_msg} {best_hint} was much better."
                ),
            )
        }
        MoveClassification::Blunder => {
            if allowed_mate {
                (
                    format!("{san} is a blunder"),
                    format!("This allows a forced checkmate! {best_hint} was necessary to defend."),
                )
            } else if let Some((role, sq)) = pos_after
                .as_ref()
                .and_then(|pa| find_hanging_piece(pa, mover_color))
            {
                (
                    format!("{san} is a blunder"),
                    format!(
                        "This leaves your {} on {sq} undefended or under attack. {best_hint} kept things under control.",
                        role_name(role)
                    ),
                )
            } else {
                (
                    format!("{san} is a blunder"),
                    format!("A serious error that swings the evaluation sharply. {best_hint} was far stronger."),
                )
            }
        }
    };

    (
        classification,
        (accuracy * 10.0).round() / 10.0,
        title,
        explanation,
        opening_info.as_ref().map(|o| o.eco.clone()),
        opening_info.map(|o| o.name),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn win_pct_and_accuracy_curves() {
        let eq = EngineScore { kind: "cp".into(), value: 0 };
        assert!((score_to_white_win_pct(&eq) - 50.0).abs() < 0.01);

        let mate_w = EngineScore { kind: "mate".into(), value: 3 };
        assert_eq!(score_to_white_win_pct(&mate_w), 100.0);

        let mate_b = EngineScore { kind: "mate".into(), value: -2 };
        assert_eq!(score_to_white_win_pct(&mate_b), 0.0);

        assert!(compute_move_accuracy(55.0, 55.0) > 99.5);
        assert!(compute_move_accuracy(70.0, 35.0) < 30.0);
        assert!(estimate_game_elo(95.0, None) >= 2400);
    }

    #[test]
    fn classifies_book_great_miss_and_blunder() {
        // Book move: 1...c5 Sicilian
        let before_sic = PositionEval {
            best_score: EngineScore { kind: "cp".into(), value: 25 },
            second_score: None,
            best_move_uci: Some("e7e5".into()),
            best_pv_uci: vec![],
        };
        let after_sic = PositionEval {
            best_score: EngineScore { kind: "cp".into(), value: 28 },
            second_score: None,
            best_move_uci: Some("g1f3".into()),
            best_pv_uci: vec![],
        };
        let (cls, _, _, _, eco, name) = classify_move_and_coach(
            2,
            false,
            "c5",
            "c7c5",
            "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1",
            "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2",
            &before_sic,
            &after_sic,
            Some("e5"),
        );
        assert_eq!(cls, MoveClassification::Book);
        assert_eq!(eco.as_deref(), Some("B20"));
        assert_eq!(name.as_deref(), Some("Sicilian Defense"));

        // Great (Only Move)
        let before_only = PositionEval {
            best_score: EngineScore { kind: "cp".into(), value: 180 },
            second_score: Some(EngineScore { kind: "cp".into(), value: -120 }),
            best_move_uci: Some("d1h5".into()),
            best_pv_uci: vec!["d1h5".into()],
        };
        let after_only = PositionEval {
            best_score: EngineScore { kind: "cp".into(), value: 185 },
            second_score: None,
            best_move_uci: None,
            best_pv_uci: vec![],
        };
        let (cls_great, _, _, _, _, _) = classify_move_and_coach(
            20,
            true,
            "Qh5",
            "d1h5",
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1",
            &before_only,
            &after_only,
            Some("Qh5"),
        );
        assert_eq!(cls_great, MoveClassification::Great);

        // Missed forced mate -> Miss
        let before_mate = PositionEval {
            best_score: EngineScore { kind: "mate".into(), value: 2 },
            second_score: None,
            best_move_uci: Some("d1h5".into()),
            best_pv_uci: vec![],
        };
        let after_no_mate = PositionEval {
            best_score: EngineScore { kind: "cp".into(), value: 80 },
            second_score: None,
            best_move_uci: None,
            best_pv_uci: vec![],
        };
        let (cls_miss, _, title, _, _, _) = classify_move_and_coach(
            30,
            true,
            "Be2",
            "f1e2",
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1",
            &before_mate,
            &after_no_mate,
            Some("Qh5"),
        );
        assert_eq!(cls_miss, MoveClassification::Miss);
        assert!(title.contains("missed a forced checkmate"));
    }
}
