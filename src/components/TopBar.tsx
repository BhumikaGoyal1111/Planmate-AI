import React from 'react';
import { BellPlus } from 'lucide-react';
import type { WorkspaceSection } from './Sidebar';

interface TopBarProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  onOpenNewReminder: () => void;
  activeAlarmCount: number;
}

const SECTION_TITLES: Record<WorkspaceSection, string> = {
  chat: 'AI Assistant',
  tasks: 'My Tasks',
  timetable: 'Timetable',
  reminders: 'Reminders',
  progress: 'Progress',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  onSelectSection,
  onOpenNewReminder,
  activeAlarmCount,
}) => {
  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  return (
    <header className="sticky top-0 z-20 flex h-14 sm:h-16 shrink-0 items-center justify-between gap-4 border-b border-[#EAE6F4] bg-white/95 px-4 backdrop-blur-xs sm:px-6">
      {/* Left: Mobile Brand / Desktop Section Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => onSelectSection('chat')}
          className="flex lg:hidden items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B4CE6] cursor-pointer shrink-0"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#6B4CE6] text-white font-display text-xs font-bold">
            P
          </span>
          <span className="font-display text-base font-bold tracking-tight text-[#1F1D2B] whitespace-nowrap">
            PlanMate AI
          </span>
        </button>

        <div className="hidden lg:flex items-baseline gap-3 min-w-0">
          <h1 className="font-display text-base font-semibold tracking-tight text-[#1F1D2B] whitespace-nowrap">
            {SECTION_TITLES[activeSection]}
          </h1>
          <span aria-hidden="true" className="text-[#D5CEE8]">
            ·
          </span>
          <span className="font-mono text-xs tabular-nums text-[#7B768F] whitespace-nowrap">
            {todayLabel}
          </span>
        </div>
      </div>

      {/* Right: Primary Action */}
      <div className="flex items-center gap-3 shrink-0">
        {activeAlarmCount > 0 && (
          <button
            type="button"
            onClick={() => onSelectSection('reminders')}
            className="hidden sm:inline-flex items-center rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            {activeAlarmCount} active {activeAlarmCount === 1 ? 'alert' : 'alerts'}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenNewReminder}
          className="inline-flex items-center gap-2 rounded-xl bg-[#6B4CE6] px-3.5 py-2 text-xs sm:text-sm font-medium text-white shadow-xs hover:bg-[#5A3BD4] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B4CE6] focus-visible:ring-offset-2"
        >
          <BellPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>New Reminder</span>
        </button>
      </div>
    </header>
  );
};
