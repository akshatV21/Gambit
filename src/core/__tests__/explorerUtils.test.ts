import { describe, expect, it } from 'vitest';
import {
  computeWdlPercents,
  countPiecesInFen,
  formatFileSize,
  formatGameCount,
} from '@/core/explorerUtils';

describe('explorerUtils', () => {
  it('counts pieces accurately in FEN strings', () => {
    expect(
      countPiecesInFen(
        'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
      )
    ).toBe(32);
    expect(countPiecesInFen('8/8/4k3/8/8/4K3/4P3/8 w - - 0 1')).toBe(3);
  });

  it('computes rounded WDL percentages summing cleanly to 100', () => {
    const res = computeWdlPercents(45, 30, 25);
    expect(res.whitePct).toBe(45);
    expect(res.drawPct).toBe(30);
    expect(res.blackPct).toBe(25);
  });

  it('formats game counts and file sizes', () => {
    expect(formatGameCount(1_250_000)).toBe('1.3M');
    expect(formatGameCount(24_300)).toBe('24k');
    expect(formatGameCount(1_460)).toBe('1.5k');
    expect(formatGameCount(842)).toBe('842');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2 KB');
    expect(formatFileSize(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});
