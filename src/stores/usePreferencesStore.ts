import { create } from 'zustand';
import { soundEngine } from '@/core/soundEngine';
import { loadPreferences, savePreference } from '@/core/tauriBridge';
import type {
  AnimationSpeed,
  AssistMode,
  BoardPreferences,
  BoardThemeId,
  PieceSetId,
} from '@/core/types';

interface PreferencesStore extends BoardPreferences {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setPreference: <K extends keyof BoardPreferences>(
    key: K,
    value: BoardPreferences[K]
  ) => void;
  resetPreferences: () => void;
}

export const DEFAULT_PREFERENCES: BoardPreferences = {
  boardTheme: 'green',
  pieceSet: 'neo',
  animationSpeed: 'normal',
  botMoveDelayMs: 900,
  soundEnabled: true,
  soundVolume: 0.75,
  showCoordinates: true,
  showLegalMoves: true,
  highlightLastMove: true,
  showEvalBar: true,
  sidebarCollapsed: false,
  reviewDepth: 14,
  showBestMoveOnBoard: true,
  engineEnabled: false,
  showBestMoveArrow: true,
  showThreatArrow: false,
  playSelectedBotId: 'chloe',
  playChosenSide: 'w',
  playTimeControlId: 'unlimited',
  playAssistMode: 'friendly',
  explorerSource: 'masters',
  puzzleMode: 'rated',
  puzzleTheme: 'all',
  puzzleRushVariant: '3m',
  autoSyncOnStartup: true,
  middlegameMode: 'bot',
  middlegameShowLiveReview: true,
  middlegameShowEngineLines: true,
  middlegameShowBestArrow: true,
  middlegameSide: 'random',
  middlegameBotId: 'sven',
  middlegameEvalDepth: 13,
};

