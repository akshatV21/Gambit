use super::types::{
    DatabaseGameRow, GameQueryFilter, GameQueryResult, OpeningStatRow, PlayerStatsResult,
};
use crate::chess::eco::lookup_opening;
use crate::explorer::types::{ExplorerMove, ExplorerResult, ExplorerTopGame};
use crate::sync::extract_pgn_header;
use rusqlite::{params, types::Value as SqlValue, Connection, OptionalExtension};
use shakmaty::{
    fen::Fen,
    san::SanPlus,
    uci::UciMove,
    zobrist::{Zobrist64, ZobristHash},
    CastlingMode, Chess, EnPassantMode, Position,
};
use std::path::Path;

pub fn fen_to_zobrist_i64(fen_str: &str) -> Result<i64, String> {
    let parsed: Fen = fen_str
        .parse()
        .map_err(|e| format!("Invalid FEN string: {e}"))?;
    let pos: Chess = parsed
        .into_position(CastlingMode::Standard)
        .map_err(|e| format!("Illegal position: {e}"))?;
    let hash: Zobrist64 = pos.zobrist_hash(EnPassantMode::Legal);
    Ok(hash.0 as i64)
}

pub fn init_database_file(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed creating database folder: {e}"))?;
    }

    let mut conn =
        Connection::open(path).map_err(|e| format!("Failed opening database file: {e}"))?;

    init_connection_schema(&mut conn)?;
    Ok(conn)
}

pub fn init_connection_schema(conn: &mut Connection) -> Result<(), String> {
    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;

        CREATE TABLE IF NOT EXISTS games (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event TEXT NOT NULL DEFAULT '',
            site TEXT NOT NULL DEFAULT '',
            date TEXT NOT NULL DEFAULT '',
            white TEXT NOT NULL DEFAULT 'White',
            black TEXT NOT NULL DEFAULT 'Black',
            white_elo INTEGER,
            black_elo INTEGER,
            result TEXT NOT NULL DEFAULT '*',
            eco TEXT,
            opening TEXT,
            ply_count INTEGER NOT NULL DEFAULT 0,
            pgn TEXT NOT NULL,
            game_hash TEXT
        );

        CREATE TABLE IF NOT EXISTS positions (
            zobrist INTEGER NOT NULL,
            game_id INTEGER NOT NULL,
            ply INTEGER NOT NULL,
            next_uci TEXT NOT NULL,
            next_san TEXT NOT NULL,
            result_code INTEGER NOT NULL,
            avg_elo INTEGER
        );

        CREATE INDEX IF NOT EXISTS idx_positions_zobrist ON positions(zobrist);
        CREATE INDEX IF NOT EXISTS idx_positions_game_id ON positions(game_id);
        CREATE INDEX IF NOT EXISTS idx_games_white ON games(white COLLATE NOCASE);
        CREATE INDEX IF NOT EXISTS idx_games_black ON games(black COLLATE NOCASE);
        CREATE INDEX IF NOT EXISTS idx_games_eco ON games(eco);
        ",
    )
    .map_err(|e| format!("Failed initializing database schema: {e}"))?;

    let _ = conn.execute("ALTER TABLE games ADD COLUMN game_hash TEXT", []);
    backfill_and_deduplicate_games(conn)?;
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_games_hash ON games(game_hash)",
        [],
    )
    .map_err(|e| format!("Failed creating unique game hash index: {e}"))?;

    Ok(())
}

fn fnv1a_update(hash: &mut u64, bytes: &[u8]) {
    for &b in bytes {
        *hash ^= b as u64;
        *hash = hash.wrapping_mul(0x100000001b3);
    }
    *hash ^= 0xff;
    *hash = hash.wrapping_mul(0x100000001b3);
}

