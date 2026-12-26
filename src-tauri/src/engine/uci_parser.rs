use super::types::{EngineScore, PvLine, WdlInfo};
use shakmaty::{
    fen::Fen, san::San, uci::UciMove, CastlingMode, Chess, Color, Position,
};

/// Parses a single UCI `info` line into a `PvLine` normalized to White's perspective,
/// using a pre-parsed `Chess` position to avoid re-parsing the FEN on every line.
pub fn parse_info_line_with_pos(line: &str, base_pos: &Chess) -> Option<PvLine> {
    let tokens: Vec<&str> = line.split_whitespace().collect();
    if tokens.first().copied() != Some("info") {
        return None;
    }

    let mut depth: Option<u32> = None;
    let mut seldepth: u32 = 0;
    let mut multipv: u32 = 1;
    let mut score: Option<EngineScore> = None;
    let mut wdl: Option<WdlInfo> = None;
    let mut nodes: u64 = 0;
    let mut nps: u64 = 0;
    let mut time_ms: u64 = 0;
    let mut pv_uci: Vec<String> = Vec::new();

    let mut i = 1;
    while i < tokens.len() {
        match tokens[i] {
            "depth" if i + 1 < tokens.len() => {
                depth = tokens[i + 1].parse().ok();
                i += 2;
            }
            "seldepth" if i + 1 < tokens.len() => {
                seldepth = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
            }
            "multipv" if i + 1 < tokens.len() => {
                multipv = tokens[i + 1].parse().unwrap_or(1);
                i += 2;
            }
            "nodes" if i + 1 < tokens.len() => {
                nodes = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
            }
            "nps" if i + 1 < tokens.len() => {
                nps = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
            }
            "time" if i + 1 < tokens.len() => {
                time_ms = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
            }
            "wdl" if i + 3 < tokens.len() => {
                if let (Ok(w), Ok(d), Ok(l)) = (
                    tokens[i + 1].parse::<u32>(),
                    tokens[i + 2].parse::<u32>(),
                    tokens[i + 3].parse::<u32>(),
                ) {
                    wdl = Some(WdlInfo {
                        win: w,
                        draw: d,
                        loss: l,
                    });
                }
                i += 4;
            }
            "score" if i + 2 < tokens.len() => {
                let kind = tokens[i + 1];
                if let Ok(val) = tokens[i + 2].parse::<i32>() {
                    if kind == "cp" || kind == "mate" {
                        score = Some(EngineScore {
                            kind: kind.to_string(),
                            value: val,
                        });
                    }
                }
                // Skip optional lowerbound / upperbound suffix
                i += 3;
                if i < tokens.len()
                    && (tokens[i] == "lowerbound" || tokens[i] == "upperbound")
                {
                    return None;
                }
            }
            "pv" => {
                pv_uci = tokens[i + 1..].iter().map(|s| (*s).to_string()).collect();
                break;
            }
            _ => {
                i += 1;
            }
        }
    }

    let depth = depth?;
    let mut score = score?;
    if pv_uci.is_empty() {
        return None;
    }

    let mut pos = base_pos.clone();

    // Normalize score and WDL to White's perspective
    if pos.turn() == Color::Black {
        score.value = -score.value;
        if let Some(ref mut w) = wdl {
            std::mem::swap(&mut w.win, &mut w.loss);
        }
    }

    // Convert UCI PV moves to SAN (up to 12 moves)
    let mut pv_san = Vec::with_capacity(pv_uci.len().min(12));
    for uci_str in pv_uci.iter().take(12) {
        let Ok(uci_move) = uci_str.parse::<UciMove>() else {
            break;
        };
        let Ok(legal_move) = uci_move.to_move(&pos) else {
            break;
        };
        let san = San::from_move(&pos, &legal_move);
        pv_san.push(san.to_string());
        pos.play_unchecked(&legal_move);
    }

    if pv_san.is_empty() {
        return None;
    }

    Some(PvLine {
        multipv,
        depth,
        seldepth,
        score,
        wdl,
        nodes,
        nps,
        time_ms,
        pv_uci,
        pv_san,
    })
}

/// Parses a single UCI `info` line into a `PvLine` normalized to White's perspective,
/// converting up to 12 UCI moves into SAN strings using `shakmaty`.
pub fn parse_info_line(line: &str, fen_str: &str) -> Option<PvLine> {
    let parsed_fen: Fen = fen_str.parse().ok()?;
    let pos: Chess = parsed_fen.into_position(CastlingMode::Standard).ok()?;
    parse_info_line_with_pos(line, &pos)
}

pub fn is_bestmove_line(line: &str) -> bool {
    line.split_whitespace().next() == Some("bestmove")
}

pub fn parse_bestmove_line(line: &str) -> Option<String> {
    let mut parts = line.split_whitespace();
    if parts.next()? != "bestmove" {
        return None;
    }
    let mv = parts.next()?;
    if mv == "(none)" || mv == "0000" {
        return None;
    }
    Some(mv.to_string())
}

