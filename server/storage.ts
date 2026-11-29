import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DATA_DIR = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : path.resolve(__dirname, '..', 'data');
const DEFAULT_DB_PATH = path.join(DEFAULT_DATA_DIR, 'planmate.db');

export type StoredReminderStatus = 'upcoming' | 'completed';
export type StoredSoundMode = 'notification' | 'alarm';

export interface StoredReminder {
  id: string;
  clientId: string;
  title: string;
  notes: string;
  scheduledAt: number;
  timezone: string;
  status: StoredReminderStatus;
  soundMode: StoredSoundMode;
  snoozeCount: number;
  createdAt: number;
  completedAt: number | null;
  pushSentAt: number | null;
}

export interface UpsertReminderInput {
  id: string;
  clientId?: string;
  title: string;
  notes?: string;
  scheduledAt: number;
  timezone?: string;
  status?: StoredReminderStatus;
  soundMode?: StoredSoundMode;
  snoozeCount?: number;
  createdAt?: number;
  completedAt?: number | null;
}

export interface UpdateReminderPatch {
  title?: string;
  notes?: string;
  scheduledAt?: number;
  timezone?: string;
  status?: StoredReminderStatus;
  soundMode?: StoredSoundMode;
  snoozeCount?: number;
  completedAt?: number | null;
  resetPushSent?: boolean;
}

export interface StoredPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  clientId: string;
  timezone: string;
  createdAt: number;
  updatedAt: number;
}

interface ReminderRow {
  id: string;
  client_id: string;
  title: string;
  notes: string;
  scheduled_at: number;
  timezone: string;
  status: string;
  sound_mode: string;
  snooze_count: number;
  created_at: number;
  completed_at: number | null;
  push_sent_at: number | null;
}

interface PushSubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  client_id: string;
  timezone: string;
  created_at: number;
  updated_at: number;
}

function mapReminderRow(row: ReminderRow): StoredReminder {
  return {
    id: row.id,
    clientId: row.client_id || '',
    title: row.title,
    notes: row.notes || '',
    scheduledAt: Number(row.scheduled_at),
    timezone: row.timezone || '',
    status: row.status === 'completed' ? 'completed' : 'upcoming',
    soundMode: row.sound_mode === 'alarm' ? 'alarm' : 'notification',
    snoozeCount: Number(row.snooze_count ?? 0),
    createdAt: Number(row.created_at),
    completedAt: row.completed_at !== null ? Number(row.completed_at) : null,
    pushSentAt: row.push_sent_at !== null ? Number(row.push_sent_at) : null,
  };
}