fn compute_game_hash(
    date: &str,
    white: &str,
    black: &str,
    result: &str,
    ply_count: i32,
    indexed: &[IndexedPosition],
) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    fnv1a_update(&mut h, date.trim().to_ascii_lowercase().as_bytes());
    fnv1a_update(&mut h, white.trim().to_ascii_lowercase().as_bytes());
    fnv1a_update(&mut h, black.trim().to_ascii_lowercase().as_bytes());
    fnv1a_update(&mut h, result.trim().as_bytes());
    fnv1a_update(&mut h, &ply_count.to_le_bytes());
    for pos in indexed {
        fnv1a_update(&mut h, pos.next_uci.as_bytes());
    }
    format!("{h:016x}")
}

fn compute_hash_from_stored_pgn(
    date: &str,
    white: &str,
    black: &str,
    result: &str,
    ply_count: i32,
    pgn: &str,
) -> String {
    if let Some((extracted_plies, _, _, indexed)) = extract_positions_and_eco(pgn) {
        compute_game_hash(date, white, black, result, extracted_plies, &indexed)
    } else {
        let mut h: u64 = 0xcbf29ce484222325;
        fnv1a_update(&mut h, date.trim().to_ascii_lowercase().as_bytes());
        fnv1a_update(&mut h, white.trim().to_ascii_lowercase().as_bytes());
        fnv1a_update(&mut h, black.trim().to_ascii_lowercase().as_bytes());
        fnv1a_update(&mut h, result.trim().as_bytes());
        fnv1a_update(&mut h, &ply_count.to_le_bytes());
        fnv1a_update(&mut h, pgn.trim().as_bytes());
        format!("{h:016x}")
    }
}

fn backfill_and_deduplicate_games(conn: &mut Connection) -> Result<(), String> {
    let missing_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM games WHERE game_hash IS NULL",
            [],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed checking game_hash backfill: {e}"))?;

    if missing_count == 0 {
        return Ok(());
    }

    let mut seen = std::collections::HashSet::<String>::new();
    {
        let mut existing_stmt = conn
            .prepare("SELECT game_hash FROM games WHERE game_hash IS NOT NULL")
            .map_err(|e| format!("Failed querying existing hashes: {e}"))?;
        let existing_rows = existing_stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| format!("Failed reading existing hashes: {e}"))?;
        for r in existing_rows {
            seen.insert(r.map_err(|e| format!("Hash row error: {e}"))?);
        }
    }

    let mut to_inspect: Vec<(i64, String, String, String, String, i32, String)> = Vec::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT id, date, white, black, result, ply_count, pgn
                 FROM games WHERE game_hash IS NULL ORDER BY id ASC",
            )
            .map_err(|e| format!("Failed querying games to backfill: {e}"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, i32>(5)?,
                    row.get::<_, String>(6)?,
                ))
            })
            .map_err(|e| format!("Failed mapping games for backfill: {e}"))?;
        for r in rows {
            to_inspect.push(r.map_err(|e| format!("Game row read error: {e}"))?);
        }
    }

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed starting deduplication transaction: {e}"))?;
    {
        let mut upd_stmt = tx
            .prepare_cached("UPDATE games SET game_hash = ?2 WHERE id = ?1")
            .map_err(|e| format!("Failed preparing hash update: {e}"))?;
        let mut del_pos_stmt = tx
            .prepare_cached("DELETE FROM positions WHERE game_id = ?1")
            .map_err(|e| format!("Failed preparing dup position delete: {e}"))?;
        let mut del_game_stmt = tx
            .prepare_cached("DELETE FROM games WHERE id = ?1")
            .map_err(|e| format!("Failed preparing dup game delete: {e}"))?;

        for (id, date, white, black, result, ply_count, pgn) in to_inspect {
            let hash = compute_hash_from_stored_pgn(&date, &white, &black, &result, ply_count, &pgn);
            if seen.insert(hash.clone()) {
                upd_stmt
                    .execute(params![id, hash])
                    .map_err(|e| format!("Failed updating game_hash: {e}"))?;
            } else {
                del_pos_stmt
                    .execute(params![id])
                    .map_err(|e| format!("Failed removing duplicate positions: {e}"))?;
                del_game_stmt
                    .execute(params![id])
                    .map_err(|e| format!("Failed removing duplicate game: {e}"))?;
            }
        }
    }
    tx.commit()
        .map_err(|e| format!("Failed committing deduplication: {e}"))
}

