import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit2,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  PlannerTask,
  Priority,
  TaskCategory,
} from '../types/planmate';
import {
  formatDateHeader,
  formatDuration,
  formatTimeDisplay,
  formatTotalMinutes,
  getTomorrowDateString,
  hasTimeOverlap,
  timeToMinutes,
  toLocalDateString,
} from '../utils/time';

interface PlannerPanelProps {
  tasks: PlannerTask[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onAddTask: (task: Omit<PlannerTask, 'id'>) => void;
  onUpdateTask: (task: PlannerTask) => void;
  onDeleteTask: (id: string) => void;
  onToggleComplete: (id: string) => void;
  onClearDay: (date: string) => void;
}

const CATEGORIES: TaskCategory[] = [
  'Work',
  'Study',
  'Fitness',
  'Meeting',
  'Personal',
  'Break',
];

const PRIORITIES: Priority[] = ['high', 'medium', 'low'];

export const PlannerPanel: React.FC<PlannerPanelProps> = ({
  tasks,
  selectedDate,
  onSelectDate,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onToggleComplete,
  onClearDay,
}) => {
  const [priorityFilter, setPriorityFilter] = useState<'all' | Priority>('all');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [category, setCategory] = useState<TaskCategory>('Work');

  const todayStr = toLocalDateString();
  const tomorrowStr = getTomorrowDateString();

  const availableDates = useMemo(() => {
    const set = new Set<string>([todayStr, tomorrowStr, selectedDate]);
    for (const t of tasks) {
      set.add(t.date);
    }
    return Array.from(set).sort();
  }, [tasks, todayStr, tomorrowStr, selectedDate]);

  const dayTasks = useMemo(() => {
    return tasks
      .filter((t) => t.date === selectedDate)
      .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
  }, [tasks, selectedDate]);

  const filteredTasks = useMemo(() => {
    if (priorityFilter === 'all') return dayTasks;
    return dayTasks.filter((t) => t.priority === priorityFilter);
  }, [dayTasks, priorityFilter]);

  const stats = useMemo(() => {
    const completed = dayTasks.filter((t) => t.completed).length;
    const totalMins = dayTasks.reduce((sum, t) => {
      const diff = timeToMinutes(t.endTime) - timeToMinutes(t.startTime);
      return sum + Math.max(0, diff);
    }, 0);
    return {
      total: dayTasks.length,
      completed,
      totalDuration: formatTotalMinutes(totalMins),
    };
  }, [dayTasks]);

  const openAddForm = () => {
    setEditingId(null);
    setTitle('');
    setStartTime('09:00');
    setEndTime('10:00');
    setDescription('');
    setPriority('medium');
    setCategory('Work');
    setFormError(null);
    setShowForm(true);
  };

  const openEditForm = (task: PlannerTask) => {
    setEditingId(task.id);
    setTitle(task.title);
    setStartTime(task.startTime);
    setEndTime(task.endTime);
    setDescription(task.description);
    setPriority(task.priority);
    setCategory(task.category);
    setFormError(null);
    setShowForm(true);
  };

  const handleSaveTask = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Please enter a task name.');
      return;
    }

    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      setFormError('End time must be after start time.');
      return;
    }

    const conflict = hasTimeOverlap(tasks, {
      id: editingId ?? undefined,
      date: selectedDate,
      startTime,
      endTime,
    });

    if (conflict) {
      setFormError(
        `Overlaps with "${conflict.title}" (${formatTimeDisplay(conflict.startTime)} – ${formatTimeDisplay(conflict.endTime)}).`
      );
      return;
    }

    if (editingId) {
      const existing = tasks.find((t) => t.id === editingId);
      onUpdateTask({
        id: editingId,
        title: trimmedTitle,
        date: selectedDate,
        startTime,
        endTime,
        description: description.trim(),
        priority,
        category,
        completed: existing?.completed ?? false,
      });
    } else {
      onAddTask({
        title: trimmedTitle,
        date: selectedDate,
        startTime,
        endTime,
        description: description.trim(),
        priority,
        category,
        completed: false,
      });
    }

    setShowForm(false);
    setEditingId(null);
  };

  return (
    <section
      aria-label="Timetable"
      className="flex h-full flex-col rounded-2xl border border-[#EAE6F4] bg-white shadow-[0_1px_3px_rgba(31,29,43,0.03)] overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1EEF8] px-5 py-4 sm:px-7">
        <div>
          <h2 className="font-display text-base font-semibold text-[#1F1D2B]">
            Daily Timetable
          </h2>
          <p className="font-mono text-xs tabular-nums text-[#7B768F]">
            {stats.total} {stats.total === 1 ? 'block' : 'blocks'} ·{' '}
            {stats.completed} done · {stats.totalDuration} scheduled
          </p>
        </div>

        <button
          type="button"
          onClick={openAddForm}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#6B4CE6] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#5A3BD4] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add Time Block</span>
        </button>
      </div>

      {/* Date Selector + Priority Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE6F4] bg-[#FAF9FE] px-5 py-3 sm:px-7">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {availableDates.map((dateStr) => (
            <button
              key={dateStr}
              type="button"
              onClick={() => onSelectDate(dateStr)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedDate === dateStr
                  ? 'bg-[#6B4CE6] text-white'
                  : 'text-[#57536A] hover:bg-[#EFEBF8] hover:text-[#1F1D2B]'
              }`}
            >
              {formatDateHeader(dateStr)}
            </button>
          ))}
          <input
            type="date"
            aria-label="Jump to date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) onSelectDate(e.target.value);
            }}
            className="ml-1 rounded-xl border border-[#DFD9EE] bg-white px-2.5 py-1.5 text-xs font-mono text-[#433E56] focus:border-[#6B4CE6] focus:outline-none"
          />
        </div>

        <div
          role="group"
          aria-label="Filter tasks by priority"
          className="flex items-center gap-1 rounded-xl bg-[#EFEBF8] p-1"
        >
          {(['all', ...PRIORITIES] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPriorityFilter(p)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap cursor-pointer ${
                priorityFilter === p
                  ? 'bg-white text-[#1F1D2B] shadow-xs'
                  : 'text-[#57536A] hover:text-[#1F1D2B]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Task Add / Edit Inline Drawer */}
      {showForm && (
        <form
          onSubmit={handleSaveTask}
          className="border-b border-[#EAE6F4] bg-[#FAF9FE] px-5 py-4 sm:px-7 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#1F1D2B]">
              {editingId
                ? 'Edit Time Block'
                : `Add Time Block · ${formatDateHeader(selectedDate)}`}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs font-medium text-[#57536A] hover:text-[#1F1D2B] cursor-pointer"
            >
              Cancel
            </button>
          </div>

          {formError && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#433E56] sm:col-span-2">
              Task Name
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Study algorithms"
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              />
            </label>

            <label className="block text-xs font-medium text-[#433E56]">
              Start Time
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              />
            </label>

            <label className="block text-xs font-medium text-[#433E56]">
              End Time
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              />
            </label>

            <label className="block text-xs font-medium text-[#433E56]">
              Priority
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>

            <label className="block text-xs font-medium text-[#433E56]">
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-[#433E56] sm:col-span-2">
              Description
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief details or goals for this block"
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="submit"
              className="rounded-xl bg-[#6B4CE6] px-4 py-2 text-xs font-medium text-white hover:bg-[#5A3BD4] transition-colors cursor-pointer"
            >
              {editingId ? 'Save Changes' : 'Save Time Block'}
            </button>
          </div>
        </form>
      )}

      {/* Editorial Time-Blocked Schedule Layout */}
      <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7">
        {filteredTasks.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-12 text-center">
            <p className="font-display text-sm font-semibold text-[#1F1D2B]">
              No blocks scheduled for {formatDateHeader(selectedDate)}
            </p>
            <p className="mt-1 max-w-sm text-xs text-[#7B768F] leading-relaxed">
              Ask the AI assistant in Chat to generate a timetable for your free
              hours, or add a time block manually.
            </p>
            <button
              type="button"
              onClick={openAddForm}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-[#DFD9EE] bg-white px-4 py-2 text-xs font-medium text-[#1F1D2B] hover:bg-[#F8F7FC] transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add First Block</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <ol className="divide-y divide-[#EFEBF8] border-b border-[#EFEBF8]">
              {filteredTasks.map((task) => {
                const priorityColor =
                  task.priority === 'high'
                    ? 'text-red-700'
                    : task.priority === 'medium'
                      ? 'text-amber-700'
                      : 'text-[#7B768F]';

                return (
                  <li
                    key={task.id}
                    className="group flex flex-col gap-2.5 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-5 hover:bg-[#FAF9FE]/70 transition-colors rounded-xl px-2.5 -mx-2.5"
                  >
                    {/* Time Rail */}
                    <div className="flex items-center justify-between sm:block sm:w-36 sm:shrink-0 pt-0.5">
                      <p className="font-mono text-xs font-semibold tabular-nums text-[#5335C6] whitespace-nowrap">
                        {formatTimeDisplay(task.startTime)} –{' '}
                        {formatTimeDisplay(task.endTime)}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-[#8F89A3] sm:mt-0.5">
                        {formatDuration(task.startTime, task.endTime)}
                      </p>
                    </div>

                    {/* Task Block Details */}
                    <div className="flex flex-1 items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => onToggleComplete(task.id)}
                        aria-label={
                          task.completed
                            ? `Mark ${task.title} incomplete`
                            : `Mark ${task.title} complete`
                        }
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                          task.completed
                            ? 'border-[#6B4CE6] bg-[#6B4CE6] text-white'
                            : 'border-[#CFC8E3] bg-white hover:border-[#6B4CE6]'
                        }`}
                      >
                        {task.completed && (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-medium ${
                            task.completed
                              ? 'line-through text-[#9A94AE]'
                              : 'text-[#1F1D2B]'
                          }`}
                        >
                          {task.title}
                        </p>

                        <p className="mt-0.5 text-xs text-[#7B768F]">
                          <span>{task.category}</span>
                          <span aria-hidden="true"> · </span>
                          <span className={`capitalize ${priorityColor}`}>
                            {task.priority} priority
                          </span>
                        </p>

                        {task.description && (
                          <p className="mt-1 text-xs text-[#57536A] leading-relaxed">
                            {task.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Row Controls */}
                    <div className="flex items-center justify-end gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditForm(task)}
                        aria-label={`Edit ${task.title}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8F89A3] hover:bg-[#EFEBF8] hover:text-[#1F1D2B] transition-colors cursor-pointer"
                      >
                        <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTask(task.id)}
                        aria-label={`Delete ${task.title}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8F89A3] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>

            {dayTasks.length > 0 && (
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => onClearDay(selectedDate)}
                  className="text-xs font-medium text-[#7B768F] hover:text-red-700 transition-colors cursor-pointer"
                >
                  Clear {formatDateHeader(selectedDate)} timetable
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
