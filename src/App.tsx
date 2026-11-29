import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { AlarmOverlay } from './components/AlarmOverlay';
import { ChatPanel } from './components/ChatPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PlannerPanel } from './components/PlannerPanel';
import { ProgressPanel } from './components/ProgressPanel';
import { RemindersPanel } from './components/RemindersPanel';
import { Sidebar, type WorkspaceSection } from './components/Sidebar';
import { TasksPanel } from './components/TasksPanel';
import { TopBar } from './components/TopBar';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePushNotifications } from './hooks/usePushNotifications';
import type {
  AIResponsePayload,
  ChatMessage,
  PlannerTask,
  ReminderItem,
  ReminderProposal,
  ReminderSoundMode,
  ScheduleProposal,
} from './types/planmate';
import { fetchJsonApi, type ApiJsonPayload } from './utils/api';
import {
  isAudioUnlocked,
  isRepeatingAlarmPlaying,
  playNotificationSound,
  startRepeatingAlarmSound,
  stopAlarmForReminder,
  stopAllReminderAudio,
  unlockAudioContext,
} from './utils/sound';
import {
  getTomorrowDateString,
  normalizeNonOverlappingTasks,
  parseLocalDateAndTime,
  sortTasksChronologically,
  toLocalDateString,
  toLocalTimeHHMM,
} from './utils/time';

