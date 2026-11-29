import { useCallback, useEffect, useState } from 'react';
import { fetchJsonApi, type ApiJsonPayload } from '../utils/api';

interface PushConfigResponse extends ApiJsonPayload {
  configured: boolean;
  publicKey: string | null;
  reason: string | null;
  activeSubscriptions: number;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function subscriptionMatchesVapidKey(
  sub: PushSubscription,
  vapidPublicKey: string
): boolean {
  const rawAppKey = sub.options?.applicationServerKey;
  if (!rawAppKey) return true;
  const current = new Uint8Array(rawAppKey);
  const expected = urlBase64ToUint8Array(vapidPublicKey);
  if (current.length !== expected.length) return false;
  for (let i = 0; i < current.length; i += 1) {
    if (current[i] !== expected[i]) return false;
  }
  return true;
}

function isWebPushSupportedInBrowser(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) {
    return navigator.serviceWorker.ready;
  }
  // Wait briefly in case main.tsx registration is still settling
  const raceResult = await Promise.race<ServiceWorkerRegistration | null>([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
  ]);
  return raceResult;
}

export function usePushNotifications(clientId: string) {
  const supported = isWebPushSupportedInBrowser();
  const [permission, setPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  const [serverConfigured, setServerConfigured] = useState<boolean>(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [serverReason, setServerReason] = useState<string | null>(null);
  const [configLoaded, setConfigLoaded] = useState<boolean>(false);

  const [isSubscribed, setIsSubscribed] = useState<boolean>(false);
  const [subscriptionEndpoint, setSubscriptionEndpoint] = useState<string | null>(
    null
  );
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const refreshPushState = useCallback(async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermission(Notification.permission);
    } else {
      setPermission('unsupported');
    }

    let latestConfigured = false;
    let latestPublicKey: string | null = null;

    try {
      const data = await fetchJsonApi<PushConfigResponse>('/api/push/config');
      latestConfigured = Boolean(data.configured);
      latestPublicKey = data.publicKey ?? null;
      setServerConfigured(latestConfigured);
      setPublicKey(latestPublicKey);
      setServerReason(data.reason ?? null);
    } catch {
      // Offline or server temporarily unreachable
    } finally {
      setConfigLoaded(true);
    }

    if (!supported) {
      setIsSubscribed(false);
      setSubscriptionEndpoint(null);
      return;
    }

    try {
      const reg = await getReadyServiceWorkerRegistration();
      if (!reg) {
        setIsSubscribed(false);
        setSubscriptionEndpoint(null);
        return;
      }
      const existingSub = await reg.pushManager.getSubscription();
      if (existingSub) {
        if (
          latestConfigured &&
          latestPublicKey &&
          !subscriptionMatchesVapidKey(existingSub, latestPublicKey)
        ) {
          setIsSubscribed(false);
          setSubscriptionEndpoint(null);
          return;
        }
        setIsSubscribed(true);
        setSubscriptionEndpoint(existingSub.endpoint);
        if (latestConfigured && Notification.permission === 'granted') {
          const timezone =
            Intl.DateTimeFormat().resolvedOptions().timeZone || '';
          void fetchJsonApi('/api/push/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subscription: existingSub.toJSON(),
              clientId,
              timezone,
            }),
          }).catch(() => {
            // Keep local state if temporarily offline
          });
        }
      } else {
        setIsSubscribed(false);
        setSubscriptionEndpoint(null);
      }
    } catch {
      setIsSubscribed(false);
      setSubscriptionEndpoint(null);
    }
  }, [clientId, supported]);

  useEffect(() => {
    void refreshPushState();
  }, [refreshPushState]);

  const requestPermissionOnly = useCallback(async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermission('unsupported');
      return 'unsupported' as const;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      return result;
    } catch {
      const current = Notification.permission;
      setPermission(current);
      return current;
    }
  }, []);

  const enablePush = useCallback(async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsBusy(true);

    try {
      if (!supported) {
        setErrorMessage(
          'Background Web Push is not supported in this browser. On iOS, install PlanMate to your Home Screen first (iOS 16.4+).'
        );
        return false;
      }

      const perm =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      setPermission(perm);

      if (perm !== 'granted') {
        setErrorMessage(
          perm === 'denied'
            ? 'Notification permission was blocked in browser settings. In-app reminders and sounds remain active while this tab is open.'
            : 'Notification permission was dismissed.'
        );
        return false;
      }

      let activeKey = publicKey;
      let activeConfigured = serverConfigured;
      let activeReason = serverReason;

      if (!activeKey || !activeConfigured) {
        const cfg = await fetchJsonApi<PushConfigResponse>('/api/push/config');
        activeConfigured = Boolean(cfg.configured);
        activeKey = cfg.publicKey;
        activeReason = cfg.reason;
        setServerConfigured(activeConfigured);
        setPublicKey(activeKey);
        setServerReason(activeReason);
      }

      if (!activeConfigured || !activeKey) {
        setErrorMessage(
          activeReason ||
            'Server VAPID keys are not configured yet, so background push cannot be registered.'
        );
        return false;
      }

      const reg = await getReadyServiceWorkerRegistration();
      if (!reg) {
        setErrorMessage(
          'Service worker is not active yet. Reload the page and try again.'
        );
        return false;
      }

      let sub = await reg.pushManager.getSubscription();
      if (sub && !subscriptionMatchesVapidKey(sub, activeKey)) {
        await sub.unsubscribe();
        sub = null;
      }
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(activeKey),
        });
      }

      const timezone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || '';

      await fetchJsonApi('/api/push/subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          subscription: sub.toJSON(),
          clientId,
          timezone,
        }),
      });

      setIsSubscribed(true);
      setSubscriptionEndpoint(sub.endpoint);
      setStatusMessage(
        'Background push notifications enabled for this device.'
      );
      return true;
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not enable background push notifications.';
      setErrorMessage(msg);
      return false;
    } finally {
      setIsBusy(false);
    }
  }, [clientId, publicKey, serverConfigured, serverReason, supported]);

  const disablePush = useCallback(async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsBusy(true);
    try {
      let endpoint = subscriptionEndpoint;
      if (supported) {
        const reg = await getReadyServiceWorkerRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe();
        }
      }

      if (endpoint) {
        await fetchJsonApi('/api/push/unsubscribe', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ endpoint }),
        });
      }

      setIsSubscribed(false);
      setSubscriptionEndpoint(null);
      setStatusMessage('Background push notifications disabled for this browser.');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not disable background push notifications.'
      );
    } finally {
      setIsBusy(false);
    }
  }, [subscriptionEndpoint, supported]);

  const sendTestPush = useCallback(async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsBusy(true);
    try {
      const data = await fetchJsonApi<
        {
          succeeded?: number;
          attempted?: number;
          removedExpired?: number;
        } & ApiJsonPayload
      >('/api/push/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ endpoint: subscriptionEndpoint }),
      });
      if ((data.succeeded ?? 0) > 0) {
        setStatusMessage('Test Web Push notification sent.');
      } else {
        setErrorMessage(
          'Push subscription was no longer valid and has been cleared. Re-enable background notifications.'
        );
        await refreshPushState();
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Test push failed.'
      );
    } finally {
      setIsBusy(false);
    }
  }, [refreshPushState, subscriptionEndpoint]);

  return {
    supported,
    permission,
    configLoaded,
    serverConfigured,
    serverReason,
    isSubscribed,
    isBusy,
    statusMessage,
    errorMessage,
    enablePush,
    disablePush,
    sendTestPush,
    requestPermissionOnly,
    refreshPushState,
  };
}
