import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Bell,
  CalendarDays,
  Check,
  Edit3,
  RotateCcw,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ReminderProposal,
  ReminderSoundMode,
  ScheduleProposal,
} from '../types/planmate';
import { previewSoundMode } from '../utils/sound';
import {
  formatDateHeader,
  formatTimeDisplay,
  toLocalDateString,
} from '../utils/time';

interface TodaySnapshot {
  todayTaskCount: number;
  todayCompletedCount: number;
  upcomingReminderCount: number;
}

interface ChatPanelProps {
  messages: ChatMessage[];
  isSending: boolean;
  todaySnapshot: TodaySnapshot;
  onSendMessage: (text: string) => void;
  onClearChat: () => void;
  onApplySchedule: (messageId: string, proposal: ScheduleProposal) => void;
  onConfirmReminder: (messageId: string, proposal: ReminderProposal) => void;
  onDiscardReminder: (messageId: string) => void;
  onNavigateToPlanner: (date: string) => void;
  onNavigateToTasks: () => void;
  onNavigateToReminders: () => void;
}

const STARTER_PROMPTS = [
  'How can I improve my time management?',
  'I have 3 hours free today. I need to study, exercise, and work on my project.',
  'Make a timetable for tomorrow and remind me at 5 PM for coding.',
  'Kal subah 7 baje workout ka reminder set kar do.',
];

interface ReminderConfirmationCardProps {
  messageId: string;
  proposal: ReminderProposal;
  status: 'pending' | 'confirmed' | 'discarded' | undefined;
  onConfirm: (messageId: string, proposal: ReminderProposal) => void;
  onDiscard: (messageId: string) => void;
  onViewReminders: () => void;
}

