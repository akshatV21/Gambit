import { create } from 'zustand';
import { parseUciMove } from '@/core/evalUtils';
import {
  addCustomEngine,
  analyzeThreatMove,
  deleteEngine,
  downloadStockfish,
  listEngines,
  onAnalysisUpdate,
  onDownloadProgress,
  onEngineError,
  pickEngineBinary,
  savePreference,
  setDefaultEngine,
  startEngineAnalysis,
  stopEngineAnalysis,
  updateEngineOptions,
} from '@/core/tauriBridge';
import type {
  AnalysisUpdateEvent,
  DownloadProgressEvent,
  EngineConfig,
  EngineOptions,
  Square,
} from '@/core/types';

let requestCounter = 0;
let analyzeDebounceTimer: number | null = null;
let listenersInitialized = false;

interface EngineStore {
  engines: EngineConfig[];
  activeEngineId: string | null;
  engineEnabled: boolean;
  showBestMoveArrow: boolean;
  showThreatArrow: boolean;

  analysis: AnalysisUpdateEvent | null;
  threatMove: { from: Square; to: Square; san: string } | null;
  hoverPreviewArrow: { from: Square; to: Square } | null;

  downloadingStockfish: boolean;
  downloadProgress: DownloadProgressEvent | null;
  loading: boolean;
  error: string | null;

  initListeners: () => Promise<void>;
  loadEngines: () => Promise<void>;
  toggleEngine: (currentFen: string) => void;
  setShowBestMoveArrow: (show: boolean) => void;
  setShowThreatArrow: (show: boolean, currentFen: string) => void;
  analyzePosition: (fen: string, force?: boolean) => void;
  stopAnalysis: () => void;

  setMultiPv: (count: number, currentFen?: string) => Promise<void>;
  updateOptions: (
    engineId: string,
    options: EngineOptions,
    currentFen?: string
  ) => Promise<void>;
  selectEngine: (engineId: string, currentFen?: string) => Promise<void>;
  removeEngine: (engineId: string) => Promise<void>;
  installStockfish: (currentFen?: string) => Promise<void>;
  addCustomEngineFromPicker: () => Promise<void>;
  setHoverPreviewUci: (uci: string | null) => void;
  clearError: () => void;
}

