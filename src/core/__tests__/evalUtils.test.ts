import { describe, expect, it } from 'vitest';
import {
  formatNps,
  formatScoreDetailed,
  formatScoreShort,
  parseUciMove,
  scoreToWhitePercent,
} from '@/core/evalUtils';

describe('evalUtils', () => {
  it('converts centipawn and mate scores into Chess.com eval bar percentages', () => {
    expect(scoreToWhitePercent({ kind: 'cp', value: 0 })).toBeCloseTo(50, 2);
    expect(scoreToWhitePercent({ kind: 'cp', value: 300 })).toBeGreaterThan(74);
    expect(scoreToWhitePercent({ kind: 'cp', value: -300 })).toBeLessThan(26);
    expect(scoreToWhitePercent({ kind: 'mate', value: 2 })).toBe(100);
    expect(scoreToWhitePercent({ kind: 'mate', value: -2 })).toBe(0);
  });

  it('formats short and detailed scores cleanly', () => {
    expect(formatScoreShort({ kind: 'cp', value: 0 })).toBe('0.0');
    expect(formatScoreShort({ kind: 'cp', value: 146 })).toBe('+1.5');
    expect(formatScoreShort({ kind: 'cp', value: -82 })).toBe('-0.8');
    expect(formatScoreShort({ kind: 'mate', value: 4 })).toBe('M4');
    expect(formatScoreShort({ kind: 'mate', value: -3 })).toBe('-M3');

    expect(formatScoreDetailed({ kind: 'cp', value: 142 })).toBe('+1.42');
    expect(formatScoreDetailed({ kind: 'cp', value: -35 })).toBe('-0.35');
    expect(formatScoreDetailed({ kind: 'mate', value: 2 })).toBe('+M2');
  });

  it('formats NPS and parses UCI moves including promotions', () => {
    expect(formatNps(1_850_000)).toBe('1.9M/s');
    expect(formatNps(42_500)).toBe('43k/s');
    expect(parseUciMove('e2e4')).toEqual({
      from: 'e2',
      to: 'e4',
      promotion: undefined,
    });
    expect(parseUciMove('a7a8q')).toEqual({
      from: 'a7',
      to: 'a8',
      promotion: 'q',
    });
  });
});