const ReminderConfirmationCard: React.FC<ReminderConfirmationCardProps> = ({
  messageId,
  proposal,
  status = 'pending',
  onConfirm,
  onDiscard,
  onViewReminders,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(proposal.title);
  const [draftDate, setDraftDate] = useState(proposal.date);
  const [draftTime, setDraftTime] = useState(proposal.time);
  const [draftNotes, setDraftNotes] = useState(proposal.notes);
  const [draftSoundMode, setDraftSoundMode] = useState<ReminderSoundMode>(
    proposal.soundMode ?? 'notification'
  );

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(messageId, {
      title: draftTitle.trim() || proposal.title,
      date: draftDate || proposal.date,
      time: draftTime || proposal.time,
      notes: draftNotes.trim(),
      soundMode: draftSoundMode,
    });
    setIsEditing(false);
  };

  if (status === 'confirmed') {
    return (
      <div className="mt-3.5 rounded-xl border border-emerald-200 bg-emerald-50/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-900">
            <Check
              className="h-4 w-4 text-emerald-700 shrink-0"
              aria-hidden="true"
            />
            <span>Reminder saved: {draftTitle}</span>
          </div>
          <button
            type="button"
            onClick={onViewReminders}
            className="text-xs font-medium text-emerald-800 underline underline-offset-2 hover:text-emerald-950 whitespace-nowrap cursor-pointer"
          >
            View in Reminders
          </button>
        </div>
        <p className="mt-1.5 font-mono text-xs tabular-nums text-emerald-800">
          {formatDateHeader(draftDate)} · {formatTimeDisplay(draftTime)} ·{' '}
          {draftSoundMode === 'alarm'
            ? 'Repeating alarm sound'
            : 'Notification sound'}
        </p>
      </div>
    );
  }

  if (status === 'discarded') {
    return (
      <div className="mt-3.5 rounded-xl border border-[#EAE6F4] bg-[#FAF9FE] px-4 py-3 text-xs text-[#7B768F]">
        Reminder request cancelled — not saved.
      </div>
    );
  }

  return (
    <div className="mt-3.5 rounded-xl border border-[#E1DAF6] bg-[#FAF9FE] p-4">
      <div className="flex items-center justify-between gap-3 border-b border-[#EAE6F4] pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EDE9FE] text-[#5335C6]">
            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold text-[#1F1D2B]">
            Confirm Reminder Details
          </span>
        </div>
        <button
          type="button"
          onClick={() => setIsEditing((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#57536A] hover:bg-white hover:text-[#1F1D2B] transition-colors cursor-pointer whitespace-nowrap"
        >
          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isEditing ? 'Done editing' : 'Edit'}</span>
        </button>
      </div>

      <form onSubmit={handleConfirm} className="mt-3.5 space-y-3.5">
        {isEditing ? (
          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-[#433E56]">
              Reminder Title
              <input
                type="text"
                required
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block text-xs font-medium text-[#433E56]">
                Date
                <input
                  type="date"
                  required
                  value={draftDate}
                  onChange={(e) => setDraftDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
                />
              </label>
              <label className="block text-xs font-medium text-[#433E56]">
                Time
                <input
                  type="time"
                  required
                  value={draftTime}
                  onChange={(e) => setDraftTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
                />
              </label>
            </div>
            <label className="block text-xs font-medium text-[#433E56]">
              Notes (optional)
              <input
                type="text"
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              />
            </label>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#1F1D2B]">{draftTitle}</p>
            <p className="font-mono text-xs tabular-nums text-[#57536A]">
              {formatDateHeader(draftDate)} · {formatTimeDisplay(draftTime)}
            </p>
            {draftNotes && (
              <p className="text-xs text-[#7B768F]">{draftNotes}</p>
            )}
          </div>
        )}

        {/* Sound preference choice before saving */}
        <div className="border-t border-[#EAE6F4] pt-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#433E56]">
              Alert Sound
            </span>
            <button
              type="button"
              onClick={() => void previewSoundMode(draftSoundMode)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#6B4CE6] hover:text-[#5335C6] cursor-pointer whitespace-nowrap"
            >
              <Volume2 className="h-3 w-3" aria-hidden="true" />
              <span>Preview</span>
            </button>
          </div>
          <div
            role="radiogroup"
            aria-label="Reminder alert sound"
            className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#EFEBF8] p-1"
          >
            <button
              type="button"
              role="radio"
              aria-checked={draftSoundMode === 'notification'}
              onClick={() => setDraftSoundMode('notification')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                draftSoundMode === 'notification'
                  ? 'bg-white text-[#1F1D2B] shadow-xs'
                  : 'text-[#57536A] hover:text-[#1F1D2B]'
              }`}
            >
              Notification Sound
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={draftSoundMode === 'alarm'}
              onClick={() => setDraftSoundMode('alarm')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                draftSoundMode === 'alarm'
                  ? 'bg-white text-[#1F1D2B] shadow-xs'
                  : 'text-[#57536A] hover:text-[#1F1D2B]'
              }`}
            >
              Repeating Alarm
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => onDiscard(messageId)}
            className="inline-flex items-center gap-1 rounded-xl border border-[#E2DCF2] bg-white px-3 py-1.5 text-xs font-medium text-[#57536A] hover:bg-[#F3F0FA] hover:text-[#1F1D2B] transition-colors cursor-pointer whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cancel</span>
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#6B4CE6] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#5A3BD4] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Confirm & Save Reminder</span>
          </button>
        </div>
      </form>
    </div>
  );
};

export const ChatPanel: React.FC<ChatPanelProps> = ({
  messages,
  isSending,
  todaySnapshot,
  onSendMessage,
  onClearChat,
  onApplySchedule,
  onConfirmReminder,
  onDiscardReminder,
  onNavigateToPlanner,
  onNavigateToTasks,
  onNavigateToReminders,
}) => {
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isSending]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    onSendMessage(trimmed);
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <section
      aria-label="AI Productivity Assistant"
      className="flex h-full flex-col rounded-2xl border border-[#EAE6F4] bg-white shadow-[0_1px_3px_rgba(31,29,43,0.03)] overflow-hidden"
    >
      {/* Top Workspace Sub-bar */}
      <div className="flex items-center justify-between gap-4 border-b border-[#F1EEF8] px-5 py-3.5 sm:px-7">
        <div className="min-w-0">
          <h2 className="font-display text-sm sm:text-base font-semibold text-[#1F1D2B]">
            PlanMate Assistant
          </h2>
          <p className="truncate text-xs text-[#7B768F]">
            From conversation to structured schedules and confirmed reminders
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={onClearChat}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DCF2] bg-white px-3 py-1.5 text-xs font-medium text-[#57536A] hover:bg-[#F8F7FC] hover:text-[#1F1D2B] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Chat</span>
          </button>
        )}
      </div>

      {/* Conversation Thread / Welcoming Home Dashboard */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 bg-[#FAF9FE]/60"
      >
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col">
          {messages.length === 0 ? (
            <div className="my-auto py-4 space-y-8">
              {/* Calm Hero Welcome */}
              <div className="space-y-3">
                <p className="text-xs font-medium text-[#6B4CE6]">
                  {greeting}
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1F1D2B] text-balance">
                  Turn your plans into calm, structured action.
                </h2>
                <p className="max-w-xl text-sm sm:text-[15px] text-[#57536A] leading-relaxed">
                  Chat naturally in English, Hindi, or Hinglish. Ask productivity
                  questions freely, build non-overlapping daily timetables, or
                  confirm reminders before saving them.
                </p>
              </div>

              {/* Quiet Real Today Snapshot */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 border-y border-[#EAE6F4] py-4">
                <button
                  type="button"
                  onClick={onNavigateToTasks}
                  className="group flex items-center justify-between rounded-xl px-3 py-2 text-left hover:bg-[#F3F0FA] transition-colors cursor-pointer"
                >
                  <div>
                    <p className="text-xs text-[#7B768F]">Today&apos;s tasks</p>
                    <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#1F1D2B]">
                      {todaySnapshot.todayCompletedCount}/
                      {todaySnapshot.todayTaskCount}
                    </p>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 text-[#A39CB8] group-hover:text-[#6B4CE6] transition-colors"
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigateToPlanner(toLocalDateString())}
                  className="group flex items-center justify-between rounded-xl px-3 py-2 text-left hover:bg-[#F3F0FA] transition-colors cursor-pointer"
                >
                  <div>
                    <p className="text-xs text-[#7B768F]">Timetable blocks</p>
                    <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#1F1D2B]">
                      {todaySnapshot.todayTaskCount}
                    </p>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 text-[#A39CB8] group-hover:text-[#6B4CE6] transition-colors"
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={onNavigateToReminders}
                  className="group flex items-center justify-between rounded-xl px-3 py-2 text-left hover:bg-[#F3F0FA] transition-colors cursor-pointer"
                >
                  <div>
                    <p className="text-xs text-[#7B768F]">Upcoming reminders</p>
                    <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#1F1D2B]">
                      {todaySnapshot.upcomingReminderCount}
                    </p>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 text-[#A39CB8] group-hover:text-[#6B4CE6] transition-colors"
                    aria-hidden="true"
                  />
                </button>
              </div>

              {/* Starter Prompts */}
              <div className="space-y-2.5">
                <p className="text-xs font-medium text-[#7B768F]">
                  Suggested conversations
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => onSendMessage(prompt)}
                      disabled={isSending}
                      className="rounded-xl border border-[#EAE6F4] bg-white px-4 py-3.5 text-left text-xs sm:text-[13px] font-medium text-[#373348] leading-snug hover:border-[#C5B6F2] hover:bg-[#F5F2FF] hover:text-[#1F1D2B] transition-colors duration-150 cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      isUser ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3.5 text-sm leading-relaxed ${
                        isUser
                          ? 'rounded-br-sm bg-[#6B4CE6] text-white shadow-xs'
                          : msg.error
                            ? 'rounded-bl-sm border border-red-200 bg-red-50 text-red-900'
                            : 'rounded-bl-sm border border-[#EAE6F4] bg-white text-[#1F1D2B] shadow-[0_1px_2px_rgba(31,29,43,0.03)]'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.content}</p>

                      {/* Structured Schedule Card */}
                      {!isUser &&
                        msg.scheduleProposal &&
                        msg.scheduleProposal.tasks.length > 0 && (
                          <div className="mt-4 rounded-xl border border-[#EAE6F4] bg-[#FAF9FE] p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE6F4] pb-3">
                              <div className="flex items-center gap-2">
                                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EDE9FE] text-[#5335C6]">
                                  <CalendarDays
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </span>
                                <span className="text-sm font-semibold text-[#1F1D2B]">
                                  Schedule · {msg.scheduleProposal.dateLabel}
                                </span>
                              </div>
                              <span className="font-mono text-xs tabular-nums text-[#7B768F]">
                                {msg.scheduleProposal.tasks.length} tasks
                              </span>
                            </div>

                            {msg.scheduleProposal.summary && (
                              <p className="mt-2.5 text-xs text-[#57536A]">
                                {msg.scheduleProposal.summary}
                              </p>
                            )}

                            <ul className="mt-3 divide-y divide-[#EAE6F4] border-t border-[#EAE6F4]">
                              {msg.scheduleProposal.tasks.map((task, idx) => (
                                <li
                                  key={`${task.title}-${idx}`}
                                  className="py-2.5"
                                >
                                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <span className="text-sm font-medium text-[#1F1D2B]">
                                      {task.title}
                                    </span>
                                    <span className="font-mono text-xs tabular-nums text-[#5335C6]">
                                      {formatTimeDisplay(task.startTime)} –{' '}
                                      {formatTimeDisplay(task.endTime)}
                                    </span>
                                  </div>
                                  <div className="mt-0.5 text-xs text-[#7B768F]">
                                    {task.category} · {task.priority} priority
                                  </div>
                                  {task.description && (
                                    <p className="mt-1 text-xs text-[#57536A]">
                                      {task.description}
                                    </p>
                                  )}
                                </li>
                              ))}
                            </ul>

                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE6F4] pt-3">
                              <span className="text-xs text-[#57536A]">
                                {msg.scheduleApplied
                                  ? 'Synced to Timetable'
                                  : 'Ready to add to timetable'}
                              </span>
                              <div className="flex items-center gap-2.5">
                                {!msg.scheduleApplied && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onApplySchedule(
                                        msg.id,
                                        msg.scheduleProposal!
                                      )
                                    }
                                    className="rounded-xl bg-[#6B4CE6] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#5A3BD4] transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    Apply to Timetable
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onNavigateToPlanner(
                                      msg.scheduleProposal!.date
                                    )
                                  }
                                  className="text-xs font-medium text-[#6B4CE6] hover:text-[#5335C6] underline underline-offset-2 cursor-pointer whitespace-nowrap"
                                >
                                  Open Timetable
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                      {/* User-Confirmed Reminder Card */}
                      {!isUser && msg.reminderProposal && (
                        <ReminderConfirmationCard
                          messageId={msg.id}
                          proposal={msg.reminderProposal}
                          status={msg.reminderStatus}
                          onConfirm={onConfirmReminder}
                          onDiscard={onDiscardReminder}
                          onViewReminders={onNavigateToReminders}
                        />
                      )}
                    </div>

                    <span className="mt-1.5 px-1 font-mono text-[11px] tabular-nums text-[#8F89A3]">
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                );
              })}

              {isSending && (
                <div className="flex items-start">
                  <div className="rounded-2xl rounded-bl-sm border border-[#EAE6F4] bg-white px-4 py-3 text-sm text-[#7B768F]">
                    Thinking…
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Simple Input Composer */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-[#F1EEF8] bg-white px-4 py-3.5 sm:px-8 sm:py-4"
      >
        <div className="mx-auto flex w-full max-w-3xl items-end gap-2.5 rounded-2xl border border-[#DFD9EE] bg-[#FAF9FE] p-2 transition-colors focus-within:border-[#6B4CE6] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#6B4CE6]/15">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 128)}px`;
            }}
            onKeyDown={handleKeyDown}
            placeholder="Ask a question, plan 3 free hours, or request a reminder…"
            aria-label="Message PlanMate AI"
            className="flex-1 resize-none bg-transparent px-2.5 py-2 text-sm text-[#1F1D2B] placeholder:text-[#8F89A3] focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            aria-label="Send message"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6B4CE6] text-white hover:bg-[#5A3BD4] disabled:bg-[#EAE6F4] disabled:text-[#9D96B2] transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B4CE6] focus-visible:ring-offset-2"
          >
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </section>
  );
};
