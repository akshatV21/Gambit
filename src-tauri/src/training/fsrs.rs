use shakmaty::{
    fen::Fen, san::SanPlus, uci::UciMove, CastlingMode, Chess, Color, EnPassantMode, Position,
};
use std::collections::HashSet;

pub struct FsrsUpdate {
    pub stability: f64,
    pub difficulty: f64,
    pub reps: i64,
    pub lapses: i64,
    pub interval_days: f64,
    pub due_at: i64,
}

/// FSRS-4.5 inspired spaced repetition scheduler for opening repertoire cards.
/// `grade`: 1 = Again, 2 = Hard, 3 = Good, 4 = Easy.
pub fn schedule_fsrs(
    stability: f64,
    difficulty: f64,
    reps: i64,
    lapses: i64,
    last_reviewed: Option<i64>,
    now_sec: i64,
    grade: u8,
) -> FsrsUpdate {
    let g = grade.clamp(1, 4);
    let elapsed_days = last_reviewed
        .map(|lr| ((now_sec - lr).max(0) as f64) / 86400.0)
        .unwrap_or(0.0);

    let s_prev = stability.max(0.25);
    let retrievability = (1.0 + elapsed_days / (9.0 * s_prev)).powf(-1.0);

    // Update difficulty (1.0 ..= 10.0)
    let next_diff = if reps == 0 {
        match g {
            1 => 7.2,
            2 => 6.0,
            3 => 5.0,
            _ => 3.5,
        }
    } else {
        let delta = match g {
            1 => 1.4,
            2 => 0.45,
            3 => -0.15,
            _ => -0.65,
        };
        (difficulty + delta).clamp(1.0, 10.0)
    };

    let (next_stability, next_reps, next_lapses, interval_days) = if g == 1 {
        // Lapse / Again -> reset stability short
        let s = (s_prev * 0.35).clamp(0.25, 1.0);
        (s, 0, lapses + 1, 0.01) // ~15 min re-queue
    } else if reps == 0 {
        let init_days = match g {
            2 => 0.5,
            3 => 1.0,
            _ => 3.5,
        };
        (init_days, 1, lapses, init_days)
    } else {
        let hard_mult = if g == 2 { 0.72 } else { 1.0 };
        let easy_mult = if g == 4 { 1.45 } else { 1.0 };
        let factor = (1.0 + (11.0 - next_diff) * 0.28 * (1.0 + (1.0 - retrievability)))
            * hard_mult
            * easy_mult;
        let next_s = (s_prev * factor.max(1.15)).clamp(0.5, 365.0);
        (next_s, reps + 1, lapses, next_s)
    };

    let due_at = now_sec + (interval_days * 86400.0).round() as i64;
    FsrsUpdate {
        stability: (next_stability * 100.0).round() / 100.0,
        difficulty: (next_diff * 100.0).round() / 100.0,
        reps: next_reps,
        lapses: next_lapses,
        interval_days,
        due_at,
    }
}

#[derive(Debug)]
enum PgnToken {
    LParen,
    RParen,
    Word(String),
}

fn tokenize_pgn(movetext: &str) -> Vec<PgnToken> {
    let mut out = Vec::new();
    let bytes = movetext.as_bytes();
    let len = bytes.len();
    let mut i = 0;

    while i < len {
        let ch = bytes[i] as char;
        if ch.is_whitespace() {
            i += 1;
            continue;
        }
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
            out.push(PgnToken::LParen);
            i += 1;
            continue;
        }
        if ch == ')' {
            out.push(PgnToken::RParen);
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
        if word.starts_with('$') || matches!(word, "1-0" | "0-1" | "1/2-1/2" | "*") {
            continue;
        }
        let stripped = word.trim_start_matches(|c: char| c.is_ascii_digit() || c == '.');
        let clean = stripped.trim_end_matches(['!', '?']);
        if !clean.is_empty() {
            out.push(PgnToken::Word(clean.to_string()));
        }
    }
    out
}

/// Walks every mainline + nested variation in `pgn` and extracts unique
/// `(fen_before, move_uci, move_san)` cards for `target_color` ("w" or "b").
pub fn extract_repertoire_cards_from_pgn(
    pgn: &str,
    target_color: &str,
) -> Result<Vec<(String, String, String)>, String> {
    let target = if target_color == "b" {
        Color::Black
    } else {
        Color::White
    };

    let mut start_fen: Option<String> = None;
    let mut body_lines = Vec::new();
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
            body_lines.push(line);
        }
    }

    let start_pos: Chess = match start_fen {
        Some(ref f) => {
            let parsed: Fen = f
                .parse()
                .map_err(|e| format!("Invalid repertoire FEN: {e}"))?;
            parsed
                .into_position(CastlingMode::Standard)
                .map_err(|e| format!("Illegal repertoire position: {e}"))?
        }
        None => Chess::default(),
    };

    let tokens = tokenize_pgn(&body_lines.join("\n"));
    let mut idx = 0usize;
    let mut seen = HashSet::new();
    let mut cards = Vec::new();

    fn walk_branch(
        tokens: &[PgnToken],
        idx: &mut usize,
        initial_pos: Chess,
        target: Color,
        seen: &mut HashSet<(String, String)>,
        cards: &mut Vec<(String, String, String)>,
    ) {
        let mut pos = initial_pos.clone();
        let mut prev_pos = initial_pos;

        while *idx < tokens.len() {
            match &tokens[*idx] {
                PgnToken::RParen => {
                    *idx += 1;
                    return;
                }
                PgnToken::LParen => {
                    *idx += 1;
                    walk_branch(tokens, idx, prev_pos.clone(), target, seen, cards);
                }
                PgnToken::Word(san_str) => {
                    *idx += 1;
                    let Ok(san_plus) = san_str.parse::<SanPlus>() else {
                        continue;
                    };
                    let Ok(legal) = san_plus.san.to_move(&pos) else {
                        continue;
                    };
                    if pos.turn() == target {
                        let fen_before =
                            Fen::from_position(pos.clone(), EnPassantMode::Legal).to_string();
                        let uci = UciMove::from_standard(&legal).to_string();
                        let san = san_plus.to_string();
                        if seen.insert((fen_before.clone(), uci.clone())) {
                            cards.push((fen_before, uci, san));
                        }
                    }
                    prev_pos = pos.clone();
                    pos.play_unchecked(&legal);
                }
            }
        }
    }

    walk_branch(&tokens, &mut idx, start_pos, target, &mut seen, &mut cards);
    Ok(cards)
}

