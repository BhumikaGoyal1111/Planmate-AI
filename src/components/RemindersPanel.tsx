import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  CalendarClock,
  Check,
  Info,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ReminderItem, ReminderSoundMode } from '../types/planmate';
import { previewSoundMode } from '../utils/sound';
import {
  formatCountdown,
  formatTimestampReadable,
  toLocalDateString,
  toLocalTimeHHMM,
} from '../utils/time';
import { PWAInstallButton } from './PWAInstallButton';

export interface PushStatusProps {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  configLoaded: boolean;
  serverConfigured: boolean;
  serverReason: string | null;
  isSubscribed: boolean;
  isBusy: boolean;
  isOnline: boolean;
  statusMessage: string | null;
  errorMessage: string | null;
  onEnablePush: () => void;
  onDisablePush: () => void;
  onSendTestPush: () => void;
  onRequestPermissionOnly: () => void;
}

interface RemindersPanelProps {
  reminders: ReminderItem[];
  nowTs: number;
  notificationPermission: NotificationPermission | 'unsupported';
  pushState: PushStatusProps;
  soundEnabled: boolean;
  audioUnlocked: boolean;
  showCreateForm: boolean;
  onToggleCreateForm: (open: boolean) => void;
  onEnableAudio: () => void;
  onToggleSound: () => void;
  onTriggerTestReminder: (soundMode: ReminderSoundMode) => void;
  onCreateReminder: (data: {
    title: string;
    date: string;
    time: string;
    notes: string;
    soundMode: ReminderSoundMode;
  }) => void;
  onMarkDone: (id: string) => void;
  onSnooze: (id: string, minutes: 5 | 10) => void;
  onReschedule: (
    id: string,
    date: string,
    time: string,
    soundMode?: ReminderSoundMode
  ) => void;
  onRestoreReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
}

