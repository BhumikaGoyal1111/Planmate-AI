export type Priority = 'high' | 'medium' | 'low';

export type TaskCategory =
  | 'Work'
  | 'Study'
  | 'Fitness'
  | 'Meeting'
  | 'Personal'
  | 'Break';

export interface PlannerTask {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm (24h)
  endTime: string; // HH:mm (24h)
  description: string;
  priority: Priority;
  category: TaskCategory;
  completed: boolean;
}

export interface ScheduleTaskDraft {
  title: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  description: string;
  priority: Priority;
  category: TaskCategory;
}

export interface ScheduleProposal {
  action: 'replace' | 'append';
  date: string; // YYYY-MM-DD
  dateLabel: string;
  summary: string;
  tasks: ScheduleTaskDraft[];
}

export type ReminderSoundMode = 'notification' | 'alarm';

export interface ReminderProposal {
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm (24h)
  notes: string;
  soundMode?: ReminderSoundMode;
}

export interface ReminderItem {
  id: string;
  title: string;
  notes: string;
  scheduledAt: number; // Unix timestamp in ms
  timezone?: string;
  status: 'upcoming' | 'completed';
  soundMode: ReminderSoundMode;
  completedAt?: number | null;
  pushSentAt?: number | null;
  snoozeCount: number;
  createdAt: number;
}

export type AIIntent =
  | 'chat'
  | 'schedule'
  | 'reminder_ask_details'
  | 'reminder_confirm'
  | 'schedule_and_reminder_confirm';

export interface AIResponsePayload {
  reply: string;
  intent: AIIntent;
  scheduleProposal?: ScheduleProposal | null;
  reminderProposal?: ReminderProposal | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  intent?: AIIntent;
  scheduleProposal?: ScheduleProposal | null;
  scheduleApplied?: boolean;
  reminderProposal?: ReminderProposal | null;
  reminderStatus?: 'pending' | 'confirmed' | 'discarded';
  error?: boolean;
}
