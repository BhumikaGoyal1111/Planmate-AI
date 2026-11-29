import { cleanupOutdatedCaches, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';

interface SWExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SWPushMessageData {
  json(): unknown;
  text(): string;
}

interface SWPushEvent extends SWExtendableEvent {
  data: SWPushMessageData | null;
}

interface SWNotification extends Notification {
  data: {
    url?: string;
    reminderId?: string;
  } | null;
}

interface SWNotificationEvent extends SWExtendableEvent {
  notification: SWNotification;
  action: string;
}

interface SWWindowClient {
  url: string;
  focused?: boolean;
  focus(): Promise<SWWindowClient>;
  navigate?(url: string): Promise<SWWindowClient | null>;
  postMessage(message: unknown): void;
}

interface SWClients {
  claim(): Promise<void>;
  matchAll(options?: {
    type?: 'window' | 'worker' | 'sharedworker' | 'all';
    includeUncontrolled?: boolean;
  }): Promise<SWWindowClient[]>;
  openWindow(url: string): Promise<SWWindowClient | null>;
}

interface SWRegistration {
  showNotification(
    title: string,
    options?: NotificationOptions & {
      renotify?: boolean;
      requireInteraction?: boolean;
    }
  ): Promise<void>;
}

interface SWExtendableMessageEvent extends SWExtendableEvent {
  data: unknown;
}

interface SWGlobalScope {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
  registration: SWRegistration;
  clients: SWClients;
  location: Location;
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install', listener: (event: SWExtendableEvent) => void): void;
  addEventListener(type: 'activate', listener: (event: SWExtendableEvent) => void): void;
  addEventListener(
    type: 'message',
    listener: (event: SWExtendableMessageEvent) => void
  ): void;
  addEventListener(type: 'push', listener: (event: SWPushEvent) => void): void;
  addEventListener(
    type: 'notificationclick',
    listener: (event: SWNotificationEvent) => void
  ): void;
}

const swSelf = self as unknown as SWGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute((self as unknown as SWGlobalScope).__WB_MANIFEST);

swSelf.addEventListener('install', () => {
  void swSelf.skipWaiting();
});

swSelf.addEventListener('activate', (event) => {
  event.waitUntil(swSelf.clients.claim());
});

swSelf.addEventListener('message', (event) => {
  if (
    event.data &&
    typeof event.data === 'object' &&
    (event.data as { type?: string }).type === 'SKIP_WAITING'
  ) {
    void swSelf.skipWaiting();
  }
});

interface PushPayload {
  title?: string;
  body?: string;
  tag?: string;
  reminderId?: string;
  url?: string;
  soundMode?: 'notification' | 'alarm';
}

swSelf.addEventListener('push', (event) => {
  let payload: PushPayload = {};

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = parsed as PushPayload;
      }
    } catch {
      try {
        const text = event.data.text();
        if (text) {
          payload = { body: text };
        }
      } catch {
        payload = {};
      }
    }
  }

  const title =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim()
      : 'PlanMate AI Reminder';

  const body =
    typeof payload.body === 'string' && payload.body.trim()
      ? payload.body.trim()
      : 'You have a scheduled reminder due now.';

  const tag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim()
      : payload.reminderId
        ? `planmate-reminder-${payload.reminderId}`
        : 'planmate-reminder';

  const targetUrl =
    typeof payload.url === 'string' && payload.url.startsWith('/')
      ? payload.url
      : '/?section=reminders';

  const work = async () => {
    await swSelf.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      renotify: false,
      requireInteraction: payload.soundMode === 'alarm',
      data: {
        url: targetUrl,
        reminderId: payload.reminderId,
      },
    });

    if (payload.reminderId) {
      const clientList = await swSelf.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clientList) {
        client.postMessage({
          type: 'PLANMATE_PUSH_RECEIVED',
          reminderId: payload.reminderId,
        });
      }
    }
  };

  event.waitUntil(work());
});

swSelf.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawUrl = event.notification.data?.url || '/?section=reminders';
  const targetUrl = new URL(rawUrl, swSelf.location.origin).href;

  event.waitUntil(
    (async () => {
      const windowClients = await swSelf.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        if ('focus' in client) {
          await client.focus();
          client.postMessage({
            type: 'PLANMATE_NOTIFICATION_CLICK',
            reminderId: event.notification.data?.reminderId,
            url: rawUrl,
          });
          return;
        }
      }

      if (swSelf.clients.openWindow) {
        await swSelf.clients.openWindow(targetUrl);
      }
    })()
  );
});
