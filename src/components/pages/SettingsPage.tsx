import React from 'react';
import { Clock, RotateCcw, Volume2 } from 'lucide-react';
import { BOT_DELAY_PRESETS } from '@/core/bots';
import { BOARD_THEMES } from '@/core/themes';
import type {
  AnimationSpeed,
  BoardThemeId,
  PieceSetId,
} from '@/core/types';
import { usePreferencesStore } from '@/stores/usePreferencesStore';

export const SettingsPage: React.FC = () => {
  const prefs = usePreferencesStore();

  return (
    <div className="flex-1 overflow-y-auto p-5">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-extrabold text-white">Settings</h1>
            <p className="mt-0.5 text-[13.5px] text-[#bababa]">
              Preferences persist automatically to Gambit&apos;s local SQLite database.
            </p>
          </div>
          <button
            type="button"
            onClick={() => prefs.resetPreferences()}
            className="flex items-center gap-2 rounded-md border border-[#45423e] bg-[#262421] px-4 py-2.5 text-[13px] font-semibold text-[#e2dfd9] hover:bg-[#35322e]"
          >
            <RotateCcw className="h-4 w-4" />
            Reset Defaults
          </button>
        </div>

        {/* Visuals */}
        <section className="rounded-lg border border-[#3d3a37] bg-[#262421] p-5 space-y-4">
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#8b8987]">
            Board & Pieces
          </h2>

          <div>
            <div className="mb-2 text-[13px] font-semibold text-[#d8d5cf]">
              Board Theme
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
                const t = BOARD_THEMES[id];
                const active = prefs.boardTheme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => prefs.setPreference('boardTheme', id)}
                    className={`flex flex-col items-center gap-2 rounded-md border p-2.5 transition-colors ${
                      active
                        ? 'border-[#81b64c] bg-[#33302c] text-white'
                        : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:border-[#5b5752]'
                    }`}
                  >
                    <div className="grid h-10 w-10 grid-cols-2 grid-rows-2 overflow-hidden rounded">
                      <span style={{ backgroundColor: t.light }} />
                      <span style={{ backgroundColor: t.dark }} />
                      <span style={{ backgroundColor: t.dark }} />
                      <span style={{ backgroundColor: t.light }} />
                    </div>
                    <span className="text-[13px] font-semibold">{t.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-2 text-[13px] font-semibold text-[#d8d5cf]">
                Piece Set
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['neo', 'classic', 'alpha'] as PieceSetId[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => prefs.setPreference('pieceSet', s)}
                    className={`rounded-md border py-2.5 text-[13px] font-semibold capitalize transition-colors ${
                      prefs.pieceSet === s
                        ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                        : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 text-[13px] font-semibold text-[#d8d5cf]">
                Animation Speed
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(['instant', 'fast', 'normal', 'slow'] as AnimationSpeed[]).map(
                  (spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => prefs.setPreference('animationSpeed', spd)}
                      className={`rounded-md border py-2.5 text-[13px] font-semibold capitalize transition-colors ${
                        prefs.animationSpeed === spd
                          ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                          : 'border-[#3d3a37] bg-[#211f1c] text-[#bababa] hover:text-white'
                      }`}
                    >
                      {spd}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Behavior & Audio */}
        <section className="rounded-lg border border-[#3d3a37] bg-[#262421] p-5 space-y-3">
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#8b8987]">
            Gameplay & Audio
          </h2>

          <div className="grid gap-3 sm:grid-cols-2">
            {/* Sound Volume */}
            <div className="flex items-center justify-between rounded bg-[#211f1c] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <Volume2 className="h-4.5 w-4.5 text-[#81b64c]" />
                <span className="text-[13.5px] font-medium text-white">
                  Sound Volume
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={prefs.soundVolume}
                  onChange={(e) =>
                    prefs.setPreference('soundVolume', parseFloat(e.target.value))
                  }
                  className="w-28 accent-[#81b64c]"
                />
                <span className="w-10 text-right text-[13px] font-bold text-[#bababa] tabular-nums">
                  {Math.round(prefs.soundVolume * 100)}%
                </span>
              </div>
            </div>

            {/* Bot Move Delay */}
            <div className="flex flex-col justify-between gap-2 rounded bg-[#211f1c] px-4 py-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Clock className="h-4.5 w-4.5 text-[#81b64c]" />
                  <span className="text-[13.5px] font-medium text-white">
                    Bot Move Delay
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <input
                    type="range"
                    min={100}
                    max={3000}
                    step={100}
                    value={prefs.botMoveDelayMs}
                    onChange={(e) =>
                      prefs.setPreference(
                        'botMoveDelayMs',
                        parseInt(e.target.value, 10)
                      )
                    }
                    className="w-28 accent-[#81b64c]"
                  />
                  <span className="w-10 text-right text-[13px] font-bold text-[#95bb4a] tabular-nums">
                    {(prefs.botMoveDelayMs / 1000).toFixed(1)}s
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {BOT_DELAY_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => prefs.setPreference('botMoveDelayMs', p.ms)}
                    className={`rounded border py-1 text-[11.5px] font-semibold transition-colors ${
                      Math.abs(prefs.botMoveDelayMs - p.ms) <= 100
                        ? 'border-[#81b64c] bg-[#81b64c]/20 text-white'
                        : 'border-[#3d3a37] bg-[#262421] text-[#bababa] hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {[
              { key: 'soundEnabled', label: 'Enable Move & Capture Sounds' },
              { key: 'showCoordinates', label: 'Show Rank & File Coordinates' },
              { key: 'showLegalMoves', label: 'Show Legal Move Indicators' },
              { key: 'highlightLastMove', label: 'Highlight Last Move Squares' },
              { key: 'showEvalBar', label: 'Show Evaluation Bar' },
              { key: 'autoSyncOnStartup', label: 'Auto-Sync Linked Accounts on Startup' },
            ].map((item) => {
              const k = item.key as
                | 'soundEnabled'
                | 'showCoordinates'
                | 'showLegalMoves'
                | 'highlightLastMove'
                | 'showEvalBar'
                | 'autoSyncOnStartup';
              return (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-center justify-between rounded bg-[#211f1c] px-4 py-3 text-[13.5px] font-medium text-[#e2dfd9] hover:bg-[#2c2a26]"
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={prefs[k]}
                    onChange={(e) => prefs.setPreference(k, e.target.checked)}
                    className="h-4.5 w-4.5 accent-[#81b64c]"
                  />
                </label>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
