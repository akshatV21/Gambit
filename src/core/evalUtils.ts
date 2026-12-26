import type { EngineScore, PieceSymbol, Square } from './types';

/**
 * Converts a centipawn or mate score (White's perspective) into a 0..100
 * White fill percentage using the Chess.com / Lichess logistic curve.
 */
export function scoreToWhitePercent(score: EngineScore): number {
  if (score.kind === 'mate') {
    if (score.value > 0) return 100;
    if (score.value < 0) return 0;
    return 50;
  }
  const winProb = 2 / (1 + Math.exp(-0.00368208 * score.value)) - 1; // -1..+1
  const pct = 50 + 50 * winProb;
  return Math.max(3, Math.min(97, pct));
}

export function formatScoreShort(score: EngineScore): string {
  if (score.kind === 'mate') {
    if (score.value === 0) return 'M0';
    return score.value > 0 ? `M${score.value}` : `-M${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  if (Math.abs(pawns) >= 10) {
    return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(0)}`;
  }
  const abs = Math.abs(pawns);
  if (score.value === 0) return '0.0';
  return `${pawns > 0 ? '+' : '-'}${abs.toFixed(1)}`;
}

export function formatScoreDetailed(score: EngineScore): string {
  if (score.kind === 'mate') {
    if (score.value === 0) return 'M0';
    return score.value > 0 ? `+M${score.value}` : `-M${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  if (score.value === 0) return '0.00';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

export function formatNps(nps: number): string {
  if (nps >= 1_000_000) return `${(nps / 1_000_000).toFixed(1)}M/s`;
  if (nps >= 1_000) return `${Math.round(nps / 1_000)}k/s`;
  return `${nps}/s`;
}

export function parseUciMove(uci: string): {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
} | null {
  const clean = uci.trim();
  if (clean.length < 4) return null;
  const from = clean.slice(0, 2) as Square;
  const to = clean.slice(2, 4) as Square;
  const promo = clean.length >= 5 ? (clean[4] as PieceSymbol) : undefined;
  return { from, to, promotion: promo };
}
