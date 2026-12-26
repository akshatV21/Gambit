export function countPiecesInFen(fen: string): number {
  const boardPart = fen.split(' ')[0] ?? '';
  let count = 0;
  for (let i = 0; i < boardPart.length; i++) {
    const ch = boardPart[i];
    if (ch !== '/' && (ch < '1' || ch > '8')) {
      count += 1;
    }
  }
  return count;
}

export function computeWdlPercents(
  white: number,
  draws: number,
  black: number
): { whitePct: number; drawPct: number; blackPct: number } {
  const total = white + draws + black;
  if (total <= 0) {
    return { whitePct: 33.3, drawPct: 33.4, blackPct: 33.3 };
  }
  const whitePct = Math.round((white / total) * 1000) / 10;
  const drawPct = Math.round((draws / total) * 1000) / 10;
  const blackPct = Math.max(
    0,
    Math.round((100 - whitePct - drawPct) * 10) / 10
  );
  return { whitePct, drawPct, blackPct };
}

export function formatGameCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1_000)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}
