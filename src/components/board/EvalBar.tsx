import React from 'react';
import { formatScoreShort, scoreToWhitePercent } from '@/core/evalUtils';
import type { Color, EngineScore } from '@/core/types';

interface EvalBarProps {
  /** Material balance fallback in pawns when engine is paused */
  evalPawns: number;
  /** Live engine evaluation score (White's perspective) */
  engineScore?: EngineScore | null;
  isCheckmate?: boolean;
  turn?: Color;
  orientation: Color;
  heightPx: number;
}

export const EvalBar: React.FC<EvalBarProps> = ({
  evalPawns,
  engineScore = null,
  isCheckmate = false,
  turn = 'w',
  orientation,
  heightPx,
}) => {
  let whitePercent = 50;
  let label = '0.0';
  let whiteWinning = true;

  if (isCheckmate) {
    const whiteWon = turn === 'b';
    whitePercent = whiteWon ? 100 : 0;
    label = 'M#';
    whiteWinning = whiteWon;
  } else if (engineScore) {
    whitePercent = scoreToWhitePercent(engineScore);
    label = formatScoreShort(engineScore);
    whiteWinning = engineScore.value >= 0;
  } else {
    const clamped = Math.max(-12, Math.min(12, evalPawns));
    whitePercent = 50 + 46 * Math.tanh(clamped / 4.2);
    const abs = Math.abs(evalPawns);
    label = abs === 0 ? '0.0' : abs.toFixed(1);
    whiteWinning = evalPawns >= 0;
  }

  const whiteAtBottom = orientation === 'w';

  return (
    <div
      className="relative flex w-10 shrink-0 flex-col overflow-hidden rounded-[5px] bg-[#403d39] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)] select-none"
      style={{ height: heightPx }}
      title={
        engineScore
          ? `Engine Evaluation: ${label}`
          : 'Material Balance (Turn on Engine for live Stockfish evaluation)'
      }
    >
      {/* White portion */}
      <div
        className="absolute left-0 right-0 bg-[#f0f0ec]"
        style={{
          height: `${whitePercent}%`,
          ...(whiteAtBottom ? { bottom: 0 } : { top: 0 }),
          transition: 'height 500ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />

      {/* Center 0.00 equality marker */}
      <div className="pointer-events-none absolute left-0 right-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-[#8b8987]/35" />

      {/* Winning score label anchored cleanly */}
      {whiteWinning ? (
        <span
          className={`pointer-events-none absolute left-0 right-0 text-center text-[11.5px] font-extrabold tracking-tight text-[#262421] tabular-nums ${
            whiteAtBottom ? 'bottom-1.5' : 'top-1.5'
          }`}
        >
          {label}
        </span>
      ) : (
        <span
          className={`pointer-events-none absolute left-0 right-0 text-center text-[11.5px] font-extrabold tracking-tight text-[#f0f0ec] tabular-nums ${
            whiteAtBottom ? 'top-1.5' : 'bottom-1.5'
          }`}
        >
          {label}
        </span>
      )}
    </div>
  );
};
