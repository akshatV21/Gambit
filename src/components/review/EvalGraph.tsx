import React, { useCallback, useRef } from 'react';
import { CLASSIFICATION_META } from '@/core/classificationMeta';
import type { ReviewedMove } from '@/core/types';

interface EvalGraphProps {
  moves: ReviewedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

export const EvalGraph: React.FC<EvalGraphProps> = ({
  moves,
  currentPly,
  onSelectPly,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const totalPlies = moves.length;
  const width = 360;
  const height = 84;

  const pickPlyFromEvent = useCallback(
    (clientX: number) => {
      const el = svgRef.current;
      if (!el || totalPlies === 0) return;
      const rect = el.getBoundingClientRect();
      const rel = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const ply = Math.round(rel * totalPlies);
      onSelectPly(ply);
    },
    [onSelectPly, totalPlies]
  );

  if (totalPlies === 0) return null;

  // Points: ply 0 starts at 50% (white win pct), then each move's winPctAfter
  const pts: { x: number; y: number; ply: number; move?: ReviewedMove }[] = [
    { x: 0, y: height / 2, ply: 0 },
  ];

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const x = ((i + 1) / totalPlies) * width;
    const y = height - (m.winPctAfter / 100) * height;
    pts.push({ x, y, ply: m.ply, move: m });
  }

  const areaPath = [
    `M 0 ${height}`,
    ...pts.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`),
    `L ${width} ${height}`,
    'Z',
  ].join(' ');

  const linePath = pts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const activeX = (Math.min(currentPly, totalPlies) / totalPlies) * width;

  return (
    <div className="rounded-[5px] border border-[#3d3a37] bg-[#1b1a18] p-1.5 select-none">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className="h-[74px] w-full cursor-pointer overflow-hidden rounded-[3px] bg-[#2a2825]"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          pickPlyFromEvent(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) {
            pickPlyFromEvent(e.clientX);
          }
        }}
        onPointerUp={(e) => {
          draggingRef.current = false;
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
      >
        {/* White advantage area */}
        <path d={areaPath} fill="#eceae4" />

        {/* Equal 0.0 midline */}
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="rgba(130, 128, 122, 0.45)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />

        {/* Crisp curve border */}
        <path
          d={linePath}
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1.2"
        />

        {/* Highlight key moments */}
        {pts.map((p) => {
          if (!p.move) return null;
          const c = p.move.classification;
          if (
            c !== 'brilliant' &&
            c !== 'great' &&
            c !== 'miss' &&
            c !== 'mistake' &&
            c !== 'blunder'
          ) {
            return null;
          }
          const meta = CLASSIFICATION_META[c];
          return (
            <circle
              key={p.ply}
              cx={p.x}
              cy={p.y}
              r={p.ply === currentPly ? 4.2 : 2.8}
              fill={meta.colorHex}
              stroke="#1b1a18"
              strokeWidth="1"
            />
          );
        })}

        {/* Active ply marker */}
        <line
          x1={activeX}
          y1={0}
          x2={activeX}
          y2={height}
          stroke="#81b64c"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
};