fn tokenize_mainline(movetext: &str) -> Vec<String> {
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
        if word.starts_with('$') || matches!(word, "1-0" | "0-1" | "1/2-1/2" | "*") {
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

struct IndexedPosition {
    zobrist: i64,
    ply: i32,
    next_uci: String,
    next_san: String,
}

fn extract_positions_and_eco(
    pgn: &str,
) -> Option<(i32, Option<String>, Option<String>, Vec<IndexedPosition>)> {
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

    let mut pos: Chess = match start_fen {
        Some(ref f) => {
            let parsed: Fen = f.parse().ok()?;
            parsed.into_position(CastlingMode::Standard).ok()?
        }
        None => Chess::default(),
    };

    let tokens = tokenize_mainline(&body_lines.join("\n"));
    if tokens.is_empty() {
        return None;
    }

    let mut indexed = Vec::with_capacity(tokens.len().min(40));
    let mut ply_count = 0i32;
    let mut resolved_eco: Option<String> = None;
    let mut resolved_opening: Option<String> = None;

    for tok in tokens {
        let Ok(san_plus) = tok.parse::<SanPlus>() else {
            break;
        };
        let Ok(legal) = san_plus.san.to_move(&pos) else {
            break;
        };

        if ply_count < 40 {
            let hash: Zobrist64 = pos.zobrist_hash(EnPassantMode::Legal);
            let uci = UciMove::from_standard(&legal).to_string();
            indexed.push(IndexedPosition {
                zobrist: hash.0 as i64,
                ply: ply_count,
                next_uci: uci,
                next_san: san_plus.to_string(),
            });
        }

        pos.play_unchecked(&legal);
        ply_count += 1;

        if ply_count <= 16 {
            let fen_now = Fen::from_position(pos.clone(), EnPassantMode::Legal).to_string();
            let mut parts = fen_now.split_whitespace();
            if let (Some(p), Some(t), Some(c)) = (parts.next(), parts.next(), parts.next()) {
                if let Some(op) = lookup_opening(&format!("{p} {t} {c}")) {
                    resolved_eco = Some(op.eco);
                    resolved_opening = Some(op.name);
                }
            }
        }
    }

    if ply_count == 0 {
        return None;
    }

    Some((ply_count, resolved_eco, resolved_opening, indexed))
}

/// Inserts a batch of raw PGN strings inside one SQLite transaction.
/// Returns `(imported_count, skipped_count)`.
pub fn insert_pgn_games_batch(
    conn: &mut Connection,
    pgns: &[String],
) -> Result<(usize, usize), String> {
    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed starting DB import transaction: {e}"))?;

    let mut imported = 0usize;
    let mut skipped = 0usize;

    {
        let mut game_stmt = tx
            .prepare_cached(
                "INSERT OR IGNORE INTO games (event, site, date, white, black, white_elo, black_elo, result, eco, opening, ply_count, pgn, game_hash)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            )
            .map_err(|e| format!("Failed preparing game insert: {e}"))?;

        let mut pos_stmt = tx
            .prepare_cached(
                "INSERT INTO positions (zobrist, game_id, ply, next_uci, next_san, result_code, avg_elo)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            )
            .map_err(|e| format!("Failed preparing position insert: {e}"))?;

        for pgn in pgns {
            let Some((ply_count, auto_eco, auto_opening, indexed)) =
                extract_positions_and_eco(pgn)
            else {
                skipped += 1;
                continue;
            };

            let event = extract_pgn_header(pgn, "Event").unwrap_or_default();
            let site = extract_pgn_header(pgn, "Site").unwrap_or_default();
            let date = extract_pgn_header(pgn, "Date").unwrap_or_default();
            let white = extract_pgn_header(pgn, "White").unwrap_or_else(|| "White".into());
            let black = extract_pgn_header(pgn, "Black").unwrap_or_else(|| "Black".into());
            let white_elo = extract_pgn_header(pgn, "WhiteElo").and_then(|s| s.parse::<i32>().ok());
            let black_elo = extract_pgn_header(pgn, "BlackElo").and_then(|s| s.parse::<i32>().ok());
            let result = extract_pgn_header(pgn, "Result").unwrap_or_else(|| "*".into());
            let eco = extract_pgn_header(pgn, "ECO").or(auto_eco);
            let opening = extract_pgn_header(pgn, "Opening").or(auto_opening);
            let game_hash = compute_game_hash(&date, &white, &black, &result, ply_count, &indexed);

            let result_code: i32 = match result.as_str() {
                "1-0" => 1,
                "0-1" => 2,
                _ => 0,
            };
            let avg_elo = match (white_elo, black_elo) {
                (Some(w), Some(b)) => Some((w + b) / 2),
                (Some(w), None) => Some(w),
                (None, Some(b)) => Some(b),
                (None, None) => None,
            };

            let inserted_rows = game_stmt
                .execute(params![
                    event,
                    site,
                    date,
                    white,
                    black,
                    white_elo,
                    black_elo,
                    result,
                    eco,
                    opening,
                    ply_count,
                    pgn,
                    game_hash,
                ])
                .map_err(|e| format!("Failed inserting game: {e}"))?;

            if inserted_rows == 0 {
                skipped += 1;
                continue;
            }

            let game_id = tx.last_insert_rowid();
            for p in indexed {
                pos_stmt
                    .execute(params![
                        p.zobrist,
                        game_id,
                        p.ply,
                        p.next_uci,
                        p.next_san,
                        result_code,
                        avg_elo,
                    ])
                    .map_err(|e| format!("Failed inserting position index: {e}"))?;
            }
            imported += 1;
        }
    }

    tx.commit()
        .map_err(|e| format!("Failed committing DB import transaction: {e}"))?;

    Ok((imported, skipped))
}

pub fn count_games(conn: &Connection) -> Result<i64, String> {
    conn.query_row("SELECT COUNT(*) FROM games", [], |row| row.get(0))
        .map_err(|e| format!("Failed counting games: {e}"))
}

pub fn query_games(path: &Path, filter: &GameQueryFilter) -> Result<GameQueryResult, String> {
    let conn = init_database_file(path)?;
    query_games_conn(&conn, filter)
}

pub fn query_games_conn(
    conn: &Connection,
    filter: &GameQueryFilter,
) -> Result<GameQueryResult, String> {
    let mut clauses: Vec<String> = Vec::new();
    let mut bind_vals: Vec<SqlValue> = Vec::new();

    if let Some(ref player) = filter.player {
        let p = player.trim();
        if !p.is_empty() {
            let pat = format!("%{p}%");
            match filter.color.as_deref() {
                Some("white") => {
                    bind_vals.push(SqlValue::Text(pat));
                    clauses.push(format!("g.white LIKE ?{} COLLATE NOCASE", bind_vals.len()));
                }
                Some("black") => {
                    bind_vals.push(SqlValue::Text(pat));
                    clauses.push(format!("g.black LIKE ?{} COLLATE NOCASE", bind_vals.len()));
                }
                _ => {
                    bind_vals.push(SqlValue::Text(pat.clone()));
                    let idx1 = bind_vals.len();
                    bind_vals.push(SqlValue::Text(pat));
                    let idx2 = bind_vals.len();
                    clauses.push(format!(
                        "(g.white LIKE ?{idx1} COLLATE NOCASE OR g.black LIKE ?{idx2} COLLATE NOCASE)"
                    ));
                }
            }
        }
    }

    if let Some(min_e) = filter.min_elo {
        bind_vals.push(SqlValue::Integer(min_e as i64));
        let idx = bind_vals.len();
        clauses.push(format!(
            "(COALESCE(g.white_elo, 0) >= ?{idx} OR COALESCE(g.black_elo, 0) >= ?{idx})"
        ));
    }

    if let Some(max_e) = filter.max_elo {
        bind_vals.push(SqlValue::Integer(max_e as i64));
        let idx = bind_vals.len();
        clauses.push(format!(
            "(COALESCE(g.white_elo, 9999) <= ?{idx} AND COALESCE(g.black_elo, 9999) <= ?{idx})"
        ));
    }

    if let Some(ref res) = filter.result {
        let r = res.trim();
        if !r.is_empty() && r != "all" {
            bind_vals.push(SqlValue::Text(r.to_string()));
            clauses.push(format!("g.result = ?{}", bind_vals.len()));
        }
    }

    if let Some(ref eco) = filter.eco {
        let e = eco.trim();
        if !e.is_empty() {
            let pat = format!("%{e}%");
            bind_vals.push(SqlValue::Text(pat.clone()));
            let idx1 = bind_vals.len();
            bind_vals.push(SqlValue::Text(pat));
            let idx2 = bind_vals.len();
            clauses.push(format!(
                "(COALESCE(g.eco, '') LIKE ?{idx1} COLLATE NOCASE OR COALESCE(g.opening, '') LIKE ?{idx2} COLLATE NOCASE)"
            ));
        }
    }

    if let Some(ref fen) = filter.position_fen {
        if !fen.trim().is_empty() {
            let z = fen_to_zobrist_i64(fen)?;
            bind_vals.push(SqlValue::Integer(z));
            clauses.push(format!(
                "EXISTS (SELECT 1 FROM positions p WHERE p.game_id = g.id AND p.zobrist = ?{})",
                bind_vals.len()
            ));
        }
    }

    let where_sql = if clauses.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", clauses.join(" AND "))
    };

    let count_sql = format!("SELECT COUNT(*) FROM games g {where_sql}");
    let total_matching: i64 = conn
        .query_row(
            &count_sql,
            rusqlite::params_from_iter(bind_vals.iter()),
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed counting filtered games: {e}"))?;

    let limit = filter.limit.unwrap_or(50).clamp(1, 200) as i64;
    let offset = filter.offset.unwrap_or(0) as i64;
    let mut query_vals = bind_vals;
    query_vals.push(SqlValue::Integer(limit));
    let lim_idx = query_vals.len();
    query_vals.push(SqlValue::Integer(offset));
    let off_idx = query_vals.len();

    let select_sql = format!(
        "SELECT g.id, g.event, g.site, g.date, g.white, g.black, g.white_elo, g.black_elo,
                g.result, g.eco, g.opening, g.ply_count
         FROM games g
         {where_sql}
         ORDER BY (COALESCE(g.white_elo, 0) + COALESCE(g.black_elo, 0)) DESC, g.id DESC
         LIMIT ?{lim_idx} OFFSET ?{off_idx}"
    );

    let mut stmt = conn
        .prepare(&select_sql)
        .map_err(|e| format!("Failed preparing games query: {e}"))?;

    let rows = stmt
        .query_map(rusqlite::params_from_iter(query_vals.iter()), |row| {
            Ok(DatabaseGameRow {
                id: row.get(0)?,
                event: row.get(1)?,
                site: row.get(2)?,
                date: row.get(3)?,
                white: row.get(4)?,
                black: row.get(5)?,
                white_elo: row.get(6)?,
                black_elo: row.get(7)?,
                result: row.get(8)?,
                eco: row.get(9)?,
                opening: row.get(10)?,
                ply_count: row.get(11)?,
            })
        })
        .map_err(|e| format!("Failed executing games query: {e}"))?;

    let mut games = Vec::new();
    for r in rows {
        games.push(r.map_err(|e| format!("Failed reading game row: {e}"))?);
    }

    Ok(GameQueryResult {
        games,
        total_matching,
    })
}

pub fn get_game_pgn(path: &Path, game_id: i64) -> Result<Option<String>, String> {
    let conn = init_database_file(path)?;
    conn.query_row(
        "SELECT pgn FROM games WHERE id = ?1",
        params![game_id],
        |row| row.get(0),
    )
    .optional()
    .map_err(|e| format!("Failed reading game PGN: {e}"))
}

#[allow(clippy::type_complexity)]
pub fn sample_candidate_games(
    path: &Path,
    min_ply: i32,
    eco: Option<&str>,
    min_elo: Option<i32>,
    limit: usize,
) -> Result<
    Vec<(
        String,
        String,
        String,
        Option<i32>,
        Option<i32>,
        Option<String>,
        Option<String>,
        String,
    )>,
    String,
> {
    let conn = init_database_file(path)?;
    let eco_pat = eco
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| format!("%{s}%"));
    let lim = limit.clamp(1, 50) as i64;

    let mut stmt = conn
        .prepare(
            "SELECT pgn, white, black, white_elo, black_elo, eco, opening, result
             FROM games
             WHERE ply_count >= ?1
               AND (?2 IS NULL OR COALESCE(eco, '') LIKE ?2 COLLATE NOCASE OR COALESCE(opening, '') LIKE ?2 COLLATE NOCASE)
               AND (?3 IS NULL OR COALESCE(white_elo, 0) >= ?3 OR COALESCE(black_elo, 0) >= ?3)
             ORDER BY RANDOM()
             LIMIT ?4",
        )
        .map_err(|e| format!("Failed preparing sample_candidate_games: {e}"))?;

    let rows = stmt
        .query_map(params![min_ply, eco_pat, min_elo, lim], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
                row.get(6)?,
                row.get(7)?,
            ))
        })
        .map_err(|e| format!("Failed querying candidate games: {e}"))?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| format!("Failed reading candidate game row: {e}"))?);
    }
    Ok(out)
}

