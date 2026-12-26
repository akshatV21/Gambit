import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  FolderPlus,
  Loader2,
  Star,
  Trash2,
} from 'lucide-react';
import { getSystemInfo, isTauri } from '@/core/tauriBridge';
import type { EngineConfig, SystemInfo } from '@/core/types';
import { SkeletonRows } from '@/components/ui/LoadingState';
import { useEngineStore } from '@/stores/useEngineStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

const HASH_PRESETS = [16, 64, 128, 256, 512, 1024];

export const EnginesPage: React.FC = () => {
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);

  const engines = useEngineStore((s) => s.engines);
  const activeEngineId = useEngineStore((s) => s.activeEngineId);
  const downloadingStockfish = useEngineStore((s) => s.downloadingStockfish);
  const downloadProgress = useEngineStore((s) => s.downloadProgress);
  const loading = useEngineStore((s) => s.loading);
  const error = useEngineStore((s) => s.error);
  const installStockfish = useEngineStore((s) => s.installStockfish);
  const addCustomEngineFromPicker = useEngineStore(
    (s) => s.addCustomEngineFromPicker
  );
  const selectEngine = useEngineStore((s) => s.selectEngine);
  const updateOptions = useEngineStore((s) => s.updateOptions);
  const removeEngine = useEngineStore((s) => s.removeEngine);
  const clearError = useEngineStore((s) => s.clearError);

  const setActiveSection = useWorkspaceStore((s) => s.setActiveSection);
  const tabs = useWorkspaceStore((s) => s.tabs);
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const currentFen = activeTab.tree.nodes[activeTab.tree.currentNodeId]?.fen;

  const [selectedId, setSelectedId] = useState<string | null>(activeEngineId);

  useEffect(() => {
    void getSystemInfo().then(setSysInfo);
  }, []);

  useEffect(() => {
    if (!selectedId || !engines.some((e) => e.id === selectedId)) {
      setSelectedId(activeEngineId ?? engines[0]?.id ?? null);
    }
  }, [activeEngineId, engines, selectedId]);

  const selectedEngine: EngineConfig | null =
    engines.find((e) => e.id === selectedId) ?? null;

  const maxThreads = sysInfo?.cpuCores ?? 16;

  return (
    <div className="flex-1 overflow-y-auto p-5">
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-white">
              Chess Engines & Hardware
            </h1>
            <p className="mt-1 text-sm text-[#bababa]">
              Manage Stockfish and custom UCI engines running natively in Rust.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('analysis')}
            className="rounded-md bg-[#81b64c] px-4 py-2.5 text-[13.5px] font-bold text-white transition-colors hover:bg-[#95bb4a]"
          >
            Back to Analysis
          </button>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={downloadingStockfish || !isTauri()}
            onClick={() => void installStockfish(currentFen)}
            className="flex items-center gap-2 rounded-md bg-[#81b64c] px-4 py-2.5 text-sm font-bold text-white shadow transition-colors hover:bg-[#95bb4a] disabled:opacity-50"
          >
            {downloadingStockfish ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {downloadingStockfish
              ? 'Installing Stockfish...'
              : 'Download Official Stockfish'}
          </button>

          <button
            type="button"
            disabled={!isTauri()}
            onClick={() => void addCustomEngineFromPicker()}
            className="flex items-center gap-2 rounded-md border border-[#45423e] bg-[#262421] px-4 py-2.5 text-sm font-semibold text-[#e2dfd9] transition-colors hover:bg-[#35322e] disabled:opacity-50"
          >
            <FolderPlus className="h-4 w-4 text-[#81b64c]" />
            Add Custom UCI Engine...
          </button>
        </div>

        {error && (
          <div className="flex items-center justify-between rounded-md border border-[#fa412d]/40 bg-[#fa412d]/15 px-4 py-2.5 text-xs text-[#ff8678]">
            <span>{error}</span>
            <button type="button" onClick={clearError} className="font-bold underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Live Download Progress */}
        {downloadingStockfish && downloadProgress && (
          <div className="rounded-lg border border-[#3d3a37] bg-[#262421] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-white">
              <span className="capitalize">
                Stage: {downloadProgress.stage}
              </span>
              <span className="tabular-nums">
                {(downloadProgress.downloadedBytes / (1024 * 1024)).toFixed(1)} MB
                {downloadProgress.totalBytes
                  ? ` / ${(downloadProgress.totalBytes / (1024 * 1024)).toFixed(1)} MB (${downloadProgress.percent.toFixed(0)}%)`
                  : ''}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#383531]">
              <div
                className="h-full bg-[#81b64c] transition-all duration-150"
                style={{ width: `${Math.max(5, downloadProgress.percent)}%` }}
              />
            </div>
          </div>
        )}

        {/* Installed Engines + Config */}
        <div className="grid gap-5 lg:grid-cols-[1fr_1.15fr]">
          {/* Engine List */}
          <div className="rounded-lg border border-[#3d3a37] bg-[#262421] p-4 space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#8b8987]">
              Installed Engines ({engines.length})
            </h2>

            {loading && engines.length === 0 ? (
              <SkeletonRows count={2} heightClass="h-14" />
            ) : engines.length === 0 ? (
              <div className="rounded-md border border-dashed border-[#45423e] bg-[#211f1c] p-5 text-center text-[13px] text-[#8b8987]">
                No engines installed yet. Click &quot;Download Official Stockfish&quot;
                above or add any UCI `.exe` binary.
              </div>
            ) : (
              <div className="space-y-2">
                {engines.map((eng) => {
                  const isSel = selectedEngine?.id === eng.id;
                  return (
                    <div
                      key={eng.id}
                      onClick={() => setSelectedId(eng.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setSelectedId(eng.id);
                      }}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-md border p-3 transition-colors ${
                        isSel
                          ? 'border-[#81b64c] bg-[#302e2b]'
                          : 'border-[#3d3a37] bg-[#211f1c] hover:border-[#5b5752]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-bold text-white">
                            {eng.name}
                          </span>
                          {eng.isDefault && (
                            <span className="rounded bg-[#81b64c]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#95bb4a]">
                              Default
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-[#8b8987]">
                          {eng.path}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {!eng.isDefault && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void selectEngine(eng.id, currentFen);
                            }}
                            title="Set as Default Engine"
                            className="rounded p-1.5 text-[#bababa] hover:bg-[#3d3a37] hover:text-[#81b64c]"
                          >
                            <Star className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void removeEngine(eng.id);
                          }}
                          title="Remove Engine"
                          className="rounded p-1.5 text-[#bababa] hover:bg-[#3d3a37] hover:text-[#fa6455]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Engine UCI Configuration */}
          <div className="rounded-lg border border-[#3d3a37] bg-[#262421] p-4 space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#8b8987]">
              UCI Configuration
            </h2>

            {!selectedEngine ? (
              <div className="py-8 text-center text-[13px] text-[#8b8987]">
                Select an installed engine to configure Threads, Hash, Multi-PV, and Tablebases.
              </div>
            ) : (
              <div className="space-y-4 text-[13px]">
                {/* Threads */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-semibold text-[#e2dfd9]">
                      CPU Threads
                    </span>
                    <span className="font-bold text-[#81b64c] tabular-nums">
                      {selectedEngine.options.threads} / {maxThreads}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={maxThreads}
                    value={selectedEngine.options.threads}
                    onChange={(e) =>
                      void updateOptions(
                        selectedEngine.id,
                        {
                          ...selectedEngine.options,
                          threads: parseInt(e.target.value, 10),
                        },
                        currentFen
                      )
                    }
                    className="w-full accent-[#81b64c]"
                  />
                </div>

                {/* Hash */}
                <div>
                  <div className="mb-1.5 font-semibold text-[#e2dfd9]">
                    Hash Table Memory (MB)
                  </div>
                  <div className="grid grid-cols-6 gap-1.5">
                    {HASH_PRESETS.map((mb) => (
                      <button
                        key={mb}
                        type="button"
                        onClick={() =>
                          void updateOptions(
                            selectedEngine.id,
                            { ...selectedEngine.options, hashMb: mb },
                            currentFen
                          )
                        }
                        className={`rounded border py-1.5 font-bold tabular-nums transition-colors ${
                          selectedEngine.options.hashMb === mb
                            ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                            : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                        }`}
                      >
                        {mb}
                      </button>
                    ))}
                  </div>
                </div>

                {/* MultiPV */}
                <div>
                  <div className="mb-1.5 font-semibold text-[#e2dfd9]">
                    Multi-PV Analysis Lines
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() =>
                          void updateOptions(
                            selectedEngine.id,
                            { ...selectedEngine.options, multiPv: n },
                            currentFen
                          )
                        }
                        className={`rounded border py-1.5 font-bold tabular-nums transition-colors ${
                          selectedEngine.options.multiPv === n
                            ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                            : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Show WDL */}
                <label className="flex items-center justify-between rounded bg-[#211f1c] px-3 py-2.5 text-[#e2dfd9]">
                  <span className="font-semibold">
                    Show WDL (Win / Draw / Loss)
                  </span>
                  <input
                    type="checkbox"
                    checked={selectedEngine.options.showWdl}
                    onChange={(e) =>
                      void updateOptions(
                        selectedEngine.id,
                        {
                          ...selectedEngine.options,
                          showWdl: e.target.checked,
                        },
                        currentFen
                      )
                    }
                    className="h-4 w-4 accent-[#81b64c]"
                  />
                </label>

                {/* Syzygy Path */}
                <div>
                  <div className="mb-1.5 font-semibold text-[#e2dfd9]">
                    Syzygy Tablebase Folder (Optional)
                  </div>
                  <input
                    type="text"
                    value={selectedEngine.options.syzygyPath ?? ''}
                    onChange={(e) =>
                      void updateOptions(
                        selectedEngine.id,
                        {
                          ...selectedEngine.options,
                          syzygyPath: e.target.value || null,
                        },
                        currentFen
                      )
                    }
                    placeholder="e.g. D:\chess\syzygy"
                    className="w-full rounded border border-[#3d3a37] bg-[#211f1c] px-3 py-2 text-xs text-white placeholder-[#706d69] focus:border-[#81b64c] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Hardware Capabilities Card */}
        <div className="rounded-lg border border-[#3d3a37] bg-[#262421] p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <Cpu className="h-5 w-5 text-[#81b64c]" />
            <h2 className="text-base font-bold text-white">
              Detected System Capabilities
            </h2>
          </div>

          {!sysInfo ? (
            <SkeletonRows count={2} heightClass="h-14" />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-[#3d3a37] bg-[#211f1c] p-3">
                <div className="text-[11px] font-semibold uppercase text-[#8b8987]">
                  OS / Architecture
                </div>
                <div className="mt-1 text-sm font-bold text-white">
                  {sysInfo.os} / {sysInfo.arch}
                </div>
              </div>
              <div className="rounded-md border border-[#3d3a37] bg-[#211f1c] p-3">
                <div className="text-[11px] font-semibold uppercase text-[#8b8987]">
                  Logical CPU Cores
                </div>
                <div className="mt-1 text-sm font-bold text-white tabular-nums">
                  {sysInfo.cpuCores} threads
                </div>
              </div>
              <div className="rounded-md border border-[#3d3a37] bg-[#211f1c] p-3">
                <div className="text-[11px] font-semibold uppercase text-[#8b8987]">
                  Recommended Build
                </div>
                <div className="mt-1 text-sm font-bold text-[#81b64c]">
                  {sysInfo.hasBmi2
                    ? 'Stockfish AVX2 / BMI2'
                    : sysInfo.hasAvx2
                      ? 'Stockfish AVX2'
                      : sysInfo.hasSse41
                        ? 'Stockfish SSE4.1'
                        : 'Stockfish x86-64'}
                </div>
              </div>
              {[
                { label: 'AVX2', ok: sysInfo.hasAvx2 },
                { label: 'BMI2', ok: sysInfo.hasBmi2 },
                { label: 'SSE4.1', ok: sysInfo.hasSse41 },
              ].map((flag) => (
                <div
                  key={flag.label}
                  className="flex items-center justify-between rounded-md border border-[#3d3a37] bg-[#211f1c] px-3 py-2.5"
                >
                  <span className="text-xs font-semibold text-[#bababa]">
                    {flag.label}
                  </span>
                  <span
                    className={`flex items-center gap-1 text-xs font-bold ${
                      flag.ok ? 'text-[#81b64c]' : 'text-[#706d69]'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {flag.ok ? 'Supported' : 'No'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