const STORAGE_KEYS = {
  tasks: 'planmate_tasks_v1',
  reminders: 'planmate_reminders_v1',
  chat: 'planmate_chat_v1',
  sound: 'planmate_sound_v1',
  clientId: 'planmate_client_id_v1',
};

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function getOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEYS.clientId);
    if (existing && existing.trim()) return existing;
    const next = generateId();
    localStorage.setItem(STORAGE_KEYS.clientId, next);
    return next;
  } catch {
    return generateId();
  }
}

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [clientId] = useState<string>(() => getOrCreateClientId());
  const isOnline = useOnlineStatus();
  const push = usePushNotifications(clientId);

  const [tasks, setTasks] = useState<PlannerTask[]>(() =>
    loadFromStorage<PlannerTask[]>(STORAGE_KEYS.tasks, [])
  );
  const [reminders, setReminders] = useState<ReminderItem[]>(() =>
    loadFromStorage<ReminderItem[]>(STORAGE_KEYS.reminders, []).map((r) => ({
      ...r,
      soundMode: r.soundMode === 'alarm' ? 'alarm' : 'notification',
    }))
  );
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    loadFromStorage<ChatMessage[]>(STORAGE_KEYS.chat, [])
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    loadFromStorage<boolean>(STORAGE_KEYS.sound, true)
  );

  const [activeSection, setActiveSection] = useState<WorkspaceSection>(() => {
    if (typeof window !== 'undefined') {
      const sectionParam = new URLSearchParams(window.location.search).get(
        'section'
      );
      if (sectionParam === 'reminders') return 'reminders';
      if (sectionParam === 'planner' || sectionParam === 'timetable') {
        return 'timetable';
      }
      if (sectionParam === 'tasks') return 'tasks';
      if (sectionParam === 'progress') return 'progress';
    }
    return 'chat';
  });
  const [selectedDate, setSelectedDate] = useState<string>(() => toLocalDateString());
  const [showCreateReminderForm, setShowCreateReminderForm] = useState(false);

  const [isSending, setIsSending] = useState(false);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [activeAlarmIds, setActiveAlarmIds] = useState<string[]>([]);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => isAudioUnlocked());
  const [isAlarmRinging, setIsAlarmRinging] = useState<boolean>(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);
  const triggeredIdsRef = useRef<Set<string>>(new Set());

  const notificationPermission = push.permission;

  // Persist state
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks));
    } catch {
      // ignore storage quota errors
    }
  }, [tasks]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.reminders, JSON.stringify(reminders));
    } catch {
      // ignore
    }
  }, [reminders]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.chat, JSON.stringify(messages));
    } catch {
      // ignore
    }
  }, [messages]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.sound, JSON.stringify(soundEnabled));
    } catch {
      // ignore
    }
  }, [soundEnabled]);

  const getLocalTimezone = useCallback((): string => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  }, []);

  const persistReminderToServer = useCallback(
    async (item: ReminderItem) => {
      try {
        await fetchJsonApi('/api/reminders', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ...item,
            clientId,
            timezone: item.timezone || getLocalTimezone(),
          }),
        });
      } catch {
        // Local state remains saved if offline
      }
    },
    [clientId, getLocalTimezone]
  );

  const patchReminderOnServer = useCallback(
    async (id: string, patch: Record<string, unknown>) => {
      try {
        await fetchJsonApi(`/api/reminders/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(patch),
        });
      } catch {
        // Ignore offline errors; local state stays updated
      }
    },
    []
  );

  const deleteReminderOnServer = useCallback(async (id: string) => {
    try {
      await fetchJsonApi(`/api/reminders/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore offline errors
    }
  }, []);

  const fetchRemindersFromServer = useCallback(async () => {
    try {
      const data = await fetchJsonApi<{
        ok?: boolean;
        reminders?: ReminderItem[];
      } & ApiJsonPayload>('/api/reminders');
      if (!Array.isArray(data.reminders)) return;

      if (data.reminders.length > 0) {
        setReminders(
          data.reminders.map((r) => ({
            ...r,
            soundMode: r.soundMode === 'alarm' ? 'alarm' : 'notification',
          }))
        );
      } else {
        const localExisting = loadFromStorage<ReminderItem[]>(
          STORAGE_KEYS.reminders,
          []
        );
        if (localExisting.length > 0) {
          const synced = await fetchJsonApi<{
            ok?: boolean;
            reminders?: ReminderItem[];
          } & ApiJsonPayload>('/api/reminders/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              reminders: localExisting.map((r) => ({
                ...r,
                clientId,
                timezone: r.timezone || getLocalTimezone(),
              })),
            }),
          });
          if (Array.isArray(synced.reminders)) {
            setReminders(synced.reminders);
          }
        }
      }
    } catch {
      // Offline fallback uses localStorage reminders
    }
  }, [clientId, getLocalTimezone]);

  useEffect(() => {
    void fetchRemindersFromServer();
  }, [fetchRemindersFromServer]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'PLANMATE_NOTIFICATION_CLICK') {
        setActiveSection('reminders');
        void fetchRemindersFromServer();
      } else if (data.type === 'PLANMATE_PUSH_RECEIVED') {
        void fetchRemindersFromServer();
      }
    };

    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [fetchRemindersFromServer]);

  const fireBrowserNotification = useCallback(
    (reminder: ReminderItem) => {
      // Avoid duplicate OS notification when Web Push subscription is active
      if (push.isSubscribed) return;
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(`PlanMate AI: ${reminder.title}`, {
            body: reminder.notes || 'Scheduled reminder is due now.',
            tag: `planmate-reminder-${reminder.id}`,
          });
        } catch {
          // ignore if blocked by iframe/browser policy
        }
      }
    },
    [push.isSubscribed]
  );

  const ensureAudioUnlocked = useCallback(async () => {
    const ok = await unlockAudioContext();
    if (ok) {
      setAudioUnlocked(true);
      setAutoplayBlocked(false);
    }
    return ok;
  }, []);

  // Unlock Web Audio cleanly on first user interaction & clean up all audio on unmount
  useEffect(() => {
    const handleFirstGesture = () => {
      void ensureAudioUnlocked();
    };
    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
      stopAllReminderAudio();
    };
  }, [ensureAudioUnlocked]);

  const triggerReminderAudio = useCallback(
    async (reminder: ReminderItem, forceManual = false) => {
      if (!soundEnabled && !forceManual) return;

      if (forceManual) {
        await ensureAudioUnlocked();
      }

      if (reminder.soundMode === 'alarm') {
        const result = await startRepeatingAlarmSound(reminder.id);
        if (result.blockedByAutoplay) {
          setAutoplayBlocked(true);
          setIsAlarmRinging(false);
        } else if (result.played) {
          setAutoplayBlocked(false);
          setAudioUnlocked(true);
          setIsAlarmRinging(true);
        }
      } else {
        const result = await playNotificationSound(
          forceManual ? undefined : reminder.id
        );
        if (result.blockedByAutoplay) {
          setAutoplayBlocked(true);
        } else if (result.played) {
          setAutoplayBlocked(false);
          setAudioUnlocked(true);
        }
      }
    },
    [soundEnabled, ensureAudioUnlocked]
  );

  // 1-second reminder ticker
  useEffect(() => {
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNowTs(current);

      const dueNow = reminders.filter(
        (r) =>
          r.status === 'upcoming' &&
          r.scheduledAt <= current &&
          !triggeredIdsRef.current.has(r.id)
      );

      if (dueNow.length > 0) {
        for (const r of dueNow) {
          triggeredIdsRef.current.add(r.id);
          fireBrowserNotification(r);
          if (soundEnabled) {
            void triggerReminderAudio(r);
          }
        }
        setActiveAlarmIds((prev) => {
          const next = new Set(prev);
          for (const r of dueNow) next.add(r.id);
          return Array.from(next);
        });
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [reminders, soundEnabled, fireBrowserNotification, triggerReminderAudio]);

  const activeAlarms = useMemo(() => {
    return activeAlarmIds
      .map((id) => reminders.find((r) => r.id === id && r.status === 'upcoming'))
      .filter((r): r is ReminderItem => Boolean(r));
  }, [activeAlarmIds, reminders]);

  const upcomingReminderCount = useMemo(() => {
    return reminders.filter((r) => r.status === 'upcoming').length;
  }, [reminders]);

  const todaySnapshot = useMemo(() => {
    const todayStr = toLocalDateString();
    const todayTasks = tasks.filter((t) => t.date === todayStr);
    const todayCompletedCount = todayTasks.filter((t) => t.completed).length;
    const pendingTaskCount = tasks.filter((t) => !t.completed).length;
    return {
      todayTaskCount: todayTasks.length,
      todayCompletedCount,
      pendingTaskCount,
      upcomingReminderCount,
    };
  }, [tasks, upcomingReminderCount]);

  const handleSelectSection = (section: WorkspaceSection) => {
    setActiveSection(section);
  };

  const handleOpenNewReminder = () => {
    void unlockAudioContext();
    setActiveSection('reminders');
    setShowCreateReminderForm(true);
  };

  const applyScheduleProposal = useCallback(
    (proposal: ScheduleProposal) => {
      const targetDate = proposal.date || toLocalDateString();
      const newTasks: PlannerTask[] = proposal.tasks.map((draft) => ({
        id: generateId(),
        title: draft.title,
        date: targetDate,
        startTime: draft.startTime,
        endTime: draft.endTime,
        description: draft.description,
        priority: draft.priority,
        category: draft.category,
        completed: false,
      }));

      setTasks((prev) => {
        if (proposal.action === 'replace') {
          const otherDays = prev.filter((t) => t.date !== targetDate);
          return normalizeNonOverlappingTasks([...otherDays, ...newTasks]);
        }
        return normalizeNonOverlappingTasks([...prev, ...newTasks]);
      });

      setSelectedDate(targetDate);
    },
    []
  );

  const handleSendMessage = async (text: string) => {
    void unlockAudioContext();
    const userMsg: ChatMessage = {
      id: generateId(),
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setIsSending(true);

    try {
      const now = new Date();
      const historyPayload = messages
        .filter((m) => !m.error && typeof m.content === 'string' && m.content.trim().length > 0)
        .slice(-12)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const data = await fetchJsonApi<AIResponsePayload & ApiJsonPayload>(
        '/api/chat',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: text,
            history: historyPayload,
            clientLocalDate: toLocalDateString(now),
            clientLocalTime: toLocalTimeHHMM(now),
            clientTomorrowDate: getTomorrowDateString(now),
            clientDayOfWeek: now.toLocaleDateString('en-US', {
              weekday: 'long',
            }),
            currentTasks: tasks.map((t) => ({
              title: t.title,
              date: t.date,
              startTime: t.startTime,
              endTime: t.endTime,
              priority: t.priority,
              category: t.category,
              completed: t.completed,
            })),
            currentReminders: reminders.map((r) => ({
              title: r.title,
              scheduledAtISO: new Date(r.scheduledAt).toISOString(),
              status: r.status,
            })),
          }),
        },
        { retryOnWarmup: true }
      );

      if (typeof data.reply !== 'string') {
        throw new Error('Server response is missing the AI reply field.');
      }

      const payload = data as AIResponsePayload;
      const hasSchedule =
        Boolean(payload.scheduleProposal) &&
        (payload.scheduleProposal?.tasks?.length ?? 0) > 0;

      if (hasSchedule && payload.scheduleProposal) {
        applyScheduleProposal(payload.scheduleProposal);
      }

      const assistantMsg: ChatMessage = {
        id: generateId(),
        role: 'assistant',
        content: payload.reply,
        timestamp: Date.now(),
        intent: payload.intent,
        scheduleProposal: hasSchedule ? payload.scheduleProposal : null,
        scheduleApplied: hasSchedule,
        reminderProposal: payload.reminderProposal ?? null,
        reminderStatus: payload.reminderProposal ? 'pending' : undefined,
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (error: unknown) {
      const errMsg =
        error instanceof Error
          ? error.message
          : 'Unable to reach PlanMate AI right now.';
      setMessages((prev) => [
        ...prev,
        {
          id: generateId(),
          role: 'assistant',
          content: errMsg,
          timestamp: Date.now(),
          error: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleApplyScheduleFromCard = (
    messageId: string,
    proposal: ScheduleProposal
  ) => {
    applyScheduleProposal(proposal);
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, scheduleApplied: true } : m))
    );
    setActiveSection('timetable');
  };

  const handleConfirmReminderFromCard = (
    messageId: string,
    proposal: ReminderProposal
  ) => {
    void ensureAudioUnlocked();
    const scheduledAt = parseLocalDateAndTime(proposal.date, proposal.time);
    const soundMode: ReminderSoundMode =
      proposal.soundMode === 'alarm' ? 'alarm' : 'notification';
    const newReminder: ReminderItem = {
      id: generateId(),
      title: proposal.title,
      notes: proposal.notes || '',
      scheduledAt,
      timezone: getLocalTimezone(),
      status: 'upcoming',
      soundMode,
      snoozeCount: 0,
      createdAt: Date.now(),
    };

    setReminders((prev) => [...prev, newReminder]);
    void persistReminderToServer(newReminder);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, reminderProposal: proposal, reminderStatus: 'confirmed' }
          : m
      )
    );
  };

  const handleDiscardReminderFromCard = (messageId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId ? { ...m, reminderStatus: 'discarded' } : m
      )
    );
  };

  // Planner manual CRUD
  const handleAddTask = (taskData: Omit<PlannerTask, 'id'>) => {
    const newTask: PlannerTask = { ...taskData, id: generateId() };
    setTasks((prev) => sortTasksChronologically([...prev, newTask]));
  };

  const handleUpdateTask = (updated: PlannerTask) => {
    setTasks((prev) =>
      sortTasksChronologically(prev.map((t) => (t.id === updated.id ? updated : t)))
    );
  };

  const handleDeleteTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const handleToggleTaskComplete = (id: string) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t))
    );
  };

  const handleClearDay = (date: string) => {
    setTasks((prev) => prev.filter((t) => t.date !== date));
  };

  // Reminder CRUD & Alarm Actions
  const handleCreateReminderManual = (data: {
    title: string;
    date: string;
    time: string;
    notes: string;
    soundMode: ReminderSoundMode;
  }) => {
    void ensureAudioUnlocked();
    const scheduledAt = parseLocalDateAndTime(data.date, data.time);
    const item: ReminderItem = {
      id: generateId(),
      title: data.title,
      notes: data.notes,
      scheduledAt,
      timezone: getLocalTimezone(),
      status: 'upcoming',
      soundMode: data.soundMode,
      snoozeCount: 0,
      createdAt: Date.now(),
    };
    setReminders((prev) => [...prev, item]);
    void persistReminderToServer(item);
  };

  const syncAudioAfterDismiss = (dismissedId: string, nextIds: string[]) => {
    stopAlarmForReminder(dismissedId);
    const remainingRepeating = nextIds.some((aid) => {
      const found = reminders.find((r) => r.id === aid && r.status === 'upcoming');
      return found?.soundMode === 'alarm';
    });
    if (!remainingRepeating) {
      stopAllReminderAudio();
      setIsAlarmRinging(false);
    } else {
      setIsAlarmRinging(isRepeatingAlarmPlaying());
    }
    if (nextIds.length === 0) {
      setAutoplayBlocked(false);
    }
  };

  const handleStopAlarmOnly = () => {
    stopAllReminderAudio();
    setIsAlarmRinging(false);
    setAutoplayBlocked(false);
  };

  const handleMarkReminderDone = (id: string) => {
    triggeredIdsRef.current.delete(id);
    const nextIds = activeAlarmIds.filter((aid) => aid !== id);
    syncAudioAfterDismiss(id, nextIds);
    setActiveAlarmIds(nextIds);
    const completedAt = Date.now();
    setReminders((prev) =>
      prev.map((r) =>
        r.id === id
          ? { ...r, status: 'completed', completedAt }
          : r
      )
    );
    void patchReminderOnServer(id, { status: 'completed', completedAt });
  };

  const handleSnoozeReminder = (id: string, minutes: 5 | 10) => {
    void ensureAudioUnlocked();
    triggeredIdsRef.current.delete(id);
    const nextIds = activeAlarmIds.filter((aid) => aid !== id);
    syncAudioAfterDismiss(id, nextIds);
    setActiveAlarmIds(nextIds);
    const nextTime = Date.now() + minutes * 60 * 1000;
    const currentItem = reminders.find((r) => r.id === id);
    const nextSnoozeCount = (currentItem?.snoozeCount ?? 0) + 1;
    setReminders((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              status: 'upcoming',
              scheduledAt: nextTime,
              snoozeCount: r.snoozeCount + 1,
              pushSentAt: null,
            }
          : r
      )
    );
    void patchReminderOnServer(id, {
      status: 'upcoming',
      scheduledAt: nextTime,
      snoozeCount: nextSnoozeCount,
      timezone: getLocalTimezone(),
      resetPushSent: true,
    });
  };

  const handleRescheduleReminder = (
    id: string,
    newDate: string,
    newTime: string,
    newSoundMode?: ReminderSoundMode
  ) => {
    triggeredIdsRef.current.delete(id);
    const nextIds = activeAlarmIds.filter((aid) => aid !== id);
    syncAudioAfterDismiss(id, nextIds);
    setActiveAlarmIds(nextIds);
    const nextScheduledAt = parseLocalDateAndTime(newDate, newTime);
    setReminders((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              status: 'upcoming',
              scheduledAt: nextScheduledAt,
              soundMode: newSoundMode ?? r.soundMode,
              pushSentAt: null,
            }
          : r
      )
    );
    void patchReminderOnServer(id, {
      status: 'upcoming',
      scheduledAt: nextScheduledAt,
      soundMode: newSoundMode,
      timezone: getLocalTimezone(),
      resetPushSent: true,
    });
  };

  const handleRestoreReminder = (id: string) => {
    triggeredIdsRef.current.delete(id);
    const fallbackNext = Date.now() + 15 * 60 * 1000;
    const existing = reminders.find((r) => r.id === id);
    const nextScheduledAt = Math.max(existing?.scheduledAt ?? 0, fallbackNext);
    setReminders((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              status: 'upcoming',
              scheduledAt: nextScheduledAt,
              completedAt: undefined,
              pushSentAt: null,
            }
          : r
      )
    );
    void patchReminderOnServer(id, {
      status: 'upcoming',
      scheduledAt: nextScheduledAt,
      completedAt: null,
      timezone: getLocalTimezone(),
      resetPushSent: true,
    });
  };

  const handleDeleteReminder = (id: string) => {
    triggeredIdsRef.current.delete(id);
    const nextIds = activeAlarmIds.filter((aid) => aid !== id);
    syncAudioAfterDismiss(id, nextIds);
    setActiveAlarmIds(nextIds);
    setReminders((prev) => prev.filter((r) => r.id !== id));
    void deleteReminderOnServer(id);
  };

  const handleTriggerTestReminder = (soundMode: ReminderSoundMode) => {
    void ensureAudioUnlocked().then(() => {
      const testId = generateId();
      const demoReminder: ReminderItem = {
        id: testId,
        title:
          soundMode === 'alarm'
            ? 'Test Repeating Alarm'
            : 'Test Notification Reminder',
        notes:
          soundMode === 'alarm'
            ? 'Repeats at intervals until you click Stop Alarm, Snooze, or Dismiss.'
            : 'Plays a short notification tone once.',
        scheduledAt: Date.now(),
        status: 'upcoming',
        soundMode,
        snoozeCount: 0,
        createdAt: Date.now(),
      };

      triggeredIdsRef.current.add(testId);
      setReminders((prev) => [...prev, demoReminder]);
      setActiveAlarmIds((prev) => [...prev, testId]);
      fireBrowserNotification(demoReminder);
      void triggerReminderAudio(demoReminder, false);
    });
  };

  return (
    <div
      id="top"
      className="flex min-h-screen lg:h-screen lg:overflow-hidden bg-[#F8F7FC] text-[#1F1D2B]"
    >
      <Sidebar
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        pendingTaskCount={todaySnapshot.pendingTaskCount}
        todayTaskCount={todaySnapshot.todayTaskCount}
        upcomingReminderCount={upcomingReminderCount}
        activeAlarmCount={activeAlarms.length}
        isPushSubscribed={push.isSubscribed}
      />

      <div className="flex min-w-0 flex-1 flex-col lg:h-screen lg:overflow-hidden">
        <TopBar
          activeSection={activeSection}
          onSelectSection={handleSelectSection}
          onOpenNewReminder={handleOpenNewReminder}
          activeAlarmCount={activeAlarms.length}
        />

        {/* Main Workspace */}
        <main className="flex flex-1 flex-col min-h-0 p-3 sm:p-5 lg:p-6 pb-20 lg:pb-6 lg:overflow-hidden">
          {!isOnline && (
            <div
              role="status"
              className="mb-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 shrink-0"
            >
              <WifiOff
                className="h-3.5 w-3.5 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <span>
                Offline mode: cached schedules and reminders remain visible. AI
                chat and background push notifications require internet
                connectivity.
              </span>
            </div>
          )}

          <div className="mb-2.5 flex items-center justify-between gap-2 lg:hidden shrink-0">
            <span className="text-xs font-medium text-[#7B768F]">
              {activeSection === 'chat'
                ? 'AI Assistant'
                : activeSection === 'tasks'
                  ? 'My Tasks'
                  : activeSection === 'timetable'
                    ? 'Timetable'
                    : activeSection === 'reminders'
                      ? 'Reminders'
                      : 'Progress'}
            </span>
            <PWAInstallButton compact />
          </div>

          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col min-h-[calc(100vh-185px)] lg:min-h-0 lg:h-full">
            {activeSection === 'chat' && (
              <ChatPanel
                messages={messages}
                isSending={isSending}
                todaySnapshot={{
                  todayTaskCount: todaySnapshot.todayTaskCount,
                  todayCompletedCount: todaySnapshot.todayCompletedCount,
                  upcomingReminderCount,
                }}
                onSendMessage={handleSendMessage}
                onClearChat={() => setMessages([])}
                onApplySchedule={handleApplyScheduleFromCard}
                onConfirmReminder={handleConfirmReminderFromCard}
                onDiscardReminder={handleDiscardReminderFromCard}
                onNavigateToPlanner={(date) => {
                  setSelectedDate(date);
                  setActiveSection('timetable');
                }}
                onNavigateToTasks={() => setActiveSection('tasks')}
                onNavigateToReminders={() => setActiveSection('reminders')}
              />
            )}

            {activeSection === 'tasks' && (
              <TasksPanel
                tasks={tasks}
                onAddTask={handleAddTask}
                onUpdateTask={handleUpdateTask}
                onDeleteTask={handleDeleteTask}
                onToggleComplete={handleToggleTaskComplete}
                onOpenTimetableDate={(date) => {
                  setSelectedDate(date);
                  setActiveSection('timetable');
                }}
              />
            )}

            {activeSection === 'timetable' && (
              <PlannerPanel
                tasks={tasks}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                onAddTask={handleAddTask}
                onUpdateTask={handleUpdateTask}
                onDeleteTask={handleDeleteTask}
                onToggleComplete={handleToggleTaskComplete}
                onClearDay={handleClearDay}
              />
            )}

            {activeSection === 'reminders' && (
              <RemindersPanel
                reminders={reminders}
                nowTs={nowTs}
                notificationPermission={notificationPermission}
                pushState={{
                  supported: push.supported,
                  permission: push.permission,
                  configLoaded: push.configLoaded,
                  serverConfigured: push.serverConfigured,
                  serverReason: push.serverReason,
                  isSubscribed: push.isSubscribed,
                  isBusy: push.isBusy,
                  isOnline,
                  statusMessage: push.statusMessage,
                  errorMessage: push.errorMessage,
                  onEnablePush: () => {
                    void ensureAudioUnlocked();
                    void push.enablePush();
                  },
                  onDisablePush: () => {
                    void push.disablePush();
                  },
                  onSendTestPush: () => {
                    void push.sendTestPush();
                  },
                  onRequestPermissionOnly: () => {
                    void ensureAudioUnlocked();
                    void push.requestPermissionOnly();
                  },
                }}
                soundEnabled={soundEnabled}
                audioUnlocked={audioUnlocked}
                showCreateForm={showCreateReminderForm}
                onToggleCreateForm={setShowCreateReminderForm}
                onEnableAudio={() => {
                  void ensureAudioUnlocked();
                }}
                onToggleSound={() => {
                  void ensureAudioUnlocked();
                  setSoundEnabled((prev) => {
                    const next = !prev;
                    if (!next) {
                      stopAllReminderAudio();
                      setIsAlarmRinging(false);
                    }
                    return next;
                  });
                }}
                onTriggerTestReminder={handleTriggerTestReminder}
                onCreateReminder={handleCreateReminderManual}
                onMarkDone={handleMarkReminderDone}
                onSnooze={handleSnoozeReminder}
                onReschedule={handleRescheduleReminder}
                onRestoreReminder={handleRestoreReminder}
                onDeleteReminder={handleDeleteReminder}
              />
            )}

            {activeSection === 'progress' && (
              <ProgressPanel
                tasks={tasks}
                reminders={reminders}
                onNavigateChat={() => setActiveSection('chat')}
                onNavigateTasks={() => setActiveSection('tasks')}
                onNavigateTimetable={() => setActiveSection('timetable')}
                onNavigateReminders={() => setActiveSection('reminders')}
              />
            )}
          </div>
        </main>
      </div>

      {/* Active Triggered Alarm Overlay */}
      <AlarmOverlay
        alarms={activeAlarms}
        isAlarmRinging={isAlarmRinging}
        autoplayBlocked={autoplayBlocked}
        onStopAlarm={handleStopAlarmOnly}
        onEnableAndPlayAudio={(alarm) => {
          void triggerReminderAudio(alarm, true);
        }}
        onDone={handleMarkReminderDone}
        onSnooze={handleSnoozeReminder}
        onReschedule={handleRescheduleReminder}
        onReplayChime={(alarm) => {
          void triggerReminderAudio(alarm, true);
        }}
      />
    </div>
  );
}
