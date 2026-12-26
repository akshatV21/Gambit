use super::classifier::{
    classify_move_and_coach, compute_game_accuracy, estimate_game_elo, mover_win_pct,
    score_to_white_win_pct, PositionEval,
};
use super::types::{
    ClassificationCounts, GameReviewResult, ReviewProgressEvent, ReviewedMove,
};
use crate::engine::manager::spawn_uci_command;
use crate::engine::types::{EngineConfig, EngineScore};
use crate::engine::uci_parser::{parse_bestmove_line, parse_info_line, uci_to_san};
use shakmaty::{
    fen::Fen, san::SanPlus, uci::UciMove, CastlingMode, Chess, Color, Position,
};
use std::collections::BTreeMap;
use std::path::Path;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

pub struct MainlinePly {
    pub ply: usize,
    pub move_number: usize,
    pub is_white: bool,
    pub san: String,
    pub uci: String,
    pub from: String,
    pub to: String,
    pub fen_before: String,
    pub fen_after: String,
}

fn tokenize_mainline_pgn(movetext: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let bytes = movetext.as_bytes();
    let len = bytes.len();
    let mut i = 0;
    let mut paren_depth = 0usize;

    while i < len {
        let ch = bytes[i] as char;
        if ch == '{' {
            if let Some(end) = movetext[i + 1..].find('}') {
                i += end + 2;
            } else {
                break;
            }
            continue;
        }
        if ch == ';' {
            if let Some(nl) = movetext[i + 1..].find('\n') {
                i += nl + 2;
            } else {
                break;
            }
            continue;
        }
        if ch == '(' {
            paren_depth += 1;
            i += 1;
            continue;
        }
        if ch == ')' {
            paren_depth = paren_depth.saturating_sub(1);
            i += 1;
            continue;
        }
        if paren_depth > 0 {
            i += 1;
            continue;
        }
        if ch.is_whitespace() {
            i += 1;
            continue;
        }

        let start = i;
        while i < len {
            let c = bytes[i] as char;
            if c.is_whitespace() || matches!(c, '{' | '}' | '(' | ')' | ';') {
                break;
            }
            i += 1;
        }
        let word = &movetext[start..i];
        if word.starts_with('$')
            || matches!(word, "1-0" | "0-1" | "1/2-1/2" | "*")
        {
            continue;
        }
        let stripped = word.trim_start_matches(|c: char| c.is_ascii_digit() || c == '.');
        let clean = stripped.trim_end_matches(['!', '?']);
        if !clean.is_empty() {
            tokens.push(clean.to_string());
        }
    }

    tokens
}

pub fn extract_mainline_from_pgn(
    pgn: &str,
) -> Result<(String, Vec<MainlinePly>), String> {
    let mut start_fen: Option<String> = None;
    let mut movetext_lines = Vec::new();
    let mut in_headers = true;

    for line in pgn.lines() {
        let trimmed = line.trim();
        if in_headers && trimmed.starts_with('[') && trimmed.ends_with(']') {
            if let Some(rest) = trimmed.strip_prefix("[FEN \"") {
                if let Some(end) = rest.rfind("\"]") {
                    start_fen = Some(rest[..end].to_string());
                }
            }
            continue;
        }
        if !trimmed.is_empty() || !in_headers {
            in_headers = false;
            movetext_lines.push(line);
        }
    }

    let mut pos: Chess = match start_fen {
        Some(ref f) => {
            let parsed: Fen = f
                .parse()
                .map_err(|e| format!("Invalid starting FEN in PGN: {e}"))?;
            parsed
                .into_position(CastlingMode::Standard)
                .map_err(|e| format!("Illegal starting position in PGN: {e}"))?
        }
        None => Chess::default(),
    };

    let initial_fen = Fen::from_position(pos.clone(), shakmaty::EnPassantMode::Legal).to_string();
    let san_tokens = tokenize_mainline_pgn(&movetext_lines.join("\n"));

    let mut plies = Vec::with_capacity(san_tokens.len());
    let mut ply_idx = 0usize;

    for tok in san_tokens {
        let Ok(san_plus) = tok.parse::<SanPlus>() else {
            break;
        };
        let Ok(legal) = san_plus.san.to_move(&pos) else {
            break;
        };

        ply_idx += 1;
        let is_white = pos.turn() == Color::White;
        let move_number = pos.fullmoves().get() as usize;
        let fen_before =
            Fen::from_position(pos.clone(), shakmaty::EnPassantMode::Legal).to_string();
        let uci = UciMove::from_standard(&legal).to_string();
        let from = legal.from().map(|sq| sq.to_string()).unwrap_or_default();
        let to = legal.to().to_string();

        pos.play_unchecked(&legal);
        let fen_after =
            Fen::from_position(pos.clone(), shakmaty::EnPassantMode::Legal).to_string();

        plies.push(MainlinePly {
            ply: ply_idx,
            move_number,
            is_white,
            san: san_plus.to_string(),
            uci,
            from,
            to,
            fen_before,
            fen_after,
        });
    }

    if plies.is_empty() {
        return Err("No valid moves found in PGN to review.".to_string());
    }

    Ok((initial_fen, plies))
}

