use super::manager::spawn_uci_command;
use super::types::{EngineConfig, PvLine};
use super::uci_parser::{parse_bestmove_line, parse_info_line, uci_to_san};
use serde::Serialize;
use shakmaty::{fen::Fen, uci::UciMove, CastlingMode, Chess, Position};
use std::collections::BTreeMap;
use std::path::Path;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotMoveResult {
    pub uci: String,
    pub san: String,
    pub from: String,
    pub to: String,
    pub promotion: Option<String>,
    pub eval_cp: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BotSearchProfile {
    pub limit_strength: bool,
    pub uci_elo: u32,
    pub skill_level: Option<u32>,
    pub multi_pv: u32,
    pub depth: Option<u32>,
    pub movetime_ms: u32,
    pub threads: u32,
}

pub fn compute_bot_search_profile(
    target_elo: u32,
    think_time_ms: Option<u32>,
    max_cores: u32,
) -> BotSearchProfile {
    if target_elo >= 3000 {
        return BotSearchProfile {
            limit_strength: false,
            uci_elo: target_elo,
            skill_level: None,
            multi_pv: 1,
            depth: None,
            movetime_ms: think_time_ms.unwrap_or(850).clamp(250, 3000),
            threads: (max_cores / 2).clamp(1, 4),
        };
    }

    if target_elo >= 1350 {
        let default_time = if target_elo >= 2400 {
            650
        } else if target_elo >= 1800 {
            480
        } else {
            350
        };
        return BotSearchProfile {
            limit_strength: true,
            uci_elo: target_elo.clamp(1320, 3190),
            skill_level: None,
            multi_pv: 1,
            depth: None,
            movetime_ms: think_time_ms.unwrap_or(default_time).clamp(150, 2500),
            threads: 1,
        };
    }

    // Beginner / Casual tiers below Stockfish's 1320 UCI_Elo floor:
    // Use Skill Level 0 + MultiPV 5 + shallow depth and weighted candidate selection.
    let depth = if target_elo <= 550 {
        4
    } else if target_elo <= 850 {
        5
    } else {
        6
    };

    BotSearchProfile {
        limit_strength: false,
        uci_elo: target_elo,
        skill_level: Some(0),
        multi_pv: 5,
        depth: Some(depth),
        movetime_ms: think_time_ms.unwrap_or(280).clamp(150, 1500),
        threads: 1,
    }
}

fn pick_calibrated_candidate<'a>(
    candidates: &'a [&PvLine],
    target_elo: u32,
    seed: u64,
) -> Option<&'a PvLine> {
    if candidates.is_empty() {
        return None;
    }
    if candidates.len() == 1 || target_elo >= 1350 {
        return Some(candidates[0]);
    }

    // Higher Elo within [400..1349] strongly favors top 1-2 lines;
    // lower Elo spreads weight across suboptimal candidate moves.
    let weights: [u64; 5] = if target_elo <= 550 {
        [24, 24, 22, 18, 12]
    } else if target_elo <= 850 {
        [38, 28, 18, 10, 6]
    } else if target_elo <= 1100 {
        [54, 26, 12, 5, 3]
    } else {
        [70, 20, 7, 2, 1]
    };

    let count = candidates.len().min(weights.len());
    let total_w: u64 = weights[..count].iter().sum();
    let mut roll = seed % total_w;
    for (i, &w) in weights[..count].iter().enumerate() {
        if roll < w {
            return Some(candidates[i]);
        }
        roll -= w;
    }
    Some(candidates[0])
}

fn parse_uci_parts(uci: &str) -> (String, String, Option<String>) {
    let from = uci.get(0..2).unwrap_or("").to_string();
    let to = uci.get(2..4).unwrap_or("").to_string();
    let promotion = if uci.len() >= 5 {
        Some(uci[4..5].to_string())
    } else {
        None
    };
    (from, to, promotion)
}

