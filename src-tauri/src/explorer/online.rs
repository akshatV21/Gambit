use super::types::{
    ExplorerMove, ExplorerResult, ExplorerTopGame, TablebaseMove, TablebaseResult,
};
use serde::Deserialize;
use shakmaty::{fen::Fen, CastlingMode, Chess, Position};

#[derive(Deserialize)]
struct LichessExplorerResp {
    white: i64,
    draws: i64,
    black: i64,
    opening: Option<LichessExplorerOpening>,
    moves: Vec<LichessExplorerMove>,
    #[serde(rename = "topGames")]
    top_games: Option<Vec<LichessTopGame>>,
    #[serde(rename = "recentGames")]
    recent_games: Option<Vec<LichessTopGame>>,
}

#[derive(Deserialize)]
struct LichessExplorerOpening {
    eco: Option<String>,
    name: Option<String>,
}

#[derive(Deserialize)]
struct LichessExplorerMove {
    uci: String,
    san: String,
    white: i64,
    draws: i64,
    black: i64,
    #[serde(rename = "averageRating")]
    average_rating: Option<i32>,
}

#[derive(Deserialize)]
struct LichessTopGame {
    id: String,
    winner: Option<String>,
    year: Option<i32>,
    white: LichessGamePlayer,
    black: LichessGamePlayer,
}

#[derive(Deserialize)]
struct LichessGamePlayer {
    name: String,
    rating: Option<i32>,
}

#[derive(Deserialize)]
struct LichessTablebaseResp {
    category: String,
    dtz: Option<i32>,
    dtm: Option<i32>,
    checkmate: bool,
    stalemate: bool,
    moves: Vec<LichessTablebaseMove>,
}

#[derive(Deserialize)]
struct LichessTablebaseMove {
    uci: String,
    san: String,
    category: String,
    dtz: Option<i32>,
    dtm: Option<i32>,
}

fn build_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("Gambit-Chess-App/0.1")
        .build()
        .map_err(|e| format!("Failed building HTTP client: {e}"))
}

async fn send_explorer_get(base_url: &str, params: &[(&str, &str)]) -> Result<reqwest::Response, String> {
    let client = build_client()?;
    client
        .get(base_url)
        .query(params)
        .send()
        .await
        .map_err(|e| format!("Failed querying Opening Explorer: {e}"))
}

pub async fn query_lichess_explorer(
    source: &str,
    fen: &str,
) -> Result<ExplorerResult, String> {
    let resp = match source {
        "masters" => {
            send_explorer_get("https://explorer.lichess.ovh/masters", &[("fen", fen)]).await?
        }
        "lichess" => {
            send_explorer_get(
                "https://explorer.lichess.ovh/lichess",
                &[
                    ("fen", fen),
                    ("ratings", "1600,1800,2000,2200,2500"),
                    ("speeds", "blitz,rapid,classical"),
                ],
            )
            .await?
        }
        _ => return Err(format!("Unknown online explorer source '{source}'")),
    };

    if !resp.status().is_success() {
        return Err(format!("Opening Explorer returned HTTP {}", resp.status()));
    }

    let data: LichessExplorerResp = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing Opening Explorer JSON: {e}"))?;

    let total_games = data.white + data.draws + data.black;
    let moves = data
        .moves
        .into_iter()
        .map(|m| {
            let total = m.white + m.draws + m.black;
            ExplorerMove {
                uci: m.uci,
                san: m.san,
                white: m.white,
                draws: m.draws,
                black: m.black,
                total,
                average_rating: m.average_rating,
            }
        })
        .collect();

    let raw_games = data
        .top_games
        .or(data.recent_games)
        .unwrap_or_default();
    let top_games = raw_games
        .into_iter()
        .take(8)
        .map(|g| {
            let result = match g.winner.as_deref() {
                Some("white") => "1-0",
                Some("black") => "0-1",
                _ => "1/2-1/2",
            }
            .to_string();
            ExplorerTopGame {
                id: g.id,
                white: g.white.name,
                black: g.black.name,
                white_elo: g.white.rating,
                black_elo: g.black.rating,
                result,
                year: g.year,
                pgn: None,
            }
        })
        .collect();

    Ok(ExplorerResult {
        source: source.to_string(),
        opening_eco: data.opening.as_ref().and_then(|o| o.eco.clone()),
        opening_name: data.opening.and_then(|o| o.name),
        total_games,
        white: data.white,
        draws: data.draws,
        black: data.black,
        moves,
        top_games,
    })
}

pub async fn query_syzygy_tablebase(fen: &str) -> Result<Option<TablebaseResult>, String> {
    // Only query when <= 7 pieces remain on the board
    let parsed: Fen = fen
        .parse()
        .map_err(|e| format!("Invalid FEN for tablebase: {e}"))?;
    let pos: Chess = parsed
        .into_position(CastlingMode::Standard)
        .map_err(|e| format!("Illegal position: {e}"))?;
    if pos.board().occupied().count() > 7 {
        return Ok(None);
    }

    let client = build_client()?;
    let resp = client
        .get("https://tablebase.lichess.ovh/standard")
        .query(&[("fen", fen)])
        .send()
        .await
        .map_err(|e| format!("Failed querying Syzygy tablebase: {e}"))?;

    if !resp.status().is_success() {
        return Ok(None);
    }

    let data: LichessTablebaseResp = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing tablebase response: {e}"))?;

    Ok(Some(TablebaseResult {
        category: data.category,
        dtz: data.dtz,
        dtm: data.dtm,
        checkmate: data.checkmate,
        stalemate: data.stalemate,
        moves: data
            .moves
            .into_iter()
            .take(12)
            .map(|m| TablebaseMove {
                uci: m.uci,
                san: m.san,
                category: m.category,
                dtz: m.dtz,
                dtm: m.dtm,
            })
            .collect(),
    }))
}