pub struct ReviewCoordinator {
    active_review_id: Arc<AtomicU64>,
}

impl Default for ReviewCoordinator {
    fn default() -> Self {
        Self::new()
    }
}

impl ReviewCoordinator {
    pub fn new() -> Self {
        Self {
            active_review_id: Arc::new(AtomicU64::new(0)),
        }
    }

    pub fn cancel(&self) {
        self.active_review_id.fetch_add(1, Ordering::SeqCst);
    }

    pub fn start_token(&self, review_id: u64) -> Arc<AtomicU64> {
        self.active_review_id.store(review_id, Ordering::SeqCst);
        Arc::clone(&self.active_review_id)
    }
}

async fn evaluate_positions_worker(
    engine_path: String,
    depth: u32,
    fens: Arc<Vec<String>>,
    next_idx: Arc<AtomicUsize>,
    completed_count: Arc<AtomicUsize>,
    results: Arc<tokio::sync::Mutex<Vec<Option<PositionEval>>>>,
    app: AppHandle,
    review_id: u64,
    active_review_id: Arc<AtomicU64>,
    ply_sans: Arc<Vec<String>>,
) -> Result<(), String> {
    let mut child = spawn_uci_command(Path::new(&engine_path))
        .spawn()
        .map_err(|e| format!("Failed launching review worker: {e}"))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Review worker stdin unavailable".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Review worker stdout unavailable".to_string())?;
    let mut lines = BufReader::new(stdout).lines();

    stdin
        .write_all(
            b"uci\nsetoption name Threads value 1\nsetoption name Hash value 32\nsetoption name MultiPV value 2\nisready\n",
        )
        .await
        .map_err(|e| format!("Failed initializing review worker: {e}"))?;
    let _ = stdin.flush().await;

    while let Ok(Some(line)) = lines.next_line().await {
        if line.trim() == "readyok" {
            break;
        }
    }

    let total_positions = fens.len();
    let total_plies = ply_sans.len();

    loop {
        if active_review_id.load(Ordering::SeqCst) != review_id {
            break;
        }

        let idx = next_idx.fetch_add(1, Ordering::SeqCst);
        if idx >= total_positions {
            break;
        }

        let fen = &fens[idx];
        let cmd = format!("position fen {fen}\ngo depth {depth}\n");
        if stdin.write_all(cmd.as_bytes()).await.is_err() {
            break;
        }
        let _ = stdin.flush().await;

        let mut pv_map: BTreeMap<u32, crate::engine::types::PvLine> = BTreeMap::new();
        let mut best_uci: Option<String> = None;

        while let Ok(Some(raw)) = lines.next_line().await {
            if active_review_id.load(Ordering::SeqCst) != review_id {
                let _ = stdin.write_all(b"stop\n").await;
                break;
            }
            let trimmed = raw.trim();
            if let Some(bm) = parse_bestmove_line(trimmed) {
                best_uci = Some(bm);
                break;
            }
            if trimmed.starts_with("bestmove ") {
                break;
            }
            if let Some(pv) = parse_info_line(trimmed, fen) {
                if pv.multipv <= 2 {
                    pv_map.insert(pv.multipv, pv);
                }
            }
        }

        if active_review_id.load(Ordering::SeqCst) != review_id {
            break;
        }

        let pv1 = pv_map.get(&1);
        let pv2 = pv_map.get(&2);

        // Terminal positions (checkmate/stalemate) may have no PV moves
        let best_score = pv1
            .map(|p| p.score.clone())
            .unwrap_or_else(|| terminal_fallback_score(fen));

        let eval = PositionEval {
            best_score,
            second_score: pv2.map(|p| p.score.clone()),
            best_move_uci: best_uci.or_else(|| pv1.and_then(|p| p.pv_uci.first().cloned())),
            best_pv_uci: pv1.map(|p| p.pv_uci.clone()).unwrap_or_default(),
        };

        {
            let mut guard = results.lock().await;
            guard[idx] = Some(eval);
        }

        let done = completed_count.fetch_add(1, Ordering::SeqCst) + 1;
        let san_label = if idx > 0 && idx - 1 < ply_sans.len() {
            ply_sans[idx - 1].clone()
        } else {
            "Start".to_string()
        };

        let _ = app.emit(
            "review:progress",
            ReviewProgressEvent {
                review_id,
                completed_plies: done.min(total_plies),
                total_plies,
                percent: ((done as f32 / total_positions as f32) * 100.0).min(100.0),
                current_san: san_label,
            },
        );
    }

    let _ = stdin.write_all(b"quit\n").await;
    let _ = stdin.flush().await;
    let _ = child.kill().await;
    Ok(())
}

