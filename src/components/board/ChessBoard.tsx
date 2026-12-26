import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Chess } from 'chess.js';
import { ChessPieceSvg } from '@/assets/pieces';
import { ANIMATION_DURATIONS, BOARD_THEMES } from '@/core/themes';
import type {
  AnimationSpeed,
  BoardShape,
  BoardThemeId,
  Color,
  MoveClassification,
  PieceSetId,
  PieceSymbol,
  Square,
  TrackedPiece,
} from '@/core/types';
import { AnnotationLayer } from './AnnotationLayer';
import { MoveBadge } from './MoveBadge';
import { PromotionPicker } from './PromotionPicker';
import {
  coordsToSquare,
  FILES,
  getShapeColorFromEvent,
  HIGHLIGHT_FILL,
  isLightSquare,
  RANKS,
  squareToCoords,
} from './boardUtils';

interface ChessBoardProps {
  fen: string;
  pieces: TrackedPiece[];
  orientation: Color;
  lastMove: { from: Square; to: Square } | null;
  animateTransition: boolean;
  lastCaptured: { piece: TrackedPiece; key: number } | null;
  persistedShapes: BoardShape[];
  transientShapes: BoardShape[];
  engineShapes?: BoardShape[];
  moveBadge?: { square: Square; classification: MoveClassification } | null;
  interactive?: boolean;
  playerColor?: Color | null;
  queuedPremove?: { from: Square; to: Square } | null;
  onSetPremove?: (move: { from: Square; to: Square } | null) => void;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  animationSpeed: AnimationSpeed;
  showCoordinates: boolean;
  showLegalMoves: boolean;
  highlightLastMove: boolean;
  sizePx: number;
  onMove: (
    from: Square,
    to: Square,
    promotion?: PieceSymbol,
    animate?: boolean
  ) => boolean;
  onToggleTransientShape: (shape: BoardShape) => void;
  onClearTransientShapes: () => void;
}

interface PendingPromotion {
  from: Square;
  to: Square;
  color: Color;
  animate: boolean;
}

interface DragState {
  pieceId: string;
  from: Square;
  color: Color;
  type: PieceSymbol;
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
}

