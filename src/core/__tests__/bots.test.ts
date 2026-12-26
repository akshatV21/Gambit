import { describe, expect, it } from 'vitest';
import {
  BOT_DELAY_PRESETS,
  BOT_ROSTER,
  computeBotWaitMs,
  computeFallbackBotMove,
  formatClockMs,
  TIME_CONTROLS,
} from '@/core/bots';

describe('bots & clocks', () => {
  it('exposes calibrated bots from 400 to 3200 Elo and standard time controls', () => {
    expect(BOT_ROSTER.length).toBeGreaterThanOrEqual(8);
    expect(BOT_ROSTER[0].elo).toBe(400);
    expect(BOT_ROSTER[BOT_ROSTER.length - 1].elo).toBe(3200);
    expect(TIME_CONTROLS.some((t) => t.id === '3+2')).toBe(true);
    expect(TIME_CONTROLS.some((t) => t.id === 'unlimited')).toBe(true);
    expect(BOT_DELAY_PRESETS.length).toBeGreaterThanOrEqual(4);
  });

  it('computes natural bot wait time honoring configured delay and elapsed engine time', () => {
    expect(computeBotWaitMs(150, 40, 0.5)).toBe(110);
    expect(computeBotWaitMs(1000, 200, 0)).toBe(650); // 1000 * 0.85 - 200
    expect(computeBotWaitMs(1000, 200, 1)).toBe(950); // 1000 * 1.15 - 200
    expect(computeBotWaitMs(500, 800, 0.5)).toBe(0);
  });

  it('formats standard and sub-20s tenth-second clocks accurately', () => {
    expect(formatClockMs(300_000)).toBe('5:00');
    expect(formatClockMs(65_000)).toBe('1:05');
    expect(formatClockMs(12_340)).toBe('0:12.4');
    expect(formatClockMs(0)).toBe('0:00.0');
  });

  it('computes legal fallback moves including mate-in-1 detection', () => {
    // Black queen can play Qf2# (or Qh4#)
    const fen =
      'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 3 3';
    const move = computeFallbackBotMove(fen, 1400);
    expect(move).not.toBeNull();
    expect(move?.san).toBe('Qxf7#');
  });
});
