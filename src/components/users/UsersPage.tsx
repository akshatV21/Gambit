import React, { useEffect, useMemo, useState } from 'react';
import {
  UserPlus,
  RefreshCw,
  Trash2,
  Trophy,
  Target,
  Flame,
  Gamepad2,
  Play,
  ExternalLink,
  Search,
  BarChart3,
  History,
  CheckCircle2,
  AlertCircle,
  Loader2,
  TrendingUp,
  Calendar,
  Download,
} from 'lucide-react';
import { useReviewStore, type DateRangePreset } from '@/stores/useReviewStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { getSyncedGame, isTauri } from '@/core/tauriBridge';
import { computeWdlPercents } from '@/core/explorerUtils';
import { SkeletonRows } from '@/components/ui/LoadingState';
import type {
  AccountInfo,
  AccountOpeningStat,
  RatingPoint,
  SyncedGameSummary,
  TimeClassStat,
} from '@/core/types';

type UsersTab = 'stats' | 'history';
type ChartSeriesMode = 'auto' | 'rapid' | 'blitz' | 'bullet' | 'daily' | 'compare';
type HistoryResultFilter = 'all' | 'win' | 'draw' | 'loss';
type HistoryColorFilter = 'both' | 'white' | 'black';

const TIME_CLASS_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'rapid', label: 'Rapid' },
  { id: 'blitz', label: 'Blitz' },
  { id: 'bullet', label: 'Bullet' },
  { id: 'daily', label: 'Daily' },
];

const DATE_RANGE_OPTIONS: { id: DateRangePreset; label: string }[] = [
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: '1y', label: '1Y' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom' },
];

const SERIES_COLORS: Record<string, string> = {
  rapid: '#81b64c',
  blitz: '#f59e0b',
  bullet: '#38bdf8',
  daily: '#a855f7',
};

function getSeriesColor(tc: string): string {
  return SERIES_COLORS[tc.toLowerCase()] ?? '#a1a1aa';
}

