use super::manager::probe_engine;
use super::types::{DownloadProgressEvent, EngineConfig, EngineOptions};
use futures_util::StreamExt;
use serde::Deserialize;
use std::fs::File;
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Deserialize)]
struct GitHubRelease {
    tag_name: String,
    assets: Vec<GitHubAsset>,
}

#[derive(Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
}

fn select_windows_asset(assets: &[GitHubAsset]) -> Option<&GitHubAsset> {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    let (has_avx2, has_sse41) = (
        std::is_x86_feature_detected!("avx2"),
        std::is_x86_feature_detected!("sse4.1"),
    );

    #[cfg(not(any(target_arch = "x86", target_arch = "x86_64")))]
    let (has_avx2, has_sse41) = (false, false);

    let preferred_patterns: &[&str] = if has_avx2 {
        &[
            "stockfish-windows-x86-64-avx2.zip",
            "stockfish-windows-x86-64-sse41-popcnt.zip",
            "stockfish-windows-x86-64.zip",
        ]
    } else if has_sse41 {
        &[
            "stockfish-windows-x86-64-sse41-popcnt.zip",
            "stockfish-windows-x86-64.zip",
        ]
    } else {
        &["stockfish-windows-x86-64.zip"]
    };

    for pat in preferred_patterns {
        if let Some(a) = assets.iter().find(|a| a.name.eq_ignore_ascii_case(pat)) {
            return Some(a);
        }
    }

    // Fallback: any windows x86-64 zip
    assets
        .iter()
        .find(|a| a.name.contains("windows-x86-64") && a.name.ends_with(".zip"))
}

fn emit_progress(
    app: &AppHandle,
    stage: &str,
    downloaded: u64,
    total: Option<u64>,
) {
    let percent = match total {
        Some(t) if t > 0 => ((downloaded as f64 / t as f64) * 100.0).min(100.0) as f32,
        _ => 0.0,
    };
    let _ = app.emit(
        "engine:download-progress",
        DownloadProgressEvent {
            stage: stage.to_string(),
            downloaded_bytes: downloaded,
            total_bytes: total,
            percent,
        },
    );
}

fn extract_stockfish_exe(zip_path: &Path, dest_dir: &Path) -> Result<PathBuf, String> {
    let file =
        File::open(zip_path).map_err(|e| format!("Failed to open downloaded zip: {e}"))?;
    let mut archive =
        zip::ZipArchive::new(file).map_err(|e| format!("Failed to read zip archive: {e}"))?;

    let mut exe_path: Option<PathBuf> = None;

    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("Failed reading zip entry: {e}"))?;
        let name = entry.name().to_string();
        if entry.is_file() && name.to_ascii_lowercase().ends_with(".exe") {
            let file_name = Path::new(&name)
                .file_name()
                .ok_or_else(|| "Invalid exe path in archive".to_string())?;
            let out_path = dest_dir.join(file_name);
            let mut out_file = File::create(&out_path)
                .map_err(|e| format!("Failed creating {}: {e}", out_path.display()))?;
            std::io::copy(&mut entry, &mut out_file)
                .map_err(|e| format!("Failed extracting binary: {e}"))?;
            exe_path = Some(out_path);
            break;
        }
    }

    exe_path.ok_or_else(|| "No .exe binary found inside Stockfish archive".to_string())
}

pub async fn download_official_stockfish(app: &AppHandle) -> Result<EngineConfig, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
    let sf_dir = app_data_dir.join("engines").join("stockfish");
    std::fs::create_dir_all(&sf_dir)
        .map_err(|e| format!("Failed to create engine directory: {e}"))?;

    emit_progress(app, "fetching", 0, None);

    let client = reqwest::Client::builder()
        .user_agent("Gambit-Chess-App/0.1")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))?;

    let release: GitHubRelease = client
        .get("https://api.github.com/repos/official-stockfish/Stockfish/releases/latest")
        .send()
        .await
        .map_err(|e| format!("Failed to query Stockfish GitHub release: {e}"))?
        .error_for_status()
        .map_err(|e| format!("GitHub API returned error: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Failed to parse Stockfish release JSON: {e}"))?;

    let asset = select_windows_asset(&release.assets)
        .ok_or_else(|| "No compatible Windows x86-64 Stockfish archive found in release".to_string())?;

    let resp = client
        .get(&asset.browser_download_url)
        .send()
        .await
        .map_err(|e| format!("Failed to download Stockfish archive: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Stockfish download error: {e}"))?;

    let total_bytes = resp.content_length();
    let zip_path = sf_dir.join(&asset.name);
    let mut zip_file = File::create(&zip_path)
        .map_err(|e| format!("Failed creating temp zip file: {e}"))?;

    let mut downloaded: u64 = 0;
    let mut stream = resp.bytes_stream();
    let mut last_emit = 0u64;

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("Download stream error: {e}"))?;
        zip_file
            .write_all(&bytes)
            .map_err(|e| format!("Failed writing zip chunk: {e}"))?;
        downloaded += bytes.len() as u64;
        if downloaded - last_emit >= 128 * 1024 || Some(downloaded) == total_bytes {
            emit_progress(app, "downloading", downloaded, total_bytes);
            last_emit = downloaded;
        }
    }
    drop(zip_file);

    emit_progress(app, "extracting", downloaded, total_bytes);

    let sf_dir_clone = sf_dir.clone();
    let zip_path_clone = zip_path.clone();
    let exe_path = tokio::task::spawn_blocking(move || {
        extract_stockfish_exe(&zip_path_clone, &sf_dir_clone)
    })
    .await
    .map_err(|e| format!("Extraction task panicked: {e}"))??;

    let _ = std::fs::remove_file(&zip_path);

    emit_progress(app, "verifying", downloaded, total_bytes);
    let (uci_name, _) = probe_engine(&exe_path).await?;

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    emit_progress(app, "complete", downloaded, total_bytes);

    Ok(EngineConfig {
        id: uuid::Uuid::new_v4().to_string(),
        name: uci_name,
        path: exe_path.to_string_lossy().to_string(),
        version: release.tag_name,
        is_default: true,
        options: EngineOptions::default(),
        created_at: now,
    })
}