export const RemindersPanel: React.FC<RemindersPanelProps> = ({
  reminders,
  nowTs,
  notificationPermission,
  pushState,
  soundEnabled,
  audioUnlocked,
  showCreateForm,
  onToggleCreateForm,
  onEnableAudio,
  onToggleSound,
  onTriggerTestReminder,
  onCreateReminder,
  onMarkDone,
  onSnooze,
  onReschedule,
  onRestoreReminder,
  onDeleteReminder,
}) => {
  const [tab, setTab] = useState<'upcoming' | 'completed'>('upcoming');
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleSoundMode, setRescheduleSoundMode] =
    useState<ReminderSoundMode>('notification');

  // Manual create form state
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(() => toLocalDateString());
  const [newTime, setNewTime] = useState(() => {
    const dt = new Date(Date.now() + 10 * 60 * 1000);
    return toLocalTimeHHMM(dt);
  });
  const [newNotes, setNewNotes] = useState('');
  const [newSoundMode, setNewSoundMode] =
    useState<ReminderSoundMode>('notification');

  const upcomingReminders = useMemo(() => {
    return reminders
      .filter((r) => r.status === 'upcoming')
      .sort((a, b) => a.scheduledAt - b.scheduledAt);
  }, [reminders]);

  const completedReminders = useMemo(() => {
    return reminders
      .filter((r) => r.status === 'completed')
      .sort(
        (a, b) =>
          (b.completedAt ?? b.scheduledAt) - (a.completedAt ?? a.scheduledAt)
      );
  }, [reminders]);

  const handleOpenReschedule = (item: ReminderItem) => {
    const dt = new Date(
      Math.max(item.scheduledAt, Date.now() + 5 * 60 * 1000)
    );
    setRescheduleDate(toLocalDateString(dt));
    setRescheduleTime(toLocalTimeHHMM(dt));
    setRescheduleSoundMode(item.soundMode ?? 'notification');
    setReschedulingId(item.id);
  };

  const handleSubmitReschedule = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    if (!rescheduleDate || !rescheduleTime) return;
    onReschedule(id, rescheduleDate, rescheduleTime, rescheduleSoundMode);
    setReschedulingId(null);
  };

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed || !newDate || !newTime) return;
    onCreateReminder({
      title: trimmed,
      date: newDate,
      time: newTime,
      notes: newNotes.trim(),
      soundMode: newSoundMode,
    });
    setNewTitle('');
    setNewNotes('');
    onToggleCreateForm(false);
    setTab('upcoming');
  };

  const visibleList =
    tab === 'upcoming' ? upcomingReminders : completedReminders;

  return (
    <section
      aria-label="Smart Reminders and Alarms"
      className="flex h-full flex-col rounded-2xl border border-[#EAE6F4] bg-white shadow-[0_1px_3px_rgba(31,29,43,0.03)] overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1EEF8] px-5 py-4 sm:px-7">
        <div>
          <h2 className="font-display text-base font-semibold text-[#1F1D2B]">
            Smart Reminders
          </h2>
          <p className="font-mono text-xs tabular-nums text-[#7B768F]">
            {upcomingReminders.length} upcoming · {completedReminders.length}{' '}
            completed
          </p>
        </div>

        <button
          type="button"
          onClick={() => onToggleCreateForm(!showCreateForm)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#6B4CE6] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#5A3BD4] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add Reminder</span>
        </button>
      </div>

      {/* Alert Settings & Tabs Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#EAE6F4] bg-[#FAF9FE] px-5 py-3 sm:px-7">
        <div
          role="group"
          aria-label="Filter reminders"
          className="flex items-center gap-1 rounded-xl bg-[#EFEBF8] p-1"
        >
          <button
            type="button"
            onClick={() => setTab('upcoming')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'upcoming'
                ? 'bg-white text-[#1F1D2B] shadow-xs'
                : 'text-[#57536A] hover:text-[#1F1D2B]'
            }`}
          >
            Upcoming ({upcomingReminders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('completed')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'completed'
                ? 'bg-white text-[#1F1D2B] shadow-xs'
                : 'text-[#57536A] hover:text-[#1F1D2B]'
            }`}
          >
            Completed ({completedReminders.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {soundEnabled && !audioUnlocked && (
            <button
              type="button"
              onClick={onEnableAudio}
              className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 transition-colors whitespace-nowrap cursor-pointer"
            >
              Enable Audio
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={
              soundEnabled ? 'Mute reminder sounds' : 'Unmute reminder sounds'
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD9EE] bg-white px-3 py-1.5 text-xs font-medium text-[#433E56] hover:bg-[#F3F0FA] transition-colors whitespace-nowrap cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-[#6B4CE6]" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-[#8F89A3]" aria-hidden="true" />
            )}
            <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={() => onTriggerTestReminder('notification')}
            className="rounded-xl border border-[#DFD9EE] bg-white px-3 py-1.5 text-xs font-medium text-[#433E56] hover:bg-[#F3F0FA] transition-colors whitespace-nowrap cursor-pointer"
          >
            Test Notification
          </button>

          <button
            type="button"
            onClick={() => onTriggerTestReminder('alarm')}
            className="rounded-xl border border-[#DFD9EE] bg-white px-3 py-1.5 text-xs font-medium text-[#433E56] hover:bg-[#F3F0FA] transition-colors whitespace-nowrap cursor-pointer"
          >
            Test Alarm
          </button>
        </div>
      </div>

      {/* Background Push & Notification Permission Status */}
      <div className="border-b border-[#EAE6F4] bg-[#F8F7FC] px-5 py-3.5 sm:px-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#1F1D2B]">
                {pushState.isSubscribed ? (
                  <Bell
                    className="h-3.5 w-3.5 text-emerald-700"
                    aria-hidden="true"
                  />
                ) : notificationPermission === 'denied' ||
                  !pushState.supported ? (
                  <BellOff
                    className="h-3.5 w-3.5 text-amber-700"
                    aria-hidden="true"
                  />
                ) : (
                  <Bell
                    className="h-3.5 w-3.5 text-[#6B4CE6]"
                    aria-hidden="true"
                  />
                )}
                <span>
                  Background Push:{' '}
                  <strong
                    className={
                      pushState.isSubscribed
                        ? 'text-emerald-700'
                        : !pushState.supported ||
                            notificationPermission === 'denied' ||
                            (pushState.configLoaded &&
                              !pushState.serverConfigured) ||
                            !pushState.isOnline
                          ? 'text-amber-700'
                          : 'text-[#433E56]'
                    }
                  >
                    {pushState.isSubscribed
                      ? 'Enabled'
                      : !pushState.isOnline
                        ? 'Offline'
                        : !pushState.supported ||
                            notificationPermission === 'denied' ||
                            (pushState.configLoaded &&
                              !pushState.serverConfigured)
                          ? 'Unavailable'
                          : 'Off'}
                  </strong>
                </span>
              </span>

              <span aria-hidden="true" className="text-[#D5CEE8]">
                ·
              </span>

              <span className="text-[#57536A]">
                Permission:{' '}
                <strong className="font-medium text-[#1F1D2B]">
                  {notificationPermission === 'granted'
                    ? 'Granted'
                    : notificationPermission === 'denied'
                      ? 'Blocked'
                      : notificationPermission === 'unsupported'
                        ? 'Unsupported'
                        : 'Not asked'}
                </strong>
              </span>
            </div>

            {!pushState.isOnline ? (
              <p className="text-[11px] text-amber-800">
                You are offline. Background push notifications require an active
                internet connection.
              </p>
            ) : !pushState.supported ? (
              <p className="text-[11px] text-[#57536A]">
                This browser context does not support Web Push. On iOS, install
                PlanMate to your Home Screen first (iOS 16.4+); in-app sounds
                remain active while this tab is open.
              </p>
            ) : notificationPermission === 'denied' ? (
              <p className="text-[11px] text-amber-800">
                Notifications are blocked in your browser site settings.
                Re-enable notification permission to receive background alerts;
                in-app alarms still play while this tab is open.
              </p>
            ) : pushState.configLoaded && !pushState.serverConfigured ? (
              <p className="text-[11px] text-[#57536A]">
                {pushState.serverReason ||
                  'Background push requires server VAPID keys (VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY).'}
              </p>
            ) : pushState.isSubscribed ? (
              <p className="text-[11px] text-[#57536A]">
                Scheduled reminders trigger via the backend scheduler and appear
                even when this tab is closed (internet required).
              </p>
            ) : (
              <p className="text-[11px] text-[#57536A]">
                Enable background push to receive reminder notifications when
                this tab is closed.
              </p>
            )}

            {pushState.statusMessage && (
              <p className="text-[11px] font-medium text-emerald-700">
                {pushState.statusMessage}
              </p>
            )}
            {pushState.errorMessage && (
              <p className="text-[11px] font-medium text-red-700">
                {pushState.errorMessage}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {pushState.supported &&
              pushState.serverConfigured &&
              notificationPermission !== 'denied' &&
              (!pushState.isSubscribed ? (
                <button
                  type="button"
                  disabled={pushState.isBusy || !pushState.isOnline}
                  onClick={pushState.onEnablePush}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4C8FA] bg-[#F2EEFF] px-3 py-1.5 text-xs font-medium text-[#5335C6] hover:bg-[#E8E1FF] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {pushState.isBusy ? 'Enabling…' : 'Enable Background Push'}
                  </span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={pushState.isBusy || !pushState.isOnline}
                    onClick={pushState.onSendTestPush}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#DFD9EE] bg-white px-3 py-1.5 text-xs font-medium text-[#433E56] hover:bg-[#F3F0FA] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Send className="h-3 w-3" aria-hidden="true" />
                    <span>Test Push</span>
                  </button>
                  <button
                    type="button"
                    disabled={pushState.isBusy}
                    onClick={pushState.onDisablePush}
                    className="rounded-xl border border-[#DFD9EE] bg-white px-3 py-1.5 text-xs font-medium text-[#57536A] hover:bg-[#F3F0FA] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    Disable Push
                  </button>
                </>
              ))}

            {!pushState.serverConfigured &&
              notificationPermission === 'default' && (
                <button
                  type="button"
                  onClick={pushState.onRequestPermissionOnly}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4C8FA] bg-[#F2EEFF] px-3 py-1.5 text-xs font-medium text-[#5335C6] hover:bg-[#E8E1FF] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Allow Tab Alerts</span>
                </button>
              )}

            <PWAInstallButton compact />
          </div>
        </div>
      </div>

      {/* Create Reminder Form */}
      {showCreateForm && (
        <form
          onSubmit={handleSubmitCreate}
          className="border-b border-[#EAE6F4] bg-[#FAF9FE] px-5 py-4 sm:px-7 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#1F1D2B]">
              New Reminder
            </h3>
            <button
              type="button"
              onClick={() => onToggleCreateForm(false)}
              className="text-xs font-medium text-[#57536A] hover:text-[#1F1D2B] cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#433E56] sm:col-span-2">
              Reminder Title
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Coding session"
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              />
            </label>

            <label className="block text-xs font-medium text-[#433E56]">
              Date
              <input
                type="date"
                required
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              />
            </label>

            <label className="block text-xs font-medium text-[#433E56]">
              Time
              <input
                type="time"
                required
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              />
            </label>

            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#433E56]">
                  Sound Option
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onEnableAudio();
                    void previewSoundMode(newSoundMode);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#6B4CE6] hover:text-[#5335C6] cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="h-3 w-3" aria-hidden="true" />
                  <span>Preview</span>
                </button>
              </div>
              <div
                role="radiogroup"
                aria-label="New reminder sound option"
                className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#EFEBF8] p-1"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={newSoundMode === 'notification'}
                  onClick={() => setNewSoundMode('notification')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    newSoundMode === 'notification'
                      ? 'bg-white text-[#1F1D2B] shadow-xs'
                      : 'text-[#57536A] hover:text-[#1F1D2B]'
                  }`}
                >
                  Notification Sound
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={newSoundMode === 'alarm'}
                  onClick={() => setNewSoundMode('alarm')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    newSoundMode === 'alarm'
                      ? 'bg-white text-[#1F1D2B] shadow-xs'
                      : 'text-[#57536A] hover:text-[#1F1D2B]'
                  }`}
                >
                  Repeating Alarm Sound
                </button>
              </div>
              <p className="mt-1 text-[11px] text-[#7B768F]">
                {newSoundMode === 'notification'
                  ? 'Plays a short, pleasant chime once when due.'
                  : 'Repeats an alarm tone at intervals until you stop or dismiss it.'}
              </p>
            </div>

            <label className="block text-xs font-medium text-[#433E56] sm:col-span-2">
              Notes (optional)
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Optional note"
                className="mt-1 w-full rounded-xl border border-[#DFD9EE] bg-white px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-xl bg-[#6B4CE6] px-4 py-2 text-xs font-medium text-white hover:bg-[#5A3BD4] transition-colors cursor-pointer"
            >
              Save Reminder
            </button>
          </div>
        </form>
      )}

      {/* Reminder List */}
      <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-7">
        {visibleList.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-12 text-center">
            <p className="font-display text-sm font-semibold text-[#1F1D2B]">
              {tab === 'upcoming'
                ? 'No upcoming reminders'
                : 'No completed reminders yet'}
            </p>
            <p className="mt-1 max-w-sm text-xs text-[#7B768F] leading-relaxed">
              {tab === 'upcoming'
                ? 'Ask PlanMate AI to remind you at a specific date and time—reminders are only saved after your confirmation.'
                : 'Completed reminders will appear here after you mark them done.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#EFEBF8] border-b border-[#EFEBF8]">
            {visibleList.map((item) => {
              const isOverdue =
                item.status === 'upcoming' && item.scheduledAt <= nowTs;
              const isRescheduling = reschedulingId === item.id;
              const soundLabel =
                item.soundMode === 'alarm'
                  ? 'Repeating alarm'
                  : 'Notification sound';

              return (
                <li
                  key={item.id}
                  className="py-4 hover:bg-[#FAF9FE]/70 transition-colors rounded-xl px-2 -mx-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          item.status === 'completed'
                            ? 'line-through text-[#9A94AE]'
                            : 'text-[#1F1D2B]'
                        }`}
                      >
                        {item.title}
                      </p>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs tabular-nums">
                        <span className="text-[#57536A]">
                          {formatTimestampReadable(item.scheduledAt)}
                        </span>
                        <span aria-hidden="true" className="text-[#D5CEE8]">
                          ·
                        </span>
                        <span className="font-sans text-[#7B768F]">
                          {soundLabel}
                        </span>
                        {item.status === 'upcoming' && (
                          <>
                            <span aria-hidden="true" className="text-[#D5CEE8]">
                              ·
                            </span>
                            <span
                              className={
                                isOverdue
                                  ? 'font-medium text-red-700'
                                  : 'font-medium text-[#5335C6]'
                              }
                            >
                              {formatCountdown(item.scheduledAt, nowTs)}
                            </span>
                          </>
                        )}
                        {item.snoozeCount > 0 && item.status === 'upcoming' && (
                          <>
                            <span aria-hidden="true" className="text-[#D5CEE8]">
                              ·
                            </span>
                            <span className="text-amber-700">
                              Snoozed {item.snoozeCount}x
                            </span>
                          </>
                        )}
                      </div>

                      {item.notes && (
                        <p className="mt-1 text-xs text-[#57536A]">
                          {item.notes}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteReminder(item.id)}
                      aria-label={`Delete reminder ${item.title}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8F89A3] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Action Controls */}
                  {item.status === 'upcoming' ? (
                    isRescheduling ? (
                      <form
                        onSubmit={(e) => handleSubmitReschedule(e, item.id)}
                        className="mt-3 space-y-2.5 rounded-xl border border-[#EAE6F4] bg-[#FAF9FE] p-3.5"
                      >
                        <div className="flex flex-wrap items-end gap-2.5">
                          <label className="text-xs text-[#433E56]">
                            Date
                            <input
                              type="date"
                              required
                              value={rescheduleDate}
                              onChange={(e) => setRescheduleDate(e.target.value)}
                              className="mt-1 block rounded-xl border border-[#DFD9EE] bg-white px-2.5 py-1.5 text-xs text-[#1F1D2B]"
                            />
                          </label>
                          <label className="text-xs text-[#433E56]">
                            Time
                            <input
                              type="time"
                              required
                              value={rescheduleTime}
                              onChange={(e) => setRescheduleTime(e.target.value)}
                              className="mt-1 block rounded-xl border border-[#DFD9EE] bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#1F1D2B]"
                            />
                          </label>
                          <label className="text-xs text-[#433E56]">
                            Sound
                            <select
                              value={rescheduleSoundMode}
                              onChange={(e) =>
                                setRescheduleSoundMode(
                                  e.target.value as ReminderSoundMode
                                )
                              }
                              className="mt-1 block rounded-xl border border-[#DFD9EE] bg-white px-2.5 py-1.5 text-xs text-[#1F1D2B]"
                            >
                              <option value="notification">
                                Notification Sound
                              </option>
                              <option value="alarm">Repeating Alarm</option>
                            </select>
                          </label>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            className="rounded-xl bg-[#6B4CE6] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#5A3BD4] cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setReschedulingId(null)}
                            className="rounded-xl border border-[#DFD9EE] bg-white px-3 py-1.5 text-xs font-medium text-[#57536A] hover:bg-[#F3F0FA] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onMarkDone(item.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Check className="h-3 w-3" aria-hidden="true" />
                          <span>Done</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSnooze(item.id, 5)}
                          className="rounded-xl border border-[#DFD9EE] bg-white px-3 py-1.5 text-xs font-medium text-[#433E56] hover:bg-[#F3F0FA] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Snooze 5m
                        </button>
                        <button
                          type="button"
                          onClick={() => onSnooze(item.id, 10)}
                          className="rounded-xl border border-[#DFD9EE] bg-white px-3 py-1.5 text-xs font-medium text-[#433E56] hover:bg-[#F3F0FA] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Snooze 10m
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenReschedule(item)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#DFD9EE] bg-white px-3 py-1.5 text-xs font-medium text-[#433E56] hover:bg-[#F3F0FA] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <CalendarClock
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                          <span>Reschedule</span>
                        </button>
                      </div>
                    )
                  ) : (
                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onRestoreReminder(item.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#DFD9EE] bg-white px-3 py-1.5 text-xs font-medium text-[#57536A] hover:bg-[#F3F0FA] cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Restore</span>
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Honest web push & audio capability limitations */}
      <div className="flex items-start gap-2 border-t border-[#F1EEF8] bg-[#FAF9FE] px-5 py-3 text-[11px] text-[#7B768F] leading-relaxed sm:px-7">
        <Info
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8F89A3]"
          aria-hidden="true"
        />
        <span>
          Background push notifications require internet connectivity and are not
          guaranteed if your device is switched off or asleep. Continuous
          repeating alarm audio plays in-app while this tab remains open.
        </span>
      </div>
    </section>
  );
};
