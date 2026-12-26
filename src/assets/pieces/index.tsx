import React from 'react';
import type { Color, PieceSetId, PieceSymbol } from '@/core/types';

export interface PieceProps {
  color: Color;
  type: PieceSymbol;
  pieceSet?: PieceSetId;
  className?: string;
}

/**
 * Neo Piece Set: Faithful Chess.com-inspired sculpted silhouettes with built-in
 * directional lighting (left-side rim highlights + right/underside depth shading).
 */
function renderNeoPiece(color: Color, type: PieceSymbol, uid: string) {
  const isWhite = color === 'w';
  const bodyFill = isWhite ? '#ffffff' : '#565452';
  const shadowFill = isWhite ? '#d3d5da' : '#3a3836';
  const deepShadowFill = isWhite ? '#c3c6cc' : '#2d2b29';
  const highlightFill = isWhite ? '#ffffff' : '#6c6966';
  const stroke = isWhite ? '#312e2b' : '#22201e';
  const innerStroke = isWhite ? '#312e2b' : '#22201e';
  const clipPrefix = `neo-${uid}-${color}-${type}`;

  const pedestalBasePath =
    'M11.6 34.4c0-1.1.9-2 2-2h17.8c1.1 0 2 .9 2 2l.7 3.2c.2 1-.5 1.9-1.5 1.9H12.4c-1 0-1.7-.9-1.5-1.9l.7-3.2z';

  switch (type) {
    case 'p': {
      const headClip = `${clipPrefix}-head`;
      const bodyClip = `${clipPrefix}-body`;
      const baseClip = `${clipPrefix}-base`;
      const bodyPath =
        'M17.2 20.6c-.8.4-1.3 1.2-1.1 2 .2.8.9 1.4 1.8 1.5-1.4 3.1-3.3 6.2-4.3 9.2h17.8c-1-3-2.9-6.1-4.3-9.2.9-.1 1.6-.7 1.8-1.5.2-.8-.3-1.6-1.1-2-1.7.7-3.4 1-5.3 1s-3.6-.3-5.3-1z';
      return (
        <g>
          <defs>
            <clipPath id={headClip}>
              <circle cx="22.5" cy="14.7" r="5.5" />
            </clipPath>
            <clipPath id={bodyClip}>
              <path d={bodyPath} />
            </clipPath>
            <clipPath id={baseClip}>
              <path d={pedestalBasePath} />
            </clipPath>
          </defs>

          {/* Lower waist / skirt */}
          <path d={bodyPath} fill={bodyFill} />
          <g clipPath={`url(#${bodyClip})`}>
            <path
              d="M23.5 20.2c2.2 4 4.1 8.5 5 13.4H33v-14z"
              fill={shadowFill}
            />
            {!isWhite && (
              <path
                d="M13 20.2h4.2c-1 3.6-1.8 8-2.2 13.4H12z"
                fill={highlightFill}
              />
            )}
          </g>
          <path
            d={bodyPath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
            strokeLinejoin="round"
          />

          {/* Pedestal base */}
          <path d={pedestalBasePath} fill={bodyFill} />
          <g clipPath={`url(#${baseClip})`}>
            <path d="M26 32h9v8h-7.5c-.4-3.2-.8-5.8-1.5-8z" fill={shadowFill} />
            <rect x="10" y="37.4" width="25" height="3" fill={deepShadowFill} opacity="0.45" />
            {!isWhite && (
              <path d="M10.5 32.4h6.5v2.2h-6.5z" fill={highlightFill} />
            )}
          </g>
          <path
            d={pedestalBasePath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
            strokeLinejoin="round"
          />

          {/* Plump pawn head */}
          <circle cx="22.5" cy="14.7" r="5.5" fill={bodyFill} />
          <g clipPath={`url(#${headClip})`}>
            <path
              d="M23.8 8.8a6.2 6.2 0 0 1 0 11.8 6.4 6.4 0 0 0 4.8-5.9 6.4 6.4 0 0 0-4.8-5.9z"
              fill={shadowFill}
            />
            {!isWhite && (
              <path
                d="M17.2 14.5a5.2 5.2 0 0 1 4.8-5.2c-2 .8-3.2 2.8-3.2 5.2 0 1.4.4 2.7 1.2 3.7a5.4 5.4 0 0 1-2.8-3.7z"
                fill={highlightFill}
              />
            )}
          </g>
          <circle
            cx="22.5"
            cy="14.7"
            r="5.5"
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
          />
        </g>
      );
    }

    case 'r': {
      const rookClip = `${clipPrefix}-rook`;
      const baseClip = `${clipPrefix}-base`;
      const towerPath =
        'M12.4 9.6h4.2v3.2h3.7V9.6h4.4v3.2h3.7V9.6h4.2v7.2l-2.6 2.4v13.2H15V19.2l-2.6-2.4V9.6z';
      return (
        <g>
          <defs>
            <clipPath id={rookClip}>
              <path d={towerPath} />
            </clipPath>
            <clipPath id={baseClip}>
              <path d={pedestalBasePath} />
            </clipPath>
          </defs>

          <path d={towerPath} fill={bodyFill} />
          <g clipPath={`url(#${rookClip})`}>
            <path d="M26 9h8v24h-7.2c-.3-5.2-.4-14.5-.8-24z" fill={shadowFill} />
            <rect x="12" y="16.4" width="21" height="2.6" fill={shadowFill} opacity="0.55" />
            {!isWhite && (
              <rect x="12.4" y="9.6" width="2.4" height="22.8" fill={highlightFill} />
            )}
          </g>
          <path
            d={towerPath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
            strokeLinejoin="round"
          />
          <line
            x1="15.1"
            y1="19.2"
            x2="29.9"
            y2="19.2"
            stroke={innerStroke}
            strokeWidth="1.65"
            strokeLinecap="round"
          />

          {/* Pedestal base */}
          <path d={pedestalBasePath} fill={bodyFill} />
          <g clipPath={`url(#${baseClip})`}>
            <path d="M26.2 32h8.5v8h-7.8l-.7-8z" fill={shadowFill} />
            <rect x="10" y="37.4" width="25" height="3" fill={deepShadowFill} opacity="0.45" />
            {!isWhite && (
              <rect x="11" y="32.4" width="5.5" height="2.4" fill={highlightFill} />
            )}
          </g>
          <path
            d={pedestalBasePath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    case 'n': {
      const bodyClip = `${clipPrefix}-body`;
      const baseClip = `${clipPrefix}-base`;
      const bodyPath =
        'M13.5 32.8c.5-4.3 2.8-8.2 6.6-10.9-2.2.2-4.6.9-6.6 2.1-1 .6-2.4.1-2.8-1-.5-1.5.2-3.4 1.5-4.8 1.9-2 4.1-4.1 5.7-6.8.5-.9.9-2.1 1-3.3 2.1.6 3.7 1.8 4.8 3.3 4.8.5 8.8 4.3 9.7 10.6.5 3.8.2 7.5-.7 10.8H13.5z';
      return (
        <g>
          <defs>
            <clipPath id={bodyClip}>
              <path d={bodyPath} />
            </clipPath>
            <clipPath id={baseClip}>
              <path d={pedestalBasePath} />
            </clipPath>
          </defs>

          <path d={bodyPath} fill={bodyFill} />
          <g clipPath={`url(#${bodyClip})`}>
            {/* Right mane & back shadow */}
            <path
              d="M23.5 10.8c4.4 2.8 6.4 10.2 4.4 22.5h6.8l.4-16.5-6.8-7z"
              fill={shadowFill}
            />
            {/* Under-jaw throat shadow */}
            <path
              d="M11 23.2c2.5-.6 6.2-1.8 9.2-1.5-1.4 1.4-4 3.4-6.4 3.4z"
              fill={shadowFill}
            />
            {!isWhite && (
              <path
                d="M10.5 18.8c2.2-2.2 4.8-4.8 7.1-9.6l2 1.2c-1.8 3.6-4.1 6.5-7 9.4z"
                fill={highlightFill}
              />
            )}
          </g>
          <path
            d={bodyPath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
            strokeLinejoin="round"
          />

          {/* Crisp Neo Eye & Nostril */}
          <circle cx="17.8" cy="15.2" r="1.35" fill={innerStroke} />
          <circle cx="13.2" cy="20.6" r="0.85" fill={innerStroke} />

          {/* Pedestal base */}
          <path d={pedestalBasePath} fill={bodyFill} />
          <g clipPath={`url(#${baseClip})`}>
            <path d="M26.2 32h8.5v8h-7.8l-.7-8z" fill={shadowFill} />
            <rect x="10" y="37.4" width="25" height="3" fill={deepShadowFill} opacity="0.45" />
            {!isWhite && (
              <rect x="11" y="32.4" width="5.5" height="2.4" fill={highlightFill} />
            )}
          </g>
          <path
            d={pedestalBasePath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    case 'b': {
      const bodyClip = `${clipPrefix}-body`;
      const baseClip = `${clipPrefix}-base`;
      // Authentic Neo Bishop with open diagonal upper-right mitre slash
      const mitrePath =
        'M22.5 10.8c-5.4 3.4-7.6 8.3-6.4 13.7.7 3 2.1 5.6 3.1 7.9h6.6c1-2.3 2.4-4.9 3.1-7.9.6-2.5.4-5.1-.5-7.4l-5.7 5.7c-.5.5-1.3.5-1.8 0-.5-.5-.5-1.3 0-1.8l5.6-5.6c-1.1-1.7-2.4-3.3-4.1-4.6z';
      return (
        <g>
          <defs>
            <clipPath id={bodyClip}>
              <path d={mitrePath} />
            </clipPath>
            <clipPath id={baseClip}>
              <path d={pedestalBasePath} />
            </clipPath>
          </defs>

          {/* Top mitre knob */}
          <circle
            cx="22.5"
            cy="8.3"
            r="2.4"
            fill={bodyFill}
            stroke={stroke}
            strokeWidth="1.9"
          />

          {/* Main slotted mitre */}
          <path d={mitrePath} fill={bodyFill} />
          <g clipPath={`url(#${bodyClip})`}>
            <path
              d="M24 12.2c2.5 4.2 3 11.4.2 20.5h6.5l1.2-15.5z"
              fill={shadowFill}
            />
            {!isWhite && (
              <path
                d="M14.5 16.5c1.2-2.2 3.2-4.2 5.4-5.6-1.8 3.2-2.8 7.5-1.6 12.5 0 0-2.6-3.2-3.8-6.9z"
                fill={highlightFill}
              />
            )}
          </g>
          <path
            d={mitrePath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
            strokeLinejoin="round"
          />

          {/* Pedestal base */}
          <path d={pedestalBasePath} fill={bodyFill} />
          <g clipPath={`url(#${baseClip})`}>
            <path d="M26 32h8.5v8h-7.8l-.7-8z" fill={shadowFill} />
            <rect x="10" y="37.4" width="25" height="3" fill={deepShadowFill} opacity="0.45" />
            {!isWhite && (
              <rect x="11" y="32.4" width="5.5" height="2.4" fill={highlightFill} />
            )}
          </g>
          <path
            d={pedestalBasePath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    case 'q': {
      const crownClip = `${clipPrefix}-crown`;
      const baseClip = `${clipPrefix}-base`;
      const crownPath =
        'M9.2 15.8l5.2 16.6h16.2l5.2-16.6-6.2 7.5-7.1-12-7.1 12-6.2-7.5z';
      return (
        <g>
          <defs>
            <clipPath id={crownClip}>
              <path d={crownPath} />
            </clipPath>
            <clipPath id={baseClip}>
              <path d={pedestalBasePath} />
            </clipPath>
          </defs>

          {/* 5 Crown Pearls */}
          {[
            { cx: 8.6, cy: 14.3, r: 2.1, shaded: false },
            { cx: 15.3, cy: 10.4, r: 2.1, shaded: false },
            { cx: 22.5, cy: 9.0, r: 2.25, shaded: false },
            { cx: 29.7, cy: 10.4, r: 2.1, shaded: true },
            { cx: 36.4, cy: 14.3, r: 2.1, shaded: true },
          ].map((pt, i) => (
            <circle
              key={i}
              cx={pt.cx}
              cy={pt.cy}
              r={pt.r}
              fill={pt.shaded ? shadowFill : bodyFill}
              stroke={stroke}
              strokeWidth="1.8"
            />
          ))}

          <path d={crownPath} fill={bodyFill} />
          <g clipPath={`url(#${crownClip})`}>
            <path
              d="M25 11l3 19.5h4.5l4-15.5z"
              fill={shadowFill}
            />
            {!isWhite && (
              <path
                d="M8.5 15l4.2 17h3.2L11.5 16z"
                fill={highlightFill}
              />
            )}
          </g>
          <path
            d={crownPath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
            strokeLinejoin="round"
          />

          {/* Pedestal base */}
          <path d={pedestalBasePath} fill={bodyFill} />
          <g clipPath={`url(#${baseClip})`}>
            <path d="M26 32h8.5v8h-7.8l-.7-8z" fill={shadowFill} />
            <rect x="10" y="37.4" width="25" height="3" fill={deepShadowFill} opacity="0.45" />
            {!isWhite && (
              <rect x="11" y="32.4" width="5.5" height="2.4" fill={highlightFill} />
            )}
          </g>
          <path
            d={pedestalBasePath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    case 'k': {
      const crownClip = `${clipPrefix}-crown`;
      const baseClip = `${clipPrefix}-base`;
      const crownPath =
        'M22.5 15.2c-2.6-2.2-6.6-2.5-9.5-.3-3.5 2.6-3.7 7.9-1.2 12.6 1 1.9 2.2 3.5 3.1 4.9h15.2c.9-1.4 2.1-3 3.1-4.9 2.5-4.7 2.3-10-1.2-12.6-2.9-2.2-6.9-1.9-9.5.3z';
      const crossPath =
        'M21.1 5.4h2.8v2.6h2.6v2.7h-2.6v3.5h-2.8v-3.5h-2.6V8h2.6V5.4z';
      return (
        <g>
          <defs>
            <clipPath id={crownClip}>
              <path d={crownPath} />
            </clipPath>
            <clipPath id={baseClip}>
              <path d={pedestalBasePath} />
            </clipPath>
          </defs>

          {/* Bold Outlined Crown Cross */}
          <path
            d={crossPath}
            fill={bodyFill}
            stroke={stroke}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />

          {/* Symmetrical Twin-Lobe Crown */}
          <path d={crownPath} fill={bodyFill} />
          <g clipPath={`url(#${crownClip})`}>
            <path
              d="M27.8 13.5c3.4 3.4 2.8 11.4-.5 19.2h7.2l1.8-14.5z"
              fill={shadowFill}
            />
            {!isWhite && (
              <path
                d="M11 16.5c2.2-2.2 5.4-2.5 8.2-1.4-3.4.9-5.6 3.8-4.8 8.8.4 2.4 1.3 4.8 2.4 7.5H12.5c-2.2-5.4-3.4-11.2-1.5-14.9z"
                fill={highlightFill}
              />
            )}
          </g>
          <path
            d={crownPath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
            strokeLinejoin="round"
          />
          <path
            d="M22.5 15.5v16.6M15.2 27.6c2.4-1.3 4.8-1.9 7.3-1.9s4.9.6 7.3 1.9"
            stroke={innerStroke}
            strokeWidth="1.55"
            strokeLinecap="round"
            fill="none"
          />

          {/* Pedestal base */}
          <path d={pedestalBasePath} fill={bodyFill} />
          <g clipPath={`url(#${baseClip})`}>
            <path d="M26 32h8.5v8h-7.8l-.7-8z" fill={shadowFill} />
            <rect x="10" y="37.4" width="25" height="3" fill={deepShadowFill} opacity="0.45" />
            {!isWhite && (
              <rect x="11" y="32.4" width="5.5" height="2.4" fill={highlightFill} />
            )}
          </g>
          <path
            d={pedestalBasePath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.95"
            strokeLinejoin="round"
          />
        </g>
      );
    }
  }
}

/**
 * Classic Staunton Set: Refined traditional chess silhouettes.
 */
function renderClassicPiece(color: Color, type: PieceSymbol) {
  const isWhite = color === 'w';
  const fill = isWhite ? '#fffdf7' : '#242220';
  const stroke = isWhite ? '#1b1a18' : '#100f0e';
  const inner = isWhite ? '#1b1a18' : '#e6e2d8';

  switch (type) {
    case 'p':
      return (
        <g>
          <path
            d="M22.5 9a4 4 0 0 0-2.24 7.31 5.2 5.2 0 0 0-2.76 4.59c0 1.4.6 2.66 1.55 3.55C16.2 26.4 14 30.8 14 35.5h17c0-4.7-2.2-9.1-5.05-11.05A4.85 4.85 0 0 0 27.5 20.9a5.2 5.2 0 0 0-2.76-4.59A4 4 0 0 0 22.5 9z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="11.5" y="35.5" width="22" height="3.5" rx="1.4" fill={fill} stroke={stroke} strokeWidth="1.8" />
        </g>
      );
    case 'r':
      return (
        <g fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
          <path d="M34 14l-3 3H14l-3-3" />
          <path d="M31 17v12.5H14V17" />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
          <path d="M11 14h23" stroke={inner} strokeWidth="1.2" />
        </g>
      );
    case 'n':
      return (
        <g>
          <path
            d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="15" cy="15.5" r="1.2" fill={inner} />
          <rect x="12" y="36" width="25" height="3.2" rx="1" fill={fill} stroke={stroke} strokeWidth="1.8" />
        </g>
      );
    case 'b':
      return (
        <g>
          <g fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round">
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
            <circle cx="22.5" cy="8" r="2.5" />
          </g>
          <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" stroke={inner} strokeWidth="1.5" strokeLinecap="round" />
        </g>
      );
    case 'q':
      return (
        <g>
          <g fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round">
            <circle cx="6" cy="12" r="2.4" />
            <circle cx="14" cy="9" r="2.4" />
            <circle cx="22.5" cy="8" r="2.4" />
            <circle cx="31" cy="9" r="2.4" />
            <circle cx="39" cy="12" r="2.4" />
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
          </g>
          <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" stroke={inner} strokeWidth="1.3" fill="none" />
        </g>
      );
    case 'k':
      return (
        <g>
          <path d="M22.5 11.63V6M20 8h5" stroke={stroke} strokeWidth="2.1" strokeLinecap="round" />
          <path
            d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
          />
          <path
            d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0"
            stroke={inner}
            strokeWidth="1.3"
            fill="none"
          />
        </g>
      );
  }
}

/**
 * Alpha Set: Crisp, minimal modern flat tournament silhouettes.
 */
function renderAlphaPiece(color: Color, type: PieceSymbol) {
  const isWhite = color === 'w';
  const fill = isWhite ? '#ffffff' : '#1f1e1c';
  const stroke = isWhite ? '#1e1d1b' : '#0f0e0d';
  const detail = isWhite ? '#1e1d1b' : '#ffffff';

  switch (type) {
    case 'p':
      return (
        <g>
          <circle cx="22.5" cy="14" r="5" fill={fill} stroke={stroke} strokeWidth="2" />
          <path d="M16 34l3.2-13h6.6L29 34H16z" fill={fill} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <rect x="12" y="34" width="21" height="5" rx="2.5" fill={fill} stroke={stroke} strokeWidth="2" />
        </g>
      );
    case 'r':
      return (
        <g>
          <path
            d="M12 10h4.5v4h3.5v-4h5v4h3.5v-4H33v8l-3 2v14l3 2v3H12v-3l3-2V20l-3-2v-8z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </g>
      );
    case 'n':
      return (
        <g>
          <path
            d="M13 38l2-14-4.5-1.5L10 18l9-9 4 2.5C30 11 34 18 33 38H13z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="19" cy="15.5" r="1.5" fill={detail} />
        </g>
      );
    case 'b':
      return (
        <g>
          <circle cx="22.5" cy="8.5" r="2.5" fill={fill} stroke={stroke} strokeWidth="1.9" />
          <path
            d="M22.5 11.5c-6 4-7.5 11-4.5 18.5H27c3-7.5 1.5-14.5-4.5-18.5z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M19.5 21h6M22.5 18v6" stroke={detail} strokeWidth="1.8" strokeLinecap="round" />
          <rect x="12" y="33" width="21" height="5.5" rx="2" fill={fill} stroke={stroke} strokeWidth="2" />
        </g>
      );
    case 'q':
      return (
        <g>
          <path
            d="M8.5 14l6.5 10 3.5-12 4 11 4-11 3.5 12 6.5-10-3 18h-22l-3-18z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <rect x="11.5" y="34" width="22" height="5" rx="2" fill={fill} stroke={stroke} strokeWidth="2" />
        </g>
      );
    case 'k':
      return (
        <g>
          <path d="M22.5 6v7M19 9.5h7" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
          <path
            d="M12 33c-3.5-4-4-11 0-15 3-3 7.5-2 10.5 2 3-4 7.5-5 10.5-2 4 4 3.5 11 0 15H12z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <rect x="11" y="34" width="23" height="5" rx="2" fill={fill} stroke={stroke} strokeWidth="2" />
        </g>
      );
  }
}

export const ChessPieceSvg: React.FC<PieceProps> = React.memo(
  ({ color, type, pieceSet = 'neo', className }) => {
    const uid = React.useId().replace(/:/g, '');
    return (
      <svg
        viewBox="0 0 45 45"
        className={className}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          pointerEvents: 'none',
          userSelect: 'none',
          filter: 'drop-shadow(0 1.5px 1.8px rgba(0, 0, 0, 0.28))',
        }}
      >
        {pieceSet === 'classic'
          ? renderClassicPiece(color, type)
          : pieceSet === 'alpha'
            ? renderAlphaPiece(color, type)
            : renderNeoPiece(color, type, uid)}
      </svg>
    );
  }
);
ChessPieceSvg.displayName = 'ChessPieceSvg';
