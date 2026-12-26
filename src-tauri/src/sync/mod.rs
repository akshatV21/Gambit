pub mod chesscom;
pub mod lichess;
pub mod types;

pub fn extract_pgn_header(pgn: &str, key: &str) -> Option<String> {
    let prefix = format!("[{key} \"");
    for line in pgn.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix(&prefix) {
            if let Some(end) = rest.rfind("\"]") {
                return Some(rest[..end].to_string());
            }
        }
        if !trimmed.is_empty() && !trimmed.starts_with('[') {
            break;
        }
    }
    None
}
