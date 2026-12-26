use super::types::{AnalysisUpdateEvent, EngineConfig, PvLine, ThreatResult};
use super::uci_parser::{
    flip_fen_turn, is_bestmove_line, parse_bestmove_line, parse_info_line_with_pos, uci_to_san,
};
use shakmaty::{fen::Fen, CastlingMode, Chess, Position};
use std::collections::BTreeMap;
use std::path::Path;
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};
use tokio::sync::mpsc;

pub fn spawn_uci_command(path: &Path) -> Command {
    let mut cmd = Command::new(path);
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd
}

/// Spawns a UCI binary briefly, verifies `uciok`, and extracts its `id name` and `id author`.
pub async fn probe_engine(path: &Path) -> Result<(String, String), String> {
    if !path.exists() {
        return Err(format!("Engine binary not found at {}", path.display()));
    }

    let mut child = spawn_uci_command(path)
        .spawn()
        .map_err(|e| format!("Failed to launch engine binary: {e}"))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Failed to open engine stdin".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to open engine stdout".to_string())?;

    stdin
        .write_all(b"uci\n")
        .await
        .map_err(|e| format!("Failed to send uci command: {e}"))?;
    let _ = stdin.flush().await;

    let mut reader = BufReader::new(stdout).lines();
    let mut name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("UCI Engine")
        .to_string();
    let mut author = String::new();

    let probe_res = tokio::time::timeout(Duration::from_secs(5), async {
        while let Ok(Some(line)) = reader.next_line().await {
            let trimmed = line.trim();
            if let Some(rest) = trimmed.strip_prefix("id name ") {
                name = rest.trim().to_string();
            } else if let Some(rest) = trimmed.strip_prefix("id author ") {
                author = rest.trim().to_string();
            } else if trimmed == "uciok" {
                return Ok(());
            }
        }
        Err("Engine exited before responding with uciok".to_string())
    })
    .await;

    let _ = stdin.write_all(b"quit\n").await;
    let _ = stdin.flush().await;
    let _ = tokio::time::timeout(Duration::from_millis(400), child.wait()).await;
    let _ = child.kill().await;

    match probe_res {
        Ok(Ok(())) => Ok((name, author)),
        Ok(Err(e)) => Err(e),
        Err(_) => Err("Timed out waiting for UCI handshake (uciok)".to_string()),
    }
}

/// Runs a lightweight one-shot threat search on the flipped-turn FEN.
pub async fn analyze_threat(config: EngineConfig, fen: String) -> Result<ThreatResult, String> {
    let Some(flipped_fen) = flip_fen_turn(&fen) else {
        return Ok(ThreatResult {
            fen,
            threat_uci: None,
            threat_san: None,
        });
    };

    let path = Path::new(&config.path);
    if !path.exists() {
        return Err(format!("Engine binary not found: {}", config.path));
    }

    let mut child = spawn_uci_command(path)
        .spawn()
        .map_err(|e| format!("Failed to spawn threat engine: {e}"))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Engine stdin unavailable".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Engine stdout unavailable".to_string())?;
    let mut reader = BufReader::new(stdout).lines();

    let init_cmds = format!(
        "uci\nsetoption name Threads value 1\nsetoption name Hash value 16\nsetoption name MultiPV value 1\nisready\nposition fen {flipped_fen}\ngo movetime 250\n"
    );
    stdin
        .write_all(init_cmds.as_bytes())
        .await
        .map_err(|e| format!("Failed sending threat search: {e}"))?;
    let _ = stdin.flush().await;

    let best_uci = tokio::time::timeout(Duration::from_secs(4), async {
        while let Ok(Some(line)) = reader.next_line().await {
            if let Some(bm) = parse_bestmove_line(line.trim()) {
                return Some(bm);
            }
        }
        None
    })
    .await
    .unwrap_or(None);

    let _ = stdin.write_all(b"quit\n").await;
    let _ = stdin.flush().await;
    let _ = tokio::time::timeout(Duration::from_millis(250), child.wait()).await;
    let _ = child.kill().await;

    let threat_san = best_uci
        .as_deref()
        .and_then(|uci| uci_to_san(&flipped_fen, uci));

    Ok(ThreatResult {
        fen,
        threat_uci: best_uci,
        threat_san,
    })
}

