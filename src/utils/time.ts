import type { PlannerTask } from '../types/planmate';

export function toLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTomorrowDateString(date: Date = new Date()): string {
  const next = new Date(date);
  next.setDate(next.getDate() + 1);
  return toLocalDateString(next);
}

export function toLocalTimeHHMM(date: Date = new Date()): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function formatTimeDisplay(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDuration(startHHMM: string, endHHMM: string): string {
  const diff = timeToMinutes(endHHMM) - timeToMinutes(startHHMM);
  if (diff <= 0) return '0m';
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

export function formatTotalMinutes(totalMinutes: number): string {
  if (totalMinutes <= 0) return '0m';
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

export function parseLocalDateAndTime(dateStr: string, timeStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (
    Number.isNaN(y) ||
    Number.isNaN(m) ||
    Number.isNaN(d) ||
    Number.isNaN(hh) ||
    Number.isNaN(mm)
  ) {
    return Date.now() + 60 * 60 * 1000;
  }
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
}

export function formatTimestampReadable(ts: number): string {
  const date = new Date(ts);
  const todayStr = toLocalDateString(new Date());
  const tomorrowStr = getTomorrowDateString(new Date());
  const targetStr = toLocalDateString(date);

  const timeFormatted = date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  if (targetStr === todayStr) return `Today at ${timeFormatted}`;
  if (targetStr === tomorrowStr) return `Tomorrow at ${timeFormatted}`;

  const dateFormatted = date.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return `${dateFormatted} at ${timeFormatted}`;
}

export function formatDateHeader(dateStr: string): string {
  const todayStr = toLocalDateString(new Date());
  const tomorrowStr = getTomorrowDateString(new Date());
  if (dateStr === todayStr) return 'Today';
  if (dateStr === tomorrowStr) return 'Tomorrow';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatCountdown(targetTs: number, nowTs: number): string {
  const diffSec = Math.round((targetTs - nowTs) / 1000);
  if (diffSec <= 0) return 'Due now';
  if (diffSec < 60) return `In ${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `In ${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hrs < 24) {
    return mins > 0 ? `In ${hrs}h ${mins}m` : `In ${hrs}h`;
  }
  const days = Math.floor(hrs / 24);
  return `In ${days}d`;
}

export function hasTimeOverlap(
  tasks: PlannerTask[],
  candidate: { id?: string; date: string; startTime: string; endTime: string }
): PlannerTask | undefined {
  const candStart = timeToMinutes(candidate.startTime);
  const candEnd = timeToMinutes(candidate.endTime);
  return tasks.find((t) => {
    if (t.date !== candidate.date) return false;
    if (candidate.id && t.id === candidate.id) return false;
    const tStart = timeToMinutes(t.startTime);
    const tEnd = timeToMinutes(t.endTime);
    return candStart < tEnd && candEnd > tStart;
  });
}

export function sortTasksChronologically(tasks: PlannerTask[]): PlannerTask[] {
  return [...tasks].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
  });
}

export function normalizeNonOverlappingTasks(tasks: PlannerTask[]): PlannerTask[] {
  const byDate = new Map<string, PlannerTask[]>();
  for (const task of tasks) {
    const list = byDate.get(task.date) ?? [];
    list.push({ ...task });
    byDate.set(task.date, list);
  }

  const result: PlannerTask[] = [];
  for (const [, dayTasks] of byDate) {
    dayTasks.sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
    let lastEnd = 0;
    for (const task of dayTasks) {
      let start = timeToMinutes(task.startTime);
      let end = timeToMinutes(task.endTime);
      if (end <= start) end = start + 30;
      const duration = end - start;
      if (start < lastEnd) {
        start = lastEnd;
        end = Math.min(23 * 60 + 59, start + duration);
      }
      lastEnd = end;
      result.push({
        ...task,
        startTime: minutesToHHMM(start),
        endTime: minutesToHHMM(end),
      });
    }
  }
  return sortTasksChronologically(result);
}
