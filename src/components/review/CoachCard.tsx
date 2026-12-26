import React from 'react';
import {
  CheckCircle2,
  Eye,
  GraduationCap,
  Lightbulb,
  RotateCcw,
} from 'lucide-react';
import { CLASSIFICATION_META } from '@/core/classificationMeta';
import { formatScoreDetailed } from '@/core/evalUtils';
import type { ReviewedMove } from '@/core/types';

interface CoachCardProps {
  move: ReviewedMove | null;
  retryMode: boolean;
  retryStatus: 'prompt' | 'correct' | 'wrong' | 'revealed';
  retryFeedback: string | null;
  showBestMoveOnBoard: boolean;
  onToggleBestMoveOnBoard: () => void;
  onStartRetry: () => void;
  onRevealRetry: () => void;
  onNextRetry: () => void;
  onExitRetry: () => void;
}

export const CoachCard: React.FC<CoachCardProps> = ({
  move,
  retryMode,
  retryStatus,
  retryFeedback,
  showBestMoveOnBoard,
  onToggleBestMoveOnBoard,
  onStartRetry,
  onRevealRetry,
  onNextRetry,
  onExitRetry,
}) => {
  if (retryMode) {
    return (
      <div className="rounded-lg border border-[#45423e] bg-[#211f1c] p-3.5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#81b64c] text-white shadow">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-extrabold uppercase tracking-wider text-[#81b64c]">
                Retry Mistake Drill
              </span>
              <button
                type="button"
                onClick={onExitRetry}
                className="text-[12.5px] font-semibold text-[#8b8987] hover:text-white"
              >
                Exit
              </button>
            </div>
            <p
              className={`text-[13px] leading-relaxed font-medium ${
                retryStatus === 'correct'
                  ? 'text-[#95bb4a]'
                  : retryStatus === 'wrong'
                    ? 'text-[#ff8678]'
                    : 'text-[#e5e2dc]'
              }`}
            >
              {retryFeedback}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {retryStatus === 'correct' || retryStatus === 'revealed' ? (
                <button
                  type="button"
                  onClick={onNextRetry}
                  className="inline-flex items-center gap-1.5 rounded bg-[#81b64c] px-3 py-1.5 text-[12.5px] font-bold text-white hover:bg-[#95bb4a]"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Next Mistake
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRevealRetry}
                  className="inline-flex items-center gap-1.5 rounded bg-[#2f2d2a] px-3 py-1.5 text-[12.5px] font-semibold text-[#e2dfd9] hover:bg-[#3d3a37]"
                >
                  <Lightbulb className="h-4 w-4 text-[#f7c045]" />
                  Show Answer
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!move) {
    return (
      <div className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#35322e] text-[#81b64c]">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[14px] font-bold text-white">Coach Ready</div>
            <div className="text-[13px] text-[#9b9892]">
              Step forward through the game or click any point on the eval graph.
            </div>
          </div>
        </div>
      </div>
    );
  }

  const meta = CLASSIFICATION_META[move.classification];

  return (
    <div className="rounded-lg border border-[#3d3a37] bg-[#211f1c] p-3.5 shadow-sm">
      <div className="flex items-start gap-3">
        {/* Coach / Badge Avatar */}
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-black shadow"
          style={{
            backgroundColor: meta.colorHex,
            color: meta.textColorHex,
          }}
        >
          {meta.glyph}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[14px] font-extrabold text-white">
              {move.coachTitle}
            </span>
            <span className="shrink-0 rounded bg-[#2f2d2a] px-2 py-0.5 text-[12px] font-bold text-[#e2dfd9] tabular-nums">
              {formatScoreDetailed(move.evalAfter)}
            </span>
          </div>

          <p className="mt-1 text-[13px] leading-relaxed text-[#cfccc5]">
            {move.coachExplanation}
          </p>

          {/* Best Continuation & Actions */}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {move.bestMoveSan && meta.isMistakeOrWorse && (
              <button
                type="button"
                onClick={onToggleBestMoveOnBoard}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
                  showBestMoveOnBoard
                    ? 'bg-[#81b64c]/20 text-[#95bb4a]'
                    : 'bg-[#2f2d2a] text-[#bababa] hover:text-white'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Best: {move.bestMoveSan}
              </button>
            )}
            {meta.isMistakeOrWorse && move.bestMoveUci && (
              <button
                type="button"
                onClick={onStartRetry}
                className="inline-flex items-center gap-1.5 rounded bg-[#35322e] px-3 py-1.5 text-[12.5px] font-bold text-white transition-colors hover:bg-[#45423e]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#81b64c]" />
                Retry Mistake
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