pub fn query_local_opening_explorer(
    path: &Path,
    fen: &str,
) -> Result<ExplorerResult, String> {
    let conn = init_database_file(path)?;
    query_local_opening_explorer_conn(&conn, fen)
}

pub fn query_local_opening_explorer_conn(
    conn: &Connection,
    fen: &str,
) -> Result<ExplorerResult, String> {
    let zobrist = fen_to_zobrist_i64(fen)?;

    let mut stmt = conn
        .prepare(
            "SELECT next_uci, next_san,
                    SUM(CASE WHEN result_code = 1 THEN 1 ELSE 0 END) AS w_cnt,
                    SUM(CASE WHEN result_code = 0 THEN 1 ELSE 0 END) AS d_cnt,
                    SUM(CASE WHEN result_code = 2 THEN 1 ELSE 0 END) AS b_cnt,
                    COUNT(*) AS tot,
                    AVG(avg_elo) AS avg_r
             FROM positions
             WHERE zobrist = ?1
             GROUP BY next_uci, next_san
             ORDER BY tot DESC
             LIMIT 20",
        )
        .map_err(|e| format!("Failed preparing explorer query: {e}"))?;

    let rows = stmt
        .query_map(params![zobrist], |row| {
            let avg_f: Option<f64> = row.get(6)?;
            Ok(ExplorerMove {
                uci: row.get(0)?,
                san: row.get(1)?,
                white: row.get(2)?,
                draws: row.get(3)?,
                black: row.get(4)?,
                total: row.get(5)?,
                average_rating: avg_f.map(|v| v.round() as i32),
            })
        })
        .map_err(|e| format!("Failed querying local explorer moves: {e}"))?;

    let mut moves = Vec::new();
    let mut total_w = 0i64;
    let mut total_d = 0i64;
    let mut total_b = 0i64;

    for r in rows {
        let m = r.map_err(|e| format!("Failed reading explorer move row: {e}"))?;
        total_w += m.white;
        total_d += m.draws;
        total_b += m.black;
        moves.push(m);
    }

    let mut top_stmt = conn
        .prepare(
            "SELECT DISTINCT g.id, g.white, g.black, g.white_elo, g.black_elo, g.result, g.date, g.pgn
             FROM positions p
             JOIN games g ON g.id = p.game_id
             WHERE p.zobrist = ?1
             ORDER BY (COALESCE(g.white_elo, 0) + COALESCE(g.black_elo, 0)) DESC
             LIMIT 8",
        )
        .map_err(|e| format!("Failed preparing explorer top games: {e}"))?;

    let top_rows = top_stmt
        .query_map(params![zobrist], |row| {
            let id_num: i64 = row.get(0)?;
            let date_str: String = row.get(6)?;
            let year = date_str
                .split('.')
                .next()
                .and_then(|y| y.parse::<i32>().ok());
            Ok(ExplorerTopGame {
                id: id_num.to_string(),
                white: row.get(1)?,
                black: row.get(2)?,
                white_elo: row.get(3)?,
                black_elo: row.get(4)?,
                result: row.get(5)?,
                year,
                pgn: row.get(7)?,
            })
        })
        .map_err(|e| format!("Failed querying explorer top games: {e}"))?;

    let mut top_games = Vec::new();
    for r in top_rows {
        top_games.push(r.map_err(|e| format!("Failed reading top game row: {e}"))?);
    }

    let mut parts = fen.split_whitespace();
    let opening = match (parts.next(), parts.next(), parts.next()) {
        (Some(p), Some(t), Some(c)) => lookup_opening(&format!("{p} {t} {c}")),
        _ => None,
    };

    Ok(ExplorerResult {
        source: "local".to_string(),
        opening_eco: opening.as_ref().map(|o| o.eco.clone()),
        opening_name: opening.map(|o| o.name),
        total_games: total_w + total_d + total_b,
        white: total_w,
        draws: total_d,
        black: total_b,
        moves,
        top_games,
    })
}