pub async fn compute_bot_move(
    config: EngineConfig,
    fen: String,
    target_elo: u32,
    think_time_ms: Option<u32>,
) -> Result<BotMoveResult, String> {
    let path = Path::new(&config.path);
    if !path.exists() {
        return Err(format!("Engine binary not found at {}", config.path));
    }

    let cores = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(4);
    let profile = compute_bot_search_profile(target_elo, think_time_ms, cores);

    let mut child = spawn_uci_command(path)
        .spawn()
        .map_err(|e| format!("Failed launching bot engine: {e}"))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Bot engine stdin unavailable".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Bot engine stdout unavailable".to_string())?;
    let mut reader = BufReader::new(stdout).lines();

    let mut cmds = format!(
        "uci\nsetoption name Threads value {}\nsetoption name Hash value 32\nsetoption name MultiPV value {}\n",
        profile.threads, profile.multi_pv
    );

    if profile.limit_strength {
        cmds.push_str(&format!(
            "setoption name UCI_LimitStrength value true\nsetoption name UCI_Elo value {}\n",
            profile.uci_elo
        ));
    } else {
        cmds.push_str("setoption name UCI_LimitStrength value false\n");
        if let Some(skill) = profile.skill_level {
            cmds.push_str(&format!("setoption name Skill Level value {skill}\n"));
        } else {
            cmds.push_str("setoption name Skill Level value 20\n");
        }
    }

    let go_cmd = match profile.depth {
        Some(d) => format!("go depth {d} movetime {}", profile.movetime_ms),
        None => format!("go movetime {}", profile.movetime_ms),
    };
    cmds.push_str(&format!("isready\nposition fen {fen}\n{go_cmd}\n"));

    stdin
        .write_all(cmds.as_bytes())
        .await
        .map_err(|e| format!("Failed writing bot UCI commands: {e}"))?;
    let _ = stdin.flush().await;

    let mut pv_map: BTreeMap<u32, PvLine> = BTreeMap::new();
    let mut best_uci: Option<String> = None;

    let _ = tokio::time::timeout(Duration::from_secs(6), async {
        while let Ok(Some(raw)) = reader.next_line().await {
            let trimmed = raw.trim();
            if let Some(bm) = parse_bestmove_line(trimmed) {
                best_uci = Some(bm);
                break;
            }
            if trimmed.starts_with("bestmove ") {
                break;
            }
            if let Some(pv) = parse_info_line(trimmed, &fen) {
                if pv.multipv <= profile.multi_pv {
                    pv_map.insert(pv.multipv, pv);
                }
            }
        }
    })
    .await;

    let _ = stdin.write_all(b"quit\n").await;
    let _ = stdin.flush().await;
    let _ = tokio::time::timeout(Duration::from_millis(250), child.wait()).await;
    let _ = child.kill().await;

    let candidates: Vec<&PvLine> = pv_map.values().collect();
    let seed = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.subsec_nanos() as u64 ^ d.as_secs())
        .unwrap_or(42);

    let chosen_pv = pick_calibrated_candidate(&candidates, target_elo, seed);
    let chosen_uci = chosen_pv
        .and_then(|pv| pv.pv_uci.first().cloned())
        .or(best_uci)
        .or_else(|| first_legal_uci(&fen))
        .ok_or_else(|| "No legal moves available for bot.".to_string())?;

    let san = uci_to_san(&fen, &chosen_uci).unwrap_or_else(|| chosen_uci.clone());
    let (from, to, promotion) = parse_uci_parts(&chosen_uci);
    let eval_cp = pv_map
        .get(&1)
        .and_then(|p| if p.score.kind == "cp" { Some(p.score.value) } else { None });

    Ok(BotMoveResult {
        uci: chosen_uci,
        san,
        from,
        to,
        promotion,
        eval_cp,
    })
}

pub async fn compute_hint_move(
    config: EngineConfig,
    fen: String,
) -> Result<BotMoveResult, String> {
    compute_bot_move(config, fen, 3200, Some(380)).await
}

fn first_legal_uci(fen_str: &str) -> Option<String> {
    let parsed: Fen = fen_str.parse().ok()?;
    let pos: Chess = parsed.into_position(CastlingMode::Standard).ok()?;
    let mv = pos.legal_moves().into_iter().next()?;
    Some(UciMove::from_standard(&mv).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bot_profiles_match_elo_tiers() {
        let low = compute_bot_search_profile(400, None, 8);
        assert!(!low.limit_strength);
        assert_eq!(low.skill_level, Some(0));
        assert_eq!(low.multi_pv, 5);
        assert_eq!(low.depth, Some(4));

        let mid = compute_bot_search_profile(1650, None, 8);
        assert!(mid.limit_strength);
        assert_eq!(mid.uci_elo, 1650);
        assert_eq!(mid.multi_pv, 1);

        let max = compute_bot_search_profile(3200, None, 8);
        assert!(!max.limit_strength);
        assert_eq!(max.skill_level, None);
        assert_eq!(max.threads, 4);
    }
}
