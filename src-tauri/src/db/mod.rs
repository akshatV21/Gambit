use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EngineRecord {
    pub id: String,
    pub name: String,
    pub path: String,
    pub version: String,
    pub is_default: bool,
    pub options_json: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AccountRecord {
    pub id: String,
    pub platform: String,
    pub username: String,
    pub avatar_url: Option<String>,
    pub ratings_json: String,
    pub last_synced: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncedGameRecord {
    pub id: String,
    pub account_id: String,
    pub platform: String,
    pub url: Option<String>,
    pub white: String,
    pub black: String,
    pub white_elo: Option<i32>,
    pub black_elo: Option<i32>,
    pub result: String,
    pub time_class: String,
    pub time_control: Option<String>,
    pub eco: Option<String>,
    pub opening_name: Option<String>,
    pub played_at: i64,
    pub pgn: String,
    pub review_json: Option<String>,
    pub white_accuracy: Option<f64>,
    pub black_accuracy: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncedGameSummary {
    pub id: String,
    pub account_id: String,
    pub platform: String,
    pub url: Option<String>,
    pub white: String,
    pub black: String,
    pub white_elo: Option<i32>,
    pub black_elo: Option<i32>,
    pub result: String,
    pub time_class: String,
    pub time_control: Option<String>,
    pub eco: Option<String>,
    pub opening_name: Option<String>,
    pub played_at: i64,
    pub has_review: bool,
    pub white_accuracy: Option<f64>,
    pub black_accuracy: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GameDatabaseRecord {
    pub id: String,
    pub name: String,
    pub path: String,
    pub game_count: i64,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepertoireRecord {
    pub id: String,
    pub name: String,
    pub color: String,
    pub description: String,
    pub pgn: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepertoireSummary {
    pub id: String,
    pub name: String,
    pub color: String,
    pub description: String,
    pub pgn: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub total_cards: i64,
    pub due_cards: i64,
    pub mastered_cards: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepertoireCardRecord {
    pub id: String,
    pub repertoire_id: String,
    pub fen: String,
    pub expected_uci: String,
    pub expected_san: String,
    pub stability: f64,
    pub difficulty: f64,
    pub reps: i64,
    pub lapses: i64,
    pub due_at: i64,
    pub last_reviewed: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PuzzleRecord {
    pub id: String,
    pub fen: String,
    pub moves: String,
    pub rating: i32,
    pub themes: String,
    pub solved_count: i64,
    pub failed_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountOpeningStat {
    pub eco: String,
    pub opening: String,
    pub games: usize,
    pub wins: usize,
    pub draws: usize,
    pub losses: usize,
    pub avg_accuracy: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeClassStat {
    pub time_class: String,
    pub games: usize,
    pub wins: usize,
    pub draws: usize,
    pub losses: usize,
    pub current_rating: Option<i32>,
    pub peak_rating: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RatingPoint {
    pub played_at: i64,
    pub rating: i32,
    pub time_class: String,
    pub result: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountDetailedStats {
    pub total_games: usize,
    pub wins: usize,
    pub draws: usize,
    pub losses: usize,
    pub white_wins: usize,
    pub white_draws: usize,
    pub white_losses: usize,
    pub black_wins: usize,
    pub black_draws: usize,
    pub black_losses: usize,
    pub reviewed_count: usize,
    pub avg_accuracy: Option<f64>,
    pub avg_accuracy_white: Option<f64>,
    pub avg_accuracy_black: Option<f64>,
    pub current_streak: i32,
    pub best_win_streak: usize,
    pub recent_form: Vec<String>,
    pub by_time_class: Vec<TimeClassStat>,
    pub rating_history: Vec<RatingPoint>,
    pub top_openings_white: Vec<AccountOpeningStat>,
    pub top_openings_black: Vec<AccountOpeningStat>,
}

/// Thread-safe SQLite database handle backing Gambit's local storage.
pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    /// Opens or creates the SQLite database at `path`, enables WAL mode,
    /// and ensures core schema tables and migrations exist.
    pub fn init(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create database directory: {e}"))?;
        }

        let conn = Connection::open(path)
            .map_err(|e| format!("Failed to open SQLite database: {e}"))?;

        Self::init_schema(&conn)?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    fn init_schema(conn: &Connection) -> Result<(), String> {
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS preferences (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS engines (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                path TEXT NOT NULL,
                version TEXT NOT NULL DEFAULT '',
                is_default INTEGER NOT NULL DEFAULT 0,
                options_json TEXT NOT NULL DEFAULT '{}',
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS accounts (
                id TEXT PRIMARY KEY,
                platform TEXT NOT NULL,
                username TEXT NOT NULL,
                avatar_url TEXT,
                ratings_json TEXT NOT NULL DEFAULT '{}',
                last_synced INTEGER
            );

            CREATE TABLE IF NOT EXISTS synced_games (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL,
                platform TEXT NOT NULL,
                url TEXT,
                white TEXT NOT NULL,
                black TEXT NOT NULL,
                white_elo INTEGER,
                black_elo INTEGER,
                result TEXT NOT NULL,
                time_class TEXT NOT NULL DEFAULT 'other',
                time_control TEXT,
                eco TEXT,
                opening_name TEXT,
                played_at INTEGER NOT NULL,
                pgn TEXT NOT NULL,
                review_json TEXT,
                white_accuracy REAL,
                black_accuracy REAL
            );

            CREATE INDEX IF NOT EXISTS idx_synced_games_account_played
                ON synced_games(account_id, played_at DESC);

            CREATE TABLE IF NOT EXISTS game_databases (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                path TEXT NOT NULL,
                game_count INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS repertoires (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                color TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                pgn TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS repertoire_cards (
                id TEXT PRIMARY KEY,
                repertoire_id TEXT NOT NULL,
                fen TEXT NOT NULL,
                expected_uci TEXT NOT NULL,
                expected_san TEXT NOT NULL,
                stability REAL NOT NULL DEFAULT 1.0,
                difficulty REAL NOT NULL DEFAULT 5.0,
                reps INTEGER NOT NULL DEFAULT 0,
                lapses INTEGER NOT NULL DEFAULT 0,
                due_at INTEGER NOT NULL,
                last_reviewed INTEGER
            );

            CREATE INDEX IF NOT EXISTS idx_repertoire_cards_rep_due
                ON repertoire_cards(repertoire_id, due_at);

            CREATE TABLE IF NOT EXISTS puzzles (
                id TEXT PRIMARY KEY,
                fen TEXT NOT NULL,
                moves TEXT NOT NULL,
                rating INTEGER NOT NULL,
                themes TEXT NOT NULL,
                solved_count INTEGER NOT NULL DEFAULT 0,
                failed_count INTEGER NOT NULL DEFAULT 0
            );

            CREATE INDEX IF NOT EXISTS idx_puzzles_rating ON puzzles(rating);
            ",
        )
        .map_err(|e| format!("Failed to initialize SQLite schema: {e}"))?;

        // Safe column migrations for existing databases
        let _ = conn.execute(
            "ALTER TABLE engines ADD COLUMN version TEXT NOT NULL DEFAULT ''",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE engines ADD COLUMN is_default INTEGER NOT NULL DEFAULT 0",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE accounts ADD COLUMN ratings_json TEXT NOT NULL DEFAULT '{}'",
            [],
        );

        Ok(())
    }

    /// Creates an in-memory database for unit tests.
    #[cfg(test)]
    pub fn in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory()
            .map_err(|e| format!("Failed to open in-memory SQLite database: {e}"))?;
        Self::init_schema(&conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn get_all_preferences(&self) -> Result<HashMap<String, String>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let mut stmt = conn
            .prepare("SELECT key, value FROM preferences")
            .map_err(|e| format!("Failed to prepare preferences query: {e}"))?;

        let rows = stmt
            .query_map([], |row| {
                let key: String = row.get(0)?;
                let value: String = row.get(1)?;
                Ok((key, value))
            })
            .map_err(|e| format!("Failed to query preferences: {e}"))?;

        let mut map = HashMap::new();
        for row in rows {
            let (k, v) = row.map_err(|e| format!("Failed to read preference row: {e}"))?;
            map.insert(k, v);
        }
        Ok(map)
    }

    pub fn set_preference(&self, key: &str, value: &str) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.execute(
            "INSERT INTO preferences (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )
        .map_err(|e| format!("Failed to save preference '{key}': {e}"))?;

        Ok(())
    }

    // ---------- Engine CRUD ----------

    pub fn list_engines(&self) -> Result<Vec<EngineRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let mut stmt = conn
            .prepare(
                "SELECT id, name, path, version, is_default, options_json, created_at
                 FROM engines
                 ORDER BY is_default DESC, created_at ASC",
            )
            .map_err(|e| format!("Failed to prepare list_engines query: {e}"))?;

        let rows = stmt
            .query_map([], |row| {
                Ok(EngineRecord {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    path: row.get(2)?,
                    version: row.get(3)?,
                    is_default: row.get::<_, i64>(4)? != 0,
                    options_json: row.get(5)?,
                    created_at: row.get(6)?,
                })
            })
            .map_err(|e| format!("Failed to query engines: {e}"))?;

        let mut list = Vec::new();
        for row in rows {
            list.push(row.map_err(|e| format!("Failed to read engine row: {e}"))?);
        }
        Ok(list)
    }

    pub fn get_engine(&self, id: &str) -> Result<Option<EngineRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.query_row(
            "SELECT id, name, path, version, is_default, options_json, created_at
             FROM engines WHERE id = ?1",
            params![id],
            |row| {
                Ok(EngineRecord {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    path: row.get(2)?,
                    version: row.get(3)?,
                    is_default: row.get::<_, i64>(4)? != 0,
                    options_json: row.get(5)?,
                    created_at: row.get(6)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed to get engine '{id}': {e}"))
    }

    pub fn get_default_engine(&self) -> Result<Option<EngineRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.query_row(
            "SELECT id, name, path, version, is_default, options_json, created_at
             FROM engines
             ORDER BY is_default DESC, created_at ASC
             LIMIT 1",
            [],
            |row| {
                Ok(EngineRecord {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    path: row.get(2)?,
                    version: row.get(3)?,
                    is_default: row.get::<_, i64>(4)? != 0,
                    options_json: row.get(5)?,
                    created_at: row.get(6)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed to query default engine: {e}"))
    }

    pub fn upsert_engine(&self, record: &EngineRecord) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        if record.is_default {
            conn.execute("UPDATE engines SET is_default = 0", [])
                .map_err(|e| format!("Failed to clear existing default engine: {e}"))?;
        }

        conn.execute(
            "INSERT INTO engines (id, name, path, version, is_default, options_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               path = excluded.path,
               version = excluded.version,
               is_default = excluded.is_default,
               options_json = excluded.options_json",
            params![
                record.id,
                record.name,
                record.path,
                record.version,
                if record.is_default { 1i64 } else { 0i64 },
                record.options_json,
                record.created_at,
            ],
        )
        .map_err(|e| format!("Failed to upsert engine '{}': {e}", record.id))?;

        Ok(())
    }

    pub fn set_default_engine(&self, id: &str) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.execute("UPDATE engines SET is_default = 0", [])
            .map_err(|e| format!("Failed to clear default flag: {e}"))?;

        let updated = conn
            .execute(
                "UPDATE engines SET is_default = 1 WHERE id = ?1",
                params![id],
            )
            .map_err(|e| format!("Failed to set default engine: {e}"))?;

        if updated == 0 {
            return Err(format!("Engine '{id}' not found"));
        }
        Ok(())
    }

    pub fn delete_engine(&self, id: &str) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let was_default: Option<i64> = conn
            .query_row(
                "SELECT is_default FROM engines WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed to inspect engine before delete: {e}"))?;

        conn.execute("DELETE FROM engines WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed to delete engine '{id}': {e}"))?;

        if was_default == Some(1) {
            let _ = conn.execute(
                "UPDATE engines SET is_default = 1
                 WHERE id = (SELECT id FROM engines ORDER BY created_at ASC LIMIT 1)",
                [],
            );
        }

        Ok(())
    }

    // ---------- Accounts & Synced Games CRUD (Phase 3) ----------

    pub fn list_accounts(&self) -> Result<Vec<(AccountRecord, i64)>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let mut stmt = conn
            .prepare(
                "SELECT a.id, a.platform, a.username, a.avatar_url, a.ratings_json, a.last_synced,
                        (SELECT COUNT(*) FROM synced_games g WHERE g.account_id = a.id) AS game_count
                 FROM accounts a
                 ORDER BY a.platform ASC, a.username ASC",
            )
            .map_err(|e| format!("Failed to prepare list_accounts: {e}"))?;

        let rows = stmt
            .query_map([], |row| {
                let rec = AccountRecord {
                    id: row.get(0)?,
                    platform: row.get(1)?,
                    username: row.get(2)?,
                    avatar_url: row.get(3)?,
                    ratings_json: row.get(4)?,
                    last_synced: row.get(5)?,
                };
                let count: i64 = row.get(6)?;
                Ok((rec, count))
            })
            .map_err(|e| format!("Failed to query accounts: {e}"))?;

        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| format!("Failed to read account row: {e}"))?);
        }
        Ok(out)
    }

    pub fn get_account(&self, id: &str) -> Result<Option<AccountRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.query_row(
            "SELECT id, platform, username, avatar_url, ratings_json, last_synced
             FROM accounts WHERE id = ?1",
            params![id],
            |row| {
                Ok(AccountRecord {
                    id: row.get(0)?,
                    platform: row.get(1)?,
                    username: row.get(2)?,
                    avatar_url: row.get(3)?,
                    ratings_json: row.get(4)?,
                    last_synced: row.get(5)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed to get account '{id}': {e}"))
    }

    pub fn get_account_game_count(&self, account_id: &str) -> Result<i64, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.query_row(
            "SELECT COUNT(*) FROM synced_games WHERE account_id = ?1",
            params![account_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed counting games: {e}"))
    }

    pub fn upsert_account(&self, rec: &AccountRecord) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.execute(
            "INSERT INTO accounts (id, platform, username, avatar_url, ratings_json, last_synced)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(id) DO UPDATE SET
               username = excluded.username,
               avatar_url = excluded.avatar_url,
               ratings_json = excluded.ratings_json,
               last_synced = COALESCE(excluded.last_synced, accounts.last_synced)",
            params![
                rec.id,
                rec.platform,
                rec.username,
                rec.avatar_url,
                rec.ratings_json,
                rec.last_synced,
            ],
        )
        .map_err(|e| format!("Failed to upsert account '{}': {e}", rec.id))?;

        Ok(())
    }

    pub fn delete_account(&self, id: &str) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.execute("DELETE FROM synced_games WHERE account_id = ?1", params![id])
            .map_err(|e| format!("Failed to delete account games: {e}"))?;
        conn.execute("DELETE FROM accounts WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed to delete account: {e}"))?;
        Ok(())
    }

    /// Inserts synced games in a single transaction using `ON CONFLICT(id) DO NOTHING`
    /// so cached reviews (`review_json`, `white_accuracy`, `black_accuracy`) are preserved.
    pub fn upsert_synced_games(&self, games: &[SyncedGameRecord]) -> Result<usize, String> {
        let mut conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed to begin transaction: {e}"))?;

        let mut newly_inserted = 0usize;
        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO synced_games (
                        id, account_id, platform, url, white, black, white_elo, black_elo,
                        result, time_class, time_control, eco, opening_name, played_at, pgn,
                        review_json, white_accuracy, black_accuracy
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)
                    ON CONFLICT(id) DO NOTHING",
                )
                .map_err(|e| format!("Failed to prepare synced_games insert: {e}"))?;

            for g in games {
                let rows = stmt
                    .execute(params![
                        g.id,
                        g.account_id,
                        g.platform,
                        g.url,
                        g.white,
                        g.black,
                        g.white_elo,
                        g.black_elo,
                        g.result,
                        g.time_class,
                        g.time_control,
                        g.eco,
                        g.opening_name,
                        g.played_at,
                        g.pgn,
                        g.review_json,
                        g.white_accuracy,
                        g.black_accuracy,
                    ])
                    .map_err(|e| format!("Failed inserting synced game '{}': {e}", g.id))?;
                newly_inserted += rows;
            }
        }

        tx.commit()
            .map_err(|e| format!("Failed committing synced_games transaction: {e}"))?;

        Ok(newly_inserted)
    }

    pub fn list_synced_games(
        &self,
        account_id: Option<&str>,
        time_class: Option<&str>,
        search: Option<&str>,
        from_ts: Option<i64>,
        to_ts: Option<i64>,
        limit: usize,
        offset: usize,
    ) -> Result<Vec<SyncedGameSummary>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let search_pat = search
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty())
            .map(|s| format!("%{s}%"));
        let tc_filter = time_class
            .map(str::trim)
            .filter(|s| !s.is_empty() && *s != "all");

        let mut stmt = conn
            .prepare(
                "SELECT id, account_id, platform, url, white, black, white_elo, black_elo,
                        result, time_class, time_control, eco, opening_name, played_at,
                        (review_json IS NOT NULL) AS has_review, white_accuracy, black_accuracy
                 FROM synced_games
                 WHERE (?1 IS NULL OR account_id = ?1)
                   AND (?2 IS NULL OR time_class = ?2)
                   AND (?3 IS NULL OR LOWER(white) LIKE ?3 OR LOWER(black) LIKE ?3 OR LOWER(COALESCE(opening_name, '')) LIKE ?3)
                   AND (?4 IS NULL OR played_at >= ?4)
                   AND (?5 IS NULL OR played_at <= ?5)
                 ORDER BY played_at DESC
                 LIMIT ?6 OFFSET ?7",
            )
            .map_err(|e| format!("Failed to prepare list_synced_games: {e}"))?;

        let rows = stmt
            .query_map(
                params![
                    account_id,
                    tc_filter,
                    search_pat,
                    from_ts,
                    to_ts,
                    limit as i64,
                    offset as i64,
                ],
                |row| {
                    Ok(SyncedGameSummary {
                        id: row.get(0)?,
                        account_id: row.get(1)?,
                        platform: row.get(2)?,
                        url: row.get(3)?,
                        white: row.get(4)?,
                        black: row.get(5)?,
                        white_elo: row.get(6)?,
                        black_elo: row.get(7)?,
                        result: row.get(8)?,
                        time_class: row.get(9)?,
                        time_control: row.get(10)?,
                        eco: row.get(11)?,
                        opening_name: row.get(12)?,
                        played_at: row.get(13)?,
                        has_review: row.get::<_, i64>(14)? != 0,
                        white_accuracy: row.get(15)?,
                        black_accuracy: row.get(16)?,
                    })
                },
            )
            .map_err(|e| format!("Failed querying synced_games: {e}"))?;

        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| format!("Failed reading synced game row: {e}"))?);
        }
        Ok(out)
    }

    pub fn get_synced_game(&self, id: &str) -> Result<Option<SyncedGameRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.query_row(
            "SELECT id, account_id, platform, url, white, black, white_elo, black_elo,
                    result, time_class, time_control, eco, opening_name, played_at, pgn,
                    review_json, white_accuracy, black_accuracy
             FROM synced_games WHERE id = ?1",
            params![id],
            |row| {
                Ok(SyncedGameRecord {
                    id: row.get(0)?,
                    account_id: row.get(1)?,
                    platform: row.get(2)?,
                    url: row.get(3)?,
                    white: row.get(4)?,
                    black: row.get(5)?,
                    white_elo: row.get(6)?,
                    black_elo: row.get(7)?,
                    result: row.get(8)?,
                    time_class: row.get(9)?,
                    time_control: row.get(10)?,
                    eco: row.get(11)?,
                    opening_name: row.get(12)?,
                    played_at: row.get(13)?,
                    pgn: row.get(14)?,
                    review_json: row.get(15)?,
                    white_accuracy: row.get(16)?,
                    black_accuracy: row.get(17)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed fetching synced game '{id}': {e}"))
    }

    pub fn save_game_review(
        &self,
        game_id: &str,
        review_json: &str,
        white_accuracy: f64,
        black_accuracy: f64,
    ) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.execute(
            "UPDATE synced_games
             SET review_json = ?2, white_accuracy = ?3, black_accuracy = ?4
             WHERE id = ?1",
            params![game_id, review_json, white_accuracy, black_accuracy],
        )
        .map_err(|e| format!("Failed caching review for game '{game_id}': {e}"))?;

        Ok(())
    }

    pub fn get_synced_pgns(&self, account_id: Option<&str>) -> Result<Vec<String>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let mut stmt = conn
            .prepare(
                "SELECT pgn FROM synced_games
                 WHERE (?1 IS NULL OR account_id = ?1)
                 ORDER BY played_at DESC",
            )
            .map_err(|e| format!("Failed preparing synced pgns query: {e}"))?;

        let rows = stmt
            .query_map(params![account_id], |row| row.get::<_, String>(0))
            .map_err(|e| format!("Failed querying synced pgns: {e}"))?;

        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| format!("Failed reading synced pgn row: {e}"))?);
        }
        Ok(out)
    }

    pub fn sample_synced_games_for_middlegame(
        &self,
        account_id: Option<&str>,
        eco: Option<&str>,
        limit: usize,
    ) -> Result<Vec<SyncedGameRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let eco_pat = eco
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| format!("%{s}%"));
        let lim = limit.clamp(1, 50) as i64;

        let mut stmt = conn
            .prepare(
                "SELECT id, account_id, platform, url, white, black, white_elo, black_elo,
                        result, time_class, time_control, eco, opening_name, played_at, pgn,
                        review_json, white_accuracy, black_accuracy
                 FROM synced_games
                 WHERE (?1 IS NULL OR account_id = ?1)
                   AND (?2 IS NULL OR COALESCE(eco, '') LIKE ?2 COLLATE NOCASE OR COALESCE(opening_name, '') LIKE ?2 COLLATE NOCASE)
                 ORDER BY RANDOM()
                 LIMIT ?3",
            )
            .map_err(|e| format!("Failed preparing sample_synced_games_for_middlegame: {e}"))?;

        let rows = stmt
            .query_map(params![account_id, eco_pat, lim], |row| {
                Ok(SyncedGameRecord {
                    id: row.get(0)?,
                    account_id: row.get(1)?,
                    platform: row.get(2)?,
                    url: row.get(3)?,
                    white: row.get(4)?,
                    black: row.get(5)?,
                    white_elo: row.get(6)?,
                    black_elo: row.get(7)?,
                    result: row.get(8)?,
                    time_class: row.get(9)?,
                    time_control: row.get(10)?,
                    eco: row.get(11)?,
                    opening_name: row.get(12)?,
                    played_at: row.get(13)?,
                    pgn: row.get(14)?,
                    review_json: row.get(15)?,
                    white_accuracy: row.get(16)?,
                    black_accuracy: row.get(17)?,
                })
            })
            .map_err(|e| format!("Failed querying sampled synced games: {e}"))?;

        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| format!("Failed reading sampled synced game: {e}"))?);
        }
        Ok(out)
    }

    fn downsample_rating_points(pts: Vec<RatingPoint>, max_points: usize) -> Vec<RatingPoint> {
        use std::collections::BTreeSet;

        if pts.len() <= max_points || max_points < 4 {
            return pts;
        }

        let len = pts.len();
        let mut indices = BTreeSet::new();
        indices.insert(0);
        indices.insert(len - 1);

        let mut peak_idx = 0usize;
        let mut trough_idx = 0usize;
        for (i, p) in pts.iter().enumerate() {
            if p.rating > pts[peak_idx].rating {
                peak_idx = i;
            }
            if p.rating < pts[trough_idx].rating {
                trough_idx = i;
            }
        }
        indices.insert(peak_idx);
        indices.insert(trough_idx);

        let step = (len - 1) as f64 / (max_points - 1) as f64;
        for k in 1..(max_points - 1) {
            let idx = ((k as f64) * step).round() as usize;
            if idx < len {
                indices.insert(idx);
            }
        }

        indices.into_iter().map(|i| pts[i].clone()).collect()
    }

    pub fn compute_account_stats(
        &self,
        account_id: Option<&str>,
        time_class: Option<&str>,
        from_ts: Option<i64>,
        to_ts: Option<i64>,
    ) -> Result<AccountDetailedStats, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let mut account_names: HashMap<String, String> = HashMap::new();
        {
            let mut acc_stmt = conn
                .prepare("SELECT id, username FROM accounts")
                .map_err(|e| format!("Failed preparing accounts lookup: {e}"))?;
            let acc_rows = acc_stmt
                .query_map([], |row| {
                    Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
                })
                .map_err(|e| format!("Failed querying accounts lookup: {e}"))?;
            for r in acc_rows {
                let (id, uname) = r.map_err(|e| format!("Account row error: {e}"))?;
                account_names.insert(id, uname.trim().to_ascii_lowercase());
            }
        }

        let tc_filter = time_class
            .map(str::trim)
            .filter(|s| !s.is_empty() && *s != "all");

        struct GameStatRow {
            account_id: String,
            white: String,
            black: String,
            white_elo: Option<i32>,
            black_elo: Option<i32>,
            result: String,
            time_class: String,
            eco: Option<String>,
            opening_name: Option<String>,
            played_at: i64,
            white_acc: Option<f64>,
            black_acc: Option<f64>,
        }

        let mut games = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT account_id, white, black, white_elo, black_elo, result,
                            time_class, eco, opening_name, played_at, white_accuracy, black_accuracy
                     FROM synced_games
                     WHERE (?1 IS NULL OR account_id = ?1)
                       AND (?2 IS NULL OR time_class = ?2)
                       AND (?3 IS NULL OR played_at >= ?3)
                       AND (?4 IS NULL OR played_at <= ?4)
                     ORDER BY played_at DESC",
                )
                .map_err(|e| format!("Failed preparing compute_account_stats: {e}"))?;

            let rows = stmt
                .query_map(params![account_id, tc_filter, from_ts, to_ts], |row| {
                    Ok(GameStatRow {
                        account_id: row.get(0)?,
                        white: row.get(1)?,
                        black: row.get(2)?,
                        white_elo: row.get(3)?,
                        black_elo: row.get(4)?,
                        result: row.get(5)?,
                        time_class: row.get(6)?,
                        eco: row.get(7)?,
                        opening_name: row.get(8)?,
                        played_at: row.get(9)?,
                        white_acc: row.get(10)?,
                        black_acc: row.get(11)?,
                    })
                })
                .map_err(|e| format!("Failed querying account stats games: {e}"))?;

            for r in rows {
                games.push(r.map_err(|e| format!("Game stat row error: {e}"))?);
            }
        }

        let mut white_wins = 0usize;
        let mut white_draws = 0usize;
        let mut white_losses = 0usize;
        let mut black_wins = 0usize;
        let mut black_draws = 0usize;
        let mut black_losses = 0usize;

        let mut acc_sum_all = 0.0f64;
        let mut acc_cnt_all = 0usize;
        let mut acc_sum_w = 0.0f64;
        let mut acc_cnt_w = 0usize;
        let mut acc_sum_b = 0.0f64;
        let mut acc_cnt_b = 0usize;

        let mut recent_form: Vec<String> = Vec::new();
        let mut current_streak: i32 = 0;
        let mut streak_locked = false;
        let mut best_win_streak = 0usize;
        let mut running_win_streak = 0usize;

        #[derive(Default)]
        struct TcAgg {
            games: usize,
            wins: usize,
            draws: usize,
            losses: usize,
            current_rating: Option<i32>,
            peak_rating: Option<i32>,
        }
        let mut tc_map: HashMap<String, TcAgg> = HashMap::new();

        #[derive(Default)]
        struct OpAgg {
            eco: String,
            opening: String,
            games: usize,
            wins: usize,
            draws: usize,
            losses: usize,
            acc_sum: f64,
            acc_cnt: usize,
        }
        let mut op_white: HashMap<(String, String), OpAgg> = HashMap::new();
        let mut op_black: HashMap<(String, String), OpAgg> = HashMap::new();
        let mut tc_history_desc: HashMap<String, Vec<RatingPoint>> = HashMap::new();

        for g in &games {
            let target_user = account_names.get(&g.account_id).map(String::as_str).unwrap_or("");
            let is_white = g.white.trim().to_ascii_lowercase() == target_user
                || g.black.trim().to_ascii_lowercase() != target_user;

            let outcome = if g.result == "1-0" {
                if is_white { 'W' } else { 'L' }
            } else if g.result == "0-1" {
                if is_white { 'L' } else { 'W' }
            } else {
                'D'
            };

            if recent_form.len() < 15 {
                recent_form.push(outcome.to_string());
            }

            if !streak_locked {
                match outcome {
                    'W' => {
                        if current_streak >= 0 {
                            current_streak += 1;
                        } else {
                            streak_locked = true;
                        }
                    }
                    'L' => {
                        if current_streak <= 0 {
                            current_streak -= 1;
                        } else {
                            streak_locked = true;
                        }
                    }
                    _ => {
                        streak_locked = true;
                    }
                }
            }

            if is_white {
                match outcome {
                    'W' => white_wins += 1,
                    'L' => white_losses += 1,
                    _ => white_draws += 1,
                }
                if let Some(acc) = g.white_acc {
                    acc_sum_all += acc;
                    acc_cnt_all += 1;
                    acc_sum_w += acc;
                    acc_cnt_w += 1;
                }
            } else {
                match outcome {
                    'W' => black_wins += 1,
                    'L' => black_losses += 1,
                    _ => black_draws += 1,
                }
                if let Some(acc) = g.black_acc {
                    acc_sum_all += acc;
                    acc_cnt_all += 1;
                    acc_sum_b += acc;
                    acc_cnt_b += 1;
                }
            }

            let user_elo = if is_white { g.white_elo } else { g.black_elo };
            let tc_key = g.time_class.to_ascii_lowercase();
            let tc_entry = tc_map.entry(tc_key.clone()).or_default();
            tc_entry.games += 1;
            match outcome {
                'W' => tc_entry.wins += 1,
                'L' => tc_entry.losses += 1,
                _ => tc_entry.draws += 1,
            }
            if let Some(elo) = user_elo {
                if tc_entry.current_rating.is_none() {
                    tc_entry.current_rating = Some(elo);
                }
                tc_entry.peak_rating = Some(tc_entry.peak_rating.map_or(elo, |p| p.max(elo)));
                tc_history_desc
                    .entry(tc_key.clone())
                    .or_default()
                    .push(RatingPoint {
                        played_at: g.played_at,
                        rating: elo,
                        time_class: tc_key.clone(),
                        result: outcome.to_string(),
                    });
            }

            let eco_str = g.eco.clone().unwrap_or_default();
            let op_name = g
                .opening_name
                .clone()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| "Unknown Opening".to_string());
            let op_map = if is_white { &mut op_white } else { &mut op_black };
            let op_entry = op_map
                .entry((eco_str.clone(), op_name.clone()))
                .or_insert_with(|| OpAgg {
                    eco: eco_str,
                    opening: op_name,
                    ..Default::default()
                });
            op_entry.games += 1;
            match outcome {
                'W' => op_entry.wins += 1,
                'L' => op_entry.losses += 1,
                _ => op_entry.draws += 1,
            }
            let user_acc = if is_white { g.white_acc } else { g.black_acc };
            if let Some(acc) = user_acc {
                op_entry.acc_sum += acc;
                op_entry.acc_cnt += 1;
            }
        }

        // Compute best win streak chronologically (oldest -> newest)
        for g in games.iter().rev() {
            let target_user = account_names.get(&g.account_id).map(String::as_str).unwrap_or("");
            let is_white = g.white.trim().to_ascii_lowercase() == target_user
                || g.black.trim().to_ascii_lowercase() != target_user;
            let won = (is_white && g.result == "1-0") || (!is_white && g.result == "0-1");
            if won {
                running_win_streak += 1;
                if running_win_streak > best_win_streak {
                    best_win_streak = running_win_streak;
                }
            } else {
                running_win_streak = 0;
            }
        }

        let mut rating_history: Vec<RatingPoint> = Vec::new();
        for (_tc, mut pts) in tc_history_desc {
            pts.reverse();
            rating_history.extend(Self::downsample_rating_points(pts, 300));
        }
        rating_history.sort_by_key(|p| p.played_at);

        let mut by_time_class: Vec<TimeClassStat> = tc_map
            .into_iter()
            .map(|(time_class, agg)| TimeClassStat {
                time_class,
                games: agg.games,
                wins: agg.wins,
                draws: agg.draws,
                losses: agg.losses,
                current_rating: agg.current_rating,
                peak_rating: agg.peak_rating,
            })
            .collect();
        by_time_class.sort_by(|a, b| b.games.cmp(&a.games));

        let finish_openings = |map: HashMap<(String, String), OpAgg>| -> Vec<AccountOpeningStat> {
            let mut list: Vec<AccountOpeningStat> = map
                .into_values()
                .map(|agg| AccountOpeningStat {
                    eco: agg.eco,
                    opening: agg.opening,
                    games: agg.games,
                    wins: agg.wins,
                    draws: agg.draws,
                    losses: agg.losses,
                    avg_accuracy: if agg.acc_cnt > 0 {
                        Some((agg.acc_sum / agg.acc_cnt as f64 * 10.0).round() / 10.0)
                    } else {
                        None
                    },
                })
                .collect();
            list.sort_by(|a, b| b.games.cmp(&a.games));
            list.truncate(6);
            list
        };

        let wins = white_wins + black_wins;
        let draws = white_draws + black_draws;
        let losses = white_losses + black_losses;

        Ok(AccountDetailedStats {
            total_games: games.len(),
            wins,
            draws,
            losses,
            white_wins,
            white_draws,
            white_losses,
            black_wins,
            black_draws,
            black_losses,
            reviewed_count: acc_cnt_all,
            avg_accuracy: if acc_cnt_all > 0 {
                Some((acc_sum_all / acc_cnt_all as f64 * 10.0).round() / 10.0)
            } else {
                None
            },
            avg_accuracy_white: if acc_cnt_w > 0 {
                Some((acc_sum_w / acc_cnt_w as f64 * 10.0).round() / 10.0)
            } else {
                None
            },
            avg_accuracy_black: if acc_cnt_b > 0 {
                Some((acc_sum_b / acc_cnt_b as f64 * 10.0).round() / 10.0)
            } else {
                None
            },
            current_streak,
            best_win_streak,
            recent_form,
            by_time_class,
            rating_history,
            top_openings_white: finish_openings(op_white),
            top_openings_black: finish_openings(op_black),
        })
    }

    // ---------- Local Game Database Registry (Phase 4) ----------

    pub fn list_game_databases(&self) -> Result<Vec<GameDatabaseRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let mut stmt = conn
            .prepare(
                "SELECT id, name, path, game_count, created_at
                 FROM game_databases
                 ORDER BY created_at ASC",
            )
            .map_err(|e| format!("Failed preparing list_game_databases: {e}"))?;

        let rows = stmt
            .query_map([], |row| {
                Ok(GameDatabaseRecord {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    path: row.get(2)?,
                    game_count: row.get(3)?,
                    created_at: row.get(4)?,
                })
            })
            .map_err(|e| format!("Failed querying game_databases: {e}"))?;

        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| format!("Failed reading game_databases row: {e}"))?);
        }
        Ok(out)
    }

    pub fn get_game_database(&self, id: &str) -> Result<Option<GameDatabaseRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.query_row(
            "SELECT id, name, path, game_count, created_at
             FROM game_databases WHERE id = ?1",
            params![id],
            |row| {
                Ok(GameDatabaseRecord {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    path: row.get(2)?,
                    game_count: row.get(3)?,
                    created_at: row.get(4)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed fetching game database '{id}': {e}"))
    }

    pub fn upsert_game_database(&self, rec: &GameDatabaseRecord) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.execute(
            "INSERT INTO game_databases (id, name, path, game_count, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               path = excluded.path,
               game_count = excluded.game_count",
            params![rec.id, rec.name, rec.path, rec.game_count, rec.created_at],
        )
        .map_err(|e| format!("Failed upserting game database '{}': {e}", rec.id))?;
        Ok(())
    }

    pub fn update_game_database_count(&self, id: &str, game_count: i64) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.execute(
            "UPDATE game_databases SET game_count = ?2 WHERE id = ?1",
            params![id, game_count],
        )
        .map_err(|e| format!("Failed updating game database count: {e}"))?;
        Ok(())
    }

    pub fn delete_game_database(&self, id: &str) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.execute("DELETE FROM game_databases WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed deleting game database '{id}': {e}"))?;
        Ok(())
    }

    // ---------- Repertoires & FSRS Cards (Phase 6) ----------

    pub fn list_repertoires(&self, now_sec: i64) -> Result<Vec<RepertoireSummary>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let mut stmt = conn
            .prepare(
                "SELECT r.id, r.name, r.color, r.description, r.pgn, r.created_at, r.updated_at,
                        (SELECT COUNT(*) FROM repertoire_cards c WHERE c.repertoire_id = r.id) AS total_cards,
                        (SELECT COUNT(*) FROM repertoire_cards c WHERE c.repertoire_id = r.id AND c.due_at <= ?1) AS due_cards,
                        (SELECT COUNT(*) FROM repertoire_cards c WHERE c.repertoire_id = r.id AND c.stability >= 7.0 AND c.reps >= 2) AS mastered_cards
                 FROM repertoires r
                 ORDER BY r.updated_at DESC",
            )
            .map_err(|e| format!("Failed preparing list_repertoires: {e}"))?;

        let rows = stmt
            .query_map(params![now_sec], |row| {
                Ok(RepertoireSummary {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    color: row.get(2)?,
                    description: row.get(3)?,
                    pgn: row.get(4)?,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                    total_cards: row.get(7)?,
                    due_cards: row.get(8)?,
                    mastered_cards: row.get(9)?,
                })
            })
            .map_err(|e| format!("Failed querying repertoires: {e}"))?;

        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| format!("Failed reading repertoire row: {e}"))?);
        }
        Ok(out)
    }

    pub fn get_repertoire(&self, id: &str) -> Result<Option<RepertoireRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.query_row(
            "SELECT id, name, color, description, pgn, created_at, updated_at
             FROM repertoires WHERE id = ?1",
            params![id],
            |row| {
                Ok(RepertoireRecord {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    color: row.get(2)?,
                    description: row.get(3)?,
                    pgn: row.get(4)?,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed reading repertoire '{id}': {e}"))
    }

    pub fn upsert_repertoire(&self, rec: &RepertoireRecord) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.execute(
            "INSERT INTO repertoires (id, name, color, description, pgn, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               color = excluded.color,
               description = excluded.description,
               pgn = excluded.pgn,
               updated_at = excluded.updated_at",
            params![
                rec.id,
                rec.name,
                rec.color,
                rec.description,
                rec.pgn,
                rec.created_at,
                rec.updated_at,
            ],
        )
        .map_err(|e| format!("Failed saving repertoire '{}': {e}", rec.id))?;
        Ok(())
    }

    pub fn delete_repertoire(&self, id: &str) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.execute(
            "DELETE FROM repertoire_cards WHERE repertoire_id = ?1",
            params![id],
        )
        .map_err(|e| format!("Failed deleting repertoire cards: {e}"))?;
        conn.execute("DELETE FROM repertoires WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed deleting repertoire: {e}"))?;
        Ok(())
    }

    /// Syncs extracted `(fen, expected_uci, expected_san)` cards for a repertoire,
    /// preserving FSRS memory state on matching cards while removing stale ones.
    pub fn sync_repertoire_cards(
        &self,
        repertoire_id: &str,
        cards: &[(String, String, String)],
        now_sec: i64,
    ) -> Result<usize, String> {
        let mut conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed beginning card sync tx: {e}"))?;

        let mut existing: HashMap<(String, String), String> = HashMap::new();
        {
            let mut stmt = tx
                .prepare("SELECT id, fen, expected_uci FROM repertoire_cards WHERE repertoire_id = ?1")
                .map_err(|e| format!("Failed reading existing cards: {e}"))?;
            let rows = stmt
                .query_map(params![repertoire_id], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                    ))
                })
                .map_err(|e| format!("Failed querying existing cards: {e}"))?;
            for r in rows {
                let (id, fen, uci) = r.map_err(|e| format!("Card row error: {e}"))?;
                existing.insert((fen, uci), id);
            }
        }

        let mut keep_ids = std::collections::HashSet::new();
        for (fen, uci, san) in cards {
            let key = (fen.clone(), uci.clone());
            if let Some(existing_id) = existing.get(&key) {
                keep_ids.insert(existing_id.clone());
            } else {
                let new_id = uuid::Uuid::new_v4().to_string();
                tx.execute(
                    "INSERT INTO repertoire_cards (id, repertoire_id, fen, expected_uci, expected_san, stability, difficulty, reps, lapses, due_at, last_reviewed)
                     VALUES (?1, ?2, ?3, ?4, ?5, 1.0, 5.0, 0, 0, ?6, NULL)",
                    params![new_id, repertoire_id, fen, uci, san, now_sec],
                )
                .map_err(|e| format!("Failed inserting repertoire card: {e}"))?;
                keep_ids.insert(new_id);
            }
        }

        for (_, old_id) in existing {
            if !keep_ids.contains(&old_id) {
                tx.execute("DELETE FROM repertoire_cards WHERE id = ?1", params![old_id])
                    .map_err(|e| format!("Failed pruning stale card: {e}"))?;
            }
        }

        tx.commit()
            .map_err(|e| format!("Failed committing card sync: {e}"))?;
        Ok(keep_ids.len())
    }

    pub fn list_repertoire_cards(
        &self,
        repertoire_id: &str,
        due_before: Option<i64>,
    ) -> Result<Vec<RepertoireCardRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let mut stmt = conn
            .prepare(
                "SELECT id, repertoire_id, fen, expected_uci, expected_san,
                        stability, difficulty, reps, lapses, due_at, last_reviewed
                 FROM repertoire_cards
                 WHERE repertoire_id = ?1 AND (?2 IS NULL OR due_at <= ?2)
                 ORDER BY due_at ASC",
            )
            .map_err(|e| format!("Failed preparing list_repertoire_cards: {e}"))?;

        let rows = stmt
            .query_map(params![repertoire_id, due_before], |row| {
                Ok(RepertoireCardRecord {
                    id: row.get(0)?,
                    repertoire_id: row.get(1)?,
                    fen: row.get(2)?,
                    expected_uci: row.get(3)?,
                    expected_san: row.get(4)?,
                    stability: row.get(5)?,
                    difficulty: row.get(6)?,
                    reps: row.get(7)?,
                    lapses: row.get(8)?,
                    due_at: row.get(9)?,
                    last_reviewed: row.get(10)?,
                })
            })
            .map_err(|e| format!("Failed querying repertoire cards: {e}"))?;

        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| format!("Failed reading repertoire card: {e}"))?);
        }
        Ok(out)
    }

    pub fn get_repertoire_card(&self, card_id: &str) -> Result<Option<RepertoireCardRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.query_row(
            "SELECT id, repertoire_id, fen, expected_uci, expected_san,
                    stability, difficulty, reps, lapses, due_at, last_reviewed
             FROM repertoire_cards WHERE id = ?1",
            params![card_id],
            |row| {
                Ok(RepertoireCardRecord {
                    id: row.get(0)?,
                    repertoire_id: row.get(1)?,
                    fen: row.get(2)?,
                    expected_uci: row.get(3)?,
                    expected_san: row.get(4)?,
                    stability: row.get(5)?,
                    difficulty: row.get(6)?,
                    reps: row.get(7)?,
                    lapses: row.get(8)?,
                    due_at: row.get(9)?,
                    last_reviewed: row.get(10)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed reading card '{card_id}': {e}"))
    }

    #[allow(clippy::too_many_arguments)]
    pub fn update_repertoire_card_fsrs(
        &self,
        card_id: &str,
        stability: f64,
        difficulty: f64,
        reps: i64,
        lapses: i64,
        due_at: i64,
        last_reviewed: i64,
    ) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        conn.execute(
            "UPDATE repertoire_cards
             SET stability = ?2, difficulty = ?3, reps = ?4, lapses = ?5, due_at = ?6, last_reviewed = ?7
             WHERE id = ?1",
            params![card_id, stability, difficulty, reps, lapses, due_at, last_reviewed],
        )
        .map_err(|e| format!("Failed updating FSRS card '{card_id}': {e}"))?;
        Ok(())
    }

    // ---------- Tactical Puzzles (Phase 6) ----------

    pub fn count_puzzles(&self) -> Result<i64, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;
        conn.query_row("SELECT COUNT(*) FROM puzzles", [], |row| row.get(0))
            .map_err(|e| format!("Failed counting puzzles: {e}"))
    }

    pub fn insert_puzzles_batch(&self, puzzles: &[PuzzleRecord]) -> Result<usize, String> {
        let mut conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed starting puzzle batch tx: {e}"))?;

        let mut inserted = 0usize;
        {
            let mut stmt = tx
                .prepare_cached(
                    "INSERT INTO puzzles (id, fen, moves, rating, themes, solved_count, failed_count)
                     VALUES (?1, ?2, ?3, ?4, ?5, 0, 0)
                     ON CONFLICT(id) DO NOTHING",
                )
                .map_err(|e| format!("Failed preparing puzzle insert: {e}"))?;

            for p in puzzles {
                inserted += stmt
                    .execute(params![p.id, p.fen, p.moves, p.rating, p.themes])
                    .map_err(|e| format!("Failed inserting puzzle '{}': {e}", p.id))?;
            }
        }
        tx.commit()
            .map_err(|e| format!("Failed committing puzzle batch: {e}"))?;
        Ok(inserted)
    }

    pub fn query_next_puzzle(
        &self,
        min_rating: i32,
        max_rating: i32,
        theme: Option<&str>,
        exclude_ids: &[String],
    ) -> Result<Option<PuzzleRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let theme_pat = theme
            .map(str::trim)
            .filter(|t| !t.is_empty() && *t != "all")
            .map(|t| format!("%{t}%"));

        let mut stmt = conn
            .prepare(
                "SELECT id, fen, moves, rating, themes, solved_count, failed_count
                 FROM puzzles
                 WHERE rating BETWEEN ?1 AND ?2
                   AND (?3 IS NULL OR themes LIKE ?3 COLLATE NOCASE)
                 ORDER BY (solved_count + failed_count) ASC, RANDOM()
                 LIMIT 40",
            )
            .map_err(|e| format!("Failed preparing puzzle query: {e}"))?;

        let rows = stmt
            .query_map(params![min_rating, max_rating, theme_pat], |row| {
                Ok(PuzzleRecord {
                    id: row.get(0)?,
                    fen: row.get(1)?,
                    moves: row.get(2)?,
                    rating: row.get(3)?,
                    themes: row.get(4)?,
                    solved_count: row.get(5)?,
                    failed_count: row.get(6)?,
                })
            })
            .map_err(|e| format!("Failed querying puzzles: {e}"))?;

        let mut fallback: Option<PuzzleRecord> = None;
        for r in rows {
            let p = r.map_err(|e| format!("Failed reading puzzle row: {e}"))?;
            if fallback.is_none() {
                fallback = Some(p.clone());
            }
            if !exclude_ids.contains(&p.id) {
                return Ok(Some(p));
            }
        }

        if fallback.is_some() {
            return Ok(fallback);
        }

        // Broaden rating search if tight range had zero hits
        conn.query_row(
            "SELECT id, fen, moves, rating, themes, solved_count, failed_count
             FROM puzzles
             WHERE (?1 IS NULL OR themes LIKE ?1 COLLATE NOCASE)
             ORDER BY RANDOM()
             LIMIT 1",
            params![theme_pat],
            |row| {
                Ok(PuzzleRecord {
                    id: row.get(0)?,
                    fen: row.get(1)?,
                    moves: row.get(2)?,
                    rating: row.get(3)?,
                    themes: row.get(4)?,
                    solved_count: row.get(5)?,
                    failed_count: row.get(6)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed fallback puzzle query: {e}"))
    }

    pub fn query_puzzle_rush_batch(&self, count: usize) -> Result<Vec<PuzzleRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;

        let mut stmt = conn
            .prepare(
                "SELECT id, fen, moves, rating, themes, solved_count, failed_count
                 FROM puzzles
                 ORDER BY rating ASC, RANDOM()
                 LIMIT ?1",
            )
            .map_err(|e| format!("Failed preparing rush query: {e}"))?;

        let rows = stmt
            .query_map(params![count as i64], |row| {
                Ok(PuzzleRecord {
                    id: row.get(0)?,
                    fen: row.get(1)?,
                    moves: row.get(2)?,
                    rating: row.get(3)?,
                    themes: row.get(4)?,
                    solved_count: row.get(5)?,
                    failed_count: row.get(6)?,
                })
            })
            .map_err(|e| format!("Failed querying rush puzzles: {e}"))?;

        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| format!("Failed reading rush puzzle: {e}"))?);
        }
        Ok(out)
    }

    pub fn record_puzzle_attempt(&self, puzzle_id: &str, solved: bool) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;
        let sql = if solved {
            "UPDATE puzzles SET solved_count = solved_count + 1 WHERE id = ?1"
        } else {
            "UPDATE puzzles SET failed_count = failed_count + 1 WHERE id = ?1"
        };
        conn.execute(sql, params![puzzle_id])
            .map_err(|e| format!("Failed recording puzzle attempt: {e}"))?;
        Ok(())
    }

    pub fn get_puzzle_rating(&self, puzzle_id: &str) -> Result<Option<i32>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| format!("Database lock poisoned: {e}"))?;
        conn.query_row(
            "SELECT rating FROM puzzles WHERE id = ?1",
            params![puzzle_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("Failed reading puzzle rating: {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preferences_round_trip() {
        let db = Database::in_memory().expect("in-memory db");
        db.set_preference("boardTheme", "\"green\"").unwrap();
        db.set_preference("boardTheme", "\"walnut\"").unwrap();
        db.set_preference("soundEnabled", "true").unwrap();

        let prefs = db.get_all_preferences().unwrap();
        assert_eq!(prefs.get("boardTheme").map(String::as_str), Some("\"walnut\""));
        assert_eq!(prefs.get("soundEnabled").map(String::as_str), Some("true"));
    }

    #[test]
    fn engine_crud_and_default_promotion() {
        let db = Database::in_memory().expect("in-memory db");
        let e1 = EngineRecord {
            id: "eng-1".into(),
            name: "Stockfish 17".into(),
            path: "C:\\sf.exe".into(),
            version: "17".into(),
            is_default: true,
            options_json: "{}".into(),
            created_at: 100,
        };
        let e2 = EngineRecord {
            id: "eng-2".into(),
            name: "Berserk".into(),
            path: "C:\\berserk.exe".into(),
            version: "13".into(),
            is_default: false,
            options_json: "{}".into(),
            created_at: 200,
        };

        db.upsert_engine(&e1).unwrap();
        db.upsert_engine(&e2).unwrap();

        assert_eq!(db.list_engines().unwrap().len(), 2);
        assert_eq!(db.get_default_engine().unwrap().unwrap().id, "eng-1");

        db.set_default_engine("eng-2").unwrap();
        assert_eq!(db.get_default_engine().unwrap().unwrap().id, "eng-2");

        db.delete_engine("eng-2").unwrap();
        let remaining = db.list_engines().unwrap();
        assert_eq!(remaining.len(), 1);
        assert!(remaining[0].is_default);
        assert_eq!(remaining[0].id, "eng-1");
    }

    #[test]
    fn accounts_and_synced_games_crud() {
        let db = Database::in_memory().expect("in-memory db");
        let acc = AccountRecord {
            id: "chesscom:hikaru".into(),
            platform: "chesscom".into(),
            username: "Hikaru".into(),
            avatar_url: None,
            ratings_json: "{\"blitz\":3200}".into(),
            last_synced: Some(1700000000),
        };
        db.upsert_account(&acc).unwrap();

        let g1 = SyncedGameRecord {
            id: "chesscom:g1".into(),
            account_id: acc.id.clone(),
            platform: "chesscom".into(),
            url: Some("https://chess.com/game/1".into()),
            white: "Hikaru".into(),
            black: "MagnusCarlsen".into(),
            white_elo: Some(3200),
            black_elo: Some(3210),
            result: "1-0".into(),
            time_class: "blitz".into(),
            time_control: Some("180".into()),
            eco: Some("C50".into()),
            opening_name: Some("Italian Game".into()),
            played_at: 1700000100,
            pgn: "1. e4 e5 1-0".into(),
            review_json: None,
            white_accuracy: None,
            black_accuracy: None,
        };
        let g2 = SyncedGameRecord {
            id: "chesscom:g2".into(),
            time_class: "rapid".into(),
            opening_name: Some("Sicilian Defense".into()),
            played_at: 1700000200,
            ..g1.clone()
        };

        assert_eq!(db.upsert_synced_games(&[g1.clone(), g2]).unwrap(), 2);
        db.save_game_review("chesscom:g1", "{\"cached\":true}", 94.2, 89.5)
            .unwrap();

        // Re-inserting g1 should ignore conflict and preserve cached review_json
        assert_eq!(db.upsert_synced_games(&[g1]).unwrap(), 0);
        let fetched = db.get_synced_game("chesscom:g1").unwrap().unwrap();
        assert_eq!(fetched.review_json.as_deref(), Some("{\"cached\":true}"));
        assert_eq!(fetched.white_accuracy, Some(94.2));

        // Filter by time_class and search
        let blitz = db
            .list_synced_games(Some("chesscom:hikaru"), Some("blitz"), None, None, None, 50, 0)
            .unwrap();
        assert_eq!(blitz.len(), 1);
        assert!(blitz[0].has_review);

        let sicilian = db
            .list_synced_games(None, None, Some("sicilian"), None, None, 50, 0)
            .unwrap();
        assert_eq!(sicilian.len(), 1);
        assert_eq!(sicilian[0].id, "chesscom:g2");

        // Cascade delete
        db.delete_account("chesscom:hikaru").unwrap();
        assert!(db.list_accounts().unwrap().is_empty());
        assert!(db
            .list_synced_games(None, None, None, None, None, 50, 0)
            .unwrap()
            .is_empty());
    }

    #[test]
    fn training_tables_crud() {
        let db = Database::in_memory().expect("in-memory db");
        let rep = RepertoireRecord {
            id: "rep-1".into(),
            name: "Italian".into(),
            color: "w".into(),
            description: "Mainlines".into(),
            pgn: "1. e4 e5 2. Nf3 Nc6 3. Bc4".into(),
            created_at: 100,
            updated_at: 100,
        };
        db.upsert_repertoire(&rep).unwrap();
        let synced = db
            .sync_repertoire_cards(
                "rep-1",
                &[
                    ("fen1".into(), "e2e4".into(), "e4".into()),
                    ("fen2".into(), "g1f3".into(), "Nf3".into()),
                ],
                1000,
            )
            .unwrap();
        assert_eq!(synced, 2);
        let summaries = db.list_repertoires(1000).unwrap();
        assert_eq!(summaries[0].total_cards, 2);
        assert_eq!(summaries[0].due_cards, 2);

        let pz = PuzzleRecord {
            id: "p1".into(),
            fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1".into(),
            moves: "e2e4 e7e5".into(),
            rating: 1200,
            themes: "fork".into(),
            solved_count: 0,
            failed_count: 0,
        };
        assert_eq!(db.insert_puzzles_batch(&[pz]).unwrap(), 1);
        assert_eq!(db.count_puzzles().unwrap(), 1);
        assert!(db.query_next_puzzle(1000, 1400, Some("fork"), &[]).unwrap().is_some());
    }

    #[test]
    fn account_stats_aggregates_color_openings_and_streaks() {
        let db = Database::in_memory().expect("in-memory db");
        let acc = AccountRecord {
            id: "chesscom:alice".into(),
            platform: "chesscom".into(),
            username: "Alice".into(),
            avatar_url: None,
            ratings_json: "{\"rapid\":1500}".into(),
            last_synced: Some(1700000000),
        };
        db.upsert_account(&acc).unwrap();

        let mk = |id: &str, w: &str, b: &str, we: i32, be: i32, res: &str, tc: &str, eco: &str, op: &str, t: i64| {
            SyncedGameRecord {
                id: id.into(),
                account_id: acc.id.clone(),
                platform: "chesscom".into(),
                url: None,
                white: w.into(),
                black: b.into(),
                white_elo: Some(we),
                black_elo: Some(be),
                result: res.into(),
                time_class: tc.into(),
                time_control: None,
                eco: Some(eco.into()),
                opening_name: Some(op.into()),
                played_at: t,
                pgn: "1. e4 e5 *".into(),
                review_json: None,
                white_accuracy: None,
                black_accuracy: None,
            }
        };

        let games = vec![
            mk("g1", "Alice", "Opp1", 1480, 1470, "1-0", "rapid", "C50", "Italian Game", 100),
            mk("g2", "Opp2", "Alice", 1490, 1495, "0-1", "rapid", "B20", "Sicilian Defense", 200),
            mk("g3", "Alice", "Opp3", 1510, 1500, "1-0", "blitz", "C50", "Italian Game", 300),
        ];
        db.upsert_synced_games(&games).unwrap();
        db.save_game_review("g1", "{}", 91.0, 80.0).unwrap();
        db.save_game_review("g2", "{}", 75.0, 88.0).unwrap();

        let stats = db
            .compute_account_stats(Some("chesscom:alice"), None, None, None)
            .unwrap();
        assert_eq!(stats.total_games, 3);
        assert_eq!(stats.wins, 3);
        assert_eq!(stats.white_wins, 2);
        assert_eq!(stats.black_wins, 1);
        assert_eq!(stats.current_streak, 3);
        assert_eq!(stats.best_win_streak, 3);
        assert_eq!(stats.reviewed_count, 2);
        assert_eq!(stats.avg_accuracy, Some(89.5));
        assert_eq!(stats.rating_history.len(), 3);
        assert_eq!(stats.top_openings_white[0].opening, "Italian Game");
        assert_eq!(stats.top_openings_black[0].opening, "Sicilian Defense");

        let ranged = db
            .compute_account_stats(Some("chesscom:alice"), None, Some(150), Some(250))
            .unwrap();
        assert_eq!(ranged.total_games, 1);
        assert_eq!(ranged.black_wins, 1);
        assert_eq!(ranged.rating_history.len(), 1);
    }

    #[test]
    fn downsample_rating_points_preserves_endpoints_and_extrema() {
        let mut pts: Vec<RatingPoint> = (0..1000)
            .map(|i| RatingPoint {
                played_at: i as i64 * 100,
                rating: 1000 + (i % 50),
                time_class: "rapid".to_string(),
                result: "W".to_string(),
            })
            .collect();
        pts[0].rating = 600;
        pts[333].rating = 1850;
        pts[777].rating = 450;
        pts[999].rating = 1420;

        let sampled = Database::downsample_rating_points(pts, 300);
        assert!(sampled.len() <= 302);
        assert!(sampled.len() >= 300);
        assert_eq!(sampled.first().unwrap().rating, 600);
        assert_eq!(sampled.last().unwrap().rating, 1420);
        assert!(sampled.iter().any(|p| p.rating == 1850));
        assert!(sampled.iter().any(|p| p.rating == 450));
        for w in sampled.windows(2) {
            assert!(w[0].played_at <= w[1].played_at);
        }
    }
}
