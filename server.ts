import 'dotenv/config';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  dispatchPushNotification,
  getVapidConfigStatus,
  processDueRemindersForPush,
  validatePushSubscriptionPayload,
} from './server/push.ts';
import {
  createPlanMateStorage,
  type StoredReminderStatus,
  type StoredSoundMode,
  type UpsertReminderInput,
} from './server/storage.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction =
  process.env.NODE_ENV === 'production' || Boolean(process.env.DATA_DIR);
const PRIMARY_TIMEOUT_MS = 9_000;
const FALLBACK_TIMEOUT_MS = 10_000;

interface ClientHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ClientTaskContext {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  priority: string;
  category: string;
  completed: boolean;
}

interface ClientReminderContext {
  title: string;
  scheduledAtISO: string;
  status: string;
}

interface ChatRequestBody {
  message: string;
  history?: ClientHistoryMessage[];
  clientLocalDate: string;
  clientLocalTime: string;
  clientTomorrowDate: string;
  clientDayOfWeek: string;
  currentTasks?: ClientTaskContext[];
  currentReminders?: ClientReminderContext[];
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is missing. Please configure it in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeHistoryForGemini(
  rawHistory: ClientHistoryMessage[] | undefined
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) return [];

  const normalized: Array<{ role: 'user' | 'model'; text: string }> = [];

  for (const item of rawHistory) {
    if (!item || typeof item.content !== 'string') continue;
    const text = item.content.trim();
    if (!text) continue;
    const role: 'user' | 'model' =
      item.role === 'assistant' ? 'model' : 'user';

    // Ensure alternating roles; merge if two consecutive messages share a role
    const last = normalized[normalized.length - 1];
    if (last && last.role === role) {
      last.text = `${last.text}\n${text}`;
    } else {
      normalized.push({ role, text });
    }
  }

  // Gemini multi-turn contents must begin with a user turn
  while (normalized.length > 0 && normalized[0].role !== 'user') {
    normalized.shift();
  }

  // Keep recent turns without breaking leading user role
  let sliced = normalized.slice(-14);
  while (sliced.length > 0 && sliced[0].role !== 'user') {
    sliced = sliced.slice(1);
  }

  // Avoid ending history with a user message right before the new user message
  if (sliced.length > 0 && sliced[sliced.length - 1].role === 'user') {
    sliced = sliced.slice(0, -1);
  }

  return sliced.map((entry) => ({
    role: entry.role,
    parts: [{ text: entry.text }],
  }));
}