function formatEpochDate(epoch: number | null | undefined, includeYear = true): string {
  if (!epoch) return 'Never';
  const ms = epoch < 1e12 ? epoch * 1000 : epoch;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

function getPlatformBadge(platform: string): { label: string; cls: string } {
  if (platform === 'chesscom') {
    return {
      label: 'Chess.com',
      cls: 'bg-[#81b64c]/15 text-[#9dd066] border-[#81b64c]/30',
    };
  }
  return {
    label: 'Lichess',
    cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  };
}

interface ChartCoord {
  x: number;
  y: number;
  point: RatingPoint;
}

interface RatingChartProps {
  points: RatingPoint[];
  statsTimeClass: string;
  byTimeClass: TimeClassStat[];
}

const RatingChart: React.FC<RatingChartProps> = ({
  points,
  statsTimeClass,
  byTimeClass,
}) => {
  const [chartSeries, setChartSeries] = useState<ChartSeriesMode>('auto');
  const [hovered, setHovered] = useState<ChartCoord | null>(null);

  const grouped = useMemo(() => {
    const map = new Map<string, RatingPoint[]>();
    for (const p of points) {
      const key = (p.timeClass || 'other').toLowerCase();
      const arr = map.get(key);
      if (arr) arr.push(p);
      else map.set(key, [p]);
    }
    return map;
  }, [points]);

  const availableTimeClasses = useMemo(() => {
    const ordered = ['rapid', 'blitz', 'bullet', 'daily'];
    const keys = Array.from(grouped.keys());
    return keys.sort((a, b) => {
      const ia = ordered.indexOf(a);
      const ib = ordered.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [grouped]);

  const primaryTimeClass = useMemo(() => {
    const byCount = byTimeClass.find((tc) => (grouped.get(tc.timeClass)?.length ?? 0) > 0);
    if (byCount) return byCount.timeClass;
    return availableTimeClasses[0] ?? 'rapid';
  }, [byTimeClass, grouped, availableTimeClasses]);

  useEffect(() => {
    if (
      chartSeries !== 'auto' &&
      chartSeries !== 'compare' &&
      !grouped.has(chartSeries)
    ) {
      setChartSeries('auto');
    }
    setHovered(null);
  }, [chartSeries, grouped, statsTimeClass]);

  const activeTimeClasses = useMemo(() => {
    if (statsTimeClass !== 'all') {
      return grouped.has(statsTimeClass) ? [statsTimeClass] : [];
    }
    if (chartSeries === 'compare') {
      return availableTimeClasses;
    }
    if (chartSeries === 'auto') {
      return grouped.has(primaryTimeClass) ? [primaryTimeClass] : [];
    }
    return grouped.has(chartSeries) ? [chartSeries] : [];
  }, [statsTimeClass, chartSeries, grouped, availableTimeClasses, primaryTimeClass]);

  const activePoints = useMemo(
    () => activeTimeClasses.flatMap((tc) => grouped.get(tc) ?? []),
    [activeTimeClasses, grouped]
  );

  const isCompareMode = statsTimeClass === 'all' && chartSeries === 'compare' && activeTimeClasses.length > 1;
  const singleTc = activeTimeClasses.length === 1 ? activeTimeClasses[0] : null;
  const singlePoints = singleTc ? grouped.get(singleTc) ?? [] : [];

  const width = 620;
  const height = 190;
  const padLeft = 44;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 26;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const chartData = useMemo(() => {
    if (activePoints.length < 2 && !(isCompareMode && activePoints.length >= 2)) {
      return null;
    }
    if (!isCompareMode && singlePoints.length < 2) {
      return null;
    }

    const ratings = activePoints.map((p) => p.rating);
    const minRaw = Math.min(...ratings);
    const maxRaw = Math.max(...ratings);
    const span = Math.max(24, maxRaw - minRaw);
    const minY = Math.floor((minRaw - span * 0.12) / 10) * 10;
    const maxY = Math.ceil((maxRaw + span * 0.12) / 10) * 10;
    const ySpan = Math.max(1, maxY - minY);

    const minTs = Math.min(...activePoints.map((p) => p.playedAt));
    const maxTs = Math.max(...activePoints.map((p) => p.playedAt));
    const tsSpan = Math.max(1, maxTs - minTs);

    const seriesList = activeTimeClasses
      .map((tc) => {
        const pts = grouped.get(tc) ?? [];
        if (pts.length === 0) return null;
        const coords: ChartCoord[] = pts.map((p, idx) => {
          const x = isCompareMode
            ? padLeft + ((p.playedAt - minTs) / tsSpan) * innerW
            : padLeft + (idx / Math.max(1, pts.length - 1)) * innerW;
          const y = padTop + (1 - (p.rating - minY) / ySpan) * innerH;
          return { x, y, point: p };
        });
        const linePath = coords
          .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
          .join(' ');
        const areaPath =
          !isCompareMode && coords.length >= 2
            ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`
            : null;
        return {
          tc,
          color: getSeriesColor(tc),
          coords,
          linePath,
          areaPath,
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);

    const allCoords = seriesList.flatMap((s) => s.coords);
    const midY = Math.round((minY + maxY) / 2);
    const midTs = Math.round((minTs + maxTs) / 2);

    return {
      minY,
      midY,
      maxY,
      minTs,
      midTs,
      maxTs,
      seriesList,
      allCoords,
    };
  }, [
    activePoints,
    activeTimeClasses,
    grouped,
    innerH,
    innerW,
    isCompareMode,
    singlePoints.length,
  ]);

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!chartData || chartData.allCoords.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    const svgY = ((e.clientY - rect.top) / rect.height) * height;

    let best: ChartCoord | null = null;
    let bestDist = Infinity;
    for (const c of chartData.allCoords) {
      const dx = Math.abs(c.x - svgX);
      const dy = Math.abs(c.y - svgY);
      const dist = isCompareMode ? dx + dy * 0.45 : dx;
      if (dist < bestDist) {
        bestDist = dist;
        best = c;
      }
    }
    setHovered(best);
  };

  const singleSummary = useMemo(() => {
    if (singlePoints.length === 0) return null;
    const current = singlePoints[singlePoints.length - 1].rating;
    const start = singlePoints[0].rating;
    const peak = Math.max(...singlePoints.map((p) => p.rating));
    const delta = current - start;
    return { current, peak, delta, count: singlePoints.length };
  }, [singlePoints]);

  return (
    <div className="space-y-3">
      {/* Series Toolbar + Summary Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {statsTimeClass === 'all' && availableTimeClasses.length > 0 && (
            <>
              {availableTimeClasses.map((tc) => {
                const isSelected =
                  chartSeries === tc || (chartSeries === 'auto' && tc === primaryTimeClass);
                const color = getSeriesColor(tc);
                return (
                  <button
                    key={tc}
                    type="button"
                    onClick={() => setChartSeries(tc as ChartSeriesMode)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium capitalize transition ${
                      isSelected
                        ? 'border-[#81b64c]/60 bg-[#302e2b] text-white'
                        : 'border-[#3d3a37] bg-[#211f1c] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    {tc}
                  </button>
                );
              })}
              {availableTimeClasses.length > 1 && (
                <button
                  type="button"
                  onClick={() => setChartSeries('compare')}
                  className={`cursor-pointer rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                    chartSeries === 'compare'
                      ? 'border-[#81b64c]/60 bg-[#302e2b] text-white'
                      : 'border-[#3d3a37] bg-[#211f1c] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Compare All
                </button>
              )}
            </>
          )}
          {statsTimeClass !== 'all' && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#3d3a37] bg-[#211f1c] px-2.5 py-1 text-[11px] font-medium capitalize text-zinc-200">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: getSeriesColor(statsTimeClass) }}
              />
              {statsTimeClass} Only
            </span>
          )}
        </div>

        {singleSummary ? (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="text-zinc-400">
              Current:{' '}
              <strong className="text-zinc-100">{singleSummary.current}</strong>
            </span>
            <span className="text-zinc-400">
              Peak: <strong className="text-zinc-100">{singleSummary.peak}</strong>
            </span>
            <span
              className={`font-semibold ${
                singleSummary.delta >= 0 ? 'text-[#9dd066]' : 'text-rose-400'
              }`}
            >
              {singleSummary.delta >= 0
                ? `+${singleSummary.delta}`
                : singleSummary.delta}{' '}
              pts ({singleSummary.count} games)
            </span>
          </div>
        ) : isCompareMode ? (
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            {activeTimeClasses.map((tc) => {
              const pts = grouped.get(tc) ?? [];
              const latest = pts[pts.length - 1]?.rating;
              return (
                <span key={tc} className="inline-flex items-center gap-1.5 text-zinc-300">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: getSeriesColor(tc) }}
                  />
                  <span className="capitalize">{tc}:</span>
                  <strong className="text-zinc-100">{latest ?? '—'}</strong>
                </span>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Chart Canvas */}
      {!chartData ? (
        <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-[#3d3a37] bg-[#211f1c]/50 px-4 text-center text-xs text-zinc-500">
          Play and sync at least 2 rated{' '}
          {singleTc ? `${singleTc} ` : ''}games in this date range to view rating progression.
        </div>
      ) : (
        <div className="relative w-full overflow-hidden rounded-lg border border-[#3d3a37] bg-[#211f1c] p-2">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            onMouseMove={handleSvgMouseMove}
            onMouseLeave={() => setHovered(null)}
            className="h-48 w-full cursor-crosshair select-none"
          >
            <defs>
              {chartData.seriesList.map((s) => (
                <linearGradient
                  key={s.tc}
                  id={`ratingAreaGrad-${s.tc}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor={s.color} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
                </linearGradient>
              ))}
            </defs>

            {/* Horizontal Grid Ticks */}
            {[chartData.minY, chartData.midY, chartData.maxY].map((tick) => {
              const ySpan = Math.max(1, chartData.maxY - chartData.minY);
              const y = padTop + (1 - (tick - chartData.minY) / ySpan) * innerH;
              return (
                <g key={tick}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="#3d3a37"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 7}
                    y={y + 3}
                    textAnchor="end"
                    fill="#a1a1aa"
                    fontSize="10"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* X-axis Start / Mid / End Date Labels */}
            <text
              x={padLeft}
              y={height - 6}
              textAnchor="start"
              fill="#71717a"
              fontSize="10"
            >
              {formatEpochDate(chartData.minTs, false)}
            </text>
            {chartData.maxTs > chartData.minTs && (
              <text
                x={padLeft + innerW / 2}
                y={height - 6}
                textAnchor="middle"
                fill="#71717a"
                fontSize="10"
              >
                {formatEpochDate(chartData.midTs, false)}
              </text>
            )}
            <text
              x={width - padRight}
              y={height - 6}
              textAnchor="end"
              fill="#71717a"
              fontSize="10"
            >
              {formatEpochDate(chartData.maxTs, false)}
            </text>

            {/* Series Lines (separate paths — never joined across time controls) */}
            {chartData.seriesList.map((s) => (
              <g key={s.tc}>
                {s.areaPath && (
                  <path d={s.areaPath} fill={`url(#ratingAreaGrad-${s.tc})`} />
                )}
                {s.coords.length >= 2 && (
                  <path
                    d={s.linePath}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {s.coords.length <= 55 &&
                  s.coords.map((c, idx) => (
                    <circle
                      key={`${s.tc}-${c.point.playedAt}-${idx}`}
                      cx={c.x}
                      cy={c.y}
                      r={idx === s.coords.length - 1 ? 3.5 : 2}
                      fill={s.color}
                    />
                  ))}
              </g>
            ))}

            {/* Hover Crosshair */}
            {hovered && (
              <g pointerEvents="none">
                <line
                  x1={hovered.x}
                  y1={padTop}
                  x2={hovered.x}
                  y2={padTop + innerH}
                  stroke="#a1a1aa"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <circle
                  cx={hovered.x}
                  cy={hovered.y}
                  r={5}
                  fill={getSeriesColor(hovered.point.timeClass)}
                  stroke="#1a1816"
                  strokeWidth="2"
                />
              </g>
            )}
          </svg>

          {/* Hover Tooltip */}
          {hovered && (
            <div
              className="pointer-events-none absolute top-3 rounded-lg border border-[#3d3a37] bg-[#1a1816]/95 px-2.5 py-1.5 text-[11px] shadow-lg"
              style={{
                left: hovered.x > width * 0.65 ? undefined : `${(hovered.x / width) * 100}%`,
                right: hovered.x > width * 0.65 ? `${((width - hovered.x) / width) * 100}%` : undefined,
                transform: 'translateY(-2px)',
              }}
            >
              <div className="flex items-center gap-2 font-semibold text-zinc-100">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: getSeriesColor(hovered.point.timeClass) }}
                />
                <span>{hovered.point.rating}</span>
                <span className="capitalize text-zinc-400">
                  ({hovered.point.timeClass})
                </span>
                <span
                  className={
                    hovered.point.result === 'W'
                      ? 'text-[#9dd066]'
                      : hovered.point.result === 'L'
                      ? 'text-rose-400'
                      : 'text-zinc-400'
                  }
                >
                  {hovered.point.result}
                </span>
              </div>
              <div className="mt-0.5 text-[10px] text-zinc-400">
                {formatEpochDate(hovered.point.playedAt)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

function OpeningStatRow({ stat }: { stat: AccountOpeningStat }) {
  const { whitePct, drawPct, blackPct } = computeWdlPercents(
    stat.wins,
    stat.draws,
    stat.losses
  );
  const winRate = stat.games > 0 ? (stat.wins / stat.games) * 100 : 0;

  return (
    <div className="rounded-lg border border-[#3d3a37]/80 bg-[#211f1c] px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {stat.eco && (
              <span className="rounded bg-[#302e2b] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#9dd066]">
                {stat.eco}
              </span>
            )}
            <span className="truncate text-xs font-medium text-zinc-100">
              {stat.opening || 'Unknown Opening'}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-[11px]">
          {stat.avgAccuracy != null && (
            <span className="rounded bg-[#81b64c]/15 px-1.5 py-0.5 font-medium text-[#9dd066]">
              {stat.avgAccuracy.toFixed(1)}% acc
            </span>
          )}
          <span className="font-mono text-zinc-400">{stat.games}g</span>
        </div>
      </div>
      <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-[#302e2b]">
        <div style={{ width: `${whitePct}%` }} className="bg-[#81b64c]" />
        <div style={{ width: `${drawPct}%` }} className="bg-zinc-500" />
        <div style={{ width: `${blackPct}%` }} className="bg-rose-500" />
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-zinc-500">
        <span>
          {stat.wins}W / {stat.draws}D / {stat.losses}L
        </span>
        <span>{winRate.toFixed(0)}% win rate</span>
      </div>
    </div>
  );
}

function ResultBadge({ result }: { result: string }) {
  const r = result.toUpperCase();
  if (r === 'W' || r === 'WIN') {
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#81b64c]/40 bg-[#81b64c]/20 text-xs font-bold text-[#9dd066]">
        W
      </span>
    );
  }
  if (r === 'D' || r === 'DRAW') {
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded border border-zinc-600 bg-zinc-700/60 text-xs font-bold text-zinc-300">
        D
      </span>
    );
  }
  return (
    <span className="inline-flex h-6 w-6 items-center justify-center rounded border border-rose-500/40 bg-rose-500/20 text-xs font-bold text-rose-300">
      L
    </span>
  );
}

export const UsersPage: React.FC = () => {
  const {
    accounts,
    selectedAccountId,
    syncedGames,
    loadingAccounts,
    loadingSyncedGames,
    loadingMoreSyncedGames,
    hasMoreSyncedGames,
    searchQuery,
    syncingAccountId,
    syncProgress,
    addingAccount,
    syncingAll,
    fetchingLatestGame,
    accountStats,
    loadingAccountStats,
    statsTimeClass,
    dateRangePreset,
    customFromDate,
    customToDate,
    error,
    setSelectedAccountId,
    setTimeClassFilter,
    setSearchQuery,
    setStatsTimeClass,
    setDateRangePreset,
    setCustomDateRange,
    connectAccount,
    syncAccountNow,
    removeAccount,
    openSyncedGameForReview,
    fetchAndReviewLatestGame,
    loadMoreSyncedGames,
    clearError,
  } = useReviewStore();

  const autoSyncOnStartup = usePreferencesStore((s) => s.autoSyncOnStartup);
  const setPreference = usePreferencesStore((s) => s.setPreference);
  const { setActiveSection, addTab } = useWorkspaceStore();

  const [platform, setPlatform] = useState<'chesscom' | 'lichess'>('chesscom');
  const [username, setUsername] = useState('');
  const [activeTab, setActiveTab] = useState<UsersTab>('stats');
  const [batchSyncMode, setBatchSyncMode] = useState<'latest' | 'full' | null>(null);

  const [historyResultFilter, setHistoryResultFilter] =
    useState<HistoryResultFilter>('all');
  const [historyColorFilter, setHistoryColorFilter] =
    useState<HistoryColorFilter>('both');
  const [historyReviewedOnly, setHistoryReviewedOnly] = useState(false);

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) ?? null,
    [accounts, selectedAccountId]
  );

  const accountUsernameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of accounts) {
      map.set(acc.id, acc.username.toLowerCase());
    }
    return map;
  }, [accounts]);

  const filteredSyncedGames = useMemo(() => {
    return syncedGames.filter((game) => {
      const user = accountUsernameMap.get(game.accountId) ?? '';
      const isWhite = user ? game.white.toLowerCase() === user : true;
      const userWon =
        (isWhite && game.result === '1-0') || (!isWhite && game.result === '0-1');
      const isDraw = game.result === '1/2-1/2';

      if (historyColorFilter === 'white' && !isWhite) return false;
      if (historyColorFilter === 'black' && isWhite) return false;
      if (historyResultFilter === 'win' && !userWon) return false;
      if (historyResultFilter === 'draw' && !isDraw) return false;
      if (historyResultFilter === 'loss' && (userWon || isDraw)) return false;
      if (historyReviewedOnly && !game.hasReview) return false;
      return true;
    });
  }, [
    syncedGames,
    accountUsernameMap,
    historyColorFilter,
    historyResultFilter,
    historyReviewedOnly,
  ]);

  const handleLinkAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = username.trim();
    if (!trimmed) return;
    await connectAccount(platform, trimmed);
    setUsername('');
  };

  const handleSyncBatch = async (fullHistory: boolean) => {
    setBatchSyncMode(fullHistory ? 'full' : 'latest');
    try {
      for (const acc of accounts) {
        await syncAccountNow(acc.id, fullHistory);
      }
    } finally {
      setBatchSyncMode(null);
    }
  };

  const handleReviewLatest = async () => {
    await fetchAndReviewLatestGame();
    setActiveSection('review');
  };

  const handleReviewGame = async (gameId: string) => {
    await openSyncedGameForReview(gameId, true);
    setActiveSection('review');
  };

  const handleAnalyzeGame = async (game: SyncedGameSummary) => {
    if (!isTauri()) return;
    const full = await getSyncedGame(game.id);
    if (!full) return;
    addTab({
      type: 'pgn',
      title: `${full.white} vs ${full.black}`,
      data: full.pgn,
    });
    setActiveSection('analysis');
  };

  const handleTimeClassSelect = (tcId: string) => {
    setStatsTimeClass(tcId);
    setTimeClassFilter(tcId);
  };

  const renderRatingsStrip = (account: AccountInfo) => {
    const items = [
      { label: 'Rapid', val: account.ratings.rapid },
      { label: 'Blitz', val: account.ratings.blitz },
      { label: 'Bullet', val: account.ratings.bullet },
    ].filter((i) => i.val != null);

    if (items.length === 0) return null;
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        {items.map((item) => (
          <span
            key={item.label}
            className="rounded bg-[#302e2b] px-2 py-0.5 text-[11px] text-zinc-300"
          >
            <span className="text-zinc-500">{item.label}:</span>{' '}
            <span className="font-semibold text-zinc-100">{item.val}</span>
          </span>
        ))}
      </div>
    );
  };

  const totalWinRate =
    accountStats && accountStats.totalGames > 0
      ? (accountStats.wins / accountStats.totalGames) * 100
      : 0;

  const streakValue = accountStats?.currentStreak ?? 0;
  const streakLabel =
    streakValue > 0
      ? 'Win Streak'
      : streakValue < 0
      ? 'Losing Streak'
      : 'Current Streak';
  const streakText =
    streakValue > 0
      ? `${streakValue}W`
      : streakValue < 0
      ? `${Math.abs(streakValue)}L`
      : '0';
  const streakColor =
    streakValue > 0
      ? 'text-[#9dd066]'
      : streakValue < 0
      ? 'text-rose-400'
      : 'text-zinc-300';

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 bg-[#302e2b] text-zinc-100">
      {/* Left Rail: Link & Manage Accounts */}
      <aside className="flex w-[310px] xl:w-[330px] shrink-0 flex-col border-r border-[#3d3a37] bg-[#262421]">
        <div className="border-b border-[#3d3a37] p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100">Linked Accounts</h2>
            <span className="rounded bg-[#302e2b] px-2 py-0.5 text-[11px] font-medium text-zinc-400">
              {accounts.length}
            </span>
          </div>

          <form onSubmit={handleLinkAccount} className="mt-3 space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#211f1c] p-1">
              {(['chesscom', 'lichess'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPlatform(p)}
                  className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                    platform === p
                      ? 'bg-[#81b64c] font-semibold text-[#1a1816]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {p === 'chesscom' ? 'Chess.com' : 'Lichess'}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={
                  platform === 'chesscom' ? 'Chess.com username' : 'Lichess username'
                }
                className="min-w-0 flex-1 rounded-lg border border-[#3d3a37] bg-[#211f1c] px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#81b64c] focus:outline-none"
              />
              <button
                type="submit"
                disabled={addingAccount || !username.trim()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#81b64c] px-3 py-2 text-xs font-semibold text-[#1a1816] transition hover:bg-[#91c75b] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {addingAccount ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <UserPlus className="h-3.5 w-3.5" />
                )}
                Link
              </button>
            </div>
          </form>
        </div>

        {/* Account Filter List */}
        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          <button
            type="button"
            onClick={() => setSelectedAccountId(null)}
            className={`w-full cursor-pointer rounded-lg border px-3 py-2.5 text-left text-xs transition ${
              selectedAccountId === null
                ? 'border-[#81b64c] bg-[#81b64c]/10 text-zinc-100'
                : 'border-[#3d3a37] bg-[#211f1c]/70 text-zinc-300 hover:border-zinc-500'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold">All Linked Accounts</span>
              <span className="text-[11px] text-zinc-400">Combined</span>
            </div>
          </button>

          {loadingAccounts ? (
            <SkeletonRows count={3} />
          ) : accounts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#3d3a37] bg-[#211f1c]/50 p-4 text-center text-xs text-zinc-500">
              No Chess.com or Lichess accounts linked yet. Add your username above to
              sync games and view detailed stats.
            </div>
          ) : (
            accounts.map((acc) => {
              const badge = getPlatformBadge(acc.platform);
              const isSelected = selectedAccountId === acc.id;
              const isSyncingThis = syncingAccountId === acc.id;
              return (
                <div
                  key={acc.id}
                  onClick={() => setSelectedAccountId(acc.id)}
                  className={`cursor-pointer rounded-lg border p-3 transition ${
                    isSelected
                      ? 'border-[#81b64c] bg-[#81b64c]/10'
                      : 'border-[#3d3a37] bg-[#211f1c]/70 hover:border-zinc-500'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {acc.avatarUrl ? (
                        <img
                          src={acc.avatarUrl}
                          alt={acc.username}
                          className="h-9 w-9 shrink-0 rounded-lg border border-[#3d3a37] object-cover"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#3d3a37] bg-[#302e2b] text-sm font-bold text-[#9dd066]">
                          {acc.username.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-zinc-100">
                          {acc.username}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex shrink-0 items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        title="Sync latest games (last 3 months)"
                        disabled={
                          isSyncingThis || syncingAll || batchSyncMode !== null
                        }
                        onClick={() => syncAccountNow(acc.id, false)}
                        className="cursor-pointer rounded-md border border-[#3d3a37] bg-[#302e2b] p-1.5 text-zinc-300 hover:border-[#81b64c] hover:text-white disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${isSyncingThis ? 'animate-spin text-[#81b64c]' : ''}`}
                        />
                      </button>
                      <button
                        type="button"
                        title="Sync full game history (all months)"
                        disabled={
                          isSyncingThis || syncingAll || batchSyncMode !== null
                        }
                        onClick={() => syncAccountNow(acc.id, true)}
                        className="cursor-pointer rounded-md border border-[#3d3a37] bg-[#302e2b] p-1.5 text-zinc-300 hover:border-[#81b64c] hover:text-[#9dd066] disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Remove account"
                        disabled={isSyncingThis}
                        onClick={() => removeAccount(acc.id)}
                        className="cursor-pointer rounded-md border border-[#3d3a37] bg-[#302e2b] p-1.5 text-zinc-400 hover:border-rose-500/60 hover:text-rose-400 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {renderRatingsStrip(acc)}

                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-500">
                    <span>{acc.gameCount} synced games</span>
                    <span>Synced {formatEpochDate(acc.lastSynced)}</span>
                  </div>

                  {isSyncingThis && syncProgress && (
                    <div className="mt-2 space-y-1.5 rounded bg-[#302e2b] px-2.5 py-2 text-[11px] text-[#9dd066]">
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          {syncProgress.stage === 'fetching-archives'
                            ? 'Fetching archive list...'
                            : `Archive ${syncProgress.archivesDone}/${Math.max(1, syncProgress.archivesTotal)}`}
                        </span>
                        <span className="font-mono text-zinc-300">
                          {syncProgress.fetchedGames} games
                        </span>
                      </div>
                      {syncProgress.archivesTotal > 0 && (
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#211f1c]">
                          <div
                            className="h-full bg-[#81b64c] transition-all"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.round(
                                  (syncProgress.archivesDone /
                                    syncProgress.archivesTotal) *
                                    100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions & Startup Auto-Sync */}
        <div className="space-y-2 border-t border-[#3d3a37] p-3">
          <button
            type="button"
            disabled={
              accounts.length === 0 ||
              syncingAll ||
              batchSyncMode !== null ||
              syncingAccountId !== null
            }
            onClick={() => handleSyncBatch(false)}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#3d3a37] bg-[#302e2b] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-[#81b64c] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                syncingAll || batchSyncMode === 'latest'
                  ? 'animate-spin text-[#81b64c]'
                  : ''
              }`}
            />
            {batchSyncMode === 'latest' || syncingAll
              ? 'Syncing Latest Games...'
              : 'Sync Latest Games (All)'}
          </button>

          <button
            type="button"
            disabled={
              accounts.length === 0 ||
              syncingAll ||
              batchSyncMode !== null ||
              syncingAccountId !== null
            }
            onClick={() => handleSyncBatch(true)}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#81b64c]/40 bg-[#81b64c]/15 px-3 py-2 text-xs font-semibold text-[#9dd066] transition hover:bg-[#81b64c]/25 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {batchSyncMode === 'full' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {batchSyncMode === 'full'
              ? 'Syncing Full History...'
              : 'Sync Full History (All Games)'}
          </button>

          <label className="flex cursor-pointer items-center justify-between rounded-lg bg-[#211f1c] px-3 py-2 text-xs text-zinc-300">
            <span>Auto-sync latest games on startup</span>
            <input
              type="checkbox"
              checked={autoSyncOnStartup}
              onChange={(e) => setPreference('autoSyncOnStartup', e.target.checked)}
              className="h-4 w-4 cursor-pointer accent-[#81b64c]"
            />
          </label>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Header Bar */}
        <header className="space-y-2.5 border-b border-[#3d3a37] bg-[#262421] px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-base font-bold text-zinc-100">
                {selectedAccount ? selectedAccount.username : 'All Linked Accounts'}
              </h1>
              <p className="text-xs text-zinc-400">
                {selectedAccount
                  ? `${getPlatformBadge(selectedAccount.platform).label} • @${selectedAccount.username}`
                  : `Aggregated performance across ${accounts.length} account${accounts.length === 1 ? '' : 's'}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Time Class Filter */}
              <div className="flex items-center rounded-lg border border-[#3d3a37] bg-[#211f1c] p-0.5">
                {TIME_CLASS_OPTIONS.map((tc) => (
                  <button
                    key={tc.id}
                    type="button"
                    onClick={() => handleTimeClassSelect(tc.id)}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      statsTimeClass === tc.id
                        ? 'bg-[#81b64c] font-semibold text-[#1a1816]'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tc.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={accounts.length === 0 || fetchingLatestGame}
                onClick={handleReviewLatest}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#81b64c] px-3.5 py-2 text-xs font-semibold text-[#1a1816] transition hover:bg-[#91c75b] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {fetchingLatestGame ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
                Review Latest Game
              </button>
            </div>
          </div>

          {/* Date Range Filter Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                <Calendar className="h-3.5 w-3.5" />
                Date Range:
              </span>
              <div className="flex items-center rounded-lg border border-[#3d3a37] bg-[#211f1c] p-0.5">
                {DATE_RANGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDateRangePreset(opt.id)}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      dateRangePreset === opt.id
                        ? 'bg-[#81b64c] font-semibold text-[#1a1816]'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {dateRangePreset === 'custom' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="date"
                    aria-label="From date"
                    value={customFromDate}
                    onChange={(e) => setCustomDateRange(e.target.value, customToDate)}
                    className="rounded-md border border-[#3d3a37] bg-[#211f1c] px-2 py-1 text-[11px] text-zinc-200 focus:border-[#81b64c] focus:outline-none"
                  />
                  <span className="text-[11px] text-zinc-500">to</span>
                  <input
                    type="date"
                    aria-label="To date"
                    value={customToDate}
                    onChange={(e) => setCustomDateRange(customFromDate, e.target.value)}
                    className="rounded-md border border-[#3d3a37] bg-[#211f1c] px-2 py-1 text-[11px] text-zinc-200 focus:border-[#81b64c] focus:outline-none"
                  />
                  {(customFromDate || customToDate) && (
                    <button
                      type="button"
                      onClick={() => setDateRangePreset('all')}
                      className="cursor-pointer rounded-md border border-[#3d3a37] bg-[#302e2b] px-2 py-1 text-[11px] text-zinc-300 hover:text-white"
                    >
                      Reset
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {error && (
          <div className="mx-5 mt-3 flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={clearError}
              className="cursor-pointer rounded px-2 py-0.5 text-rose-300 hover:bg-rose-500/20"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Sub-navigation Tabs */}
        <div className="flex items-center gap-1 border-b border-[#3d3a37] bg-[#262421]/60 px-5">
          <button
            type="button"
            onClick={() => setActiveTab('stats')}
            className={`inline-flex cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition ${
              activeTab === 'stats'
                ? 'border-[#81b64c] text-[#9dd066]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Stats & Insights
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition ${
              activeTab === 'history'
                ? 'border-[#81b64c] text-[#9dd066]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Game History ({accountStats?.totalGames ?? syncedGames.length})
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'stats' ? (
            loadingAccountStats ? (
              <div className="space-y-4">
                <SkeletonRows count={6} />
              </div>
            ) : !accountStats || accountStats.totalGames === 0 ? (
              <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-[#3d3a37] bg-[#262421]/60 p-6 text-center">
                <BarChart3 className="h-9 w-9 text-zinc-500" />
                <h3 className="mt-3 text-sm font-semibold text-zinc-200">
                  No Synced Games Found
                </h3>
                <p className="mt-1 max-w-md text-xs text-zinc-400">
                  Link your Chess.com or Lichess account in the left panel, sync your
                  games, or widen your active filters to view analytics.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Top 4 KPI Cards */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl border border-[#3d3a37] bg-[#262421] p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>Total Games</span>
                      <Gamepad2 className="h-4 w-4 text-zinc-400" />
                    </div>
                    <div className="mt-2 text-2xl font-bold text-zinc-100">
                      {accountStats.totalGames}
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-400">
                      {accountStats.wins}W • {accountStats.draws}D • {accountStats.losses}L
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#3d3a37] bg-[#262421] p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>Win Rate</span>
                      <Trophy className="h-4 w-4 text-[#81b64c]" />
                    </div>
                    <div className="mt-2 text-2xl font-bold text-[#9dd066]">
                      {totalWinRate.toFixed(1)}%
                    </div>
                    <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-[#302e2b]">
                      <div
                        style={{
                          width: `${(accountStats.wins / accountStats.totalGames) * 100}%`,
                        }}
                        className="bg-[#81b64c]"
                      />
                      <div
                        style={{
                          width: `${(accountStats.draws / accountStats.totalGames) * 100}%`,
                        }}
                        className="bg-zinc-500"
                      />
                      <div
                        style={{
                          width: `${(accountStats.losses / accountStats.totalGames) * 100}%`,
                        }}
                        className="bg-rose-500"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#3d3a37] bg-[#262421] p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>Avg Review Accuracy</span>
                      <Target className="h-4 w-4 text-sky-400" />
                    </div>
                    <div className="mt-2 text-2xl font-bold text-zinc-100">
                      {accountStats.avgAccuracy != null
                        ? `${accountStats.avgAccuracy.toFixed(1)}%`
                        : '—'}
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-400">
                      Across {accountStats.reviewedCount} reviewed game
                      {accountStats.reviewedCount === 1 ? '' : 's'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#3d3a37] bg-[#262421] p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>{streakLabel}</span>
                      <Flame
                        className={`h-4 w-4 ${
                          streakValue < 0 ? 'text-rose-400' : 'text-amber-400'
                        }`}
                      />
                    </div>
                    <div className={`mt-2 text-2xl font-bold ${streakColor}`}>
                      {streakText}
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-400">
                      Best streak: {accountStats.bestWinStreak} wins
                    </div>
                  </div>
                </div>

                {/* Recent Form */}
                {accountStats.recentForm.length > 0 && (
                  <div className="rounded-xl border border-[#3d3a37] bg-[#262421] p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                        Recent Form (Latest {accountStats.recentForm.length} Games)
                      </h3>
                      <span className="text-[11px] text-zinc-500">Newest on left</span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {accountStats.recentForm.map((res, idx) => (
                        <ResultBadge key={`${res}-${idx}`} result={res} />
                      ))}
                    </div>
                  </div>
                )}

                {/* Rating Progression & Time Control Breakdown */}
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                  <div className="rounded-xl border border-[#3d3a37] bg-[#262421] p-4 xl:col-span-2">
                    <div className="mb-3 flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-[#81b64c]" />
                      <h3 className="text-sm font-semibold text-zinc-100">
                        Rating Progression
                      </h3>
                    </div>
                    <RatingChart
                      points={accountStats.ratingHistory}
                      statsTimeClass={statsTimeClass}
                      byTimeClass={accountStats.byTimeClass}
                    />
                  </div>

                  <div className="rounded-xl border border-[#3d3a37] bg-[#262421] p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-zinc-100">
                        By Time Control
                      </h3>
                      {statsTimeClass !== 'all' && (
                        <button
                          type="button"
                          onClick={() => handleTimeClassSelect('all')}
                          className="cursor-pointer text-[11px] text-[#9dd066] hover:underline"
                        >
                          Show All
                        </button>
                      )}
                    </div>
                    <div className="space-y-2.5">
                      {accountStats.byTimeClass.map((tc) => {
                        const tcWinRate =
                          tc.games > 0 ? (tc.wins / tc.games) * 100 : 0;
                        const isActiveTc = statsTimeClass === tc.timeClass;
                        return (
                          <button
                            key={tc.timeClass}
                            type="button"
                            onClick={() =>
                              handleTimeClassSelect(isActiveTc ? 'all' : tc.timeClass)
                            }
                            className={`w-full cursor-pointer rounded-lg border p-3 text-left transition ${
                              isActiveTc
                                ? 'border-[#81b64c] bg-[#81b64c]/10'
                                : 'border-[#3d3a37]/80 bg-[#211f1c] hover:border-zinc-500'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="flex items-center gap-1.5 text-xs font-semibold capitalize text-zinc-100">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: getSeriesColor(tc.timeClass) }}
                                />
                                {tc.timeClass || 'Other'}
                              </span>
                              <span className="text-xs font-bold text-[#9dd066]">
                                {tc.currentRating != null ? tc.currentRating : '—'}
                                {tc.peakRating != null && (
                                  <span className="ml-1.5 text-[10px] font-normal text-zinc-400">
                                    (peak {tc.peakRating})
                                  </span>
                                )}
                              </span>
                            </div>
                            <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-400">
                              <span>
                                {tc.games} games • {tc.wins}W/{tc.draws}D/{tc.losses}L
                              </span>
                              <span>{tcWinRate.toFixed(0)}%</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* White vs Black Splits */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {[
                    {
                      title: 'Playing as White',
                      swatch: 'border-zinc-300 bg-zinc-100',
                      wins: accountStats.whiteWins,
                      draws: accountStats.whiteDraws,
                      losses: accountStats.whiteLosses,
                      avgAcc: accountStats.avgAccuracyWhite,
                    },
                    {
                      title: 'Playing as Black',
                      swatch: 'border-zinc-500 bg-zinc-800',
                      wins: accountStats.blackWins,
                      draws: accountStats.blackDraws,
                      losses: accountStats.blackLosses,
                      avgAcc: accountStats.avgAccuracyBlack,
                    },
                  ].map((side) => {
                    const total = side.wins + side.draws + side.losses;
                    const pct = total > 0 ? (side.wins / total) * 100 : 0;
                    const { whitePct, drawPct, blackPct } = computeWdlPercents(
                      side.wins,
                      side.draws,
                      side.losses
                    );
                    return (
                      <div
                        key={side.title}
                        className="rounded-xl border border-[#3d3a37] bg-[#262421] p-4"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-3.5 w-3.5 rounded-sm border ${side.swatch}`}
                            />
                            <h3 className="text-sm font-semibold text-zinc-100">
                              {side.title}
                            </h3>
                          </div>
                          <span className="text-xs font-semibold text-[#9dd066]">
                            {pct.toFixed(1)}% win rate
                          </span>
                        </div>
                        <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-[#302e2b]">
                          <div style={{ width: `${whitePct}%` }} className="bg-[#81b64c]" />
                          <div style={{ width: `${drawPct}%` }} className="bg-zinc-500" />
                          <div style={{ width: `${blackPct}%` }} className="bg-rose-500" />
                        </div>
                        <div className="mt-2.5 flex items-center justify-between text-xs text-zinc-400">
                          <span>
                            {total} games ({side.wins}W • {side.draws}D • {side.losses}L)
                          </span>
                          <span>
                            Accuracy:{' '}
                            <strong className="text-zinc-200">
                              {side.avgAcc != null ? `${side.avgAcc.toFixed(1)}%` : '—'}
                            </strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Top Openings by Color */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-[#3d3a37] bg-[#262421] p-4">
                    <h3 className="mb-3 text-sm font-semibold text-zinc-100">
                      Top Openings as White
                    </h3>
                    {accountStats.topOpeningsWhite.length === 0 ? (
                      <p className="text-xs text-zinc-500">No White games yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {accountStats.topOpeningsWhite.map((op, i) => (
                          <OpeningStatRow
                            key={`${op.eco}-${op.opening}-${i}`}
                            stat={op}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-[#3d3a37] bg-[#262421] p-4">
                    <h3 className="mb-3 text-sm font-semibold text-zinc-100">
                      Top Openings as Black
                    </h3>
                    {accountStats.topOpeningsBlack.length === 0 ? (
                      <p className="text-xs text-zinc-500">No Black games yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {accountStats.topOpeningsBlack.map((op, i) => (
                          <OpeningStatRow
                            key={`${op.eco}-${op.opening}-${i}`}
                            stat={op}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          ) : (
            /* Game History Tab */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                  <div className="relative min-w-[220px] max-w-sm flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by opponent, opening, ECO..."
                      className="w-full rounded-lg border border-[#3d3a37] bg-[#262421] py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#81b64c] focus:outline-none"
                    />
                  </div>

                  {/* Result Filter Chips */}
                  <div className="flex items-center rounded-lg border border-[#3d3a37] bg-[#262421] p-0.5">
                    {(['all', 'win', 'draw', 'loss'] as HistoryResultFilter[]).map((rf) => (
                      <button
                        key={rf}
                        type="button"
                        onClick={() => setHistoryResultFilter(rf)}
                        className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium capitalize transition ${
                          historyResultFilter === rf
                            ? 'bg-[#81b64c] font-semibold text-[#1a1816]'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {rf}
                      </button>
                    ))}
                  </div>

                  {/* Color Filter Chips */}
                  <div className="flex items-center rounded-lg border border-[#3d3a37] bg-[#262421] p-0.5">
                    {(['both', 'white', 'black'] as HistoryColorFilter[]).map((cf) => (
                      <button
                        key={cf}
                        type="button"
                        onClick={() => setHistoryColorFilter(cf)}
                        className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium capitalize transition ${
                          historyColorFilter === cf
                            ? 'bg-[#81b64c] font-semibold text-[#1a1816]'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {cf}
                      </button>
                    ))}
                  </div>

                  {/* Reviewed Only Toggle */}
                  <button
                    type="button"
                    onClick={() => setHistoryReviewedOnly((v) => !v)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                      historyReviewedOnly
                        ? 'border-[#81b64c] bg-[#81b64c]/15 text-[#9dd066]'
                        : 'border-[#3d3a37] bg-[#262421] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Reviewed Only
                  </button>
                </div>

                <span className="text-xs text-zinc-400">
                  Showing{' '}
                  <strong className="text-zinc-200">{filteredSyncedGames.length}</strong>{' '}
                  of {accountStats?.totalGames ?? syncedGames.length} games
                  {hasMoreSyncedGames ? ` (loaded ${syncedGames.length})` : ''}
                </span>
              </div>

              {loadingSyncedGames ? (
                <SkeletonRows count={6} />
              ) : filteredSyncedGames.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#3d3a37] bg-[#262421]/60 p-8 text-center text-xs text-zinc-500">
                  No synced games match the current filters.
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredSyncedGames.map((game) => {
                    const user = accountUsernameMap.get(game.accountId) ?? '';
                    const isWhite = user ? game.white.toLowerCase() === user : true;
                    const userWon =
                      (isWhite && game.result === '1-0') ||
                      (!isWhite && game.result === '0-1');
                    const isDraw = game.result === '1/2-1/2';
                    const userAcc = isWhite ? game.whiteAccuracy : game.blackAccuracy;

                    return (
                      <div
                        key={game.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3d3a37] bg-[#262421] px-4 py-3 transition hover:border-zinc-500"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                userWon
                                  ? 'bg-[#81b64c]/20 text-[#9dd066]'
                                  : isDraw
                                  ? 'bg-zinc-700 text-zinc-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {userWon ? 'Win' : isDraw ? 'Draw' : 'Loss'}
                            </span>
                            <span className="text-xs font-semibold text-zinc-100">
                              {game.white} ({game.whiteElo ?? '?'}) vs {game.black} (
                              {game.blackElo ?? '?'})
                            </span>
                            <span className="rounded bg-[#302e2b] px-1.5 py-0.5 text-[10px] capitalize text-zinc-400">
                              {game.timeClass}
                            </span>
                            {game.hasReview && userAcc != null && (
                              <span className="inline-flex items-center gap-1 rounded bg-[#81b64c]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#9dd066]">
                                <CheckCircle2 className="h-3 w-3" />
                                {userAcc.toFixed(1)}%
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                            <span>{formatEpochDate(game.playedAt)}</span>
                            {game.openingName && (
                              <>
                                <span>•</span>
                                <span className="truncate">
                                  {game.eco ? `${game.eco} ` : ''}
                                  {game.openingName}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleReviewGame(game.id)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#81b64c] px-3 py-1.5 text-xs font-semibold text-[#1a1816] transition hover:bg-[#91c75b]"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            Review
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAnalyzeGame(game)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#3d3a37] bg-[#302e2b] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Analyze
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {hasMoreSyncedGames && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        disabled={loadingMoreSyncedGames}
                        onClick={() => loadMoreSyncedGames()}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#3d3a37] bg-[#262421] px-4 py-2 text-xs font-medium text-zinc-200 transition hover:border-[#81b64c] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {loadingMoreSyncedGames && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#81b64c]" />
                        )}
                        {loadingMoreSyncedGames ? 'Loading more games...' : 'Load More Games'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
