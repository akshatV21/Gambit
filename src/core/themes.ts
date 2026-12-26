import type { BoardThemeId } from './types';

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  lastMoveLight: string;
  lastMoveDark: string;
  selectedLight: string;
  selectedDark: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  green: {
    id: 'green',
    name: 'Classic Green',
    light: '#eeeed2',
    dark: '#769656',
    lastMoveLight: '#f5f682',
    lastMoveDark: '#b9ca43',
    selectedLight: '#f6f669',
    selectedDark: '#bbcb2b',
  },
  walnut: {
    id: 'walnut',
    name: 'Walnut',
    light: '#f0d9b5',
    dark: '#b58863',
    lastMoveLight: '#f7ec74',
    lastMoveDark: '#dac34b',
    selectedLight: '#f5e45b',
    selectedDark: '#cfb338',
  },
  tournament: {
    id: 'tournament',
    name: 'Tournament',
    light: '#e8edf9',
    dark: '#b7c0d8',
    lastMoveLight: '#c3d8f7',
    lastMoveDark: '#8caee0',
    selectedLight: '#b3d1ff',
    selectedDark: '#7ca3e0',
  },
  icy: {
    id: 'icy',
    name: 'Icy Sea',
    light: '#eaeef2',
    dark: '#71828f',
    lastMoveLight: '#b7d4e6',
    lastMoveDark: '#5d8ca8',
    selectedLight: '#9fc8e2',
    selectedDark: '#4f7f9c',
  },
  slate: {
    id: 'slate',
    name: 'Dark Slate',
    light: '#9da3a8',
    dark: '#565b61',
    lastMoveLight: '#c9cf8a',
    lastMoveDark: '#8a9455',
    selectedLight: '#d8df7c',
    selectedDark: '#99a54d',
  },
};

export const ANIMATION_DURATIONS: Record<'instant' | 'fast' | 'normal' | 'slow', number> = {
  instant: 0,
  fast: 100,
  normal: 150,
  slow: 260,
};
