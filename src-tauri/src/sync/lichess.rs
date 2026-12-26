use super::types::{AccountRatings, SyncProgressEvent};
use crate::db::SyncedGameRecord;
use serde::Deserialize;
use tauri::{AppHandle, Emitter};

#[derive(Deserialize)]
struct LichessProfile {
    username: String,
    perfs: Option<LichessPerfs>,
}

#[derive(Deserialize)]
struct LichessPerfs {
    rapid: Option<LichessPerf>,
    blitz: Option<LichessPerf>,
    bullet: Option<LichessPerf>,
    correspondence: Option<LichessPerf>,
}

#[derive(Deserialize)]
struct LichessPerf {
    rating: i32,
}

#[derive(Deserialize)]
struct LichessGameJson {
    id: String,
    speed: Option<String>,
    #[serde(rename = "createdAt")]
    created_at: Option<i64>,
    #[serde(rename = "lastMoveAt")]
    last_move_at: Option<i64>,
    winner: Option<String>,
    status: Option<String>,
    players: LichessPlayers,
    opening: Option<LichessOpening>,
    clock: Option<LichessClock>,
    pgn: Option<String>,
}

#[derive(Deserialize)]
struct LichessPlayers {
    white: LichessPlayer,
    black: LichessPlayer,
}

#[derive(Deserialize)]
struct LichessPlayer {
    user: Option<LichessUserRef>,
    rating: Option<i32>,
}

#[derive(Deserialize)]
struct LichessUserRef {
    name: String,
}

#[derive(Deserialize)]
struct LichessOpening {
    eco: Option<String>,
    name: Option<String>,
}

#[derive(Deserialize)]
struct LichessClock {
    initial: i32,
    increment: i32,
}

fn build_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("Gambit-Chess-App/0.1")
        .build()
        .map_err(|e| format!("Failed building HTTP client: {e}"))
}

pub async fn fetch_lichess_profile_and_ratings(
    username: &str,
) -> Result<(String, Option<String>, AccountRatings), String> {
    let clean = username.trim();
    if clean.is_empty() {
        return Err("Username cannot be empty".to_string());
    }

    let client = build_client()?;
    let url = format!("https://lichess.org/api/user/{clean}");
    let resp = client
        .get(&url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Failed connecting to Lichess: {e}"))?;

    if resp.status().as_u16() == 404 {
        return Err(format!("Lichess user '{username}' not found."));
    }
    let profile: LichessProfile = resp
        .error_for_status()
        .map_err(|e| format!("Lichess profile error: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Failed parsing Lichess profile: {e}"))?;

    let ratings = match profile.perfs {
        Some(p) => AccountRatings {
            rapid: p.rapid.map(|r| r.rating),
            blitz: p.blitz.map(|r| r.rating),
            bullet: p.bullet.map(|r| r.rating),
            daily: p.correspondence.map(|r| r.rating),
        },
        None => AccountRatings::default(),
    };

    Ok((profile.username, None, ratings))
}

pub async fn sync_lichess_games(
    app: &AppHandle,
    account_id: &str,
    username: &str,
    max_games: usize,
    since_epoch_sec: Option<i64>,
) -> Result<Vec<SyncedGameRecord>, String> {
    let clean = username.trim();
    let client = build_client()?;

    let _ = app.emit(
        "sync:progress",
        SyncProgressEvent {
            account_id: account_id.to_string(),
            stage: "downloading-games".to_string(),
            fetched_games: 0,
            archives_done: 0,
            archives_total: 1,
        },
    );

    let mut url = format!(
        "https://lichess.org/api/games/user/{clean}?max={}&pgnInJson=true&opening=true&perfType=bullet,blitz,rapid,classical",
        max_games.clamp(10, 2500)
    );
    if let Some(since_sec) = since_epoch_sec {
        // Look back 60s overlap just in case
        let since_ms = (since_sec.saturating_sub(60)) * 1000;
        url.push_str(&format!("&since={since_ms}"));
    }

    let body = client
        .get(&url)
        .header("Accept", "application/x-ndjson")
        .send()
        .await
        .map_err(|e| format!("Failed fetching Lichess games: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Lichess games error: {e}"))?
        .text()
        .await
        .map_err(|e| format!("Failed reading Lichess NDJSON stream: {e}"))?;

    let mut records = Vec::new();
    for line in body.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(g) = serde_json::from_str::<LichessGameJson>(trimmed) else {
            continue;
        };
        let Some(pgn) = g.pgn.filter(|p| !p.trim().is_empty()) else {
            continue;
        };

        let result = match g.winner.as_deref() {
            Some("white") => "1-0".to_string(),
            Some("black") => "0-1".to_string(),
            _ => match g.status.as_deref() {
                Some("draw" | "stalemate" | "insufficientMaterial" | "repetition" | "fiftyMoves") => {
                    "1/2-1/2".to_string()
                }
                _ => "*".to_string(),
            },
        };

        let white = g
            .players
            .white
            .user
            .map(|u| u.name)
            .unwrap_or_else(|| "Anonymous".to_string());
        let black = g
            .players
            .black
            .user
            .map(|u| u.name)
            .unwrap_or_else(|| "Anonymous".to_string());

        let played_ms = g.last_move_at.or(g.created_at).unwrap_or(0);
        let time_control = g
            .clock
            .map(|c| format!("{}+{}", c.initial, c.increment));

        records.push(SyncedGameRecord {
            id: format!("lichess:{}", g.id),
            account_id: account_id.to_string(),
            platform: "lichess".to_string(),
            url: Some(format!("https://lichess.org/{}", g.id)),
            white,
            black,
            white_elo: g.players.white.rating,
            black_elo: g.players.black.rating,
            result,
            time_class: g.speed.unwrap_or_else(|| "other".to_string()),
            time_control,
            eco: g.opening.as_ref().and_then(|o| o.eco.clone()),
            opening_name: g.opening.as_ref().and_then(|o| o.name.clone()),
            played_at: played_ms / 1000,
            pgn,
            review_json: None,
            white_accuracy: None,
            black_accuracy: None,
        });
    }

    let _ = app.emit(
        "sync:progress",
        SyncProgressEvent {
            account_id: account_id.to_string(),
            stage: "complete".to_string(),
            fetched_games: records.len(),
            archives_done: 1,
            archives_total: 1,
        },
    );

    Ok(records)
}
