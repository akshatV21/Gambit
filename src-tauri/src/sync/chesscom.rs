use super::extract_pgn_header;
use super::types::{AccountRatings, SyncProgressEvent};
use crate::db::SyncedGameRecord;
use serde::Deserialize;
use tauri::{AppHandle, Emitter};

#[derive(Deserialize)]
struct ChessComProfile {
    username: String,
    avatar: Option<String>,
}

#[derive(Deserialize)]
struct ChessComStats {
    chess_rapid: Option<ChessComStatCategory>,
    chess_blitz: Option<ChessComStatCategory>,
    chess_bullet: Option<ChessComStatCategory>,
    chess_daily: Option<ChessComStatCategory>,
}

#[derive(Deserialize)]
struct ChessComStatCategory {
    last: Option<ChessComLastRating>,
}

#[derive(Deserialize)]
struct ChessComLastRating {
    rating: i32,
}

#[derive(Deserialize)]
struct ArchivesResp {
    archives: Vec<String>,
}

#[derive(Deserialize)]
struct MonthlyGamesResp {
    games: Vec<ChessComGame>,
}

#[derive(Deserialize)]
struct ChessComGame {
    url: String,
    pgn: Option<String>,
    time_control: Option<String>,
    end_time: i64,
    time_class: Option<String>,
    rules: Option<String>,
    eco: Option<String>,
    white: ChessComPlayer,
    black: ChessComPlayer,
}

#[derive(Deserialize)]
struct ChessComPlayer {
    username: String,
    rating: Option<i32>,
    result: Option<String>,
}

fn build_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("Gambit-Chess-App/0.1 (contact: local-desktop-client)")
        .build()
        .map_err(|e| format!("Failed building HTTP client: {e}"))
}

pub async fn fetch_chesscom_profile_and_ratings(
    username: &str,
) -> Result<(String, Option<String>, AccountRatings), String> {
    let clean = username.trim().to_lowercase();
    if clean.is_empty() {
        return Err("Username cannot be empty".to_string());
    }

    let client = build_client()?;
    let profile_url = format!("https://api.chess.com/pub/player/{clean}");
    let profile_resp = client
        .get(&profile_url)
        .send()
        .await
        .map_err(|e| format!("Failed connecting to Chess.com: {e}"))?;

    if profile_resp.status().as_u16() == 404 {
        return Err(format!("Chess.com player '{username}' not found."));
    }
    let profile: ChessComProfile = profile_resp
        .error_for_status()
        .map_err(|e| format!("Chess.com profile error: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Failed parsing Chess.com profile: {e}"))?;

    let stats_url = format!("https://api.chess.com/pub/player/{clean}/stats");
    let ratings = match client.get(&stats_url).send().await {
        Ok(resp) if resp.status().is_success() => match resp.json::<ChessComStats>().await {
            Ok(st) => AccountRatings {
                rapid: st.chess_rapid.and_then(|c| c.last).map(|l| l.rating),
                blitz: st.chess_blitz.and_then(|c| c.last).map(|l| l.rating),
                bullet: st.chess_bullet.and_then(|c| c.last).map(|l| l.rating),
                daily: st.chess_daily.and_then(|c| c.last).map(|l| l.rating),
            },
            Err(_) => AccountRatings::default(),
        },
        _ => AccountRatings::default(),
    };

    Ok((profile.username, profile.avatar, ratings))
}

