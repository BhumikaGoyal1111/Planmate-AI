import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  Edit2,
  Plus,
  Search,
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
  hasTimeOverlap,
  timeToMinutes,
  toLocalDateString,
} from '../utils/time';

interface TasksPanelProps {
  tasks: PlannerTask[];
  onAddTask: (task: Omit<PlannerTask, 'id'>) => void;
  onUpdateTask: (task: PlannerTask) => void;
  onDeleteTask: (id: string) => void;
  onToggleComplete: (id: string) => void;
  onOpenTimetableDate: (date: string) => void;
}

const CATEGORIES: TaskCategory[] = [
  'Work',
  'Study',
  'Fitness',
  'Meeting',
  'Personal',
  'Break',
];

type TaskFilterTab = 'all' | 'today' | 'upcoming' | 'completed';

export const TasksPanel: React.FC<TasksPanelProps> = ({
  tasks,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onToggleComplete,
  onOpenTimetableDate,
}) => {
  const todayStr = toLocalDateString();
  const [filterTab, setFilterTab] = useState<TaskFilterTab>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TaskCategory>(
    'all'
  );
  const [searchQuery, setSearchQuery] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayStr);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [category, setCategory] = useState<TaskCategory>('Work');

  const counts = useMemo(() => {
    const todayCount = tasks.filter(
      (t) => t.date === todayStr && !t.completed
    ).length;
    const upcomingCount = tasks.filter(
      (t) => t.date >= todayStr && !t.completed
    ).length;
    const completedCount = tasks.filter((t) => t.completed).length;
    return {
      all: tasks.length,
      today: todayCount,
      upcoming: upcomingCount,
      completed: completedCount,
    };
  }, [tasks, todayStr]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (filterTab === 'today') return t.date === todayStr && !t.completed;
        if (filterTab === 'upcoming') return t.date >= todayStr && !t.completed;
        if (filterTab === 'completed') return t.completed;
        return true;
      })
      .filter((t) =>
        categoryFilter === 'all' ? true : t.category === categoryFilter
      )
      .filter((t) =>
        q
          ? t.title.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q) ||
            t.category.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
      });
  }, [tasks, filterTab, categoryFilter, searchQuery, todayStr]);

  const openAddForm = () => {
    setEditingId(null);
    setTitle('');
    setDate(todayStr);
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
    setDate(task.date);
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
      date,
      startTime,
      endTime,
    });
    if (conflict) {
      setFormError(
        `Overlaps with "${conflict.title}" on ${formatDateHeader(date)} (${formatTimeDisplay(conflict.startTime)} – ${formatTimeDisplay(conflict.endTime)}).`
      );
      return;
    }

    if (editingId) {
      const existing = tasks.find((t) => t.id === editingId);
      onUpdateTask({
        id: editingId,
        title: trimmedTitle,
        date,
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
        date,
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
      aria-label="My Tasks"
      className="flex h-full flex-col rounded-2xl border border-[#EAE6F4] bg-white shadow-[0_1px_3px_rgba(31,29,43,0.03)] overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1EEF8] px-5 py-4 sm:px-7">
        <div>
          <h2 className="font-display text-base font-semibold text-[#1F1D2B]">
            My Tasks
          </h2>
          <p className="font-mono text-xs tabular-nums text-[#7B768F]">
            {counts.upcoming} active · {counts.completed} completed ·{' '}
            {counts.all} total
          </p>
        </div>

        <button
          type="button"
          onClick={openAddForm}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#6B4CE6] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#5A3BD4] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add Task</span>
        </button>
      </div>

      {/* Filters & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE6F4] bg-[#FAF9FE] px-5 py-3 sm:px-7">
        <div
          role="tablist"
          aria-label="Task status filter"
          className="flex items-center gap-1 rounded-xl bg-[#EFEBF8] p-1"
        >
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'today', label: `Today (${counts.today})` },
              { id: 'upcoming', label: `Upcoming (${counts.upcoming})` },
              { id: 'completed', label: `Done (${counts.completed})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filterTab === item.id}
              onClick={() => setFilterTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                filterTab === item.id
                  ? 'bg-white text-[#1F1D2B] shadow-xs'
                  : 'text-[#57536A] hover:text-[#1F1D2B]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8F89A3]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks…"
              aria-label="Search tasks"
              className="w-44 sm:w-52 rounded-xl border border-[#DFD9EE] bg-white py-1.5 pl-8 pr-3 text-xs text-[#1F1D2B] placeholder:text-[#8F89A3] focus:border-[#6B4CE6] focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'all' | TaskCategory)
            }
            className="rounded-xl border border-[#DFD9EE] bg-white px-3 py-1.5 text-xs text-[#433E56] focus:border-[#6B4CE6] focus:outline-none"
          >
            <option value="all">All categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Add / Edit Inline Drawer */}
      {showForm && (
        <form
          onSubmit={handleSaveTask}
          className="border-b border-[#EAE6F4] bg-[#FAF9FE] px-5 py-4 sm:px-7 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#1F1D2B]">
              {editingId ? 'Edit Task' : 'New Task'}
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

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-medium text-[#433E56] sm:col-span-2">
              Task Name
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Revise algorithms"
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              />
            </label>

            <label className="block text-xs font-medium text-[#433E56]">
              Date
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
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

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block text-xs font-medium text-[#433E56]">
                Priority
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                  className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-2.5 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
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
                  className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-2.5 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-xs font-medium text-[#433E56] sm:col-span-3">
              Notes
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional goal or notes"
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              />
            </label>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              className="rounded-xl bg-[#6B4CE6] px-4 py-2 text-xs font-medium text-white hover:bg-[#5A3BD4] transition-colors cursor-pointer"
            >
              {editingId ? 'Save Changes' : 'Save Task'}
            </button>
          </div>
        </form>
      )}

      {/* Task List */}
      <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-7">
        {filteredTasks.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-12 text-center">
            <p className="font-display text-sm font-semibold text-[#1F1D2B]">
              {tasks.length === 0
                ? 'No tasks added yet'
                : 'No tasks match your current filters'}
            </p>
            <p className="mt-1 max-w-sm text-xs text-[#7B768F] leading-relaxed">
              Add a task manually or ask PlanMate AI in Chat to plan your day
              into structured blocks.
            </p>
            <button
              type="button"
              onClick={openAddForm}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-[#DFD9EE] bg-white px-4 py-2 text-xs font-medium text-[#1F1D2B] hover:bg-[#F8F7FC] transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Task</span>
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-[#EFEBF8] border-b border-[#EFEBF8]">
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
                  className="flex items-start justify-between gap-4 py-3.5 hover:bg-[#FAF9FE]/70 transition-colors rounded-lg px-2 -mx-2"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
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

                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          task.completed
                            ? 'line-through text-[#9A94AE]'
                            : 'text-[#1F1D2B]'
                        }`}
                      >
                        {task.title}
                      </p>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#7B768F]">
                        <button
                          type="button"
                          onClick={() => onOpenTimetableDate(task.date)}
                          className="inline-flex items-center gap-1 font-medium text-[#5335C6] hover:underline underline-offset-2 cursor-pointer"
                        >
                          <CalendarDays className="h-3 w-3" aria-hidden="true" />
                          <span>{formatDateHeader(task.date)}</span>
                        </button>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatTimeDisplay(task.startTime)} –{' '}
                          {formatTimeDisplay(task.endTime)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDuration(task.startTime, task.endTime)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{task.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`capitalize ${priorityColor}`}>
                          {task.priority} priority
                        </span>
                      </div>

                      {task.description && (
                        <p className="mt-1 text-xs text-[#57536A] leading-relaxed">
                          {task.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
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
          </ul>
        )}
      </div>
    </section>
  );
};