pub fn query_player_stats(path: &Path, player_name: &str) -> Result<PlayerStatsResult, String> {
    let conn = init_database_file(path)?;
    query_player_stats_conn(&conn, player_name)
}

pub fn query_player_stats_conn(
    conn: &Connection,
    player_name: &str,
) -> Result<PlayerStatsResult, String> {
    let trimmed = player_name.trim();
    if trimmed.is_empty() {
        return Err("Player name cannot be empty".to_string());
    }
    let pat = format!("%{trimmed}%");

    let (w_wins, w_draws, w_losses): (i64, i64, i64) = conn
        .query_row(
            "SELECT COALESCE(SUM(CASE WHEN result = '1-0' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN result = '1/2-1/2' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN result = '0-1' THEN 1 ELSE 0 END), 0)
             FROM games WHERE white LIKE ?1 COLLATE NOCASE",
            params![pat],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .map_err(|e| format!("Failed computing white stats: {e}"))?;

    let (b_wins, b_draws, b_losses): (i64, i64, i64) = conn
        .query_row(
            "SELECT COALESCE(SUM(CASE WHEN result = '0-1' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN result = '1/2-1/2' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN result = '1-0' THEN 1 ELSE 0 END), 0)
             FROM games WHERE black LIKE ?1 COLLATE NOCASE",
            params![pat],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .map_err(|e| format!("Failed computing black stats: {e}"))?;

    let query_openings = |is_white: bool| -> Result<Vec<OpeningStatRow>, String> {
        let col = if is_white { "white" } else { "black" };
        let win_res = if is_white { "1-0" } else { "0-1" };
        let loss_res = if is_white { "0-1" } else { "1-0" };
        let sql = format!(
            "SELECT COALESCE(eco, '?'), COALESCE(opening, 'Unknown Opening'),
                    COUNT(*) AS cnt,
                    SUM(CASE WHEN result = '{win_res}' THEN 1 ELSE 0 END),
                    SUM(CASE WHEN result = '1/2-1/2' THEN 1 ELSE 0 END),
                    SUM(CASE WHEN result = '{loss_res}' THEN 1 ELSE 0 END)
             FROM games
             WHERE {col} LIKE ?1 COLLATE NOCASE
             GROUP BY COALESCE(eco, '?'), COALESCE(opening, 'Unknown Opening')
             ORDER BY cnt DESC
             LIMIT 10"
        );
        let mut stmt = conn
            .prepare(&sql)
            .map_err(|e| format!("Failed preparing player openings query: {e}"))?;
        let rows = stmt
            .query_map(params![pat], |row| {
                Ok(OpeningStatRow {
                    eco: row.get(0)?,
                    opening: row.get(1)?,
                    games: row.get(2)?,
                    wins: row.get(3)?,
                    draws: row.get(4)?,
                    losses: row.get(5)?,
                })
            })
            .map_err(|e| format!("Failed querying player openings: {e}"))?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| format!("Failed reading opening stat row: {e}"))?);
        }
        Ok(out)
    };

    let top_openings_white = query_openings(true)?;
    let top_openings_black = query_openings(false)?;

    Ok(PlayerStatsResult {
        player_name: trimmed.to_string(),
        total_games: w_wins + w_draws + w_losses + b_wins + b_draws + b_losses,
        white_wins: w_wins,
        white_draws: w_draws,
        white_losses: w_losses,
        black_wins: b_wins,
        black_draws: b_draws,
        black_losses: b_losses,
        top_openings_white,
        top_openings_black,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn indexes_positions_and_queries_explorer_and_stats() {
        let mut conn = Connection::open_in_memory().unwrap();
        init_connection_schema(&mut conn).unwrap();

        let pgn1 = r#"[Event "Test 1"]
[White "Kasparov"]
[Black "Topalov"]
[WhiteElo "2812"]
[BlackElo "2700"]
[Result "1-0"]

1. e4 d6 2. d4 Nf6 1-0"#;

        let pgn2 = r#"[Event "Test 2"]
[White "Kasparov"]
[Black "Karpov"]
[WhiteElo "2800"]
[BlackElo "2780"]
[Result "1/2-1/2"]

1. e4 c5 2. Nf3 d6 1/2-1/2"#;

        let (imp, skip) =
            insert_pgn_games_batch(&mut conn, &[pgn1.into(), pgn2.into()]).unwrap();
        assert_eq!(imp, 2);
        assert_eq!(skip, 0);

        // Explorer at startpos should show 1. e4 with 2 games (1W, 1D, 0B)
        let exp_start = query_local_opening_explorer_conn(
            &conn,
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        )
        .unwrap();
        assert_eq!(exp_start.total_games, 2);
        assert_eq!(exp_start.moves[0].san, "e4");
        assert_eq!(exp_start.moves[0].white, 1);
        assert_eq!(exp_start.moves[0].draws, 1);

        // Position filter after 1. e4 c5 should match only Test 2
        let sicilian_filter = GameQueryFilter {
            position_fen: Some(
                "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2".into(),
            ),
            ..Default::default()
        };
        let q = query_games_conn(&conn, &sicilian_filter).unwrap();
        assert_eq!(q.total_matching, 1);
        assert_eq!(q.games[0].black, "Karpov");

        // Player stats for Kasparov
        let stats = query_player_stats_conn(&conn, "Kasparov").unwrap();
        assert_eq!(stats.total_games, 2);
        assert_eq!(stats.white_wins, 1);
        assert_eq!(stats.white_draws, 1);
    }

    #[test]
    fn insert_pgn_games_batch_skips_duplicate_games() {
        let mut conn = Connection::open_in_memory().unwrap();
        init_connection_schema(&mut conn).unwrap();

        let pgn1 = r#"[Event "Rated"]
[Date "2026.12.01"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0"#;

        let pgn2 = r#"[Event "Rated"]
[Date "2026.12.02"]
[White "Bob"]
[Black "Alice"]
[Result "0-1"]

1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 0-1"#;

        let batch = vec![pgn1.to_string(), pgn2.to_string()];
        let (imp1, skip1) = insert_pgn_games_batch(&mut conn, &batch).unwrap();
        assert_eq!((imp1, skip1), (2, 0));
        assert_eq!(count_games(&conn).unwrap(), 2);

        // Re-importing the exact same games should skip every duplicate cleanly
        let (imp2, skip2) = insert_pgn_games_batch(&mut conn, &batch).unwrap();
        assert_eq!((imp2, skip2), (0, 2));
        assert_eq!(count_games(&conn).unwrap(), 2);
    }
}