function parsePref<T>(raw: string | undefined, fallback: T): T {
  if (raw === undefined) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const usePreferencesStore = create<PreferencesStore>((set, get) => ({
  ...DEFAULT_PREFERENCES,
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const map = await loadPreferences();
      const next: BoardPreferences = {
        boardTheme: parsePref<BoardThemeId>(map.boardTheme, DEFAULT_PREFERENCES.boardTheme),
        pieceSet: parsePref<PieceSetId>(map.pieceSet, DEFAULT_PREFERENCES.pieceSet),
        animationSpeed: parsePref<AnimationSpeed>(
          map.animationSpeed,
          DEFAULT_PREFERENCES.animationSpeed
        ),
        botMoveDelayMs: parsePref<number>(
          map.botMoveDelayMs,
          DEFAULT_PREFERENCES.botMoveDelayMs
        ),
        soundEnabled: parsePref<boolean>(
          map.soundEnabled,
          DEFAULT_PREFERENCES.soundEnabled
        ),
        soundVolume: parsePref<number>(
          map.soundVolume,
          DEFAULT_PREFERENCES.soundVolume
        ),
        showCoordinates: parsePref<boolean>(
          map.showCoordinates,
          DEFAULT_PREFERENCES.showCoordinates
        ),
        showLegalMoves: parsePref<boolean>(
          map.showLegalMoves,
          DEFAULT_PREFERENCES.showLegalMoves
        ),
        highlightLastMove: parsePref<boolean>(
          map.highlightLastMove,
          DEFAULT_PREFERENCES.highlightLastMove
        ),
        showEvalBar: parsePref<boolean>(
          map.showEvalBar,
          DEFAULT_PREFERENCES.showEvalBar
        ),
        sidebarCollapsed: parsePref<boolean>(
          map.sidebarCollapsed,
          DEFAULT_PREFERENCES.sidebarCollapsed
        ),
        reviewDepth: parsePref<number>(
          map.reviewDepth,
          DEFAULT_PREFERENCES.reviewDepth
        ),
        showBestMoveOnBoard: parsePref<boolean>(
          map.showBestMoveOnBoard,
          DEFAULT_PREFERENCES.showBestMoveOnBoard
        ),
        engineEnabled: parsePref<boolean>(
          map.engineEnabled,
          DEFAULT_PREFERENCES.engineEnabled
        ),
        showBestMoveArrow: parsePref<boolean>(
          map.showBestMoveArrow,
          DEFAULT_PREFERENCES.showBestMoveArrow
        ),
        showThreatArrow: parsePref<boolean>(
          map.showThreatArrow,
          DEFAULT_PREFERENCES.showThreatArrow
        ),
        playSelectedBotId: parsePref<string>(
          map.playSelectedBotId,
          DEFAULT_PREFERENCES.playSelectedBotId
        ),
        playChosenSide: parsePref<'w' | 'b' | 'random'>(
          map.playChosenSide,
          DEFAULT_PREFERENCES.playChosenSide
        ),
        playTimeControlId: parsePref<string>(
          map.playTimeControlId,
          DEFAULT_PREFERENCES.playTimeControlId
        ),
        playAssistMode: parsePref<AssistMode>(
          map.playAssistMode,
          DEFAULT_PREFERENCES.playAssistMode
        ),
        explorerSource: parsePref<'local' | 'masters' | 'lichess'>(
          map.explorerSource,
          DEFAULT_PREFERENCES.explorerSource
        ),
        puzzleMode: parsePref<'rated' | 'theme' | 'rush'>(
          map.puzzleMode,
          DEFAULT_PREFERENCES.puzzleMode
        ),
        puzzleTheme: parsePref<string>(
          map.puzzleTheme,
          DEFAULT_PREFERENCES.puzzleTheme
        ),
        puzzleRushVariant: parsePref<'3m' | '5m' | 'survival'>(
          map.puzzleRushVariant,
          DEFAULT_PREFERENCES.puzzleRushVariant
        ),
        autoSyncOnStartup: parsePref<boolean>(
          map.autoSyncOnStartup,
          DEFAULT_PREFERENCES.autoSyncOnStartup
        ),
        middlegameMode: parsePref<'bot' | 'self'>(
          map.middlegameMode,
          DEFAULT_PREFERENCES.middlegameMode
        ),
        middlegameShowLiveReview: parsePref<boolean>(
          map.middlegameShowLiveReview,
          DEFAULT_PREFERENCES.middlegameShowLiveReview
        ),
        middlegameShowEngineLines: parsePref<boolean>(
          map.middlegameShowEngineLines,
          DEFAULT_PREFERENCES.middlegameShowEngineLines
        ),
        middlegameShowBestArrow: parsePref<boolean>(
          map.middlegameShowBestArrow,
          DEFAULT_PREFERENCES.middlegameShowBestArrow
        ),
        middlegameSide: parsePref<'random' | 'w' | 'b'>(
          map.middlegameSide,
          DEFAULT_PREFERENCES.middlegameSide
        ),
        middlegameBotId: parsePref<string>(
          map.middlegameBotId,
          DEFAULT_PREFERENCES.middlegameBotId
        ),
        middlegameEvalDepth: parsePref<number>(
          map.middlegameEvalDepth,
          DEFAULT_PREFERENCES.middlegameEvalDepth
        ),
      };
      soundEngine.setConfig(next.soundEnabled, next.soundVolume);
      set({ ...next, hydrated: true });
    } catch {
      soundEngine.setConfig(
        DEFAULT_PREFERENCES.soundEnabled,
        DEFAULT_PREFERENCES.soundVolume
      );
      set({ hydrated: true });
    }
  },

  setPreference: (key, value) => {
    set({ [key]: value } as Partial<PreferencesStore>);
    const state = get();
    if (key === 'soundEnabled' || key === 'soundVolume') {
      soundEngine.setConfig(state.soundEnabled, state.soundVolume);
    }
    void savePreference(key, JSON.stringify(value));
  },

  resetPreferences: () => {
    set({ ...DEFAULT_PREFERENCES });
    soundEngine.setConfig(
      DEFAULT_PREFERENCES.soundEnabled,
      DEFAULT_PREFERENCES.soundVolume
    );
    (Object.keys(DEFAULT_PREFERENCES) as (keyof BoardPreferences)[]).forEach(
      (k) => {
        void savePreference(k, JSON.stringify(DEFAULT_PREFERENCES[k]));
      }
    );
  },
}));