fn format_eco_slug(url: &str) -> String {
    let slug = url.rsplit('/').next().unwrap_or(url);
    slug.split('-')
        .filter(|s| !s.is_empty())
        .map(|word| {
            let mut chars = word.chars();
            match chars.next() {
                None => String::new(),
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn derive_result(white_res: Option<&str>, black_res: Option<&str>, pgn: &str) -> String {
    if let Some(r) = extract_pgn_header(pgn, "Result") {
        if r == "1-0" || r == "0-1" || r == "1/2-1/2" {
            return r;
        }
    }
    if white_res == Some("win") {
        return "1-0".to_string();
    }
    if black_res == Some("win") {
        return "0-1".to_string();
    }
    match white_res {
        Some("agreed" | "repetition" | "stalemate" | "insufficient" | "50move" | "timevsinsufficient") => {
            "1/2-1/2".to_string()
        }
        _ => "*".to_string(),
    }
}

pub async fn sync_chesscom_games(
    app: &AppHandle,
    account_id: &str,
    username: &str,
    max_months: Option<usize>,
) -> Result<Vec<SyncedGameRecord>, String> {
    let clean = username.trim().to_lowercase();
    let client = build_client()?;

    let _ = app.emit(
        "sync:progress",
        SyncProgressEvent {
            account_id: account_id.to_string(),
            stage: "fetching-archives".to_string(),
            fetched_games: 0,
            archives_done: 0,
            archives_total: 0,
        },
    );

    let archives_url = format!("https://api.chess.com/pub/player/{clean}/games/archives");
    let archives_resp: ArchivesResp = client
        .get(&archives_url)
        .send()
        .await
        .map_err(|e| format!("Failed fetching Chess.com archives: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Chess.com archives error: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Failed parsing Chess.com archives: {e}"))?;

    let selected: Vec<String> = match max_months {
        Some(n) if n > 0 => archives_resp.archives.into_iter().rev().take(n).collect(),
        _ => archives_resp.archives.into_iter().rev().collect(),
    };
    let total_archives = selected.len();

    let mut records = Vec::new();
    for (idx, url) in selected.iter().enumerate() {
        let mut resp = None;
        for attempt in 0..3 {
            let r = client
                .get(url)
                .send()
                .await
                .map_err(|e| format!("Failed fetching archive {url}: {e}"))?;
            if r.status().as_u16() == 429 && attempt < 2 {
                tokio::time::sleep(std::time::Duration::from_millis(1500)).await;
                continue;
            }
            resp = Some(r);
            break;
        }

        if let Some(resp) = resp {
            if resp.status().is_success() {
                if let Ok(monthly) = resp.json::<MonthlyGamesResp>().await {
                    for g in monthly.games {
                        if g.rules.as_deref().unwrap_or("chess") != "chess" {
                            continue;
                        }
                        let Some(pgn) = g.pgn.filter(|p| !p.trim().is_empty()) else {
                            continue;
                        };

                        let eco = extract_pgn_header(&pgn, "ECO");
                        let opening_name = g
                            .eco
                            .as_deref()
                            .map(format_eco_slug)
                            .or_else(|| {
                                extract_pgn_header(&pgn, "ECOUrl").map(|u| format_eco_slug(&u))
                            });
                        let result = derive_result(
                            g.white.result.as_deref(),
                            g.black.result.as_deref(),
                            &pgn,
                        );

                        let game_key = g.url.rsplit('/').next().unwrap_or(&g.url);
                        records.push(SyncedGameRecord {
                            id: format!("chesscom:{game_key}"),
                            account_id: account_id.to_string(),
                            platform: "chesscom".to_string(),
                            url: Some(g.url),
                            white: g.white.username,
                            black: g.black.username,
                            white_elo: g.white.rating,
                            black_elo: g.black.rating,
                            result,
                            time_class: g.time_class.unwrap_or_else(|| "other".to_string()),
                            time_control: g.time_control,
                            eco,
                            opening_name,
                            played_at: g.end_time,
                            pgn,
                            review_json: None,
                            white_accuracy: None,
                            black_accuracy: None,
                        });
                    }
                }
            }
        }

        let _ = app.emit(
            "sync:progress",
            SyncProgressEvent {
                account_id: account_id.to_string(),
                stage: "downloading-games".to_string(),
                fetched_games: records.len(),
                archives_done: idx + 1,
                archives_total: total_archives,
            },
        );

        if total_archives > 3 && idx + 1 < total_archives {
            tokio::time::sleep(std::time::Duration::from_millis(150)).await;
        }
    }

    Ok(records)
}