pub struct StarterRepertoirePreset {
    pub id: &'static str,
    pub name: &'static str,
    pub color: &'static str,
    pub description: &'static str,
    pub pgn: &'static str,
}

pub const STARTER_REPERTOIRES: &[StarterRepertoirePreset] = &[
    StarterRepertoirePreset {
        id: "italian-white",
        name: "Italian Game (White)",
        color: "w",
        description: "Classical 1.e4 e5 2.Nf3 Nc6 3.Bc4 vs Giuoco Piano & Two Knights Defense",
        pgn: r#"[Event "Italian Game Repertoire"]
[White "Repertoire"]
[Black "Opponent"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 (3... Nf6 4. d3 Be7 (4... Bc5 5. c3 d6 6. O-O) 5. O-O O-O 6. Re1 d6 7. c3) 4. c3 Nf6 5. d3 d6 6. O-O O-O 7. Re1 *"#,
    },
    StarterRepertoirePreset {
        id: "london-white",
        name: "London System (White)",
        color: "w",
        description: "Solid 1.d4 + 2.Bf4 setup against 1...d5 and 1...Nf6",
        pgn: r#"[Event "London System Repertoire"]
[White "Repertoire"]
[Black "Opponent"]

1. d4 d5 (1... Nf6 2. Bf4 g6 3. e3 Bg7 4. Nf3 O-O 5. Be2 d6 6. h3) 2. Bf4 Nf6 3. e3 e6 (3... c5 4. c3 Nc6 5. Nd2) 4. Nf3 Bd6 5. Bg3 O-O 6. Bd3 *"#,
    },
    StarterRepertoirePreset {
        id: "sicilian-black",
        name: "Sicilian Defense (Black)",
        color: "b",
        description: "Dynamic 1.e4 c5 counterattacking lines vs Open & Alapin Sicilian",
        pgn: r#"[Event "Sicilian Defense Repertoire"]
[White "Opponent"]
[Black "Repertoire"]

1. e4 c5 2. Nf3 (2. c3 d5 3. exd5 Qxd5 4. d4 Nf6 5. Nf3 e6) 2... d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 *"#,
    },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fsrs_scheduling_increases_interval_on_good_and_resets_on_again() {
        let now = 1_700_000_000;
        let first = schedule_fsrs(1.0, 5.0, 0, 0, None, now, 3);
        assert_eq!(first.reps, 1);
        assert!(first.interval_days >= 1.0);

        let second = schedule_fsrs(
            first.stability,
            first.difficulty,
            first.reps,
            first.lapses,
            Some(now),
            now + 86400,
            3,
        );
        assert_eq!(second.reps, 2);
        assert!(second.stability > first.stability);

        let lapsed = schedule_fsrs(
            second.stability,
            second.difficulty,
            second.reps,
            second.lapses,
            Some(now + 86400),
            now + 172800,
            1,
        );
        assert_eq!(lapsed.reps, 0);
        assert_eq!(lapsed.lapses, 1);
        assert!(lapsed.stability <= 1.0);
    }

    #[test]
    fn extracts_cards_across_pgn_variations() {
        let pgn = "1. e4 e5 2. Nf3 Nc6 (2... Nf6 3. Nxe5 d6 4. Nf3) 3. Bc4 *";
        let white_cards = extract_repertoire_cards_from_pgn(pgn, "w").unwrap();
        let sans: Vec<&str> = white_cards.iter().map(|c| c.2.as_str()).collect();
        assert!(sans.contains(&"e4"));
        assert!(sans.contains(&"Nf3"));
        assert!(sans.contains(&"Bc4"));
        assert!(sans.contains(&"Nxe5"));
    }

    #[test]
    fn extracts_cards_from_exported_pgn_format_with_headers_and_spaced_parens() {
        let exported_pgn = r#"[Event "Gambit Analysis"]
[Site "Local"]
[Date "2026.12.07"]
[Round "?"]
[White "White"]
[Black "Black"]
[Result "*"]

1. e4 e5 ( 1... c5 2. Nf3 d6 ) 2. Nf3 Nc6 *"#;

        let white_cards = extract_repertoire_cards_from_pgn(exported_pgn, "w").unwrap();
        let w_sans: Vec<&str> = white_cards.iter().map(|c| c.2.as_str()).collect();
        assert_eq!(w_sans.len(), 3); // 1. e4, 2. Nf3 after c5, 2. Nf3 after e5
        assert!(w_sans.contains(&"e4"));
        assert!(w_sans.contains(&"Nf3"));

        let black_cards = extract_repertoire_cards_from_pgn(exported_pgn, "b").unwrap();
        let b_sans: Vec<&str> = black_cards.iter().map(|c| c.2.as_str()).collect();
        assert_eq!(b_sans, vec!["e5", "c5", "d6", "Nc6"]);
    }
}