fn terminal_fallback_score(fen: &str) -> EngineScore {
    if let Ok(parsed) = fen.parse::<Fen>() {
        if let Ok(pos) = parsed.into_position::<Chess>(CastlingMode::Standard) {
            if pos.is_checkmate() {
                // Side to move is checkmated -> value 0 mate for side to move
                return EngineScore {
                    kind: "mate".into(),
                    value: if pos.turn() == Color::White { -1 } else { 1 },
                };
            }
        }
    }
    EngineScore {
        kind: "cp".into(),
        value: 0,
    }
}

fn pv_uci_to_san_vec(fen: &str, pv_uci: &[String]) -> Vec<String> {
    let Ok(parsed) = fen.parse::<Fen>() else {
        return vec![];
    };
    let Ok(mut pos) = parsed.into_position::<Chess>(CastlingMode::Standard) else {
        return vec![];
    };
    let mut out = Vec::with_capacity(pv_uci.len().min(8));
    for uci_str in pv_uci.iter().take(8) {
        let Ok(uci_move) = uci_str.parse::<UciMove>() else {
            break;
        };
        let Ok(legal) = uci_move.to_move(&pos) else {
            break;
        };
        out.push(shakmaty::san::San::from_move(&pos, &legal).to_string());
        pos.play_unchecked(&legal);
    }
    out
}

