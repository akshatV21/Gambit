import type { ClassificationCounts, MoveClassification } from './types';

export interface ClassificationMeta {
  id: MoveClassification;
  label: string;
  glyph: string;
  colorHex: string;
  textColorHex: string;
  isMistakeOrWorse: boolean;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    id: 'brilliant',
    label: 'Brilliant',
    glyph: '!!',
    colorHex: '#1baca6',
    textColorHex: '#ffffff',
    isMistakeOrWorse: false,
  },
  great: {
    id: 'great',
    label: 'Great',
    glyph: '!',
    colorHex: '#5c8bb0',
    textColorHex: '#ffffff',
    isMistakeOrWorse: false,
  },
  best: {
    id: 'best',
    label: 'Best',
    glyph: '★',
    colorHex: '#96bc4b',
    textColorHex: '#ffffff',
    isMistakeOrWorse: false,
  },
  excellent: {
    id: 'excellent',
    label: 'Excellent',
    glyph: '✓',
    colorHex: '#96bc4b',
    textColorHex: '#ffffff',
    isMistakeOrWorse: false,
  },
  good: {
    id: 'good',
    label: 'Good',
    glyph: '•',
    colorHex: '#97af8b',
    textColorHex: '#ffffff',
    isMistakeOrWorse: false,
  },
  book: {
    id: 'book',
    label: 'Book',
    glyph: '📖',
    colorHex: '#a88865',
    textColorHex: '#ffffff',
    isMistakeOrWorse: false,
  },
  inaccuracy: {
    id: 'inaccuracy',
    label: 'Inaccuracy',
    glyph: '?!',
    colorHex: '#f7c045',
    textColorHex: '#262421',
    isMistakeOrWorse: true,
  },
  mistake: {
    id: 'mistake',
    label: 'Mistake',
    glyph: '?',
    colorHex: '#e6912c',
    textColorHex: '#ffffff',
    isMistakeOrWorse: true,
  },
  miss: {
    id: 'miss',
    label: 'Miss',
    glyph: '×',
    colorHex: '#ee6a5c',
    textColorHex: '#ffffff',
    isMistakeOrWorse: true,
  },
  blunder: {
    id: 'blunder',
    label: 'Blunder',
    glyph: '??',
    colorHex: '#ca3431',
    textColorHex: '#ffffff',
    isMistakeOrWorse: true,
  },
};

export const CLASSIFICATION_DISPLAY_ORDER: (keyof ClassificationCounts)[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];
