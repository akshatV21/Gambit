use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct OpeningInfo {
    pub eco: String,
    pub name: String,
}

/// Curated ECO opening entries keyed by EPD prefix:
/// `<piece_placement> <side_to_move> <castling> <ep_or_dash>` (we match against the first 3 fields:
/// piece placement, turn, and castling rights so transpositions resolve identically).
const ECO_TABLE: &[(&str, &str, &str)] = &[
    // Starting / First moves
    ("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq", "B00", "King's Pawn Opening"),
    ("rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq", "A40", "Queen's Pawn Opening"),
    ("rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq", "A10", "English Opening"),
    ("rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq", "A04", "Réti Opening"),
    ("rnbqkbnr/pppppppp/8/8/5P2/8/PPPPP1PP/RNBQKBNR b KQkq", "A02", "Bird's Opening"),
    ("rnbqkbnr/pppppppp/8/8/8/1P6/P1PPPPPP/RNBQKBNR b KQkq", "A01", "Nimzo-Larsen Attack"),
    ("rnbqkbnr/pppppppp/8/8/8/6P1/PPPPPP1P/RNBQKBNR b KQkq", "A00", "King's Fianchetto Opening"),
    ("rnbqkbnr/pppppppp/8/8/1P6/8/P1PPPPPP/RNBQKBNR b KQkq", "A00", "Polish (Orangutan) Opening"),

    // Open Games (1.e4 e5)
    ("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq", "C20", "King's Pawn Game"),
    ("rnbqkbnr/pppp1ppp/8/4p3/4PP2/8/PPPP2PP/RNBQKBNR b KQkq", "C30", "King's Gambit"),
    ("rnbqkbnr/pppp1ppp/8/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq", "C25", "Vienna Game"),
    ("rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq", "C23", "Bishop's Opening"),
    ("rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq", "C40", "King's Knight Opening"),
    ("rnbqkbnr/ppp2ppp/8/3pp3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq", "C40", "Elephant Gambit"),
    ("rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq", "C41", "Philidor Defense"),
    ("rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq", "C42", "Petrov's Defense"),
    ("r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq", "C44", "King's Knight Opening"),
    ("r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq", "C44", "Scotch Game"),
    ("r1bqkbnr/pppp1ppp/2n5/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R b KQkq", "C46", "Three Knights Opening"),
    ("r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq", "C47", "Four Knights Game"),
    ("r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq", "C50", "Italian Game"),
    ("r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq", "C50", "Italian Game: Giuoco Piano"),
    ("r1bqk1nr/pppp1ppp/2n5/2b1p3/1PB1P3/5N2/P1PP1PPP/RNBQK2R b KQkq", "C51", "Italian Game: Evans Gambit"),
    ("r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/2P2N2/PP1P1PPP/RNBQK2R b KQkq", "C53", "Italian Game: Giuoco Pianissimo"),
    ("r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq", "C55", "Italian Game: Two Knights Defense"),
    ("r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq", "C57", "Two Knights Defense: Fried Liver Attack"),
    ("r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq", "C60", "Ruy Lopez (Spanish Opening)"),
    ("r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq", "C70", "Ruy Lopez: Morphy Defense"),
    ("r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq", "C65", "Ruy Lopez: Berlin Defense"),
    ("r1bqkbnr/1ppp1ppp/p1n5/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R b KQkq", "C78", "Ruy Lopez: Morphy Defense, Columbus"),
    ("r1bqkb1r/1ppp1ppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQ1RK1 b kq", "C84", "Ruy Lopez: Closed"),
    ("r1bqkb1r/2pp1ppp/p1n2n2/1p2p3/B3P3/5N2/PPPP1PPP/RNBQ1RK1 w kq", "C88", "Ruy Lopez: Closed, Anti-Marshall"),

    // Sicilian Defense (1.e4 c5)
    ("rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq", "B20", "Sicilian Defense"),
    ("rnbqkbnr/pp1ppppp/8/2p5/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq", "B23", "Sicilian Defense: Closed"),
    ("rnbqkbnr/pp1ppppp/8/2p5/4P3/2P5/PP1P1PPP/RNBQKBNR b KQkq", "B22", "Sicilian Defense: Alapin Variation"),
    ("rnbqkbnr/pp1ppppp/8/2p5/3PP3/8/PPP2PPP/RNBQKBNR b KQkq", "B21", "Sicilian Defense: Smith-Morra Gambit"),
    ("rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq", "B27", "Sicilian Defense: Open"),
    ("rnbqkbnr/pp2pppp/3p4/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq", "B50", "Sicilian Defense"),
    ("r1bqkbnr/pp1ppppp/2n5/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq", "B30", "Sicilian Defense: Old Sicilian"),
    ("r1bqkbnr/pp1ppppp/2n5/1Bp5/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq", "B30", "Sicilian Defense: Rossolimo Variation"),
    ("rnbqkbnr/pp2pppp/3p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq", "B50", "Sicilian Defense: Open"),
    ("rnbqkb1r/pp2pppp/3p1n2/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq", "B56", "Sicilian Defense: Open"),
    ("rnbqkb1r/pp2pppp/3p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R b KQkq", "B56", "Sicilian Defense: Classical"),
    ("rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq", "B90", "Sicilian Defense: Najdorf Variation"),
    ("rnbqkb1r/1p2pppp/p2p1n2/6B1/3NP3/2N5/PPP2PPP/R2QKB1R b KQkq", "B96", "Sicilian Defense: Najdorf, 6.Bg5"),
    ("rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N1B3/PPP2PPP/R2QKB1R b KQkq", "B90", "Sicilian Defense: Najdorf, English Attack"),
    ("rnbqkb1r/pp2pp1p/3p1np1/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq", "B70", "Sicilian Defense: Dragon Variation"),
    ("rnbqkb1r/pp2pp1p/3p1np1/8/3NP3/2N1B3/PPP2PPP/R2QKB1R b KQkq", "B76", "Sicilian Defense: Dragon, Yugoslav Attack"),
    ("r1bqkb1r/pp1ppp1p/2n2np1/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq", "B35", "Sicilian Defense: Accelerated Dragon"),
    ("r1bqkbnr/1p1ppppp/p1n5/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq", "B44", "Sicilian Defense: Taimanov Variation"),
    ("rnbqkbnr/1p1ppppp/p7/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq", "B40", "Sicilian Defense: Kan Variation"),
    ("r1bqkbnr/pp2pppp/2np4/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq", "B33", "Sicilian Defense: Sveshnikov Variation"),

    // Semi-Open Games (French, Caro-Kann, Pirc, Scandinavian, Alekhine)
    ("rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq", "C00", "French Defense"),
    ("rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq", "C01", "French Defense: Normal Variation"),
    ("rnbqkbnr/ppp2ppp/4p3/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq", "C02", "French Defense: Advance Variation"),
    ("rnbqkbnr/ppp2ppp/4p3/3P4/3P4/8/PPP2PPP/RNBQKBNR b KQkq", "C01", "French Defense: Exchange Variation"),
    ("rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/2N5/PPP2PPP/R1BQKBNR b KQkq", "C10", "French Defense: Paulsen / Classical"),
    ("rnbqk1nr/ppp2ppp/4p3/3p4/1b1PP3/2N5/PPP2PPP/R1BQKBNR w KQkq", "C15", "French Defense: Winawer Variation"),
    ("rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/8/PPPN1PPP/R1BQKBNR b KQkq", "C03", "French Defense: Tarrasch Variation"),

    ("rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq", "B10", "Caro-Kann Defense"),
    ("rnbqkbnr/pp2pppp/2p5/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq", "B12", "Caro-Kann Defense: Main Line"),
    ("rnbqkbnr/pp2pppp/2p5/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq", "B12", "Caro-Kann Defense: Advance Variation"),
    ("rnbqkbnr/pp2pppp/2p5/3P4/3P4/8/PPP2PPP/RNBQKBNR b KQkq", "B13", "Caro-Kann Defense: Exchange Variation"),
    ("rnbqkbnr/pp2pppp/2p5/3p4/3PP3/2N5/PPP2PPP/R1BQKBNR b KQkq", "B15", "Caro-Kann Defense: Classical / Tartakower"),
    ("rn1qkbnr/pp2pppp/2p5/5b2/3PN3/8/PPP2PPP/R1BQKBNR w KQkq", "B18", "Caro-Kann Defense: Classical"),

    ("rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq", "B01", "Scandinavian Defense"),
    ("rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq", "B01", "Scandinavian Defense: Mieses-Kotroc"),
    ("rnbqkbnr/ppp1pppp/3p4/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq", "B07", "Pirc Defense"),
    ("rnbqkb1r/ppp1pp1p/3p1np1/8/3PP3/2N5/PPP2PPP/R1BQKBNR w KQkq", "B09", "Pirc Defense: Austrian Attack"),
    ("rnbqkbnr/pppppp1p/6p1/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq", "B06", "Modern Defense"),
    ("rnbqkb1r/pppppppp/5n2/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq", "B02", "Alekhine's Defense"),

    // Closed & Queen's Pawn Games (1.d4 d5)
    ("rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq", "D00", "Queen's Pawn Game"),
    ("rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq", "D06", "Queen's Gambit"),
    ("rnbqkbnr/ppp1pppp/8/8/2pP4/8/PP2PPPP/RNBQKBNR w KQkq", "D20", "Queen's Gambit Accepted"),
    ("rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq", "D30", "Queen's Gambit Declined"),
    ("rnbqkbnr/pp2pppp/2p5/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq", "D10", "Slav Defense"),
    ("rnbqkb1r/pp3ppp/2p1pn2/3p4/2PP4/2N2N2/PP2PPPP/R1BQKB1R w KQkq", "D43", "Semi-Slav Defense"),
    ("rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq", "D35", "Queen's Gambit Declined: Exchange / Normal"),
    ("rnbqkb1r/ppp2ppp/4pn2/3p2B1/2PP4/2N5/PP2PPPP/R2QKBNR b KQkq", "D52", "Queen's Gambit Declined: Cambridge Springs / Orthodox"),
    ("rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/5N2/PPP1PPPP/RN1QKB1R b KQkq", "D02", "London System"),
    ("rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq", "D00", "London System"),
    ("rnbqkb1r/ppp1pppp/5n2/3p4/3P4/2N5/PPP1PPPP/R1BQKBNR b KQkq", "D01", "Richter-Veresov Attack"),

    // Indian Defenses (1.d4 Nf6)
    ("rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq", "A45", "Indian Defense"),
    ("rnbqkb1r/pppppppp/5n2/8/3P2B1/8/PPP1PPPP/RN1QKBNR b KQkq", "A45", "Trompowsky Attack"),
    ("rnbqkb1r/pppppppp/5n2/8/2PP4/8/PP2PPPP/RNBQKBNR b KQkq", "A50", "Indian Defense: Normal"),
    ("rnbqkb1r/ppp1pppp/3p1n2/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq", "A53", "Old Indian Defense"),
    ("rnbqkb1r/pp1ppppp/5n2/2p5/2PP4/8/PP2PPPP/RNBQKBNR w KQkq", "A56", "Benoni Defense"),
    ("rnbqkb1r/p1pppppp/5n2/1p6/2PP4/8/PP2PPPP/RNBQKBNR w KQkq", "A57", "Benko Gambit"),
    ("rnbqkb1r/pppp1ppp/4pn2/8/2PP4/2N5/PP2PPPP/R1BQKBNR b KQkq", "E00", "Queen's Pawn: Nimzo/Bogo-Indian"),
    ("rnbqk2r/pppp1ppp/4pn2/8/1bPP4/2N5/PP2PPPP/R1BQKBNR w KQkq", "E20", "Nimzo-Indian Defense"),
    ("rnbqk2r/pppp1ppp/4pn2/8/1bPP4/2N1P3/PP3PPP/R1BQKBNR b KQkq", "E40", "Nimzo-Indian Defense: Rubinstein"),
    ("rnbqkb1r/p1pp1ppp/1p2pn2/8/2PP4/5N2/PP2PPPP/RNBQKB1R w KQkq", "E12", "Queen's Indian Defense"),
    ("rnbqkb1r/pppp1ppp/4pn2/8/2PP4/5NP1/PP2PP1P/RNBQKB1R b KQkq", "E00", "Catalan Opening"),
    ("rnbqkb1r/pppppp1p/5np1/8/2PP4/2N5/PP2PPPP/R1BQKBNR b KQkq", "E60", "King's Indian Defense"),
    ("rnbqk2r/ppp1ppbp/3p1np1/8/2PPP3/2N5/PP3PPP/R1BQKBNR w KQkq", "E60", "King's Indian Defense: Classical / Normal"),
    ("rnbqkb1r/ppp1pp1p/5np1/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq", "D80", "Grünfeld Defense"),
    ("rnbqkb1r/ppp1pp1p/5np1/8/2Pp4/2N5/PP2PPPP/R1BQKBNR w KQkq", "D85", "Grünfeld Defense: Exchange Variation"),

    // Dutch & Flank Openings
    ("rnbqkbnr/ppppp1pp/8/5p2/3P4/8/PPP1PPPP/RNBQKBNR w KQkq", "A80", "Dutch Defense"),
    ("rnbqkbnr/pp1ppppp/8/2p5/2P5/8/PP1PPPPP/RNBQKBNR w KQkq", "A30", "English Opening: Symmetrical Variation"),
    ("rnbqkbnr/pppp1ppp/8/4p3/2P5/8/PP1PPPPP/RNBQKBNR w KQkq", "A20", "English Opening: Reversed Sicilian"),
    ("rnbqkb1r/pppppppp/5n2/8/2P5/8/PP1PPPPP/RNBQKBNR w KQkq", "A15", "English Opening: Anglo-Indian Defense"),
    ("rnbqkb1r/pppppppp/5n2/8/2P5/5N2/PP1PPPPP/RNBQKB1R b KQkq", "A15", "Réti / English Anglo-Indian"),
];

/// Looks up an opening by the first 3 space-separated FEN fields (`pieces turn castling`).
pub fn lookup_opening(fen_prefix: &str) -> Option<OpeningInfo> {
    for &(key, eco, name) in ECO_TABLE {
        if key == fen_prefix {
            return Some(OpeningInfo {
                eco: eco.to_string(),
                name: name.to_string(),
            });
        }
    }
    None
}
