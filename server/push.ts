import crypto from 'node:crypto';
import { sendNotification, setVapidDetails } from 'web-push';
import type {
  PlanMateStorage,
  StoredPushSubscription,
  StoredReminder,
} from './storage.ts';

export interface VapidConfigStatus {
  configured: boolean;
  publicKey: string | null;
  subject: string;
  reason?: string;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  tag: string;
  reminderId?: string;
  soundMode?: 'notification' | 'alarm';
  url?: string;
}

export interface PushDispatchSummary {
  attempted: number;
  succeeded: number;
  removedExpired: number;
  failed: number;
}

let cachedEnvKey = '';
let cachedConfig: VapidConfigStatus | null = null;

function normalizeVapidKey(
  raw: string | undefined,
  kind: 'public' | 'private'
): string {
  let value = (raw || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (!value) return '';

  // Strip surrounding quotes or backticks
  value = value.replace(/^["'`]+|["'`]+$/g, '').trim();

  // Handle JSON object paste e.g. {"publicKey":"...","privateKey":"..."}
  if (value.startsWith('{')) {
    try {
      const parsed = JSON.parse(value) as Record<string, unknown>;
      const candidate =
        kind === 'public'
          ? parsed.publicKey ?? parsed.VAPID_PUBLIC_KEY ?? parsed.public
          : parsed.privateKey ?? parsed.VAPID_PRIVATE_KEY ?? parsed.private;
      if (typeof candidate === 'string') {
        value = candidate.trim();
      }
    } catch {
      // fall through
    }
  }

  // Handle PEM EC P-256 key paste
  if (value.includes('-----BEGIN')) {
    try {
      const pem = value.replace(/\\n/g, '\n');
      if (kind === 'public') {
        const keyObj = crypto.createPublicKey(pem);
        const jwk = keyObj.export({ format: 'jwk' }) as {
          x?: string;
          y?: string;
        };
        if (jwk.x && jwk.y) {
          const rawPoint = Buffer.concat([
            Buffer.from([0x04]),
            Buffer.from(jwk.x, 'base64url'),
            Buffer.from(jwk.y, 'base64url'),
          ]);
          return rawPoint.toString('base64url');
        }
      } else {
        const keyObj = crypto.createPrivateKey(pem);
        const jwk = keyObj.export({ format: 'jwk' }) as { d?: string };
        if (jwk.d) {
          return Buffer.from(jwk.d, 'base64url').toString('base64url');
        }
      }
    } catch {
      // fall through
    }
  }

  // Handle accidental prefix like "VAPID_PUBLIC_KEY=..." or "Public Key: ..."
  const envAssignMatch = value.match(
    /^(?:export\s+)?(?:VAPID_(?:PUBLIC|PRIVATE)_KEY|PUBLIC_KEY|PRIVATE_KEY)\s*=\s*(.+)$/is
  );
  if (envAssignMatch?.[1]) {
    value = envAssignMatch[1].trim().replace(/^["'`]+|["'`]+$/g, '').trim();
  } else {
    const labelMatch = value.match(
      /^(?:Public\s*Key|Private\s*Key)\s*:\s*(.+)$/is
    );
    if (labelMatch?.[1]) {
      value = labelMatch[1].trim().replace(/^["'`]+|["'`]+$/g, '').trim();
    }
  }

  // Remove internal whitespace/newlines from wrapped terminal copy-paste
  value = value.replace(/\s+/g, '');

  // Handle URL-encoded base64 characters if copied from a URI
  if (/%2[bBfF]|%3[dD]|%5[fF]/i.test(value)) {
    try {
      value = decodeURIComponent(value);
    } catch {
      // ignore malformed URI sequences
    }
  }

  // Normalize unicode dashes (e.g. en-dash/non-breaking hyphen from rich text editors) to ASCII '-'
  value = value.replace(/[\u2010-\u2015\u2212]/g, '-');

  // Strip any leading/trailing wrapper punctuation (smart quotes, angle/square brackets, commas, semicolons)
  value = value.replace(/^[^A-Za-z0-9\-_+/=]+|[^A-Za-z0-9\-_+/=]+$/g, '');

  // Handle raw hex EC keys (130 hex chars for uncompressed P-256 public key, 64 hex chars for private key)
  if (
    (kind === 'public' && /^[0-9a-fA-F]{130}$/.test(value)) ||
    (kind === 'private' && /^[0-9a-fA-F]{64}$/.test(value))
  ) {
    return Buffer.from(value, 'hex').toString('base64url');
  }

  // Convert standard base64 (+, /, =) to URL-safe base64 without padding
  return value.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function getVapidConfigStatus(): VapidConfigStatus {
  const publicKey = normalizeVapidKey(process.env.VAPID_PUBLIC_KEY, 'public');
  const privateKey = normalizeVapidKey(
    process.env.VAPID_PRIVATE_KEY,
    'private'
  );
  const subject = (
    (process.env.VAPID_SUBJECT || '').trim().replace(/^["']|["']$/g, '') ||
    'mailto:admin@planmate.local'
  ).trim();

  const fingerprint = `${publicKey}|${privateKey}|${subject}`;
  if (cachedConfig && cachedEnvKey === fingerprint) {
    return cachedConfig;
  }

  cachedEnvKey = fingerprint;

  if (!publicKey || !privateKey) {
    cachedConfig = {
      configured: false,
      publicKey: null,
      subject,
      reason:
        'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not configured on the server. Add them in Settings > Secrets to enable background Web Push.',
    };
    return cachedConfig;
  }

  try {
    setVapidDetails(subject, publicKey, privateKey);
    cachedConfig = {
      configured: true,
      publicKey,
      subject,
    };
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : 'Invalid VAPID key configuration.';
    const badPubCodes = Array.from(
      new Set(
        Array.from(publicKey)
          .filter((c) => !/[A-Za-z0-9\-_]/.test(c))
          .map((c) => c.charCodeAt(0))
      )
    );
    const badPrivCodes = Array.from(
      new Set(
        Array.from(privateKey)
          .filter((c) => !/[A-Za-z0-9\-_]/.test(c))
          .map((c) => c.charCodeAt(0))
      )
    );
    console.error(
      `[push] Invalid VAPID configuration (pubLen=${publicKey.length}, privLen=${privateKey.length}, badPubCodes=${JSON.stringify(badPubCodes)}, badPrivCodes=${JSON.stringify(badPrivCodes)}):`,
      msg
    );
    cachedConfig = {
      configured: false,
      publicKey: null,
      subject,
      reason: `Server VAPID keys are invalid: ${msg}`,
    };
  }

  return cachedConfig;
}

export function validatePushSubscriptionPayload(raw: unknown): {
  valid: true;
  endpoint: string;
  p256dh: string;
  auth: string;
  clientId: string;
  timezone: string;
} | {
  valid: false;
  error: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Push subscription object is required.' };
  }

  const body = raw as {
    subscription?: {
      endpoint?: unknown;
      keys?: { p256dh?: unknown; auth?: unknown };
    };
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
    clientId?: unknown;
    timezone?: unknown;
  };

  const sub = body.subscription ?? body;
  const endpointRaw = typeof sub?.endpoint === 'string' ? sub.endpoint.trim() : '';
  const p256dh =
    typeof sub?.keys?.p256dh === 'string' ? sub.keys.p256dh.trim() : '';
  const auth =
    typeof sub?.keys?.auth === 'string' ? sub.keys.auth.trim() : '';

  if (!endpointRaw || endpointRaw.length > 2048) {
    return { valid: false, error: 'A valid push endpoint URL is required.' };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(endpointRaw);
  } catch {
    return { valid: false, error: 'Push endpoint must be a valid URL.' };
  }

  if (parsedUrl.protocol !== 'https:') {
    return { valid: false, error: 'Push endpoint must use HTTPS.' };
  }

  const keyPattern = /^[A-Za-z0-9\-_+/=]{8,512}$/;
  if (!keyPattern.test(p256dh) || !keyPattern.test(auth)) {
    return { valid: false, error: 'Invalid push encryption keys (p256dh/auth).' };
  }

  const clientId =
    typeof body.clientId === 'string' ? body.clientId.trim().slice(0, 128) : '';
  const timezone =
    typeof body.timezone === 'string' ? body.timezone.trim().slice(0, 100) : '';

  return {
    valid: true,
    endpoint: parsedUrl.toString(),
    p256dh,
    auth,
    clientId,
    timezone,
  };
}

function formatScheduledTimeForPush(
  timestampMs: number,
  timezone?: string
): string {
  try {
    const dt = new Date(timestampMs);
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: timezone || undefined,
    }).format(dt);
  } catch {
    return new Date(timestampMs).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  }
}

export function buildReminderPushPayload(
  reminder: StoredReminder
): PushNotificationPayload {
  const timeLabel = formatScheduledTimeForPush(
    reminder.scheduledAt,
    reminder.timezone
  );
  const body = reminder.notes
    ? `${reminder.notes} (${timeLabel})`
    : `Scheduled for ${timeLabel}. Open PlanMate AI to complete or snooze.`;

  return {
    title: `PlanMate AI: ${reminder.title}`,
    body,
    tag: `planmate-reminder-${reminder.id}`,
    reminderId: reminder.id,
    soundMode: reminder.soundMode,
    url: '/?section=reminders',
  };
}

export async function dispatchPushNotification(
  storage: PlanMateStorage,
  payload: PushNotificationPayload,
  subscriptions?: StoredPushSubscription[]
): Promise<PushDispatchSummary> {
  const vapid = getVapidConfigStatus();
  if (!vapid.configured) {
    return { attempted: 0, succeeded: 0, removedExpired: 0, failed: 0 };
  }

  const targets = subscriptions ?? storage.listPushSubscriptions();
  if (targets.length === 0) {
    return { attempted: 0, succeeded: 0, removedExpired: 0, failed: 0 };
  }

  const serialized = JSON.stringify(payload);
  let succeeded = 0;
  let removedExpired = 0;
  let failed = 0;

  await Promise.all(
    targets.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          serialized,
          {
            TTL: 3600,
            urgency: 'high',
          }
        );
        succeeded += 1;
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        const message = err instanceof Error ? err.message : String(err);

        if (statusCode === 404 || statusCode === 410) {
          storage.deletePushSubscription(sub.endpoint);
          removedExpired += 1;
          console.info(
            `[push] Removed expired/invalid subscription (${statusCode}): ${sub.endpoint.slice(0, 64)}`
          );
        } else {
          failed += 1;
          console.warn(
            `[push] Failed to send push notification status=${statusCode ?? 'unknown'}: ${message}`
          );
        }
      }
    })
  );

  return {
    attempted: targets.length,
    succeeded,
    removedExpired,
    failed,
  };
}

export async function processDueRemindersForPush(
  storage: PlanMateStorage,
  nowMs: number = Date.now()
): Promise<{
  claimed: number;
  dispatched: number;
  removedExpired: number;
  skippedReason?: string;
}> {
  const vapid = getVapidConfigStatus();
  if (!vapid.configured) {
    return {
      claimed: 0,
      dispatched: 0,
      removedExpired: 0,
      skippedReason: 'vapid_unconfigured',
    };
  }

  const subscriptions = storage.listPushSubscriptions();
  if (subscriptions.length === 0) {
    return {
      claimed: 0,
      dispatched: 0,
      removedExpired: 0,
      skippedReason: 'no_subscriptions',
    };
  }

  const dueReminders = storage.claimDueReminders(nowMs);
  if (dueReminders.length === 0) {
    return { claimed: 0, dispatched: 0, removedExpired: 0 };
  }

  let totalSucceeded = 0;
  let totalRemovedExpired = 0;

  for (const reminder of dueReminders) {
    const activeSubs = storage.listPushSubscriptions();
    if (activeSubs.length === 0) break;

    const payload = buildReminderPushPayload(reminder);
    const summary = await dispatchPushNotification(
      storage,
      payload,
      activeSubs
    );
    totalSucceeded += summary.succeeded;
    totalRemovedExpired += summary.removedExpired;

    console.info(
      `[push-scheduler] Processed reminder id=${reminder.id} title="${reminder.title}" attempted=${summary.attempted} succeeded=${summary.succeeded} expiredRemoved=${summary.removedExpired}`
    );
  }

  return {
    claimed: dueReminders.length,
    dispatched: totalSucceeded,
    removedExpired: totalRemovedExpired,
  };
}
