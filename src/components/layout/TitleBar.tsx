import React, { useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Check, Copy, Minus, Square, X } from 'lucide-react';
import { isTauri } from '@/core/tauriBridge';
import type { NavSection } from '@/core/types';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

type MenuKey = 'file' | 'view' | 'navigate';

const SECTION_TITLES: Record<NavSection, string> = {
  analysis: 'Analysis Board',
  review: 'Game Review & Coach',
  play: 'Play vs Bots',
  puzzles: 'Tactical Puzzles',
  middlegame: 'Middlegame Trainer',
  repertoire: 'Opening Repertoire',
  databases: 'Local Databases',
  users: 'Users & Stats',
  engines: 'Chess Engines',
  settings: 'Settings',
};

export const TitleBar: React.FC = () => {
  const [openMenu, setOpenMenu] = useState<MenuKey | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const activeSection = useWorkspaceStore((s) => s.activeSection);
  const setActiveSection = useWorkspaceStore((s) => s.setActiveSection);
  const resetBoard = useWorkspaceStore((s) => s.resetBoard);
  const flipBoard = useWorkspaceStore((s) => s.flipBoard);
  const setBoardEditorOpen = useWorkspaceStore((s) => s.setBoardEditorOpen);
  const triggerImportTab = useWorkspaceStore((s) => s.triggerImportTab);

  const prefs = usePreferencesStore();

  useEffect(() => {
    if (!isTauri()) return;
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;

    void win.isMaximized().then(setIsMaximized).catch(() => {});
    void win
      .onResized(async () => {
        try {
          setIsMaximized(await win.isMaximized());
        } catch {
          // ignore
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const handleMinimize = () => {
    if (!isTauri()) return;
    void getCurrentWindow().minimize();
  };

  const handleToggleMaximize = () => {
    if (!isTauri()) return;
    void getCurrentWindow().toggleMaximize();
  };

  const handleClose = () => {
    if (!isTauri()) return;
    void getCurrentWindow().close();
  };

  const closeAndRun = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  return (
    <header className="relative z-50 flex h-9 shrink-0 items-center justify-between border-b border-[#34312e] bg-[#1b1917] select-none">
      {/* Left Brand + Desktop Menus (NOT a drag region) */}
      <div
        ref={menuContainerRef}
        className="flex h-full items-center gap-1 pl-2.5"
      >
        <div className="mr-2 flex items-center gap-2">
          <div className="flex h-5 w-5 items-center justify-center rounded-[4px] bg-[#81b64c] shadow-sm">
            <span className="text-xs font-black leading-none text-white">♞</span>
          </div>
          <span className="text-[13px] font-extrabold tracking-tight text-white">
            Gambit
          </span>
        </div>

        {/* File Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setOpenMenu((prev) => (prev === 'file' ? null : 'file'))
            }
            onMouseEnter={() => {
              if (openMenu) setOpenMenu('file');
            }}
            className={`rounded-[4px] px-2.5 py-1 text-[12.5px] font-medium transition-colors ${
              openMenu === 'file'
                ? 'bg-[#35322e] text-white'
                : 'text-[#c2bfb9] hover:bg-[#2a2724] hover:text-white'
            }`}
          >
            File
          </button>

          {openMenu === 'file' && (
            <div className="absolute left-0 top-full mt-1 min-w-[220px] rounded-md border border-[#45423e] bg-[#262421] py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
              <button
                type="button"
                onClick={() =>
                  closeAndRun(() => {
                    resetBoard();
                    setActiveSection('analysis');
                  })
                }
                className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[13px] text-[#e5e2dc] hover:bg-[#383531]"
              >
                <span>New Analysis Board</span>
              </button>
              <button
                type="button"
                onClick={() => closeAndRun(triggerImportTab)}
                className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[13px] text-[#e5e2dc] hover:bg-[#383531]"
              >
                <span>Import PGN / FEN...</span>
              </button>
              <button
                type="button"
                onClick={() => closeAndRun(() => setBoardEditorOpen(true))}
                className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[13px] text-[#e5e2dc] hover:bg-[#383531]"
              >
                <span>Board Editor</span>
              </button>
              <div className="my-1 border-t border-[#3d3a37]" />
              <button
                type="button"
                onClick={() => closeAndRun(handleClose)}
                className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[13px] text-[#ff8678] hover:bg-[#383531]"
              >
                <span>Quit Gambit</span>
                <span className="text-[11px] text-[#8b8987]">Alt+F4</span>
              </button>
            </div>
          )}
        </div>

        {/* View Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setOpenMenu((prev) => (prev === 'view' ? null : 'view'))
            }
            onMouseEnter={() => {
              if (openMenu) setOpenMenu('view');
            }}
            className={`rounded-[4px] px-2.5 py-1 text-[12.5px] font-medium transition-colors ${
              openMenu === 'view'
                ? 'bg-[#35322e] text-white'
                : 'text-[#c2bfb9] hover:bg-[#2a2724] hover:text-white'
            }`}
          >
            View
          </button>

          {openMenu === 'view' && (
            <div className="absolute left-0 top-full mt-1 min-w-[236px] rounded-md border border-[#45423e] bg-[#262421] py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
              <button
                type="button"
                onClick={() => closeAndRun(flipBoard)}
                className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[13px] text-[#e5e2dc] hover:bg-[#383531]"
              >
                <span>Flip Board</span>
                <span className="text-[11px] text-[#8b8987]">F</span>
              </button>
              <div className="my-1 border-t border-[#3d3a37]" />
              {[
                { key: 'showEvalBar' as const, label: 'Evaluation Bar' },
                { key: 'showCoordinates' as const, label: 'Board Coordinates' },
                { key: 'showLegalMoves' as const, label: 'Legal Move Dots' },
                { key: 'sidebarCollapsed' as const, label: 'Compact Sidebar' },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() =>
                    closeAndRun(() =>
                      prefs.setPreference(item.key, !prefs[item.key])
                    )
                  }
                  className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[13px] text-[#e5e2dc] hover:bg-[#383531]"
                >
                  <span>{item.label}</span>
                  {prefs[item.key] && (
                    <Check className="h-4 w-4 text-[#81b64c]" />
                  )}
                </button>
              ))}
              <div className="my-1 border-t border-[#3d3a37]" />
              <button
                type="button"
                onClick={() => closeAndRun(() => setActiveSection('settings'))}
                className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[13px] text-[#e5e2dc] hover:bg-[#383531]"
              >
                <span>Themes & Preferences</span>
              </button>
            </div>
          )}
        </div>

        {/* Navigate Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setOpenMenu((prev) => (prev === 'navigate' ? null : 'navigate'))
            }
            onMouseEnter={() => {
              if (openMenu) setOpenMenu('navigate');
            }}
            className={`rounded-[4px] px-2.5 py-1 text-[12.5px] font-medium transition-colors ${
              openMenu === 'navigate'
                ? 'bg-[#35322e] text-white'
                : 'text-[#c2bfb9] hover:bg-[#2a2724] hover:text-white'
            }`}
          >
            Navigate
          </button>

          {openMenu === 'navigate' && (
            <div className="absolute left-0 top-full mt-1 min-w-[220px] rounded-md border border-[#45423e] bg-[#262421] py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
              {(Object.keys(SECTION_TITLES) as NavSection[]).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => closeAndRun(() => setActiveSection(sec))}
                  className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[13px] text-[#e5e2dc] hover:bg-[#383531]"
                >
                  <span>{SECTION_TITLES[sec]}</span>
                  {activeSection === sec && (
                    <Check className="h-4 w-4 text-[#81b64c]" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Center Window Drag Region */}
      <div
        data-tauri-drag-region
        onDoubleClick={handleToggleMaximize}
        className="flex h-full flex-1 items-center justify-center px-4"
      >
        <span className="pointer-events-none truncate text-[12px] font-semibold text-[#8b8987]">
          {SECTION_TITLES[activeSection]}
        </span>
      </div>

      {/* Right Window Controls (NOT a drag region) */}
      <div className="flex h-full items-center">
        <button
          type="button"
          onClick={handleMinimize}
          title="Minimize"
          aria-label="Minimize"
          className="flex h-9 w-11 items-center justify-center text-[#bababa] transition-colors hover:bg-[#2f2d2a] hover:text-white"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleToggleMaximize}
          title={isMaximized ? 'Restore Down' : 'Maximize'}
          aria-label={isMaximized ? 'Restore Down' : 'Maximize'}
          className="flex h-9 w-11 items-center justify-center text-[#bababa] transition-colors hover:bg-[#2f2d2a] hover:text-white"
        >
          {isMaximized ? (
            <Copy className="h-3.5 w-3.5" />
          ) : (
            <Square className="h-3.5 w-3.5" />
          )}
        </button>
        <button
          type="button"
          onClick={handleClose}
          title="Close"
          aria-label="Close"
          className="flex h-9 w-11 items-center justify-center text-[#bababa] transition-colors hover:bg-[#e81123] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};