function buildSystemInstruction(body: ChatRequestBody): string {
  const tasksJson =
    body.currentTasks && body.currentTasks.length > 0
      ? JSON.stringify(body.currentTasks)
      : 'None';
  const remindersJson =
    body.currentReminders && body.currentReminders.length > 0
      ? JSON.stringify(body.currentReminders)
      : 'None';

  return `You are PlanMate AI ("From Conversation to Action"), a smart, calm, practical personal AI productivity assistant.

CURRENT USER CONTEXT:
- Today's local date: ${body.clientLocalDate} (${body.clientDayOfWeek})
- Tomorrow's local date: ${body.clientTomorrowDate}
- Current local time (24h): ${body.clientLocalTime}
- User's current planner tasks: ${tasksJson}
- User's current reminders: ${remindersJson}

STRICT BEHAVIORAL RULES (MUST OBEY):
1. Normal Conversation & Productivity Advice:
   - If the user asks a general question, chats normally, or asks for advice (e.g., "How can I improve my time management?", "Explain time management in simple words.", "Give me 5 tips to reduce procrastination."), answer helpfully and clearly.
   - Do NOT create a schedule, task list, or reminder during normal conversation. Set intent="chat", scheduleProposal=null, reminderProposal=null.

2. Daily Schedule & Timetable Generation:
   - ONLY generate or modify a schedule when the user EXPLICITLY asks to create, plan, build, or update a timetable/schedule/routine/tasks (e.g., "Make a timetable for tomorrow", "I have 3 hours free today. I need to study, exercise, and work on my project", "Move coding to 4 PM").
   - Respect available time constraints! For example, if the user says "I have 3 hours free today", fit all requested tasks realistically within a 3-hour window starting around or shortly after ${body.clientLocalTime} (unless they name a specific window).
   - Every task MUST have realistic non-overlapping startTime and endTime in 24-hour "HH:mm" format (e.g. "09:00", "10:30"), a concise title, a helpful 1-sentence description, priority ("high" | "medium" | "low"), and category ("Work" | "Study" | "Fitness" | "Meeting" | "Personal" | "Break").
   - When modifying an existing schedule (e.g. "Move coding to 4 PM" or "Add a break"), return the complete updated list of tasks for that target date with action="replace" and zero overlapping times.
   - NEVER create or propose a reminder when the user only asked for a timetable!

3. Smart Reminder & Alarm Requests:
   - Detect when the user explicitly asks to be reminded or to set an alarm (e.g., "Remind me...", "Set a reminder...", "Alert me at...").
   - Check if BOTH a clear subject/title AND a specific date AND a specific time are provided (using this message + prior conversation context).
   - If the date or time is missing (e.g., "Remind me to exercise tomorrow" has a date but NO time; "Remind me to drink water" has NO date or time):
     * Set intent="reminder_ask_details"
     * Set reminderProposal=null (NEVER guess or invent a time!)
     * Ask clearly in "reply" for the missing date and/or time.
   - If the user only said "at 5 PM" in a follow-up to a previous reminder request, combine it with the previous subject and date from conversation history!
   - When subject, date ("YYYY-MM-DD"), and time ("HH:mm") are all known:
     * If a timetable was NOT requested: set intent="reminder_confirm"
     * If BOTH a timetable AND a reminder were requested (e.g., "Make a timetable and remind me at 5 PM for coding"): set intent="schedule_and_reminder_confirm" and include both scheduleProposal and reminderProposal.
     * Populate reminderProposal with title, date ("YYYY-MM-DD"), time ("HH:mm"), and brief notes.
     * In "reply", summarize the reminder details and explicitly ask the user to confirm before saving it. NEVER claim the reminder is already saved.

OUTPUT FORMAT:
Return valid JSON matching the exact schema provided.`;
}

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Natural, helpful conversational reply to the user.',
    },
    intent: {
      type: Type.STRING,
      enum: [
        'chat',
        'schedule',
        'reminder_ask_details',
        'reminder_confirm',
        'schedule_and_reminder_confirm',
      ],
      description: 'The classified action intent of this turn.',
    },
    scheduleProposal: {
      type: Type.OBJECT,
      nullable: true,
      description:
        'Only populated when user explicitly requests creating or modifying a schedule/timetable.',
      properties: {
        action: {
          type: Type.STRING,
          enum: ['replace', 'append'],
          description:
            'Use replace when creating a full day timetable or modifying an existing day schedule; append when adding new tasks without replacing.',
        },
        date: {
          type: Type.STRING,
          description: 'Target date in YYYY-MM-DD format.',
        },
        dateLabel: {
          type: Type.STRING,
          description: 'Human-readable label like Today, Tomorrow, or Sat, Nov 29.',
        },
        summary: {
          type: Type.STRING,
          description: 'Short 1-sentence overview of the schedule plan.',
        },
        tasks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              startTime: {
                type: Type.STRING,
                description: '24-hour HH:mm format, e.g. 09:00',
              },
              endTime: {
                type: Type.STRING,
                description: '24-hour HH:mm format, e.g. 10:15',
              },
              description: { type: Type.STRING },
              priority: {
                type: Type.STRING,
                enum: ['high', 'medium', 'low'],
              },
              category: {
                type: Type.STRING,
                enum: ['Work', 'Study', 'Fitness', 'Meeting', 'Personal', 'Break'],
              },
            },
            required: [
              'title',
              'startTime',
              'endTime',
              'description',
              'priority',
              'category',
            ],
          },
        },
      },
      required: ['action', 'date', 'dateLabel', 'summary', 'tasks'],
    },
    reminderProposal: {
      type: Type.OBJECT,
      nullable: true,
      description:
        'Only populated when user explicitly requests a reminder AND title, date, and specific time are all known. Requires user confirmation.',
      properties: {
        title: { type: Type.STRING },
        date: {
          type: Type.STRING,
          description: 'YYYY-MM-DD',
        },
        time: {
          type: Type.STRING,
          description: '24-hour HH:mm format, e.g. 17:00',
        },
        notes: { type: Type.STRING },
      },
      required: ['title', 'date', 'time', 'notes'],
    },
  },
  required: ['reply', 'intent'],
};