pub fn uci_to_san(fen_str: &str, uci_str: &str) -> Option<String> {
    let parsed_fen: Fen = fen_str.parse().ok()?;
    let pos: Chess = parsed_fen.into_position(CastlingMode::Standard).ok()?;
    let uci_move = uci_str.parse::<UciMove>().ok()?;
    let legal_move = uci_move.to_move(&pos).ok()?;
    Some(San::from_move(&pos, &legal_move).to_string())
}

/// Flips the side to move in a FEN (clearing en-passant) to inspect opponent threats.
/// Returns `None` if the resulting position is illegal (e.g., side not to move would have king in check).
pub fn flip_fen_turn(fen_str: &str) -> Option<String> {
    let mut parts: Vec<&str> = fen_str.split_whitespace().collect();
    if parts.len() < 4 {
        return None;
    }
    parts[1] = if parts[1] == "w" { "b" } else { "w" };
    parts[3] = "-";
    let candidate = parts.join(" ");
    let parsed: Fen = candidate.parse().ok()?;
    let pos: Chess = parsed.into_position(CastlingMode::Standard).ok()?;
    // If the side now to move can capture the opponent's king (already in check? No: shakmaty rejects illegal king capture? Let's ensure position is strictly valid.)
    // Wait: if the previous side was in check and we passed their turn, the opponent's king isn't in check, the *moving* side's king would be capturable!
    // shakmaty's `into_position` checks if the non-turn king is attacked and rejects it with `PositionError::OpponentKingAttacked`.
    let _ = pos.legal_moves();
    Some(candidate)
}

#[cfg(test)]
mod tests {
    use super::*;

    const START_FEN: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const AFTER_E4_FEN: &str = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1";

    #[test]
    fn parses_white_info_and_converts_san() {
        let line = "info depth 18 seldepth 24 multipv 1 score cp 32 wdl 280 540 180 nodes 420000 nps 1400000 time 300 pv e2e4 e7e5 g1f3";
        let pv = parse_info_line(line, START_FEN).expect("should parse");
        assert_eq!(pv.depth, 18);
        assert_eq!(pv.multipv, 1);
        assert_eq!(pv.score, EngineScore { kind: "cp".into(), value: 32 });
        assert_eq!(pv.wdl, Some(WdlInfo { win: 280, draw: 540, loss: 180 }));
        assert_eq!(pv.pv_san, vec!["e4", "e5", "Nf3"]);
    }

    #[test]
    fn normalizes_black_to_move_score_and_wdl() {
        let line = "info depth 16 multipv 2 score cp -45 wdl 150 400 450 nodes 100000 nps 1000000 time 100 pv c7c5 g1f3";
        let pv = parse_info_line(line, AFTER_E4_FEN).expect("should parse");
        // Black reports -45 => White is +45; Black win 150 / loss 450 => White win 450 / loss 150
        assert_eq!(pv.score, EngineScore { kind: "cp".into(), value: 45 });
        assert_eq!(pv.wdl, Some(WdlInfo { win: 450, draw: 400, loss: 150 }));
        assert_eq!(pv.pv_san, vec!["c5", "Nf3"]);
    }

    #[test]
    fn normalizes_mate_scores() {
        let line = "info depth 20 score mate -3 nodes 50000 nps 500000 time 100 pv a7a6 d1h5";
        let pv = parse_info_line(line, AFTER_E4_FEN).expect("should parse");
        // Black is getting mated in 3 => White has +M3
        assert_eq!(pv.score, EngineScore { kind: "mate".into(), value: 3 });
    }

    #[test]
    fn flip_fen_rejects_position_already_in_check() {
        // White is in check on e1 from Bb4
        let check_fen = "rnbqk1nr/pppp1ppp/8/4p3/1b2P3/8/PPPP1PPP/RNBQKBNR w KQkq - 2 3";
        //Wait Bb4 doesn't check e1 because d2 pawn blocks. Let's use a real check: Qh4+ on f2? No, e1-h4 diagonal is f2-g3-h4:
        let real_check = "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3";
        assert!(flip_fen_turn(real_check).is_none());
        assert!(flip_fen_turn(START_FEN).is_some());
        let _ = check_fen;
    }

    #[test]
    fn recognizes_bestmove_none_for_state_reset() {
        assert!(is_bestmove_line("bestmove (none)"));
        assert!(is_bestmove_line("bestmove 0000"));
        assert!(is_bestmove_line("bestmove e2e4 ponder e7e5"));
        assert!(!is_bestmove_line("info depth 10 pv e2e4"));
        assert_eq!(parse_bestmove_line("bestmove (none)"), None);
        assert_eq!(parse_bestmove_line("bestmove e2e4 ponder e7e5"), Some("e2e4".into()));
    }

    #[test]
    fn rejects_info_line_with_illegal_pv_for_position() {
        // White knight move b1c3 is illegal in Black-to-move position AFTER_E4_FEN
        let stale_white_line =
            "info depth 22 multipv 1 score cp -12 nodes 50000 nps 1000000 time 50 pv b1c3";
        assert!(parse_info_line(stale_white_line, AFTER_E4_FEN).is_none());
    }
}
