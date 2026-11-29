import React, { useState } from 'react';
import {
  BellRing,
  CalendarClock,
  Check,
  Clock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ReminderItem } from '../types/planmate';
import {
  formatTimestampReadable,
  toLocalDateString,
  toLocalTimeHHMM,
} from '../utils/time';

interface AlarmOverlayProps {
  alarms: ReminderItem[];
  isAlarmRinging: boolean;
  autoplayBlocked: boolean;
  onStopAlarm: () => void;
  onEnableAndPlayAudio: (alarm: ReminderItem) => void;
  onDone: (id: string) => void;
  onSnooze: (id: string, minutes: 5 | 10) => void;
  onReschedule: (id: string, newDate: string, newTime: string) => void;
  onReplayChime: (alarm: ReminderItem) => void;
}

export const AlarmOverlay: React.FC<AlarmOverlayProps> = ({
  alarms,
  isAlarmRinging,
  autoplayBlocked,
  onStopAlarm,
  onEnableAndPlayAudio,
  onDone,
  onSnooze,
  onReschedule,
  onReplayChime,
}) => {
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);
  const [newDate, setNewDate] = useState<string>(() => toLocalDateString());
  const [newTime, setNewTime] = useState<string>(() => toLocalTimeHHMM());

  if (alarms.length === 0) return null;

  const currentAlarm = alarms[0];
  const isRescheduling = reschedulingId === currentAlarm.id;
  const isRepeatingAlarm = currentAlarm.soundMode === 'alarm';

  const startReschedule = (alarm: ReminderItem) => {
    const dt = new Date(
      Math.max(alarm.scheduledAt, Date.now() + 15 * 60 * 1000)
    );
    setNewDate(toLocalDateString(dt));
    setNewTime(toLocalTimeHHMM(dt));
    setReschedulingId(alarm.id);
  };

  const handleSaveReschedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDate || !newTime) return;
    onReschedule(currentAlarm.id, newDate, newTime);
    setReschedulingId(null);
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alarm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1D2B]/45 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#EAE6F4] bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                isRepeatingAlarm
                  ? 'border-red-200 bg-red-50 text-red-600'
                  : 'border-[#DDD6FE] bg-[#F3F0FF] text-[#6B4CE6]'
              }`}
            >
              <BellRing className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p
                className={`text-xs font-medium ${
                  isRepeatingAlarm ? 'text-red-700' : 'text-[#5335C6]'
                }`}
              >
                {isRepeatingAlarm ? 'Repeating Alarm' : 'Reminder Notification'}
                {alarms.length > 1 ? ` · 1 of ${alarms.length}` : ''}
              </p>
              <h2
                id="alarm-dialog-title"
                className="font-display text-lg font-semibold text-[#1F1D2B]"
              >
                {currentAlarm.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onReplayChime(currentAlarm)}
            title="Play alert sound"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#EAE6F4] bg-[#FAF9FE] text-[#57536A] hover:bg-[#F2EEFF] hover:text-[#5335C6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B4CE6]"
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Play alert sound</span>
          </button>
        </div>

        <div className="mt-4 space-y-2 border-t border-[#F1EEF8] pt-4 text-sm text-[#57536A]">
          <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-[#7B768F]">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Scheduled for {formatTimestampReadable(currentAlarm.scheduledAt)} ·{' '}
              {isRepeatingAlarm ? 'Alarm sound' : 'Notification sound'}
            </span>
          </div>
          {currentAlarm.notes && (
            <p className="text-sm text-[#433E56] leading-relaxed">
              {currentAlarm.notes}
            </p>
          )}
        </div>

        {autoplayBlocked && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5">
            <p className="text-xs text-amber-900">
              Browser autoplay paused audio until you interact.
            </p>
            <button
              type="button"
              onClick={() => onEnableAndPlayAudio(currentAlarm)}
              className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Play Sound
            </button>
          </div>
        )}

        {isRescheduling ? (
          <form
            onSubmit={handleSaveReschedule}
            className="mt-5 space-y-3 border-t border-[#F1EEF8] pt-4"
          >
            <p className="text-xs font-medium text-[#433E56]">
              Choose a new date and time
            </p>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-[#57536A]">
                Date
                <input
                  type="date"
                  required
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DFD9EE] px-3 py-2 text-sm text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
                />
              </label>
              <label className="block text-xs text-[#57536A]">
                Time
                <input
                  type="time"
                  required
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DFD9EE] px-3 py-2 text-sm font-mono tabular-nums text-[#1F1D2B] focus:border-[#6B4CE6] focus:outline-none focus:ring-1 focus:ring-[#6B4CE6]"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReschedulingId(null)}
                className="rounded-xl border border-[#E2DCF2] px-3.5 py-2 text-xs font-medium text-[#57536A] hover:bg-[#F8F7FC] transition-colors cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#6B4CE6] px-4 py-2 text-xs font-medium text-white hover:bg-[#5A3BD4] transition-colors cursor-pointer"
              >
                Save New Time
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-5 space-y-2.5 border-t border-[#F1EEF8] pt-4">
            {isAlarmRinging && (
              <button
                type="button"
                onClick={onStopAlarm}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800 hover:bg-red-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
              >
                <VolumeX className="h-4 w-4" aria-hidden="true" />
                <span>Stop Alarm</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onDone(currentAlarm.id)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Dismiss & Mark Done</span>
            </button>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onSnooze(currentAlarm.id, 5)}
                className="rounded-xl border border-[#E2DCF2] bg-[#FAF9FE] px-3 py-2 text-xs font-medium text-[#1F1D2B] hover:bg-[#F2EEFF] hover:text-[#5335C6] transition-colors whitespace-nowrap cursor-pointer"
              >
                Snooze 5 min
              </button>
              <button
                type="button"
                onClick={() => onSnooze(currentAlarm.id, 10)}
                className="rounded-xl border border-[#E2DCF2] bg-[#FAF9FE] px-3 py-2 text-xs font-medium text-[#1F1D2B] hover:bg-[#F2EEFF] hover:text-[#5335C6] transition-colors whitespace-nowrap cursor-pointer"
              >
                Snooze 10 min
              </button>
              <button
                type="button"
                onClick={() => startReschedule(currentAlarm)}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#E2DCF2] bg-white px-3 py-2 text-xs font-medium text-[#433E56] hover:bg-[#F8F7FC] transition-colors whitespace-nowrap cursor-pointer"
              >
                <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Reschedule</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
