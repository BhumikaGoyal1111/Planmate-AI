import React, { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import type {
  PlannerTask,
  ReminderItem,
  TaskCategory,
} from '../types/planmate';
import {
  formatTotalMinutes,
  timeToMinutes,
  toLocalDateString,
} from '../utils/time';

interface ProgressPanelProps {
  tasks: PlannerTask[];
  reminders: ReminderItem[];
  onNavigateChat: () => void;
  onNavigateTasks: () => void;
  onNavigateTimetable: () => void;
  onNavigateReminders: () => void;
}

const ALL_CATEGORIES: TaskCategory[] = [
  'Work',
  'Study',
  'Fitness',
  'Meeting',
  'Personal',
  'Break',
];

export const ProgressPanel: React.FC<ProgressPanelProps> = ({
  tasks,
  reminders,
  onNavigateChat,
  onNavigateTasks,
  onNavigateTimetable,
  onNavigateReminders,
}) => {
  const todayStr = toLocalDateString();

  const metrics = useMemo(() => {
    const todayTasks = tasks.filter((t) => t.date === todayStr);
    const todayDone = todayTasks.filter((t) => t.completed).length;
    const todayPct =
      todayTasks.length > 0
        ? Math.round((todayDone / todayTasks.length) * 100)
        : 0;

    const totalDone = tasks.filter((t) => t.completed).length;
    const totalPending = tasks.length - totalDone;

    const totalPlannedMins = tasks.reduce((sum, t) => {
      return sum + Math.max(0, timeToMinutes(t.endTime) - timeToMinutes(t.startTime));
    }, 0);

    const todayPlannedMins = todayTasks.reduce((sum, t) => {
      return sum + Math.max(0, timeToMinutes(t.endTime) - timeToMinutes(t.startTime));
    }, 0);

    const upcomingReminders = reminders.filter(
      (r) => r.status === 'upcoming'
    ).length;
    const completedReminders = reminders.filter(
      (r) => r.status === 'completed'
    ).length;

    const categoryRows = ALL_CATEGORIES.map((category) => {
      const catTasks = tasks.filter((t) => t.category === category);
      const mins = catTasks.reduce((sum, t) => {
        return sum + Math.max(0, timeToMinutes(t.endTime) - timeToMinutes(t.startTime));
      }, 0);
      const done = catTasks.filter((t) => t.completed).length;
      return {
        category,
        count: catTasks.length,
        done,
        minutes: mins,
      };
    }).filter((row) => row.count > 0);

    const maxCategoryMins = Math.max(
      1,
      ...categoryRows.map((r) => r.minutes)
    );

    return {
      todayTotal: todayTasks.length,
      todayDone,
      todayPct,
      todayDuration: formatTotalMinutes(todayPlannedMins),
      totalTasks: tasks.length,
      totalDone,
      totalPending,
      totalDuration: formatTotalMinutes(totalPlannedMins),
      upcomingReminders,
      completedReminders,
      categoryRows,
      maxCategoryMins,
    };
  }, [tasks, reminders, todayStr]);

  return (
    <section
      aria-label="Progress Overview"
      className="flex h-full flex-col rounded-2xl border border-[#EAE6F4] bg-white shadow-[0_1px_3px_rgba(31,29,43,0.03)] overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1EEF8] px-5 py-4 sm:px-7">
        <div>
          <h2 className="font-display text-base font-semibold text-[#1F1D2B]">
            Progress Overview
          </h2>
          <p className="text-xs text-[#7B768F]">
            Live summary computed from your saved tasks, timetables, and reminders
          </p>
        </div>

        <button
          type="button"
          onClick={onNavigateChat}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD9EE] bg-white px-3.5 py-2 text-xs font-medium text-[#433E56] hover:bg-[#F3F0FA] transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>Ask PlanMate AI</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-7">
        <div className="mx-auto max-w-4xl space-y-8">
          {/* Primary Metric Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#EAE6F4] bg-[#FAF9FE] p-4">
              <p className="text-xs font-medium text-[#7B768F]">
                Today&apos;s completion
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#1F1D2B]">
                {metrics.todayPct}%
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-[#57536A]">
                {metrics.todayDone} of {metrics.todayTotal} tasks done
              </p>
            </div>

            <div className="rounded-2xl border border-[#EAE6F4] bg-[#FAF9FE] p-4">
              <p className="text-xs font-medium text-[#7B768F]">
                Scheduled today
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#1F1D2B]">
                {metrics.todayDuration}
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-[#57536A]">
                {metrics.totalDuration} across all days
              </p>
            </div>

            <div className="rounded-2xl border border-[#EAE6F4] bg-[#FAF9FE] p-4">
              <p className="text-xs font-medium text-[#7B768F]">
                Tasks overview
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#1F1D2B]">
                {metrics.totalDone}/{metrics.totalTasks}
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-[#57536A]">
                {metrics.totalPending} remaining
              </p>
            </div>

            <div className="rounded-2xl border border-[#EAE6F4] bg-[#FAF9FE] p-4">
              <p className="text-xs font-medium text-[#7B768F]">
                Reminders completed
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#1F1D2B]">
                {metrics.completedReminders}
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-[#57536A]">
                {metrics.upcomingReminders} upcoming alerts
              </p>
            </div>
          </div>

          {/* Today Progress Bar */}
          <div className="border-t border-[#EFEBF8] pt-6">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#1F1D2B]">
                Daily completion progress
              </span>
              <span className="font-mono tabular-nums text-[#5335C6]">
                {metrics.todayDone}/{metrics.todayTotal} blocks
              </span>
            </div>
            <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#EFEBF8]">
              <div
                className="h-full rounded-full bg-[#6B4CE6] transition-transform duration-300 origin-left"
                style={{ width: `${metrics.todayPct}%` }}
              />
            </div>
          </div>

          {/* Time Allocation by Category */}
          <div className="border-t border-[#EFEBF8] pt-6">
            <h3 className="font-display text-sm font-semibold text-[#1F1D2B]">
              Planned focus by category
            </h3>

            {metrics.categoryRows.length === 0 ? (
              <div className="mt-3 rounded-xl border border-[#EAE6F4] bg-[#FAF9FE] p-5 text-center">
                <p className="text-xs text-[#57536A]">
                  No timetable tasks recorded yet. Create a daily schedule in
                  Chat or Timetable to track time across categories.
                </p>
              </div>
            ) : (
              <ul className="mt-4 space-y-3.5">
                {metrics.categoryRows.map((row) => {
                  const pct = Math.max(
                    6,
                    Math.round((row.minutes / metrics.maxCategoryMins) * 100)
                  );
                  return (
                    <li key={row.category} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="font-medium text-[#1F1D2B]">
                          {row.category}
                        </span>
                        <span className="font-mono tabular-nums text-[#57536A]">
                          {formatTotalMinutes(row.minutes)} · {row.done}/
                          {row.count} done
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1EEF8]">
                        <div
                          className="h-full rounded-full bg-[#6B4CE6]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Quick Jump Links */}
          <div className="grid gap-3 border-t border-[#EFEBF8] pt-6 sm:grid-cols-3">
            <button
              type="button"
              onClick={onNavigateTasks}
              className="flex items-center justify-between rounded-xl border border-[#EAE6F4] bg-white px-4 py-3 text-xs font-medium text-[#1F1D2B] hover:border-[#C5B6F2] hover:bg-[#FAF9FE] transition-colors cursor-pointer"
            >
              <span>Review My Tasks</span>
              <ArrowRight className="h-3.5 w-3.5 text-[#6B4CE6]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onNavigateTimetable}
              className="flex items-center justify-between rounded-xl border border-[#EAE6F4] bg-white px-4 py-3 text-xs font-medium text-[#1F1D2B] hover:border-[#C5B6F2] hover:bg-[#FAF9FE] transition-colors cursor-pointer"
            >
              <span>Open Timetable</span>
              <ArrowRight className="h-3.5 w-3.5 text-[#6B4CE6]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onNavigateReminders}
              className="flex items-center justify-between rounded-xl border border-[#EAE6F4] bg-white px-4 py-3 text-xs font-medium text-[#1F1D2B] hover:border-[#C5B6F2] hover:bg-[#FAF9FE] transition-colors cursor-pointer"
            >
              <span>Manage Reminders</span>
              <ArrowRight className="h-3.5 w-3.5 text-[#6B4CE6]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
