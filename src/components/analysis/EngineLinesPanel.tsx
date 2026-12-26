import React from 'react';
import {
  AlertTriangle,
  Cpu,
  Download,
  Loader2,
  Navigation,
  Settings2,
  Swords,
} from 'lucide-react';
import {
  formatNps,
  formatScoreDetailed,
  parseUciMove,
} from '@/core/evalUtils';
import { isTauri } from '@/core/tauriBridge';
import { SkeletonRows } from '@/components/ui/LoadingState';
import { useEngineStore } from '@/stores/useEngineStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

interface EngineLinesPanelProps {
  currentFen: string;
}

export const EngineLinesPanel: React.FC<EngineLinesPanelProps> = ({
  currentFen,
}) => {
  const engines = useEngineStore((s) => s.engines);
  const activeEngineId = useEngineStore((s) => s.activeEngineId);
  const engineEnabled = useEngineStore((s) => s.engineEnabled);
  const showBestMoveArrow = useEngineStore((s) => s.showBestMoveArrow);
  const showThreatArrow = useEngineStore((s) => s.showThreatArrow);
  const analysis = useEngineStore((s) => s.analysis);
  const downloadingStockfish = useEngineStore((s) => s.downloadingStockfish);
  const downloadProgress = useEngineStore((s) => s.downloadProgress);
  const error = useEngineStore((s) => s.error);

  const toggleEngine = useEngineStore((s) => s.toggleEngine);
  const setShowBestMoveArrow = useEngineStore((s) => s.setShowBestMoveArrow);
  const setShowThreatArrow = useEngineStore((s) => s.setShowThreatArrow);
  const setMultiPv = useEngineStore((s) => s.setMultiPv);
  const installStockfish = useEngineStore((s) => s.installStockfish);
  const setHoverPreviewUci = useEngineStore((s) => s.setHoverPreviewUci);
  const clearError = useEngineStore((s) => s.clearError);

  const makeMove = useWorkspaceStore((s) => s.makeMove);
  const setActiveSection = useWorkspaceStore((s) => s.setActiveSection);

  const activeEngine =
    engines.find((e) => e.id === activeEngineId) ?? engines[0] ?? null;

  const isFreshResult = analysis && analysis.fen === currentFen;
  const lines = isFreshResult ? analysis.lines : [];
  const topWdl = lines[0]?.wdl ?? null;
  const multiPv = activeEngine?.options.multiPv ?? 3;

  // Compute move number prefix for SAN display
  const fenParts = currentFen.split(' ');
  const turn = fenParts[1] === 'b' ? 'b' : 'w';
  const startMoveNum = parseInt(fenParts[5] ?? '1', 10) || 1;

  const formatPvString = (pvSan: string[]) => {
    const out: string[] = [];
    let moveNum = startMoveNum;
    let side = turn;
    for (let i = 0; i < pvSan.length; i++) {
      if (side === 'w') {
        out.push(`${moveNum}. ${pvSan[i]}`);
        side = 'b';
      } else {
        if (i === 0) {
          out.push(`${moveNum}... ${pvSan[i]}`);
        } else {
          out.push(pvSan[i]);
        }
        moveNum += 1;
        side = 'w';
      }
    }
    return out.join(' ');
  };

  return (
    <div className="border-b border-[#3d3a37] bg-[#1e1c1a]">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* Engine Power Switch */}
          <button
            type="button"
            disabled={!activeEngine}
            onClick={() => toggleEngine(currentFen)}
            title={
              activeEngine
                ? engineEnabled
                  ? 'Turn Engine Off'
                  : 'Turn Engine On'
                : 'Install an engine first'
            }
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              engineEnabled && activeEngine
                ? 'bg-[#81b64c]'
                : 'bg-[#3d3a37]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                engineEnabled && activeEngine
                  ? 'translate-x-6'
                  : 'translate-x-1'
              }`}
            />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13.5px] font-bold text-white">
                {activeEngine ? activeEngine.name : 'No Engine Installed'}
              </span>
              {engineEnabled && isFreshResult && analysis.isRunning && (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#81b64c]" />
              )}
            </div>
            {engineEnabled && isFreshResult ? (
              !analysis.isRunning && lines.length === 0 ? (
                <div className="text-[12px] font-medium text-[#9b9892]">
                  No legal moves (Game over)
                </div>
              ) : (
                <div className="text-[12px] font-medium text-[#9b9892] tabular-nums">
                  Depth {analysis.depth} · {formatNps(analysis.nps)}
                </div>
              )
            ) : (
              <div className="text-[12px] text-[#706d69]">
                {activeEngine
                  ? engineEnabled
                    ? 'Calculating...'
                    : 'Engine paused'
                  : 'Install Stockfish for live evaluation'}
              </div>
            )}
          </div>
        </div>

        {/* Quick Controls */}
        <div className="flex items-center gap-1">
          {activeEngine && (
            <>
              <button
                type="button"
                onClick={() => setShowBestMoveArrow(!showBestMoveArrow)}
                title="Toggle Best Move Arrow"
                className={`rounded p-2 transition-colors ${
                  showBestMoveArrow
                    ? 'bg-[#81b64c]/20 text-[#95bb4a]'
                    : 'text-[#8b8987] hover:bg-[#2f2d2a] hover:text-white'
                }`}
              >
                <Navigation className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowThreatArrow(!showThreatArrow, currentFen)}
                title="Toggle Threat Arrow"
                className={`rounded p-2 transition-colors ${
                  showThreatArrow
                    ? 'bg-[#fa412d]/20 text-[#ff7364]'
                    : 'text-[#8b8987] hover:bg-[#2f2d2a] hover:text-white'
                }`}
              >
                <Swords className="h-4 w-4" />
              </button>
              <select
                value={multiPv}
                onChange={(e) =>
                  void setMultiPv(parseInt(e.target.value, 10), currentFen)
                }
                title="Number of engine lines (Multi-PV)"
                className="rounded border border-[#3d3a37] bg-[#262421] px-2 py-1 text-[12.5px] font-bold text-[#d8d5cf] focus:border-[#81b64c] focus:outline-none"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}L
                  </option>
                ))}
              </select>
            </>
          )}
          <button
            type="button"
            onClick={() => setActiveSection('engines')}
            title="Manage Engines"
            className="rounded p-2 text-[#8b8987] transition-colors hover:bg-[#2f2d2a] hover:text-white"
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="mx-3 mb-2 flex items-center justify-between gap-2 rounded bg-[#fa412d]/15 px-2.5 py-1.5 text-[11px] text-[#ff8678]">
          <span className="flex items-center gap-1.5 truncate">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{error}</span>
          </span>
          <button
            type="button"
            onClick={clearError}
            className="shrink-0 font-bold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* One-click Install Prompt when no engine is configured */}
      {!activeEngine && (
        <div className="px-3 pb-2.5">
          {downloadingStockfish ? (
            <div className="space-y-1.5 rounded border border-[#3d3a37] bg-[#262421] p-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#e2dfd9]">
                <span className="capitalize">
                  {downloadProgress?.stage ?? 'Downloading'} Stockfish...
                </span>
                <span className="tabular-nums">
                  {downloadProgress?.percent
                    ? `${downloadProgress.percent.toFixed(0)}%`
                    : ''}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#383531]">
                <div
                  className="h-full bg-[#81b64c] transition-all duration-150"
                  style={{
                    width: `${Math.max(8, downloadProgress?.percent ?? 15)}%`,
                  }}
                />
              </div>
            </div>
          ) : isTauri() ? (
            <button
              type="button"
              onClick={() => void installStockfish(currentFen)}
              className="flex w-full items-center justify-center gap-2 rounded-[5px] bg-[#81b64c] py-2.5 text-[13px] font-bold text-white shadow-sm transition-colors hover:bg-[#95bb4a]"
            >
              <Download className="h-4 w-4" />
              Install Official Stockfish (1-Click)
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded bg-[#262421] px-2.5 py-1.5 text-[11px] text-[#8b8987]">
              <Cpu className="h-3.5 w-3.5 shrink-0 text-[#81b64c]" />
              <span>Run the Gambit desktop app for native Stockfish analysis.</span>
            </div>
          )}
        </div>
      )}

      {/* WDL Bar */}
      {engineEnabled && topWdl && (
        <div
          className="mx-3 mb-2 flex h-1.5 overflow-hidden rounded-full bg-[#383531]"
          title={`White Win ${(topWdl.win / 10).toFixed(1)}% · Draw ${(
            topWdl.draw / 10
          ).toFixed(1)}% · Black Win ${(topWdl.loss / 10).toFixed(1)}%`}
        >
          <div
            className="bg-[#f0f0ec] transition-all duration-300"
            style={{ width: `${topWdl.win / 10}%` }}
          />
          <div
            className="bg-[#8b8987] transition-all duration-300"
            style={{ width: `${topWdl.draw / 10}%` }}
          />
          <div
            className="bg-[#2c2a27] transition-all duration-300"
            style={{ width: `${topWdl.loss / 10}%` }}
          />
        </div>
      )}

      {/* Multi-PV Lines, Terminal Notice, or Skeleton */}
      {engineEnabled && activeEngine && isFreshResult && !analysis.isRunning && lines.length === 0 ? (
        <div className="border-t border-[#2d2b28] px-3.5 py-2.5 text-[12.5px] text-[#8b8987]">
          No legal moves (Game over)
        </div>
      ) : engineEnabled && activeEngine && lines.length === 0 && (!isFreshResult || analysis.isRunning) ? (
        <div className="border-t border-[#2d2b28] px-3.5 py-2.5">
          <SkeletonRows count={Math.min(multiPv, 3)} heightClass="h-6" />
        </div>
      ) : (
        engineEnabled &&
        lines.length > 0 && (
          <div className="divide-y divide-[#2d2b28] border-t border-[#2d2b28]">
            {lines.map((line) => {
              const whiteFavored =
                line.score.kind === 'mate'
                  ? line.score.value > 0
                  : line.score.value >= 0;
              const firstUci = line.pvUci[0] ?? null;

              return (
                <button
                  key={line.multipv}
                  type="button"
                  onMouseEnter={() => setHoverPreviewUci(firstUci)}
                  onMouseLeave={() => setHoverPreviewUci(null)}
                  onClick={() => {
                    if (!firstUci) return;
                    const parsed = parseUciMove(firstUci);
                    if (parsed) {
                      setHoverPreviewUci(null);
                      makeMove(parsed.from, parsed.to, parsed.promotion, true);
                    }
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left transition-colors hover:bg-[#2b2926]"
                  title="Click to play this line's first move"
                >
                  <span
                    className={`inline-flex w-[58px] shrink-0 items-center justify-center rounded-[4px] px-1.5 py-0.5 text-[12px] font-extrabold tabular-nums ${
                      whiteFavored
                        ? 'bg-[#f0f0ec] text-[#262421]'
                        : 'bg-[#383531] text-[#f0f0ec]'
                    }`}
                  >
                    {formatScoreDetailed(line.score)}
                  </span>
                  <span className="truncate text-[13px] font-medium text-[#cfccc5] tabular-nums">
                    {formatPvString(line.pvSan)}
                  </span>
                </button>
              );
            })}
          </div>
        )
      )}
    </div>
  );
};
