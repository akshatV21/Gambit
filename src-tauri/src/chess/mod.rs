pub mod eco;

use eco::{lookup_opening, OpeningInfo};
use serde::Serialize;
use shakmaty::{
    fen::Fen,
    zobrist::{Zobrist64, ZobristHash},
    CastlingMode, Chess, Color, Position, Role,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PositionInfo {
    pub zobrist_hash: String,
    pub legal_moves_count: usize,
    pub is_check: bool,
    pub is_checkmate: bool,
    pub is_stalemate: bool,
    pub is_insufficient_material: bool,
    pub turn: String,
    pub material_diff: i32,
    pub opening: Option<OpeningInfo>,
}

fn piece_value(role: Role) -> i32 {
    match role {
        Role::Pawn => 1,
        Role::Knight | Role::Bishop => 3,
        Role::Rook => 5,
        Role::Queen => 9,
        Role::King => 0,
    }
}

pub fn analyze_position(fen_str: &str) -> Result<PositionInfo, String> {
    let parsed: Fen = fen_str
        .parse()
        .map_err(|e| format!("Invalid FEN string: {e}"))?;

    let pos: Chess = parsed
        .into_position(CastlingMode::Standard)
        .map_err(|e| format!("Illegal chess position: {e}"))?;

    let hash: Zobrist64 = pos.zobrist_hash(shakmaty::EnPassantMode::Legal);
    let zobrist_hash = format!("{:016x}", hash.0);

    let legal_moves = pos.legal_moves();
    let legal_moves_count = legal_moves.len();
    let is_check = pos.is_check();
    let is_checkmate = pos.is_checkmate();
    let is_stalemate = pos.is_stalemate();
    let is_insufficient_material = pos.is_insufficient_material();

    let turn = match pos.turn() {
        Color::White => "w".to_string(),
        Color::Black => "b".to_string(),
    };

    let board = pos.board();
    let mut white_material = 0i32;
    let mut black_material = 0i32;
    for (_, piece) in board.iter() {
        let val = piece_value(piece.role);
        match piece.color {
            Color::White => white_material += val,
            Color::Black => black_material += val,
        }
    }
    let material_diff = white_material - black_material;

    // Extract first 3 FEN fields (pieces turn castling) for opening lookup
    let mut parts = fen_str.split_whitespace();
    let opening = match (parts.next(), parts.next(), parts.next()) {
        (Some(p), Some(t), Some(c)) => {
            let prefix = format!("{p} {t} {c}");
            lookup_opening(&prefix)
        }
        _ => None,
    };

    Ok(PositionInfo {
        zobrist_hash,
        legal_moves_count,
        is_check,
        is_checkmate,
        is_stalemate,
        is_insufficient_material,
        turn,
        material_diff,
        opening,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn analyzes_starting_position() {
        let info = analyze_position(
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        )
        .expect("valid startpos");
        assert_eq!(info.legal_moves_count, 20);
        assert!(!info.is_check);
        assert!(!info.is_checkmate);
        assert_eq!(info.turn, "w");
        assert_eq!(info.material_diff, 0);
        assert_eq!(info.zobrist_hash.len(), 16);
    }

    #[test]
    fn detects_scholars_mate() {
        let info = analyze_position(
            "r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4",
        )
        .expect("valid checkmate fen");
        assert!(info.is_check);
        assert!(info.is_checkmate);
        assert_eq!(info.legal_moves_count, 0);
        assert_eq!(info.turn, "b");
        assert_eq!(info.material_diff, 1);
    }

    #[test]
    fn resolves_sicilian_eco() {
        let info = analyze_position(
            "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2",
        )
        .expect("valid sicilian fen");
        let opening = info.opening.expect("should match B20 Sicilian Defense");
        assert_eq!(opening.eco, "B20");
        assert_eq!(opening.name, "Sicilian Defense");
    }

    #[test]
    fn rejects_invalid_fen() {
        assert!(analyze_position("not a valid fen").is_err());
    }
}