enum ActorMsg {
    Start {
        app: AppHandle,
        config: EngineConfig,
        fen: String,
        request_id: u64,
        gen: u64,
    },
    Stop,
    Shutdown,
}

#[derive(Clone)]
struct PendingStart {
    app: AppHandle,
    config: EngineConfig,
    fen: String,
    request_id: u64,
    gen: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum StartAction {
    LaunchNow,
    SendStopAndQueue,
    QueueOnly,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum BestmoveOutcome {
    FinishActiveSession,
    DrainComplete,
    Ignore,
}

#[derive(Default, Debug, Clone, Copy, PartialEq, Eq)]
enum EngineState {
    #[default]
    Idle,
    Searching,
    Stopping,
}

impl EngineState {
    fn on_start_requested(&mut self) -> StartAction {
        match self {
            EngineState::Idle => StartAction::LaunchNow,
            EngineState::Searching => {
                *self = EngineState::Stopping;
                StartAction::SendStopAndQueue
            }
            EngineState::Stopping => StartAction::QueueOnly,
        }
    }

    /// Returns `true` if `"stop\n"` must be sent to drain the running search.
    fn on_stop_requested(&mut self) -> bool {
        match self {
            EngineState::Searching => {
                *self = EngineState::Stopping;
                true
            }
            EngineState::Idle | EngineState::Stopping => false,
        }
    }

    fn on_bestmove(&mut self) -> BestmoveOutcome {
        let prev = *self;
        *self = EngineState::Idle;
        match prev {
            EngineState::Searching => BestmoveOutcome::FinishActiveSession,
            EngineState::Stopping => BestmoveOutcome::DrainComplete,
            EngineState::Idle => BestmoveOutcome::Ignore,
        }
    }
}

struct ActiveProcess {
    engine_id: String,
    path: String,
    last_options_sig: String,
    child: Child,
    stdin: ChildStdin,
    lines: Lines<BufReader<ChildStdout>>,
    state: EngineState,
}

impl ActiveProcess {
    async fn spawn(config: &EngineConfig) -> Result<Self, String> {
        let path = Path::new(&config.path);
        if !path.exists() {
            return Err(format!("Engine binary not found: {}", config.path));
        }

        let mut child = spawn_uci_command(path)
            .spawn()
            .map_err(|e| format!("Failed to spawn '{}': {e}", config.name))?;

        let mut stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Engine stdin unavailable".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Engine stdout unavailable".to_string())?;
        let mut lines = BufReader::new(stdout).lines();

        stdin
            .write_all(b"uci\n")
            .await
            .map_err(|e| format!("Failed to write uci: {e}"))?;
        let _ = stdin.flush().await;

        let uci_res = tokio::time::timeout(Duration::from_secs(5), async {
            while let Ok(Some(line)) = lines.next_line().await {
                if line.trim() == "uciok" {
                    return Ok(());
                }
            }
            Err("Engine closed before uciok".to_string())
        })
        .await;

        match uci_res {
            Ok(Ok(())) => {}
            Ok(Err(e)) => {
                let _ = child.kill().await;
                return Err(e);
            }
            Err(_) => {
                let _ = child.kill().await;
                return Err("Timed out waiting for uciok".to_string());
            }
        }

        Ok(Self {
            engine_id: config.id.clone(),
            path: config.path.clone(),
            last_options_sig: String::new(),
            child,
            stdin,
            lines,
            state: EngineState::Idle,
        })
    }

    async fn send(&mut self, cmd: &str) -> Result<(), String> {
        self.stdin
            .write_all(cmd.as_bytes())
            .await
            .map_err(|e| format!("Engine write failed: {e}"))?;
        self.stdin
            .flush()
            .await
            .map_err(|e| format!("Engine flush failed: {e}"))
    }

    async fn terminate(mut self) {
        let _ = self.stdin.write_all(b"quit\n").await;
        let _ = self.stdin.flush().await;
        let _ = tokio::time::timeout(Duration::from_millis(250), self.child.wait()).await;
        let _ = self.child.kill().await;
    }
}

fn options_signature(config: &EngineConfig) -> String {
    format!(
        "{}:{}:{}:{}:{}",
        config.options.threads,
        config.options.hash_mb,
        config.options.multi_pv,
        config.options.show_wdl,
        config.options.syzygy_path.as_deref().unwrap_or("")
    )
}

fn build_search_commands(config: &EngineConfig, fen: &str, include_options: bool) -> String {
    let mut cmd = String::new();
    if include_options {
        cmd.push_str(&format!(
            "setoption name Threads value {}\n\
             setoption name Hash value {}\n\
             setoption name MultiPV value {}\n\
             setoption name UCI_ShowWDL value {}\n",
            config.options.threads.max(1),
            config.options.hash_mb.max(16),
            config.options.multi_pv.clamp(1, 5),
            if config.options.show_wdl { "true" } else { "false" }
        ));
        if let Some(ref syz) = config.options.syzygy_path {
            let trimmed = syz.trim();
            if !trimmed.is_empty() {
                cmd.push_str(&format!("setoption name SyzygyPath value {trimmed}\n"));
            }
        }
    }
    cmd.push_str(&format!("position fen {fen}\ngo depth 24\n"));
    cmd
}

struct SearchSession {
    app: AppHandle,
    config: EngineConfig,
    fen: String,
    base_pos: Chess,
    request_id: u64,
    gen: u64,
    pv_lines: BTreeMap<u32, PvLine>,
    last_emit: Instant,
    best_depth: u32,
    latest_nodes: u64,
    latest_nps: u64,
    dirty: bool,
}

impl SearchSession {
    fn emit(&mut self, best_move: Option<String>, is_running: bool) {
        let lines: Vec<PvLine> = self.pv_lines.values().cloned().collect();
        let payload = AnalysisUpdateEvent {
            request_id: self.request_id,
            fen: self.fen.clone(),
            engine_id: self.config.id.clone(),
            engine_name: self.config.name.clone(),
            depth: self.best_depth,
            nodes: self.latest_nodes,
            nps: self.latest_nps,
            lines,
            best_move,
            is_running,
        };
        let _ = self.app.emit("engine:analysis-update", payload);
        self.last_emit = Instant::now();
        self.dirty = false;
    }
}

async fn launch_search(
    p: &mut ActiveProcess,
    req: PendingStart,
    session: &mut Option<SearchSession>,
) -> Result<(), String> {
    let base_pos = req
        .fen
        .parse::<Fen>()
        .ok()
        .and_then(|f| f.into_position::<Chess>(CastlingMode::Standard).ok());

    let Some(pos) = base_pos else {
        let payload = AnalysisUpdateEvent {
            request_id: req.request_id,
            fen: req.fen,
            engine_id: req.config.id,
            engine_name: req.config.name,
            depth: 0,
            nodes: 0,
            nps: 0,
            lines: Vec::new(),
            best_move: None,
            is_running: false,
        };
        let _ = req.app.emit("engine:analysis-update", payload);
        return Ok(());
    };

    // Short-circuit terminal positions (checkmate / stalemate) without calling `go`
    if pos.legal_moves().is_empty() {
        let payload = AnalysisUpdateEvent {
            request_id: req.request_id,
            fen: req.fen,
            engine_id: req.config.id,
            engine_name: req.config.name,
            depth: 0,
            nodes: 0,
            nps: 0,
            lines: Vec::new(),
            best_move: None,
            is_running: false,
        };
        let _ = req.app.emit("engine:analysis-update", payload);
        return Ok(());
    }

    let sig = options_signature(&req.config);
    let include_opts = sig != p.last_options_sig;
    p.last_options_sig = sig;
    let cmds = build_search_commands(&req.config, &req.fen, include_opts);
    p.send(&cmds).await?;
    p.state = EngineState::Searching;

    *session = Some(SearchSession {
        app: req.app,
        config: req.config,
        fen: req.fen,
        base_pos: pos,
        request_id: req.request_id,
        gen: req.gen,
        pv_lines: BTreeMap::new(),
        last_emit: Instant::now() - Duration::from_secs(1),
        best_depth: 0,
        latest_nodes: 0,
        latest_nps: 0,
        dirty: false,
    });
    Ok(())
}

async fn run_engine_actor(
    mut rx: mpsc::UnboundedReceiver<ActorMsg>,
    active_gen: Arc<AtomicU64>,
) {
    let mut proc: Option<ActiveProcess> = None;
    let mut session: Option<SearchSession> = None;
    let mut pending_start: Option<PendingStart> = None;

    loop {
        let has_dirty = session.as_ref().is_some_and(|s| s.dirty);

        tokio::select! {
            biased;

            msg = rx.recv() => {
                match msg {
                    None | Some(ActorMsg::Shutdown) => {
                        if let Some(p) = proc.take() {
                            p.terminate().await;
                        }
                        break;
                    }
                    Some(ActorMsg::Stop) => {
                        pending_start = None;
                        if let Some(mut s) = session.take() {
                            s.emit(None, false);
                        }
                        if let Some(ref mut p) = proc {
                            if p.state.on_stop_requested() && p.send("stop\n").await.is_err() {
                                if let Some(dead) = proc.take() {
                                    dead.terminate().await;
                                }
                            }
                        }
                    }
                    Some(ActorMsg::Start { app, config, fen, request_id, gen }) => {
                        // Drop stale queued start if a newer request or stop superseded it
                        if gen < active_gen.load(Ordering::SeqCst) {
                            continue;
                        }

                        // Check if we must spawn or switch engine binary
                        let needs_respawn = match &proc {
                            Some(p) => p.engine_id != config.id || p.path != config.path,
                            None => true,
                        };

                        if needs_respawn {
                            session = None;
                            pending_start = None;
                            if let Some(old) = proc.take() {
                                old.terminate().await;
                            }
                            match ActiveProcess::spawn(&config).await {
                                Ok(new_proc) => {
                                    proc = Some(new_proc);
                                }
                                Err(err) => {
                                    let _ = app.emit("engine:error", err);
                                    continue;
                                }
                            }
                        }

                        // Immediately invalidate any previous active session so residual output isn't emitted
                        session = None;

                        if let Some(ref mut p) = proc {
                            let req = PendingStart { app, config, fen, request_id, gen };
                            match p.state.on_start_requested() {
                                StartAction::LaunchNow => {
                                    if launch_search(p, req, &mut session).await.is_err() {
                                        if let Some(dead) = proc.take() {
                                            dead.terminate().await;
                                        }
                                    }
                                }
                                StartAction::SendStopAndQueue => {
                                    pending_start = Some(req);
                                    if p.send("stop\n").await.is_err() {
                                        if let Some(dead) = proc.take() {
                                            dead.terminate().await;
                                        }
                                        pending_start = None;
                                    }
                                }
                                StartAction::QueueOnly => {
                                    pending_start = Some(req);
                                }
                            }
                        }
                    }
                }
            }

            _ = async {
                if has_dirty {
                    tokio::time::sleep(Duration::from_millis(90)).await;
                } else {
                    std::future::pending::<()>().await;
                }
            } => {
                if let Some(ref mut s) = session {
                    if s.dirty && s.gen == active_gen.load(Ordering::SeqCst) {
                        s.emit(None, true);
                    }
                }
            }

            line_res = async {
                match proc.as_mut() {
                    Some(p) => p.lines.next_line().await,
                    None => std::future::pending().await,
                }
            } => {
                match line_res {
                    Ok(Some(raw_line)) => {
                        let line = raw_line.trim();
                        if line.is_empty() {
                            continue;
                        }

                        if is_bestmove_line(line) {
                            let outcome = proc
                                .as_mut()
                                .map(|p| p.state.on_bestmove())
                                .unwrap_or(BestmoveOutcome::Ignore);

                            match outcome {
                                BestmoveOutcome::FinishActiveSession => {
                                    if let Some(mut s) = session.take() {
                                        if s.gen == active_gen.load(Ordering::SeqCst) {
                                            s.emit(parse_bestmove_line(line), false);
                                        }
                                    }
                                }
                                BestmoveOutcome::DrainComplete => {
                                    let mut should_kill = false;
                                    if let Some(req) = pending_start.take() {
                                        if req.gen >= active_gen.load(Ordering::SeqCst) {
                                            if let Some(ref mut p) = proc {
                                                if launch_search(p, req, &mut session).await.is_err() {
                                                    should_kill = true;
                                                }
                                            }
                                        }
                                    }
                                    if should_kill {
                                        if let Some(dead) = proc.take() {
                                            dead.terminate().await;
                                        }
                                    }
                                }
                                BestmoveOutcome::Ignore => {}
                            }
                            continue;
                        }

                        if proc.as_ref().is_none_or(|p| p.state != EngineState::Searching) {
                            // Ignore residual info lines while Stopping or Idle
                            continue;
                        }

                        if let Some(ref mut s) = session {
                            if s.gen != active_gen.load(Ordering::SeqCst) {
                                continue;
                            }
                            if let Some(pv) = parse_info_line_with_pos(line, &s.base_pos) {
                                let max_pv = s.config.options.multi_pv.clamp(1, 5);
                                if pv.multipv <= max_pv {
                                    s.best_depth = s.best_depth.max(pv.depth);
                                    if pv.nodes > 0 {
                                        s.latest_nodes = pv.nodes;
                                    }
                                    if pv.nps > 0 {
                                        s.latest_nps = pv.nps;
                                    }
                                    s.pv_lines.insert(pv.multipv, pv);
                                    s.dirty = true;
                                    let interval = if s.best_depth <= 8 {
                                        Duration::from_millis(25)
                                    } else {
                                        Duration::from_millis(55)
                                    };
                                    if s.last_emit.elapsed() >= interval {
                                        s.emit(None, true);
                                    }
                                }
                            }
                        }
                    }
                    Ok(None) | Err(_) => {
                        // Engine process exited unexpectedly
                        if let Some(dead) = proc.take() {
                            dead.terminate().await;
                        }
                        if let Some(mut s) = session.take() {
                            s.emit(None, false);
                        }
                        pending_start = None;
                    }
                }
            }
        }
    }
}

pub struct EngineManager {
    tx: mpsc::UnboundedSender<ActorMsg>,
    active_gen: Arc<AtomicU64>,
}

impl Default for EngineManager {
    fn default() -> Self {
        Self::new()
    }
}

impl EngineManager {
    pub fn new() -> Self {
        let (tx, rx) = mpsc::unbounded_channel();
        let active_gen = Arc::new(AtomicU64::new(0));
        let gen_clone = Arc::clone(&active_gen);

        tauri::async_runtime::spawn(async move {
            run_engine_actor(rx, gen_clone).await;
        });

        Self { tx, active_gen }
    }

