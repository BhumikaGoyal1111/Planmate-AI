import React from 'react';
import {
  BarChart3,
  Bell,
  CalendarDays,
  CheckSquare,
  MessageSquare,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type WorkspaceSection =
  | 'chat'
  | 'tasks'
  | 'timetable'
  | 'reminders'
  | 'progress';

interface SidebarProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  pendingTaskCount: number;
  todayTaskCount: number;
  upcomingReminderCount: number;
  activeAlarmCount: number;
  isPushSubscribed: boolean;
}

interface NavItemConfig {
  id: WorkspaceSection;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  badge?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  pendingTaskCount,
  todayTaskCount,
  upcomingReminderCount,
  activeAlarmCount,
  isPushSubscribed,
}) => {
  const navItems: NavItemConfig[] = [
    {
      id: 'chat',
      label: 'Chat',
      mobileLabel: 'Chat',
      icon: MessageSquare,
    },
    {
      id: 'tasks',
      label: 'My Tasks',
      mobileLabel: 'Tasks',
      icon: CheckSquare,
      badge: pendingTaskCount > 0 ? String(pendingTaskCount) : undefined,
    },
    {
      id: 'timetable',
      label: 'Timetable',
      mobileLabel: 'Schedule',
      icon: CalendarDays,
      badge: todayTaskCount > 0 ? String(todayTaskCount) : undefined,
    },
    {
      id: 'reminders',
      label: 'Reminders',
      mobileLabel: 'Alerts',
      icon: Bell,
      badge:
        activeAlarmCount > 0
          ? `${activeAlarmCount}!`
          : upcomingReminderCount > 0
            ? String(upcomingReminderCount)
            : undefined,
    },
    {
      id: 'progress',
      label: 'Progress',
      mobileLabel: 'Progress',
      icon: BarChart3,
    },
  ];

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        aria-label="Workspace navigation"
        className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-[#EAE6F4] bg-white"
      >
        <div className="flex h-16 items-center px-5 border-b border-[#F1EEF8]">
          <button
            type="button"
            onClick={() => onSelectSection('chat')}
            className="flex items-center gap-2.5 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B4CE6] cursor-pointer"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#6B4CE6] text-white font-display text-sm font-bold shadow-xs">
              P
            </span>
            <span className="font-display text-base font-bold tracking-tight text-[#1F1D2B] whitespace-nowrap">
              PlanMate AI
            </span>
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B4CE6] ${
                  isActive
                    ? 'bg-[#F2EEFF] text-[#5335C6]'
                    : 'text-[#57536A] hover:bg-[#F8F7FC] hover:text-[#1F1D2B]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-[#6B4CE6]' : 'text-[#7B768F]'
                    }`}
                    aria-hidden={true}
                  />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                {item.badge && (
                  <span
                    className={`font-mono text-xs tabular-nums shrink-0 ${
                      item.id === 'reminders' && activeAlarmCount > 0
                        ? 'font-semibold text-red-600'
                        : isActive
                          ? 'text-[#5335C6]'
                          : 'text-[#7B768F]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#F1EEF8] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs text-[#57536A]">
            <span className="truncate">Background push</span>
            <button
              type="button"
              onClick={() => onSelectSection('reminders')}
              className={`font-medium whitespace-nowrap cursor-pointer hover:underline underline-offset-2 ${
                isPushSubscribed ? 'text-emerald-700' : 'text-[#6B4CE6]'
              }`}
            >
              {isPushSubscribed ? 'Active' : 'Manage'}
            </button>
          </div>
          <div className="flex">
            <PWAInstallButton />
          </div>
        </div>
      </aside>

      {/* Compact Mobile & Tablet Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[#EAE6F4] bg-white/95 backdrop-blur-sm lg:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                isActive ? 'text-[#5335C6]' : 'text-[#57536A] hover:text-[#1F1D2B]'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive ? 'text-[#6B4CE6]' : 'text-[#7B768F]'
                }`}
                aria-hidden={true}
              />
              <span className="truncate max-w-full whitespace-nowrap">
                {item.mobileLabel}
              </span>
              {item.id === 'reminders' && activeAlarmCount > 0 && (
                <span className="sr-only">{activeAlarmCount} active alarms</span>
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
};
