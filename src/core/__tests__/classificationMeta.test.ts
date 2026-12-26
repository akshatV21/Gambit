import { describe, expect, it } from 'vitest';
import {
  CLASSIFICATION_DISPLAY_ORDER,
  CLASSIFICATION_META,
} from '@/core/classificationMeta';

describe('classificationMeta', () => {
  it('defines metadata for every classification in display order', () => {
    expect(CLASSIFICATION_DISPLAY_ORDER).toHaveLength(10);
    for (const key of CLASSIFICATION_DISPLAY_ORDER) {
      const meta = CLASSIFICATION_META[key];
      expect(meta).toBeDefined();
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.glyph.length).toBeGreaterThan(0);
      expect(meta.colorHex).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });

  it('flags inaccuracies, mistakes, misses, and blunders as retryable', () => {
    expect(CLASSIFICATION_META.brilliant.isMistakeOrWorse).toBe(false);
    expect(CLASSIFICATION_META.best.isMistakeOrWorse).toBe(false);
    expect(CLASSIFICATION_META.inaccuracy.isMistakeOrWorse).toBe(true);
    expect(CLASSIFICATION_META.mistake.isMistakeOrWorse).toBe(true);
    expect(CLASSIFICATION_META.miss.isMistakeOrWorse).toBe(true);
    expect(CLASSIFICATION_META.blunder.isMistakeOrWorse).toBe(true);
  });
});