    pub fn start_analysis(
        &self,
        app: AppHandle,
        config: EngineConfig,
        fen: String,
        request_id: u64,
    ) -> Result<(), String> {
        let gen = self.active_gen.fetch_add(1, Ordering::SeqCst) + 1;
        self.tx
            .send(ActorMsg::Start {
                app,
                config,
                fen,
                request_id,
                gen,
            })
            .map_err(|_| "Engine actor channel closed".to_string())
    }

    pub fn stop_analysis(&self) {
        self.active_gen.fetch_add(1, Ordering::SeqCst);
        let _ = self.tx.send(ActorMsg::Stop);
    }

    pub fn shutdown(&self) {
        self.active_gen.fetch_add(1, Ordering::SeqCst);
        let _ = self.tx.send(ActorMsg::Shutdown);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn engine_state_coalesces_restarts_and_waits_for_bestmove() {
        let mut state = EngineState::Idle;
        assert_eq!(state.on_start_requested(), StartAction::LaunchNow);

        state = EngineState::Searching;
        // First restart sends stop and enters Stopping
        assert_eq!(state.on_start_requested(), StartAction::SendStopAndQueue);
        assert_eq!(state, EngineState::Stopping);

        // Rapid subsequent starts queue without emitting duplicate stop
        assert_eq!(state.on_start_requested(), StartAction::QueueOnly);
        assert_eq!(state.on_start_requested(), StartAction::QueueOnly);
        assert_eq!(state, EngineState::Stopping);

        // Previous search drains via bestmove -> DrainComplete -> Idle
        assert_eq!(state.on_bestmove(), BestmoveOutcome::DrainComplete);
        assert_eq!(state, EngineState::Idle);
        assert_eq!(state.on_start_requested(), StartAction::LaunchNow);
    }

    #[test]
    fn engine_state_stop_drains_cleanly_before_next_search() {
        let mut state = EngineState::Searching;
        assert!(state.on_stop_requested());
        assert_eq!(state, EngineState::Stopping);
        // Duplicate stop while already draining returns false
        assert!(!state.on_stop_requested());
        // If user restarts while draining, QueueOnly waits for bestmove
        assert_eq!(state.on_start_requested(), StartAction::QueueOnly);
        assert_eq!(state.on_bestmove(), BestmoveOutcome::DrainComplete);
        assert_eq!(state, EngineState::Idle);
    }
}