interface RightDragState {
  from: Square;
  pointerId: number;
  color: BoardShape['color'];
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  pieces,
  orientation,
  lastMove,
  animateTransition,
  lastCaptured,
  persistedShapes,
  transientShapes,
  engineShapes = [],
  moveBadge = null,
  interactive = true,
  playerColor = null,
  queuedPremove = null,
  onSetPremove,
  boardTheme,
  pieceSet,
  animationSpeed,
  showCoordinates,
  showLegalMoves,
  highlightLastMove,
  sizePx,
  onMove,
  onToggleTransientShape,
  onClearTransientShapes,
}) => {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragLayerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  const rightDragRef = useRef<RightDragState | null>(null);

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [draggingPieceId, setDraggingPieceId] = useState<string | null>(null);
  const [hoverSquare, setHoverSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] =
    useState<PendingPromotion | null>(null);
  const [fadingCapture, setFadingCapture] = useState<{
    piece: TrackedPiece;
    key: number;
  } | null>(null);

  const theme = BOARD_THEMES[boardTheme] ?? BOARD_THEMES.green;
  const animMs = ANIMATION_DURATIONS[animationSpeed] ?? 150;

  // Trigger brief capture fade-out ghost when a piece is captured
  useEffect(() => {
    if (!lastCaptured) {
      setFadingCapture(null);
      return;
    }
    setFadingCapture(lastCaptured);
    const timer = window.setTimeout(() => {
      setFadingCapture(null);
    }, 140);
    return () => window.clearTimeout(timer);
  }, [lastCaptured]);

  // Clear selection & pending promo when FEN changes externally
  useEffect(() => {
    setSelectedSquare(null);
    setPendingPromotion(null);
  }, [fen]);

  const chess = useMemo(() => new Chess(fen), [fen]);
  const turn = chess.turn() as Color;
  const inCheck = chess.inCheck();

  const checkedKingSquare = useMemo(() => {
    if (!inCheck) return null;
    const king = pieces.find((p) => p.type === 'k' && p.color === turn);
    return king?.square ?? null;
  }, [inCheck, pieces, turn]);

  const activeSourceSquare = useMemo(() => {
    if (draggingPieceId) {
      return pieces.find((p) => p.id === draggingPieceId)?.square ?? null;
    }
    return selectedSquare;
  }, [draggingPieceId, pieces, selectedSquare]);

  const legalTargetsMap = useMemo(() => {
    const map = new Map<Square, { isCapture: boolean; isPromotion: boolean }>();
    if (!activeSourceSquare) return map;
    const moves = chess.moves({
      square: activeSourceSquare,
      verbose: true,
    });
    for (const m of moves) {
      const to = m.to as Square;
      const existing = map.get(to);
      map.set(to, {
        isCapture:
          Boolean(m.captured) ||
          m.flags.includes('e') ||
          Boolean(existing?.isCapture),
        isPromotion: Boolean(m.promotion) || Boolean(existing?.isPromotion),
      });
    }
    return map;
  }, [chess, activeSourceSquare]);

  const clientPointToSquare = useCallback(
    (clientX: number, clientY: number): Square | null => {
      const el = boardRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return null;
      }
      const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
      const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
      return coordsToSquare(col, row, orientation);
    },
    [orientation]
  );

  const attemptMove = useCallback(
    (from: Square, to: Square, animate: boolean): boolean => {
      if (from === to) return false;
      const moves = chess.moves({ square: from, verbose: true });
      const matching = moves.filter((m) => m.to === to);
      if (matching.length === 0) return false;

      if (matching.some((m) => Boolean(m.promotion))) {
        const piece = pieces.find((p) => p.square === from);
        setPendingPromotion({
          from,
          to,
          color: piece?.color ?? turn,
          animate,
        });
        setSelectedSquare(null);
        return true;
      }

      setSelectedSquare(null);
      return onMove(from, to, undefined, animate);
    },
    [chess, onMove, pieces, turn]
  );

  const positionDragNode = useCallback((clientX: number, clientY: number) => {
    const boardEl = boardRef.current;
    const dragEl = dragLayerRef.current;
    if (!boardEl || !dragEl) return;
    const rect = boardEl.getBoundingClientRect();
    const sqSize = rect.width / 8;
    const x = clientX - rect.left - sqSize / 2;
    const y = clientY - rect.top - sqSize / 2;
    dragEl.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.12)`;
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (pendingPromotion) return;
      const sq = clientPointToSquare(e.clientX, e.clientY);
      if (!sq) return;

      // Right-click: cancel queued premove if active, or start annotation
      if (e.button === 2) {
        e.preventDefault();
        if (queuedPremove && onSetPremove) {
          onSetPremove(null);
          setSelectedSquare(null);
          return;
        }
        boardRef.current?.setPointerCapture(e.pointerId);
        rightDragRef.current = {
          from: sq,
          pointerId: e.pointerId,
          color: getShapeColorFromEvent(e, 'arrow'),
        };
        return;
      }

      if (e.button !== 0 || !interactive) return;

      // Left-click clears transient right-click annotations (Chess.com behavior)
      onClearTransientShapes();

      const pieceOnSq = pieces.find((p) => p.square === sq);
      const isPremovePhase =
        playerColor !== null && turn !== playerColor && Boolean(onSetPremove);

      if (isPremovePhase) {
        if (selectedSquare && selectedSquare !== sq) {
          onSetPremove?.({ from: selectedSquare, to: sq });
          setSelectedSquare(null);
          return;
        }
        if (pieceOnSq && pieceOnSq.color === playerColor) {
          boardRef.current?.setPointerCapture(e.pointerId);
          dragStateRef.current = {
            pieceId: pieceOnSq.id,
            from: sq,
            color: pieceOnSq.color,
            type: pieceOnSq.type,
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            moved: false,
          };
          setDraggingPieceId(pieceOnSq.id);
          setHoverSquare(sq);
          requestAnimationFrame(() => {
            positionDragNode(e.clientX, e.clientY);
          });
        } else {
          setSelectedSquare(null);
          onSetPremove?.(null);
        }
        return;
      }

      // If a square is already selected and user clicks a legal target, execute click-move
      if (selectedSquare && selectedSquare !== sq) {
        if (legalTargetsMap.has(sq)) {
          attemptMove(selectedSquare, sq, true);
          return;
        }
      }

      const movableColor = playerColor ?? turn;

      // If clicking a piece of the side to move, start drag & select
      if (pieceOnSq && pieceOnSq.color === turn && pieceOnSq.color === movableColor) {
        boardRef.current?.setPointerCapture(e.pointerId);
        dragStateRef.current = {
          pieceId: pieceOnSq.id,
          from: sq,
          color: pieceOnSq.color,
          type: pieceOnSq.type,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          moved: false,
        };
        setDraggingPieceId(pieceOnSq.id);
        setHoverSquare(sq);
        requestAnimationFrame(() => {
          positionDragNode(e.clientX, e.clientY);
        });
      } else {
        setSelectedSquare(null);
      }
    },
    [
      attemptMove,
      clientPointToSquare,
      interactive,
      legalTargetsMap,
      onClearTransientShapes,
      onSetPremove,
      pendingPromotion,
      pieces,
      playerColor,
      positionDragNode,
      queuedPremove,
      selectedSquare,
      turn,
    ]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (rightDragRef.current && e.pointerId === rightDragRef.current.pointerId) {
        // Do not render preview while dragging; annotation appears cleanly on mouse lift
        return;
      }

      const drag = dragStateRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;

      if (!drag.moved) {
        const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
        if (dist > 4) {
          drag.moved = true;
        }
      }

      positionDragNode(e.clientX, e.clientY);
      const sq = clientPointToSquare(e.clientX, e.clientY);
      setHoverSquare((prev) => (prev === sq ? prev : sq));
    },
    [clientPointToSquare, positionDragNode]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Finish right-click annotation on mouse lift
      if (rightDragRef.current && e.pointerId === rightDragRef.current.pointerId) {
        const rDrag = rightDragRef.current;
        rightDragRef.current = null;
        try {
          boardRef.current?.releasePointerCapture(e.pointerId);
        } catch {
          // ignore if not captured
        }
        const targetSq = clientPointToSquare(e.clientX, e.clientY);
        if (targetSq) {
          if (targetSq === rDrag.from) {
            onToggleTransientShape({
              kind: 'highlight',
              from: targetSq,
              color: getShapeColorFromEvent(e, 'highlight'),
            });
          } else {
            onToggleTransientShape({
              kind: 'arrow',
              from: rDrag.from,
              to: targetSq,
              color: getShapeColorFromEvent(e, 'arrow'),
            });
          }
        }
        return;
      }

      const drag = dragStateRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      dragStateRef.current = null;
      setDraggingPieceId(null);
      setHoverSquare(null);
      try {
        boardRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const targetSq = clientPointToSquare(e.clientX, e.clientY);

      // Click without dragging
      if (!drag.moved && targetSq === drag.from) {
        setSelectedSquare((prev) => (prev === drag.from ? null : drag.from));
        return;
      }

      const isPremovePhase =
        playerColor !== null && turn !== playerColor && Boolean(onSetPremove);
      if (isPremovePhase) {
        if (targetSq && targetSq !== drag.from) {
          onSetPremove?.({ from: drag.from, to: targetSq });
        }
        setSelectedSquare(null);
        return;
      }

      if (targetSq && targetSq !== drag.from && legalTargetsMap.has(targetSq)) {
        // Drag-drop completes without sliding animation (avoids double-bounce!)
        attemptMove(drag.from, targetSq, false);
      } else {
        // Released on invalid square: keep selected if barely moved, else snap back cleanly
        setSelectedSquare(null);
      }
    },
    [
      attemptMove,
      clientPointToSquare,
      legalTargetsMap,
      onSetPremove,
      onToggleTransientShape,
      playerColor,
      turn,
    ]
  );

  // Merge persisted node shapes and transient user shapes
  const allShapes = useMemo(() => {
    return [...persistedShapes, ...transientShapes];
  }, [persistedShapes, transientShapes]);

  const highlightBySquare = useMemo(() => {
    const map = new Map<Square, BoardShape['color']>();
    for (const s of engineShapes) {
      if (s.kind === 'highlight') {
        map.set(s.from, s.color);
      }
    }
    for (const s of allShapes) {
      if (s.kind === 'highlight') {
        map.set(s.from, s.color);
      }
    }
    return map;
  }, [allShapes, engineShapes]);

  const pieceSquareSet = useMemo(() => {
    const map = new Map<Square, Color>();
    for (const p of pieces) {
      map.set(p.square, p.color);
    }
    return map;
  }, [pieces]);

  const orderedRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
  const orderedFiles = orientation === 'w' ? FILES : [...FILES].reverse();

  const draggedPiece = draggingPieceId
    ? pieces.find((p) => p.id === draggingPieceId) ?? null
    : null;

  const coordFontSize = Math.max(10, Math.round(sizePx / 54));

  return (
    <div
      ref={boardRef}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`relative select-none overflow-hidden rounded-[4px] shadow-[0_8px_28px_rgba(0,0,0,0.45)] ${
        draggingPieceId ? 'cursor-grabbing' : ''
      }`}
      style={{
        width: sizePx,
        height: sizePx,
        touchAction: 'none',
      }}
    >
      {/* 8x8 Square Grid */}
      <div className="grid h-full w-full grid-cols-8 grid-rows-8">
        {orderedRanks.map((rank, rowIdx) =>
          orderedFiles.map((file, colIdx) => {
            const sq = `${file}${rank}` as Square;
            const light = isLightSquare(sq);
            const isLastMoveSq =
              highlightLastMove &&
              lastMove !== null &&
              (lastMove.from === sq || lastMove.to === sq);
            const isSelected = activeSourceSquare === sq;
            const customHighlight = highlightBySquare.get(sq);
            const isDragTarget =
              Boolean(draggingPieceId) &&
              hoverSquare === sq &&
              sq !== activeSourceSquare;
            const legalInfo = legalTargetsMap.get(sq);

            let bg = light ? theme.light : theme.dark;
            if (isLastMoveSq) {
              bg = light ? theme.lastMoveLight : theme.lastMoveDark;
            }
            if (isSelected) {
              bg = light ? theme.selectedLight : theme.selectedDark;
            }

            const coordColor = light ? theme.dark : theme.light;
            const showRankLabel = showCoordinates && colIdx === 0;
            const showFileLabel = showCoordinates && rowIdx === 7;
            const movableColor = playerColor ?? turn;
            const movableHere =
              interactive && pieceSquareSet.get(sq) === movableColor;
            const isPremoveSq =
              queuedPremove !== null &&
              (queuedPremove.from === sq || queuedPremove.to === sq);
            const sqCursor = draggingPieceId
              ? 'cursor-grabbing'
              : legalInfo
                ? 'cursor-pointer'
                : movableHere
                  ? 'cursor-grab'
                  : '';

            return (
              <div
                key={sq}
                className={`relative h-full w-full ${sqCursor}`}
                style={{ backgroundColor: bg }}
              >
                {/* Queued Premove Highlight */}
                {isPremoveSq && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{ backgroundColor: 'rgba(235, 77, 75, 0.52)' }}
                  />
                )}

                {/* Right-click square highlight */}
                {customHighlight && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{ backgroundColor: HIGHLIGHT_FILL[customHighlight] }}
                  />
                )}

                {/* King in check radial glow */}
                {checkedKingSquare === sq && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(255,0,0,0.92) 0%, rgba(231,0,0,0.55) 45%, rgba(169,0,0,0) 76%)',
                    }}
                  />
                )}

                {/* Chess.com white inner border on hovered square during drag */}
                {isDragTarget && (
                  <div
                    className="pointer-events-none absolute inset-0 z-10"
                    style={{
                      boxShadow: 'inset 0 0 0 4px rgba(255, 255, 255, 0.65)',
                    }}
                  />
                )}

                {/* Coordinates tucked inside edge squares */}
                {showRankLabel && (
                  <span
                    className="pointer-events-none absolute left-[3px] top-[2px] z-10 font-bold leading-none"
                    style={{ color: coordColor, fontSize: coordFontSize }}
                  >
                    {rank}
                  </span>
                )}
                {showFileLabel && (
                  <span
                    className="pointer-events-none absolute bottom-[2px] right-[4px] z-10 font-bold leading-none"
                    style={{ color: coordColor, fontSize: coordFontSize }}
                  >
                    {file}
                  </span>
                )}

                {/* Legal Move Dots / Capture Rings */}
                {showLegalMoves && legalInfo && (
                  <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                    {legalInfo.isCapture ? (
                      <div
                        className="h-[88%] w-[88%] rounded-full"
                        style={{
                          border: `${Math.max(4, Math.round(sizePx / 95))}px solid rgba(0, 0, 0, 0.16)`,
                        }}
                      />
                    ) : (
                      <div
                        className="h-[32%] w-[32%] rounded-full"
                        style={{ backgroundColor: 'rgba(0, 0, 0, 0.16)' }}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Capture Fade-Out Ghost */}
      {fadingCapture && (
        <div
          key={`ghost-${fadingCapture.key}`}
          className="pointer-events-none absolute left-0 top-0 z-10 h-[12.5%] w-[12.5%] p-[3px] opacity-0 transition-opacity duration-150"
          style={{
            transform: (() => {
              const { col, row } = squareToCoords(
                fadingCapture.piece.square,
                orientation
              );
              return `translate3d(${col * 100}%, ${row * 100}%, 0)`;
            })(),
          }}
        >
          <ChessPieceSvg
            color={fadingCapture.piece.color}
            type={fadingCapture.piece.type}
            pieceSet={pieceSet}
          />
        </div>
      )}

      {/* Piece Layer — keyed by stable piece ID for smooth GPU slides */}
      <div className="pointer-events-none absolute inset-0 z-20">
        {pieces.map((p) => {
          if (p.id === draggingPieceId) return null;
          const { col, row } = squareToCoords(p.square, orientation);
          const isLastMovedPiece =
            lastMove !== null && p.square === lastMove.to;
          return (
            <div
              key={p.id}
              className="absolute left-0 top-0 h-[12.5%] w-[12.5%] p-[3px]"
              style={{
                transform: `translate3d(${col * 100}%, ${row * 100}%, 0)`,
                transition:
                  animateTransition && animMs > 0
                    ? `transform ${animMs}ms cubic-bezier(0.2, 0.8, 0.2, 1)`
                    : 'none',
                zIndex: isLastMovedPiece ? 25 : 20,
                willChange: 'transform',
              }}
            >
              <ChessPieceSvg
                color={p.color}
                type={p.type}
                pieceSet={pieceSet}
              />
            </div>
          );
        })}
      </div>

      {/* Active Dragged Piece Layer (60/120fps direct DOM transform) */}
      {draggedPiece && (
        <div
          ref={dragLayerRef}
          className="pointer-events-none absolute left-0 top-0 z-40 h-[12.5%] w-[12.5%] p-[2px]"
          style={{
            willChange: 'transform',
            filter: 'drop-shadow(0 12px 16px rgba(0, 0, 0, 0.55))',
          }}
        >
          <ChessPieceSvg
            color={draggedPiece.color}
            type={draggedPiece.type}
            pieceSet={pieceSet}
          />
        </div>
      )}

      {/* SVG Arrows Overlay */}
      <AnnotationLayer
        shapes={allShapes}
        engineShapes={engineShapes}
        orientation={orientation}
      />

      {/* Move Classification Badge (Game Review) */}
      {moveBadge && (
        <MoveBadge
          square={moveBadge.square}
          classification={moveBadge.classification}
          orientation={orientation}
          boardSizePx={sizePx}
        />
      )}

      {/* Promotion Picker */}
      {pendingPromotion && (
        <PromotionPicker
          square={pendingPromotion.to}
          color={pendingPromotion.color}
          orientation={orientation}
          pieceSet={pieceSet}
          onSelect={(promo) => {
            const p = pendingPromotion;
            setPendingPromotion(null);
            onMove(p.from, p.to, promo, p.animate);
          }}
          onCancel={() => setPendingPromotion(null)}
        />
      )}
    </div>
  );
};
