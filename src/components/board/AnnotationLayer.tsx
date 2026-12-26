import React from 'react';
import type { BoardShape, Color, ShapeColor, Square } from '@/core/types';
import { ARROW_FILL, squareToCoords } from './boardUtils';

interface AnnotationLayerProps {
  shapes: BoardShape[];
  engineShapes?: BoardShape[];
  orientation: Color;
}

function squareCenter(square: Square, orientation: Color): { x: number; y: number } {
  const { col, row } = squareToCoords(square, orientation);
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

function isKnightDelta(
  from: Square,
  to: Square,
  orientation: Color
): { isKnight: boolean; mid: { x: number; y: number } } {
  const a = squareToCoords(from, orientation);
  const b = squareToCoords(to, orientation);
  const dx = Math.abs(b.col - a.col);
  const dy = Math.abs(b.row - a.row);
  if ((dx === 1 && dy === 2) || (dx === 2 && dy === 1)) {
    // Chess.com draws the longer leg first, then bends 90 degrees to target
    const midCol = dx === 2 ? b.col : a.col;
    const midRow = dx === 2 ? a.row : b.row;
    return {
      isKnight: true,
      mid: { x: midCol * 100 + 50, y: midRow * 100 + 50 },
    };
  }
  return { isKnight: false, mid: { x: 0, y: 0 } };
}

function renderArrowShape(
  from: Square,
  to: Square,
  color: ShapeColor,
  orientation: Color,
  key: string,
  opacity = 0.92
) {
  if (from === to) return null;
  const start = squareCenter(from, orientation);
  const end = squareCenter(to, orientation);
  const fill = ARROW_FILL[color] ?? ARROW_FILL.orange;

  const { isKnight, mid } = isKnightDelta(from, to, orientation);

  const shaftWidth = 17;
  const headWidth = 42;
  const headLength = 38;
  const startOffset = 22;

  if (isKnight) {
    const dx1 = mid.x - start.x;
    const dy1 = mid.y - start.y;
    const len1 = Math.hypot(dx1, dy1) || 1;
    const ux1 = dx1 / len1;
    const uy1 = dy1 / len1;
    const sx = start.x + ux1 * startOffset;
    const sy = start.y + uy1 * startOffset;

    const dx2 = end.x - mid.x;
    const dy2 = end.y - mid.y;
    const len2 = Math.hypot(dx2, dy2) || 1;
    const ux2 = dx2 / len2;
    const uy2 = dy2 / len2;

    const ex = end.x - ux2 * (headLength - 4);
    const ey = end.y - uy2 * (headLength - 4);
    const tipX = end.x - ux2 * 6;
    const tipY = end.y - uy2 * 6;

    const px = -uy2;
    const py = ux2;
    const baseX = tipX - ux2 * headLength;
    const baseY = tipY - uy2 * headLength;

    const headPoints = `${tipX},${tipY} ${baseX + px * (headWidth / 2)},${
      baseY + py * (headWidth / 2)
    } ${baseX - px * (headWidth / 2)},${baseY - py * (headWidth / 2)}`;

    return (
      <g key={key} opacity={opacity}>
        <path
          d={`M ${sx} ${sy} L ${mid.x} ${mid.y} L ${ex} ${ey}`}
          fill="none"
          stroke={fill}
          strokeWidth={shaftWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polygon points={headPoints} fill={fill} />
      </g>
    );
  }

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  const sx = start.x + ux * startOffset;
  const sy = start.y + uy * startOffset;
  const tipX = end.x - ux * 6;
  const tipY = end.y - uy * 6;
  const baseX = tipX - ux * headLength;
  const baseY = tipY - uy * headLength;
  const halfShaft = shaftWidth / 2;
  const halfHead = headWidth / 2;

  const points = [
    `${sx + px * halfShaft},${sy + py * halfShaft}`,
    `${baseX + px * halfShaft},${baseY + py * halfShaft}`,
    `${baseX + px * halfHead},${baseY + py * halfHead}`,
    `${tipX},${tipY}`,
    `${baseX - px * halfHead},${baseY - py * halfHead}`,
    `${baseX - px * halfShaft},${baseY - py * halfShaft}`,
    `${sx - px * halfShaft},${sy - py * halfShaft}`,
  ].join(' ');

  return <polygon key={key} points={points} fill={fill} opacity={opacity} />;
}

export const AnnotationLayer: React.FC<AnnotationLayerProps> = ({
  shapes,
  engineShapes = [],
  orientation,
}) => {
  const userArrows = shapes.filter((s) => s.kind === 'arrow' && s.to);
  const engArrows = engineShapes.filter((s) => s.kind === 'arrow' && s.to);

  return (
    <svg
      viewBox="0 0 800 800"
      className="pointer-events-none absolute inset-0 z-30 h-full w-full"
    >
      {/* Engine Best-Move / Hover-Preview / Threat arrows rendered underneath user drawings */}
      {engArrows.map((arrow, i) =>
        renderArrowShape(
          arrow.from,
          arrow.to!,
          arrow.color,
          orientation,
          `engine-arrow-${arrow.from}-${arrow.to}-${arrow.color}-${i}`,
          0.78
        )
      )}

      {/* User right-click drawn arrows (rendered on mouse lift) */}
      {userArrows.map((arrow, i) =>
        renderArrowShape(
          arrow.from,
          arrow.to!,
          arrow.color,
          orientation,
          `arrow-${arrow.from}-${arrow.to}-${arrow.color}-${i}`,
          0.92
        )
      )}
    </svg>
  );
};