#[allow(clippy::too_many_arguments)]
pub async fn run_game_review(
    app: AppHandle,
    config: EngineConfig,
    pgn: String,
    depth: u32,
    review_id: u64,
    active_review_id: Arc<AtomicU64>,
    white_elo: Option<i32>,
    black_elo: Option<i32>,
) -> Result<GameReviewResult, String> {
    if !Path::new(&config.path).exists() {
        return Err(format!("Engine binary not found at {}", config.path));
    }

    let (initial_fen, plies) = extract_mainline_from_pgn(&pgn)?;
    let mut fens = Vec::with_capacity(plies.len() + 1);
    fens.push(initial_fen);
    for p in &plies {
        fens.push(p.fen_after.clone());
    }

    let ply_sans: Vec<String> = plies.iter().map(|p| p.san.clone()).collect();
    let total_positions = fens.len();
    let fens_arc = Arc::new(fens);
    let ply_sans_arc = Arc::new(ply_sans);
    let next_idx = Arc::new(AtomicUsize::new(0));
    let completed_count = Arc::new(AtomicUsize::new(0));
    let evals_arc = Arc::new(tokio::sync::Mutex::new(vec![None; total_positions]));

    let cores = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4);
    let worker_count = (cores / 2).clamp(1, 4).min(total_positions);
    let search_depth = depth.clamp(8, 22);

    let mut handles = Vec::with_capacity(worker_count);
    for _ in 0..worker_count {
        handles.push(tokio::spawn(evaluate_positions_worker(
            config.path.clone(),
            search_depth,
            Arc::clone(&fens_arc),
            Arc::clone(&next_idx),
            Arc::clone(&completed_count),
            Arc::clone(&evals_arc),
            app.clone(),
            review_id,
            Arc::clone(&active_review_id),
            Arc::clone(&ply_sans_arc),
        )));
    }

    for h in handles {
        let _ = h.await;
    }

    if active_review_id.load(Ordering::SeqCst) != review_id {
        return Err("Game Review cancelled.".to_string());
    }

    let evals_guard = evals_arc.lock().await;
    let evals: Vec<PositionEval> = evals_guard
        .iter()
        .map(|opt| {
            opt.clone().unwrap_or(PositionEval {
                best_score: EngineScore {
                    kind: "cp".into(),
                    value: 0,
                },
                second_score: None,
                best_move_uci: None,
                best_pv_uci: vec![],
            })
        })
        .collect();

    let mut reviewed_moves = Vec::with_capacity(plies.len());
    let mut white_accs = Vec::new();
    let mut black_accs = Vec::new();
    let mut white_counts = ClassificationCounts::default();
    let mut black_counts = ClassificationCounts::default();
    let mut last_eco: Option<String> = None;
    let mut last_opening_name: Option<String> = None;

    for (idx, ply) in plies.iter().enumerate() {
        let eval_before = &evals[idx];
        let eval_after = &evals[idx + 1];

        let best_move_san = eval_before
            .best_move_uci
            .as_deref()
            .and_then(|u| uci_to_san(&ply.fen_before, u));
        let best_pv_san = pv_uci_to_san_vec(&ply.fen_before, &eval_before.best_pv_uci);

        let (cls, acc, coach_title, coach_explanation, eco, op_name) =
            classify_move_and_coach(
                ply.ply,
                ply.is_white,
                &ply.san,
                &ply.uci,
                &ply.fen_before,
                &ply.fen_after,
                eval_before,
                eval_after,
                best_move_san.as_deref(),
            );

        if eco.is_some() {
            last_eco = eco;
        }
        if let Some(ref name) = op_name {
            last_opening_name = Some(name.clone());
        }

        if ply.is_white {
            white_accs.push(acc);
            white_counts.increment(cls);
        } else {
            black_accs.push(acc);
            black_counts.increment(cls);
        }

        // Store White's win% so EvalGraph & EvalBar have consistent perspective
        let white_win_before = score_to_white_win_pct(&eval_before.best_score);
        let white_win_after = score_to_white_win_pct(&eval_after.best_score);
        let _mover_win_before = mover_win_pct(&eval_before.best_score, ply.is_white);

        reviewed_moves.push(ReviewedMove {
            ply: ply.ply,
            move_number: ply.move_number,
            color: if ply.is_white { "w".into() } else { "b".into() },
            san: ply.san.clone(),
            uci: ply.uci.clone(),
            from: ply.from.clone(),
            to: ply.to.clone(),
            fen_before: ply.fen_before.clone(),
            fen_after: ply.fen_after.clone(),
            eval_before: eval_before.best_score.clone(),
            eval_after: eval_after.best_score.clone(),
            win_pct_before: white_win_before,
            win_pct_after: white_win_after,
            accuracy: acc,
            classification: cls,
            best_move_uci: eval_before.best_move_uci.clone(),
            best_move_san,
            best_pv_san,
            coach_title,
            coach_explanation,
            opening_name: op_name,
        });
    }

    let white_accuracy = compute_game_accuracy(&white_accs);
    let black_accuracy = compute_game_accuracy(&black_accs);

    Ok(GameReviewResult {
        white_accuracy,
        black_accuracy,
        white_estimated_elo: estimate_game_elo(white_accuracy, white_elo),
        black_estimated_elo: estimate_game_elo(black_accuracy, black_elo),
        white_counts,
        black_counts,
        moves: reviewed_moves,
        opening_eco: last_eco,
        opening_name: last_opening_name,
        depth: search_depth,
        engine_name: config.name,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_mainline_ignoring_variations_and_comments() {
        let pgn = r#"[Event "Opera Game"]
[White "Morphy"]
[Black "Allies"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4? {Dubious pin} (3... exd4 4. Nxd4) 4. dxe5 Bxf3 5. Qxf3 1-0"#;

        let (_start, plies) = extract_mainline_from_pgn(pgn).unwrap();
        let sans: Vec<&str> = plies.iter().map(|p| p.san.as_str()).collect();
        assert_eq!(
            sans,
            vec!["e4", "e5", "Nf3", "d6", "d4", "Bg4", "dxe5", "Bxf3", "Qxf3"]
        );
    }
}
