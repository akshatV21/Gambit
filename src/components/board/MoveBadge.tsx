import React from 'react';
import { CLASSIFICATION_META } from '@/core/classificationMeta';
import type { Color, MoveClassification, Square } from '@/core/types';
import { squareToCoords } from './boardUtils';

interface MoveBadgeProps {
  square: Square;
  classification: MoveClassification;
  orientation: Color;
  boardSizePx: number;
}

export const MoveBadge: React.FC<MoveBadgeProps> = ({
  square,
  classification,
  orientation,
  boardSizePx,
}) => {
  const meta = CLASSIFICATION_META[classification];
  if (!meta) return null;

  const { col, row } = squareToCoords(square, orientation);
  const badgePx = Math.max(18, Math.round(boardSizePx / 25));
  const sqSize = boardSizePx / 8;

  // Position on the top-right corner of the destination square (Chess.com style)
  const left = (col + 1) * sqSize - badgePx * 0.72;
  const top = row * sqSize - badgePx * 0.18;

  return (
    <div
      key={`${square}-${classification}`}
      className="pointer-events-none absolute z-35 flex items-center justify-center rounded-full font-black shadow-[0_2px_8px_rgba(0,0,0,0.55)] ring-2 ring-white/95"
      style={{
        left: Math.max(2, Math.min(boardSizePx - badgePx - 2, left)),
        top: Math.max(2, Math.min(boardSizePx - badgePx - 2, top)),
        width: badgePx,
        height: badgePx,
        backgroundColor: meta.colorHex,
        color: meta.textColorHex,
        fontSize:
          meta.glyph.length > 1
            ? Math.max(9, Math.round(badgePx * 0.48))
            : Math.max(10, Math.round(badgePx * 0.56)),
        animation: 'badgePop 220ms cubic-bezier(0.34, 1.56, 0.64, 1)',
      }}
      title={meta.label}
    >
      {meta.glyph}
    </div>
  );
};
