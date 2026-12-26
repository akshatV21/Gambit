import React from 'react';
import { ChessPieceSvg } from '@/assets/pieces';
import { formatClockMs } from '@/core/bots';
import type { Color, PieceSetId, PieceSymbol } from '@/core/types';

interface PlayerBarProps {
  name: string;
  elo?: string;
  color: Color;
  isTurn: boolean;
  capturedPieces: PieceSymbol[];
  advantage: number; // positive if THIS player is ahead
  pieceSet: PieceSetId;
  widthPx: number;
  clockMs?: number | null;
  showClock?: boolean;
  botAvatar?: { emoji: string; accent: string } | null;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
  name,
  elo,
  color,
  isTurn,
  capturedPieces,
  advantage,
  pieceSet,
  widthPx,
  clockMs = null,
  showClock = false,
  botAvatar = null,
}) => {
  const capturedColor: Color = color === 'w' ? 'b' : 'w';
  const isLowTime = clockMs !== null && clockMs < 20_000;

  return (
    <div
      className="flex h-11 shrink-0 items-center justify-between px-0.5 select-none"
      style={{ width: widthPx }}
    >
      <div className="flex min-w-0 items-center gap-3">
        {/* Chess.com-style square avatar */}
        {botAvatar ? (
          <div
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[5px] border border-white/15 text-lg shadow-sm"
            style={{ backgroundColor: botAvatar.accent }}
          >
            <span>{botAvatar.emoji}</span>
            {isTurn && (
              <span
                className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#302e2b] bg-[#81b64c]"
                title="Side to move"
              />
            )}
          </div>
        ) : (
          <div
            className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[5px] border text-xs font-bold shadow-sm ${
              color === 'w'
                ? 'border-[#d6d3cb] bg-[#eceae4] text-[#262421]'
                : 'border-[#4a4743] bg-[#262421] text-[#e5e2dc]'
            }`}
          >
            <div className="h-6 w-6">
              <ChessPieceSvg color={color} type="k" pieceSet={pieceSet} />
            </div>
            {isTurn && (
              <span
                className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#302e2b] bg-[#81b64c]"
                title="Side to move"
              />
            )}
          </div>
        )}

        {/* Name + Elo + Captured Pieces */}
        <div className="flex min-w-0 flex-col justify-center">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-bold leading-tight text-white">
              {name || (color === 'w' ? 'White' : 'Black')}
            </span>
            {elo && (
              <span className="text-[13px] font-medium text-[#bababa] tabular-nums">
                ({elo})
              </span>
            )}
          </div>

          {(capturedPieces.length > 0 || advantage > 0) && (
            <div className="mt-0.5 flex items-center gap-1">
              <div className="flex items-center -space-x-1">
                {capturedPieces.map((p, idx) => (
                  <div key={`${p}-${idx}`} className="h-4 w-4 opacity-95">
                    <ChessPieceSvg
                      color={capturedColor}
                      type={p}
                      pieceSet={pieceSet}
                    />
                  </div>
                ))}
              </div>
              {advantage > 0 && (
                <span className="ml-1 text-[12.5px] font-bold text-[#bababa] tabular-nums">
                  +{advantage}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Digital Clock or Turn Pill */}
      {showClock && clockMs !== null ? (
        <div
          className={`min-w-[84px] rounded-[5px] px-3 py-1.5 text-right text-[16px] font-extrabold tracking-tight tabular-nums transition-colors ${
            isTurn
              ? isLowTime
                ? 'bg-[#ca3431] text-white shadow-sm'
                : 'bg-[#ffffff] text-[#262421] shadow-sm'
              : 'bg-[#262421] text-[#8b8987]'
          }`}
        >
          {formatClockMs(clockMs)}
        </div>
      ) : (
        <div
          className={`rounded-[5px] px-3 py-1 text-[12.5px] font-bold tabular-nums transition-colors ${
            isTurn
              ? 'bg-[#ffffff] text-[#262421] shadow-sm'
              : 'bg-[#262421] text-[#8b8987]'
          }`}
        >
          {color === 'w' ? 'White' : 'Black'}
        </div>
      )}
    </div>
  );
};