export const useEngineStore = create<EngineStore>((set, get) => ({
  engines: [],
  activeEngineId: null,
  engineEnabled: false,
  showBestMoveArrow: true,
  showThreatArrow: false,

  analysis: null,
  threatMove: null,
  hoverPreviewArrow: null,

  downloadingStockfish: false,
  downloadProgress: null,
  loading: false,
  error: null,

  initListeners: async () => {
    if (listenersInitialized) return;
    listenersInitialized = true;

    await onAnalysisUpdate((evt) => {
      // Only accept updates for the latest requested search
      if (evt.requestId < requestCounter) return;
      set({ analysis: evt });
    });

    await onDownloadProgress((prog) => {
      set({ downloadProgress: prog });
    });

    await onEngineError((msg) => {
      set({ error: msg });
    });
  },

  loadEngines: async () => {
    set({ loading: true });
    try {
      const list = await listEngines();
      const def = list.find((e) => e.isDefault) ?? list[0] ?? null;
      set({
        engines: list,
        activeEngineId: def ? def.id : null,
        loading: false,
      });
    } catch (e) {
      set({
        loading: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  toggleEngine: (_currentFen) => {
    const { engineEnabled, engines } = get();
    if (engines.length === 0) return;

    if (engineEnabled) {
      get().stopAnalysis();
      set({ engineEnabled: false, threatMove: null, hoverPreviewArrow: null });
      void savePreference('engineEnabled', JSON.stringify(false));
    } else {
      set({ engineEnabled: true, error: null });
      void savePreference('engineEnabled', JSON.stringify(true));
    }
  },

  setShowBestMoveArrow: (show) => {
    set({ showBestMoveArrow: show });
    void savePreference('showBestMoveArrow', JSON.stringify(show));
  },

  setShowThreatArrow: (show, currentFen) => {
    set({ showThreatArrow: show, threatMove: null });
    void savePreference('showThreatArrow', JSON.stringify(show));
    if (show && get().engineEnabled) {
      const { activeEngineId } = get();
      void analyzeThreatMove(activeEngineId, currentFen).then((res) => {
        if (res?.threatUci && get().showThreatArrow) {
          const parsed = parseUciMove(res.threatUci);
          if (parsed) {
            set({
              threatMove: {
                from: parsed.from,
                to: parsed.to,
                san: res.threatSan ?? res.threatUci,
              },
            });
          }
        }
      });
    }
  },

  analyzePosition: (fen, force = false) => {
    const { engineEnabled, activeEngineId, engines, showThreatArrow } = get();
    if ((!engineEnabled && !force) || engines.length === 0) return;

    requestCounter += 1;
    const reqId = requestCounter;

    if (analyzeDebounceTimer !== null) {
      window.clearTimeout(analyzeDebounceTimer);
    }

    set({ threatMove: null, hoverPreviewArrow: null });

    analyzeDebounceTimer = window.setTimeout(() => {
      if (reqId !== requestCounter || (!get().engineEnabled && !force)) return;
      void startEngineAnalysis(activeEngineId, fen, reqId).catch((err) => {
        set({ error: err instanceof Error ? err.message : String(err) });
      });

      if (showThreatArrow) {
        void analyzeThreatMove(activeEngineId, fen)
          .then((res) => {
            if (reqId !== requestCounter || !get().showThreatArrow) return;
            if (res?.threatUci) {
              const parsed = parseUciMove(res.threatUci);
              if (parsed) {
                set({
                  threatMove: {
                    from: parsed.from,
                    to: parsed.to,
                    san: res.threatSan ?? res.threatUci,
                  },
                });
              }
            }
          })
          .catch(() => {
            // Ignore threat search failure
          });
      }
    }, 35);
  },

  stopAnalysis: () => {
    requestCounter += 1;
    if (analyzeDebounceTimer !== null) {
      window.clearTimeout(analyzeDebounceTimer);
      analyzeDebounceTimer = null;
    }
    void stopEngineAnalysis();
    set((s) => ({
      analysis: s.analysis ? { ...s.analysis, isRunning: false } : null,
    }));
  },

  setMultiPv: async (count, currentFen) => {
    const { engines, activeEngineId } = get();
    const target =
      engines.find((e) => e.id === activeEngineId) ?? engines[0];
    if (!target) return;
    const nextOpts: EngineOptions = {
      ...target.options,
      multiPv: Math.max(1, Math.min(5, count)),
    };
    await get().updateOptions(target.id, nextOpts, currentFen);
  },

  updateOptions: async (engineId, options, currentFen) => {
    try {
      const updated = await updateEngineOptions(engineId, options);
      set((s) => ({
        engines: s.engines.map((e) => (e.id === engineId ? updated : e)),
        error: null,
      }));
      if (get().engineEnabled && currentFen) {
        get().analyzePosition(currentFen);
      }
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    }
  },

  selectEngine: async (engineId, currentFen) => {
    try {
      await setDefaultEngine(engineId);
      set((s) => ({
        activeEngineId: engineId,
        engines: s.engines.map((e) => ({
          ...e,
          isDefault: e.id === engineId,
        })),
        error: null,
      }));
      if (get().engineEnabled && currentFen) {
        get().analyzePosition(currentFen);
      }
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    }
  },

  removeEngine: async (engineId) => {
    try {
      await deleteEngine(engineId);
      const list = await listEngines();
      const def = list.find((e) => e.isDefault) ?? list[0] ?? null;
      const wasActive = get().activeEngineId === engineId;
      set({
        engines: list,
        activeEngineId: def ? def.id : null,
        engineEnabled: list.length === 0 ? false : get().engineEnabled,
        analysis: wasActive ? null : get().analysis,
        error: null,
      });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    }
  },

  installStockfish: async (currentFen) => {
    set({
      downloadingStockfish: true,
      downloadProgress: {
        stage: 'fetching',
        downloadedBytes: 0,
        totalBytes: null,
        percent: 0,
      },
      error: null,
    });
    try {
      const config = await downloadStockfish();
      const list = await listEngines();
      set({
        engines: list,
        activeEngineId: config.id,
        downloadingStockfish: false,
        downloadProgress: null,
        engineEnabled: true,
      });
      if (currentFen) {
        get().analyzePosition(currentFen);
      }
    } catch (e) {
      set({
        downloadingStockfish: false,
        downloadProgress: null,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  addCustomEngineFromPicker: async () => {
    try {
      const path = await pickEngineBinary();
      if (!path) return;
      set({ loading: true, error: null });
      const created = await addCustomEngine(path);
      const list = await listEngines();
      set({
        engines: list,
        activeEngineId: created.id,
        loading: false,
      });
    } catch (e) {
      set({
        loading: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },

  setHoverPreviewUci: (uci) => {
    if (!uci) {
      set({ hoverPreviewArrow: null });
      return;
    }
    const parsed = parseUciMove(uci);
    if (parsed) {
      set({ hoverPreviewArrow: { from: parsed.from, to: parsed.to } });
    }
  },

  clearError: () => set({ error: null }),
}));
