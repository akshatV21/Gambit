import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { ChessPieceSvg } from '@/assets/pieces';
import type { Color, PieceSetId, PieceSymbol, Square } from '@/core/types';
import { squareToCoords } from './boardUtils';

interface PromotionPickerProps {
  square: Square;
  color: Color;
  orientation: Color;
  pieceSet: PieceSetId;
  onSelect: (piece: PieceSymbol) => void;
  onCancel: () => void;
}

const PROMO_ORDER: Exclude<PieceSymbol, 'p' | 'k'>[] = ['q', 'n', 'r', 'b'];

export const PromotionPicker: React.FC<PromotionPickerProps> = ({
  square,
  color,
  orientation,
  pieceSet,
  onSelect,
  onCancel,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const { col, row } = squareToCoords(square, orientation);
  const opensDownward = row === 0;
  const pieces = opensDownward ? PROMO_ORDER : [...PROMO_ORDER].reverse();

  return (
    <div
      className="absolute inset-0 z-40 bg-black/35"
      onPointerDown={(e) => {
        e.stopPropagation();
        onCancel();
      }}
    >
      <div
        className="absolute flex flex-col overflow-hidden rounded-md bg-[#ffffff] shadow-[0_12px_32px_rgba(0,0,0,0.65)] ring-1 ring-black/25"
        style={{
          left: `${col * 12.5}%`,
          width: '12.5%',
          ...(opensDownward
            ? { top: '0%' }
            : { bottom: '0%' }),
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {!opensDownward && (
          <button
            type="button"
            onClick={onCancel}
            className="flex h-7 w-full items-center justify-center bg-[#f1f1f1] text-[#555] transition-colors hover:bg-[#e2e2e2] hover:text-[#111]"
            title="Cancel promotion (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        {pieces.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onSelect(p)}
            className="aspect-square w-full p-1 transition-colors hover:bg-[#dfe9d4]"
            title={`Promote to ${p.toUpperCase()}`}
          >
            <ChessPieceSvg color={color} type={p} pieceSet={pieceSet} />
          </button>
        ))}

        {opensDownward && (
          <button
            type="button"
            onClick={onCancel}
            className="flex h-7 w-full items-center justify-center bg-[#f1f1f1] text-[#555] transition-colors hover:bg-[#e2e2e2] hover:text-[#111]"
            title="Cancel promotion (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
};