function extractReadableErrorMessage(raw: unknown): string {
  const fallback = 'Unexpected error communicating with Gemini API.';
  if (!raw) return fallback;
  const rawMsg =
    raw instanceof Error
      ? raw.message
      : typeof (raw as { message?: unknown })?.message === 'string'
        ? String((raw as { message: string }).message)
        : String(raw);

  const trimmed = rawMsg.trim();
  if (!trimmed) return fallback;

  // @google/genai often wraps API errors as JSON strings like {"error":{"code":503,"message":"..."}}
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string };
        message?: string;
      };
      if (typeof parsed?.error?.message === 'string' && parsed.error.message.trim()) {
        return parsed.error.message.trim();
      }
      if (typeof parsed?.message === 'string' && parsed.message.trim()) {
        return parsed.message.trim();
      }
    } catch {
      // fall through to raw message
    }
  }
  return trimmed;
}

function getErrorStatus(error: unknown): number {
  const errObj = error as { status?: unknown; message?: unknown };
  if (typeof errObj?.status === 'number') return errObj.status;
  if (typeof errObj?.message === 'string' && errObj.message.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(errObj.message) as { error?: { code?: number } };
      if (typeof parsed?.error?.code === 'number') return parsed.error.code;
    } catch {
      // ignore
    }
  }
  return 500;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithRetryAndFallback(params: {
  ai: GoogleGenAI;
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
  systemInstruction: string;
  requestId: string;
}): Promise<{ text: string; modelUsed: string; attempts: number }> {
  const { ai, contents, systemInstruction, requestId } = params;
  const primaryModel = 'gemini-4-hydrogen';
  const fallbackModel = 'gemini-3.1-flash-lite';

  let attempts = 0;
  let lastError: unknown;

  // Try primary model up to 2 times with short backoff on transient 500/502/503/504
  const retryDelaysMs = [500];
  for (let i = 0; i <= retryDelaysMs.length; i++) {
    attempts += 1;
    const abortController = new AbortController();
    const timeoutHandle = setTimeout(() => {
      abortController.abort();
    }, PRIMARY_TIMEOUT_MS);

    try {
      const response = await ai.models.generateContent({
        model: primaryModel,
        contents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          abortSignal: abortController.signal,
        },
      });
      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('Empty response received from Gemini API.');
      }
      return { text, modelUsed: primaryModel, attempts };
    } catch (err) {
      lastError = err;
      const status = getErrorStatus(err);
      const isAbort =
        (err as { name?: string })?.name === 'AbortError' ||
        String((err as { message?: string })?.message || '')
          .toLowerCase()
          .includes('abort');
      const isTransient = status === 500 || status === 502 || status === 503 || status === 504 || isAbort;

      console.warn(
        `[/api/chat:${requestId}] attempt ${attempts} (${primaryModel}) failed status=${status} abort=${isAbort}: ${extractReadableErrorMessage(err)}`
      );

      // If primary timed out once, move straight to fallback model instead of waiting another 12s
      if (isAbort || !isTransient || i === retryDelaysMs.length) {
        break;
      }
      await delay(retryDelaysMs[i]);
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  // If primary model is experiencing high demand / rate limit / timeout, try fallback Gemini model once
  const lastStatus = getErrorStatus(lastError);
  const lastIsAbort =
    (lastError as { name?: string })?.name === 'AbortError' ||
    String((lastError as { message?: string })?.message || '')
      .toLowerCase()
      .includes('abort');

  if (
    lastStatus === 429 ||
    lastStatus === 503 ||
    lastStatus === 502 ||
    lastStatus === 504 ||
    lastStatus === 500 ||
    lastIsAbort
  ) {
    attempts += 1;
    const abortController = new AbortController();
    const timeoutHandle = setTimeout(() => {
      abortController.abort();
    }, FALLBACK_TIMEOUT_MS);

    try {
      console.info(
        `[/api/chat:${requestId}] falling back to ${fallbackModel} after ${primaryModel} status=${lastStatus}`
      );
      const response = await ai.models.generateContent({
        model: fallbackModel,
        contents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
          abortSignal: abortController.signal,
        },
      });
      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('Empty response received from fallback Gemini model.');
      }
      return { text, modelUsed: fallbackModel, attempts };
    } catch (fallbackErr) {
      console.error(
        `[/api/chat:${requestId}] fallback (${fallbackModel}) failed:`,
        extractReadableErrorMessage(fallbackErr)
      );
      throw fallbackErr ?? lastError;
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();
  const storage = createPlanMateStorage();
  app.use(express.json({ limit: '1mb' }));

  // Ensure every /api response declares JSON Content-Type and is never cached as HTML
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const vapid = getVapidConfigStatus();
    res.json({
      ok: true,
      status: 'ok',
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY &&
          process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
      pushConfigured: vapid.configured,
    });
  });

  // --- Reminder Persistence Endpoints ---
  app.get('/api/reminders', (_req: Request, res: Response, next: NextFunction) => {
    try {
      const reminders = storage.listReminders();
      res.json({ ok: true, reminders });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/reminders', (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as Record<string, unknown>;
      const id = typeof body?.id === 'string' ? body.id.trim() : '';
      const title = typeof body?.title === 'string' ? body.title.trim() : '';
      const scheduledAt = Number(body?.scheduledAt);

      if (!id || id.length > 128) {
        res.status(400).json({ ok: false, error: 'Valid reminder id is required.' });
        return;
      }
      if (!title || title.length > 240) {
        res
          .status(400)
          .json({ ok: false, error: 'Reminder title is required (max 240 chars).' });
        return;
      }
      if (!Number.isFinite(scheduledAt) || scheduledAt <= 0) {
        res
          .status(400)
          .json({ ok: false, error: 'Valid scheduledAt timestamp is required.' });
        return;
      }

      const status: StoredReminderStatus =
        body?.status === 'completed' ? 'completed' : 'upcoming';
      const soundMode: StoredSoundMode =
        body?.soundMode === 'alarm' ? 'alarm' : 'notification';

      const reminder = storage.upsertReminder({
        id,
        clientId: typeof body?.clientId === 'string' ? body.clientId.slice(0, 128) : '',
        title,
        notes: typeof body?.notes === 'string' ? body.notes.slice(0, 1000) : '',
        scheduledAt,
        timezone: typeof body?.timezone === 'string' ? body.timezone.slice(0, 100) : '',
        status,
        soundMode,
        snoozeCount:
          typeof body?.snoozeCount === 'number' && Number.isFinite(body.snoozeCount)
            ? Math.max(0, Math.round(body.snoozeCount))
            : 0,
        createdAt:
          typeof body?.createdAt === 'number' && Number.isFinite(body.createdAt)
            ? body.createdAt
            : Date.now(),
        completedAt:
          typeof body?.completedAt === 'number' && Number.isFinite(body.completedAt)
            ? body.completedAt
            : null,
      });

      res.status(201).json({ ok: true, reminder });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/reminders/sync', (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as { reminders?: unknown };
      if (!Array.isArray(body?.reminders)) {
        res.status(400).json({ ok: false, error: 'reminders array is required.' });
        return;
      }

      const validItems: UpsertReminderInput[] = [];
      for (const raw of body.reminders.slice(0, 500)) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as Record<string, unknown>;
        const id = typeof item.id === 'string' ? item.id.trim() : '';
        const title = typeof item.title === 'string' ? item.title.trim() : '';
        const scheduledAt = Number(item.scheduledAt);
        if (!id || id.length > 128 || !title || !Number.isFinite(scheduledAt) || scheduledAt <= 0) {
          continue;
        }
        validItems.push({
          id,
          clientId: typeof item.clientId === 'string' ? item.clientId.slice(0, 128) : '',
          title: title.slice(0, 240),
          notes: typeof item.notes === 'string' ? item.notes.slice(0, 1000) : '',
          scheduledAt,
          timezone: typeof item.timezone === 'string' ? item.timezone.slice(0, 100) : '',
          status: item.status === 'completed' ? 'completed' : 'upcoming',
          soundMode: item.soundMode === 'alarm' ? 'alarm' : 'notification',
          snoozeCount:
            typeof item.snoozeCount === 'number' && Number.isFinite(item.snoozeCount)
              ? Math.max(0, Math.round(item.snoozeCount))
              : 0,
          createdAt:
            typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
              ? item.createdAt
              : Date.now(),
          completedAt:
            typeof item.completedAt === 'number' && Number.isFinite(item.completedAt)
              ? item.completedAt
              : null,
        });
      }

      const reminders = storage.syncReminders(validItems);
      res.json({ ok: true, reminders });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/reminders/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ ok: false, error: 'Reminder id is required.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const patch: {
        title?: string;
        notes?: string;
        scheduledAt?: number;
        timezone?: string;
        status?: StoredReminderStatus;
        soundMode?: StoredSoundMode;
        snoozeCount?: number;
        completedAt?: number | null;
        resetPushSent?: boolean;
      } = {};

      if (typeof body?.title === 'string') {
        const trimmed = body.title.trim();
        if (!trimmed || trimmed.length > 240) {
          res
            .status(400)
            .json({ ok: false, error: 'Reminder title must be 1-240 characters.' });
          return;
        }
        patch.title = trimmed;
      }
      if (typeof body?.notes === 'string') {
        patch.notes = body.notes.slice(0, 1000);
      }
      if (body?.scheduledAt !== undefined) {
        const scheduledAt = Number(body.scheduledAt);
        if (!Number.isFinite(scheduledAt) || scheduledAt <= 0) {
          res.status(400).json({ ok: false, error: 'Invalid scheduledAt timestamp.' });
          return;
        }
        patch.scheduledAt = scheduledAt;
      }
      if (typeof body?.timezone === 'string') {
        patch.timezone = body.timezone.slice(0, 100);
      }
      if (body?.status === 'upcoming' || body?.status === 'completed') {
        patch.status = body.status;
      }
      if (body?.soundMode === 'notification' || body?.soundMode === 'alarm') {
        patch.soundMode = body.soundMode;
      }
      if (body?.snoozeCount !== undefined) {
        const count = Number(body.snoozeCount);
        if (Number.isFinite(count) && count >= 0) {
          patch.snoozeCount = Math.round(count);
        }
      }
      if (body?.completedAt === null) {
        patch.completedAt = null;
      } else if (body?.completedAt !== undefined) {
        const completedAt = Number(body.completedAt);
        if (Number.isFinite(completedAt) && completedAt > 0) {
          patch.completedAt = completedAt;
        }
      }
      if (body?.resetPushSent === true) {
        patch.resetPushSent = true;
      }

      const updated = storage.updateReminder(id, patch);
      if (!updated) {
        res.status(404).json({ ok: false, error: 'Reminder not found.' });
        return;
      }
      res.json({ ok: true, reminder: updated });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/reminders/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ ok: false, error: 'Reminder id is required.' });
        return;
      }
      const deleted = storage.deleteReminder(id);
      if (!deleted) {
        res.status(404).json({ ok: false, error: 'Reminder not found.' });
        return;
      }
      res.json({ ok: true, deleted: true, id });
    } catch (err) {
      next(err);
    }
  });

  // --- Web Push Subscription & Dispatch Endpoints ---
  app.get('/api/push/config', (_req: Request, res: Response, next: NextFunction) => {
    try {
      const vapid = getVapidConfigStatus();
      const subscriptions = storage.listPushSubscriptions();
      res.json({
        ok: true,
        configured: vapid.configured,
        publicKey: vapid.publicKey,
        reason: vapid.reason ?? null,
        activeSubscriptions: subscriptions.length,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/push/subscribe', (req: Request, res: Response, next: NextFunction) => {
    try {
      const vapid = getVapidConfigStatus();
      if (!vapid.configured) {
        res.status(400).json({
          ok: false,
          error:
            vapid.reason ||
            'Server VAPID keys are not configured. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.',
        });
        return;
      }

      const validation = validatePushSubscriptionPayload(req.body);
      if (!validation.valid) {
        res.status(400).json({ ok: false, error: validation.error });
        return;
      }

      const saved = storage.upsertPushSubscription({
        endpoint: validation.endpoint,
        p256dh: validation.p256dh,
        auth: validation.auth,
        clientId: validation.clientId,
        timezone: validation.timezone,
      });

      res.status(201).json({
        ok: true,
        subscribed: true,
        endpoint: saved.endpoint,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/push/unsubscribe', (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as { endpoint?: unknown };
      const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';
      if (!endpoint) {
        res.status(400).json({ ok: false, error: 'Subscription endpoint is required.' });
        return;
      }
      const removed = storage.deletePushSubscription(endpoint);
      res.json({ ok: true, unsubscribed: true, removed });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/push/test', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const vapid = getVapidConfigStatus();
      if (!vapid.configured) {
        res.status(400).json({
          ok: false,
          error:
            vapid.reason ||
            'Server VAPID keys are not configured for Web Push.',
        });
        return;
      }

      const body = req.body as { endpoint?: unknown };
      const targetEndpoint =
        typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';

      const allSubs = storage.listPushSubscriptions();
      const targets = targetEndpoint
        ? allSubs.filter((s) => s.endpoint === targetEndpoint)
        : allSubs;

      if (targets.length === 0) {
        res.status(400).json({
          ok: false,
          error:
            'No active push subscription found. Enable background notifications first.',
        });
        return;
      }

      const summary = await dispatchPushNotification(
        storage,
        {
          title: 'PlanMate AI: Background Push Ready',
          body: 'Test notification delivered via Web Push service worker.',
          tag: `planmate-test-${Date.now()}`,
          url: '/?section=reminders',
        },
        targets
      );

      res.json({ ok: true, ...summary });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const startedAt = Date.now();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    try {
      const body = req.body as ChatRequestBody;
      const trimmedMessage =
        typeof body?.message === 'string' ? body.message.trim() : '';

      if (!trimmedMessage) {
        res.status(400).json({ ok: false, error: 'Message text is required.' });
        return;
      }

      const ai = getGenAIClient();
      const historyContents = sanitizeHistoryForGemini(body.history);

      const contents = [
        ...historyContents,
        {
          role: 'user' as const,
          parts: [{ text: trimmedMessage }],
        },
      ];

      console.info(
        `[/api/chat:${requestId}] start msgLen=${trimmedMessage.length} historyTurns=${historyContents.length} tasks=${body.currentTasks?.length ?? 0} reminders=${body.currentReminders?.length ?? 0}`
      );

      const { text: rawText, modelUsed, attempts } =
        await generateWithRetryAndFallback({
          ai,
          contents,
          systemInstruction: buildSystemInstruction(body),
          requestId,
        });

      const elapsedMs = Date.now() - startedAt;

      let parsed: Record<string, unknown>;
      try {
        const candidate = JSON.parse(rawText) as unknown;
        if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
          throw new Error('Parsed response was not a JSON object.');
        }
        parsed = candidate as Record<string, unknown>;
      } catch (parseErr) {
        console.error(
          `[/api/chat:${requestId}] JSON parse failed after ${elapsedMs}ms (${modelUsed}):`,
          parseErr,
          'rawPreview:',
          rawText.slice(0, 300)
        );
        // Use HTTP 500 (never 502/503/504) so reverse proxy does not replace JSON with warmup.html
        res.status(500).json({
          ok: false,
          error: 'Could not parse structured AI response. Please try again.',
        });
        return;
      }

      if (typeof parsed.reply !== 'string' || !parsed.reply.trim()) {
        console.error(
          `[/api/chat:${requestId}] invalid schema payload after ${elapsedMs}ms (${modelUsed}):`,
          rawText.slice(0, 300)
        );
        res.status(500).json({
          ok: false,
          error: 'AI returned an incomplete response. Please try again.',
        });
        return;
      }

      console.info(
        `[/api/chat:${requestId}] success model=${modelUsed} attempts=${attempts} intent=${String(parsed.intent)} elapsed=${elapsedMs}ms`
      );
      res.status(200).json({
        ok: true,
        reply: parsed.reply,
        intent: typeof parsed.intent === 'string' ? parsed.intent : 'chat',
        scheduleProposal:
          parsed.scheduleProposal && typeof parsed.scheduleProposal === 'object'
            ? parsed.scheduleProposal
            : null,
        reminderProposal:
          parsed.reminderProposal && typeof parsed.reminderProposal === 'object'
            ? parsed.reminderProposal
            : null,
      });
    } catch (error: unknown) {
      const elapsedMs = Date.now() - startedAt;
      const rawStatus = getErrorStatus(error);
      const readableMessage = extractReadableErrorMessage(error);
      const isAbort =
        (error as { name?: string })?.name === 'AbortError' ||
        readableMessage.toLowerCase().includes('abort');

      console.error(
        `[/api/chat:${requestId}] failed after ${elapsedMs}ms rawStatus=${rawStatus}: ${readableMessage}`
      );

      if (isAbort) {
        // Return 500 JSON rather than 504 so nginx does not intercept with warmup.html
        res.status(500).json({
          ok: false,
          error:
            'The AI request timed out. Please try again or shorten your request.',
        });
        return;
      }

      if (rawStatus === 400) {
        res.status(400).json({
          ok: false,
          error: `${readableMessage} Please verify your API key or request format.`,
        });
        return;
      }

      if (rawStatus === 403 || rawStatus === 401) {
        // Map 403 -> 401 JSON so nginx error_page 403 = /forbidden.html does not overwrite the JSON error
        res.status(401).json({
          ok: false,
          error: `${readableMessage} Please verify your API key in Settings > Secrets.`,
        });
        return;
      }

      if (rawStatus === 429) {
        res.status(429).json({
          ok: false,
          error: 'Rate limit reached. Please wait a few seconds and try again.',
        });
        return;
      }

      // Map 502/503/504 -> 500 JSON so nginx error_page 502 503 504 = /warmup.html does not overwrite our JSON error
      const safeStatus =
        rawStatus >= 400 &&
        rawStatus < 500 &&
        rawStatus !== 403
          ? rawStatus
          : 500;

      res.status(safeStatus).json({
        ok: false,
        error: readableMessage,
      });
    }
  });

  // Ensure unmatched /api or /api/* routes always return JSON instead of falling through to SPA HTML
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({
      ok: false,
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    });
  });

  // Express JSON error middleware (prevents default HTML error pages on malformed JSON body or middleware errors)
  app.use(
    (
      err: Error & { status?: number; type?: string },
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      if (req.path !== '/api' && !req.path.startsWith('/api/')) {
        next(err);
        return;
      }
      console.error('[/api error middleware]', err?.message || err);
      const rawErrStatus =
        typeof err?.status === 'number' && err.status >= 400 && err.status < 600
          ? err.status
          : err?.type === 'entity.parse.failed'
            ? 400
            : 500;
      const safeStatus =
        rawErrStatus === 403
          ? 401
          : rawErrStatus === 502 || rawErrStatus === 503 || rawErrStatus === 504
            ? 500
            : rawErrStatus;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.status(safeStatus).json({
        ok: false,
        error:
          err?.type === 'entity.parse.failed'
            ? 'Invalid JSON request payload.'
            : err?.message || 'Internal server error.',
      });
    }
  );

  const server = http.createServer(app);

  if (!isProduction) {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: { server } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  let schedulerBusy = false;
  const runSchedulerSafe = async () => {
    if (schedulerBusy) return;
    schedulerBusy = true;
    try {
      await processDueRemindersForPush(storage);
    } catch (err) {
      console.error('[push-scheduler] Unexpected scheduler error:', err);
    } finally {
      schedulerBusy = false;
    }
  };

  const schedulerInterval = setInterval(() => {
    void runSchedulerSafe();
  }, 5000);

  const initialTimer = setTimeout(() => {
    void runSchedulerSafe();
  }, 1500);

  server.listen(PORT, '0.0.0.0', () => {
    const vapid = getVapidConfigStatus();
    console.log(
      `PlanMate AI server running on http://0.0.0.0:${PORT} (SQLite: ${storage.dbPath}, WebPush configured: ${vapid.configured})`
    );
  });

  const shutdown = () => {
    clearInterval(schedulerInterval);
    clearTimeout(initialTimer);
    server.close(() => {
      storage.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start PlanMate AI server:', err);
  process.exit(1);
});
