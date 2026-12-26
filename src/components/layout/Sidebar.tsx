import React from 'react';
import {
  BookMarked,
  Bot,
  Compass,
  Cpu,
  Database,
  PanelLeftClose,
  PanelLeftOpen,
  Puzzle,
  SearchCheck,
  Settings,
  Swords,
  Users,
} from 'lucide-react';
import type { NavSection } from '@/core/types';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.FC<{ className?: string }>;
  badge?: string;
}

const PRIMARY_ITEMS: NavItem[] = [
  { id: 'analysis', label: 'Analysis', icon: Compass },
  { id: 'review', label: 'Game Review', icon: SearchCheck },
  { id: 'play', label: 'Play Bots', icon: Bot },
  { id: 'puzzles', label: 'Puzzles', icon: Puzzle },
  { id: 'middlegame', label: 'Middlegame', icon: Swords },
  { id: 'repertoire', label: 'Repertoire', icon: BookMarked },
  { id: 'databases', label: 'Databases', icon: Database },
  { id: 'users', label: 'Users', icon: Users },
];

const SECONDARY_ITEMS: NavItem[] = [
  { id: 'engines', label: 'Engines', icon: Cpu },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC = () => {
  const activeSection = useWorkspaceStore((s) => s.activeSection);
  const setActiveSection = useWorkspaceStore((s) => s.setActiveSection);
  const collapsed = usePreferencesStore((s) => s.sidebarCollapsed);
  const setPreference = usePreferencesStore((s) => s.setPreference);

  const renderItem = (item: NavItem) => {
    const Icon = item.icon;
    const active = activeSection === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => setActiveSection(item.id)}
        title={collapsed ? item.label : undefined}
        className={`group relative flex w-full items-center gap-3 rounded-[6px] px-3 py-2.5 text-[14px] font-semibold transition-colors ${
          active
            ? 'bg-[#35322e] text-white'
            : 'text-[#bababa] hover:bg-[#2f2d2a] hover:text-white'
        } ${collapsed ? 'justify-center px-0' : ''}`}
      >
        {active && (
          <span className="absolute left-0 top-1.5 bottom-1.5 w-[3.5px] rounded-r bg-[#81b64c]" />
        )}
        <Icon
          className={`h-5 w-5 shrink-0 ${
            active ? 'text-[#81b64c]' : 'text-[#9b9892] group-hover:text-white'
          }`}
        />
        {!collapsed && (
          <>
            <span className="truncate">{item.label}</span>
            {item.badge && (
              <span className="ml-auto rounded bg-[#383531] px-1.5 py-0.5 text-[11px] font-bold text-[#8b8987]">
                {item.badge}
              </span>
            )}
          </>
        )}
      </button>
    );
  };

  return (
    <nav
      className={`flex h-full shrink-0 flex-col justify-between border-r border-[#3d3a37] bg-[#262421] py-2.5 transition-all duration-150 select-none ${
        collapsed ? 'w-[64px] px-2' : 'w-[210px] px-3'
      }`}
    >
      <div className="space-y-2.5">
        {/* Compact Sidebar Collapse Header */}
        <div
          className={`flex h-8 items-center ${
            collapsed ? 'justify-center' : 'justify-between px-1.5'
          }`}
        >
          {!collapsed && (
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#8b8987]">
              Navigation
            </span>
          )}
          <button
            type="button"
            onClick={() => setPreference('sidebarCollapsed', !collapsed)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-[5px] p-1.5 text-[#8b8987] transition-colors hover:bg-[#35322e] hover:text-white"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4.5 w-4.5" />
            ) : (
              <PanelLeftClose className="h-4.5 w-4.5" />
            )}
          </button>
        </div>

        {/* Primary Navigation */}
        <div className="space-y-1">{PRIMARY_ITEMS.map(renderItem)}</div>
      </div>

      {/* Bottom Controls */}
      <div className="space-y-1 border-t border-[#3d3a37] pt-2.5">
        {SECONDARY_ITEMS.map(renderItem)}
      </div>
    </nav>
  );
};