function mapSubscriptionRow(row: PushSubscriptionRow): StoredPushSubscription {
  return {
    endpoint: row.endpoint,
    p256dh: row.p256dh,
    auth: row.auth,
    clientId: row.client_id || '',
    timezone: row.timezone || '',
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function resolveSafeDatabasePath(requestedPath?: string): string {
  if (!requestedPath) {
    fs.mkdirSync(DEFAULT_DATA_DIR, { recursive: true });
    return DEFAULT_DB_PATH;
  }
  if (requestedPath === ':memory:') {
    return ':memory:';
  }
  const resolved = path.resolve(requestedPath);
  const relative = path.relative(DEFAULT_DATA_DIR, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Database path must reside inside the application data directory.');
  }
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  return resolved;
}

export interface PlanMateStorage {
  dbPath: string;
  close(): void;
  listReminders(): StoredReminder[];
  getReminder(id: string): StoredReminder | null;
  upsertReminder(input: UpsertReminderInput): StoredReminder;
  updateReminder(id: string, patch: UpdateReminderPatch): StoredReminder | null;
  deleteReminder(id: string): boolean;
  syncReminders(items: UpsertReminderInput[]): StoredReminder[];
  claimDueReminders(nowMs: number): StoredReminder[];
  listPushSubscriptions(): StoredPushSubscription[];
  upsertPushSubscription(sub: {
    endpoint: string;
    p256dh: string;
    auth: string;
    clientId?: string;
    timezone?: string;
  }): StoredPushSubscription;
  deletePushSubscription(endpoint: string): boolean;
}

export function createPlanMateStorage(customPath?: string): PlanMateStorage {
  const dbPath = resolveSafeDatabasePath(customPath);
  const db = new DatabaseSync(dbPath);

  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      scheduled_at INTEGER NOT NULL,
      timezone TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('upcoming', 'completed')) DEFAULT 'upcoming',
      sound_mode TEXT NOT NULL CHECK(sound_mode IN ('notification', 'alarm')) DEFAULT 'notification',
      snooze_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      completed_at INTEGER,
      push_sent_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_reminders_due
      ON reminders (status, push_sent_at, scheduled_at);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      client_id TEXT NOT NULL DEFAULT '',
      timezone TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  const stmtListReminders = db.prepare(
    'SELECT * FROM reminders ORDER BY scheduled_at ASC'
  );
  const stmtGetReminder = db.prepare('SELECT * FROM reminders WHERE id = ?');
  const stmtDeleteReminder = db.prepare('DELETE FROM reminders WHERE id = ?');
  const stmtClaimDue = db.prepare(`
    UPDATE reminders
    SET push_sent_at = ?
    WHERE status = 'upcoming'
      AND push_sent_at IS NULL
      AND scheduled_at <= ?
    RETURNING *
  `);

  const stmtListSubs = db.prepare(
    'SELECT * FROM push_subscriptions ORDER BY updated_at DESC'
  );
  const stmtUpsertSub = db.prepare(`
    INSERT INTO push_subscriptions (endpoint, p256dh, auth, client_id, timezone, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      client_id = excluded.client_id,
      timezone = excluded.timezone,
      updated_at = excluded.updated_at
  `);
  const stmtGetSub = db.prepare(
    'SELECT * FROM push_subscriptions WHERE endpoint = ?'
  );
  const stmtDeleteSub = db.prepare(
    'DELETE FROM push_subscriptions WHERE endpoint = ?'
  );

  function getReminder(id: string): StoredReminder | null {
    const row = stmtGetReminder.get(id) as ReminderRow | undefined;
    return row ? mapReminderRow(row) : null;
  }

  function upsertReminder(input: UpsertReminderInput): StoredReminder {
    const existing = getReminder(input.id);
    const now = Date.now();
    const status: StoredReminderStatus =
      input.status === 'completed' ? 'completed' : 'upcoming';
    const soundMode: StoredSoundMode =
      input.soundMode === 'alarm' ? 'alarm' : 'notification';
    const scheduledAt = Math.round(input.scheduledAt);
    const createdAt = Math.round(input.createdAt ?? existing?.createdAt ?? now);
    const completedAt =
      status === 'completed'
        ? Math.round(input.completedAt ?? existing?.completedAt ?? now)
        : null;
    const snoozeCount = Math.max(0, Math.round(input.snoozeCount ?? existing?.snoozeCount ?? 0));

    // Preserve push_sent_at only if the reminder remained upcoming at the exact same scheduledAt
    let pushSentAt: number | null = existing?.pushSentAt ?? null;
    if (
      !existing ||
      existing.scheduledAt !== scheduledAt ||
      (existing.status === 'completed' && status === 'upcoming')
    ) {
      pushSentAt = null;
    }

    db.prepare(`
      INSERT INTO reminders (
        id, client_id, title, notes, scheduled_at, timezone,
        status, sound_mode, snooze_count, created_at, completed_at, push_sent_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        client_id = excluded.client_id,
        title = excluded.title,
        notes = excluded.notes,
        scheduled_at = excluded.scheduled_at,
        timezone = excluded.timezone,
        status = excluded.status,
        sound_mode = excluded.sound_mode,
        snooze_count = excluded.snooze_count,
        completed_at = excluded.completed_at,
        push_sent_at = excluded.push_sent_at
    `).run(
      input.id,
      input.clientId ?? existing?.clientId ?? '',
      input.title.trim(),
      (input.notes ?? '').trim(),
      scheduledAt,
      input.timezone ?? existing?.timezone ?? '',
      status,
      soundMode,
      snoozeCount,
      createdAt,
      completedAt,
      pushSentAt
    );

    const saved = getReminder(input.id);
    if (!saved) {
      throw new Error('Failed to load reminder after upsert.');
    }
    return saved;
  }

  function updateReminder(
    id: string,
    patch: UpdateReminderPatch
  ): StoredReminder | null {
    const existing = getReminder(id);
    if (!existing) return null;

    const nextTitle =
      typeof patch.title === 'string' && patch.title.trim()
        ? patch.title.trim()
        : existing.title;
    const nextNotes =
      typeof patch.notes === 'string' ? patch.notes.trim() : existing.notes;
    const nextScheduledAt =
      typeof patch.scheduledAt === 'number' && Number.isFinite(patch.scheduledAt)
        ? Math.round(patch.scheduledAt)
        : existing.scheduledAt;
    const nextTimezone =
      typeof patch.timezone === 'string' ? patch.timezone : existing.timezone;
    const nextStatus: StoredReminderStatus =
      patch.status === 'completed' || patch.status === 'upcoming'
        ? patch.status
        : existing.status;
    const nextSoundMode: StoredSoundMode =
      patch.soundMode === 'alarm' || patch.soundMode === 'notification'
        ? patch.soundMode
        : existing.soundMode;
    const nextSnoozeCount =
      typeof patch.snoozeCount === 'number' && Number.isFinite(patch.snoozeCount)
        ? Math.max(0, Math.round(patch.snoozeCount))
        : existing.snoozeCount;
    const nextCompletedAt =
      nextStatus === 'completed'
        ? patch.completedAt ?? existing.completedAt ?? Date.now()
        : null;

    const shouldResetPush =
      patch.resetPushSent === true ||
      nextScheduledAt !== existing.scheduledAt ||
      (existing.status === 'completed' && nextStatus === 'upcoming');

    const nextPushSentAt = shouldResetPush ? null : existing.pushSentAt;

    db.prepare(`
      UPDATE reminders
      SET title = ?,
          notes = ?,
          scheduled_at = ?,
          timezone = ?,
          status = ?,
          sound_mode = ?,
          snooze_count = ?,
          completed_at = ?,
          push_sent_at = ?
      WHERE id = ?
    `).run(
      nextTitle,
      nextNotes,
      nextScheduledAt,
      nextTimezone,
      nextStatus,
      nextSoundMode,
      nextSnoozeCount,
      nextCompletedAt,
      nextPushSentAt,
      id
    );

    return getReminder(id);
  }

  return {
    dbPath,
    close() {
      db.close();
    },
    listReminders() {
      const rows = stmtListReminders.all() as unknown as ReminderRow[];
      return rows.map(mapReminderRow);
    },
    getReminder,
    upsertReminder,
    updateReminder,
    deleteReminder(id: string) {
      const result = stmtDeleteReminder.run(id);
      return Number(result.changes) > 0;
    },
    syncReminders(items: UpsertReminderInput[]) {
      for (const item of items) {
        const existing = getReminder(item.id);
        if (!existing) {
          upsertReminder(item);
        }
      }
      const rows = stmtListReminders.all() as unknown as ReminderRow[];
      return rows.map(mapReminderRow);
    },
    claimDueReminders(nowMs: number) {
      const rows = stmtClaimDue.all(
        Math.round(nowMs),
        Math.round(nowMs)
      ) as unknown as ReminderRow[];
      return rows.map(mapReminderRow);
    },
    listPushSubscriptions() {
      const rows = stmtListSubs.all() as unknown as PushSubscriptionRow[];
      return rows.map(mapSubscriptionRow);
    },
    upsertPushSubscription(sub) {
      const now = Date.now();
      stmtUpsertSub.run(
        sub.endpoint,
        sub.p256dh,
        sub.auth,
        sub.clientId ?? '',
        sub.timezone ?? '',
        now,
        now
      );
      const row = stmtGetSub.get(sub.endpoint) as PushSubscriptionRow | undefined;
      if (!row) {
        throw new Error('Failed to load push subscription after save.');
      }
      return mapSubscriptionRow(row);
    },
    deletePushSubscription(endpoint: string) {
      const result = stmtDeleteSub.run(endpoint);
      return Number(result.changes) > 0;
    },
  };
}
