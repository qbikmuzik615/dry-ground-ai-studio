import { apiFetch } from './api';

export interface PhoneNotificationPrefs {
  enabled: boolean;
  rentReminders: boolean;
  sundayMeetingReminders: boolean;
  rideAlerts: boolean;
  staffVerificationAlerts: boolean;
}

export interface PushStatusSummary {
  permission: NotificationPermission | 'unsupported';
  pushSupported: boolean;
  subscribedOnDevice: boolean;
  serverSubscriptionCount: number;
  vapidSource: 'env' | 'ephemeral' | 'unavailable';
}

const PREFS_KEY = 'dryground_phone_notif_prefs_v1';

const DEFAULT_PREFS: PhoneNotificationPrefs = {
  enabled: false,
  rentReminders: true,
  sundayMeetingReminders: true,
  rideAlerts: true,
  staffVerificationAlerts: true,
};

export function isNotificationApiSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function isPushManagerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (!isNotificationApiSupported()) return 'unsupported';
  return Notification.permission;
}

export function loadNotificationPrefs(): PhoneNotificationPrefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveNotificationPrefs(prefs: PhoneNotificationPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage restrictions
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getPushStatusSummary(): Promise<PushStatusSummary> {
  const permission = getNotificationPermissionState();
  const pushSupported = isPushManagerSupported();
  let subscribedOnDevice = false;
  let serverSubscriptionCount = 0;
  let vapidSource: 'env' | 'ephemeral' | 'unavailable' = 'unavailable';

  try {
    const info = await apiFetch<{
      publicKey: string;
      source: 'env' | 'ephemeral';
      subscriptionCount: number;
    }>('/api/push/vapid-public-key');
    serverSubscriptionCount = info.subscriptionCount || 0;
    vapidSource = info.source;
  } catch {
    // ignore if unauthenticated or offline
  }

  if (pushSupported) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.pushManager) {
        const sub = await reg.pushManager.getSubscription();
        subscribedOnDevice = Boolean(sub);
      }
    } catch {
      // ignore SW lookup failure
    }
  }

  return {
    permission,
    pushSupported,
    subscribedOnDevice,
    serverSubscriptionCount,
    vapidSource,
  };
}

export async function requestPhoneNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!isNotificationApiSupported()) return 'unsupported';
  try {
    const permission = await Notification.requestPermission();
    const current = loadNotificationPrefs();
    saveNotificationPrefs({
      ...current,
      enabled: permission === 'granted',
    });
    if (permission === 'granted') {
      await subscribeCurrentDeviceToPush().catch(() => {});
    }
    return permission;
  } catch {
    return 'denied';
  }
}

export async function subscribeCurrentDeviceToPush(): Promise<{
  ok: boolean;
  mode: 'web_push' | 'local_sw' | 'denied' | 'unsupported';
  message: string;
}> {
  if (!isNotificationApiSupported()) {
    return {
      ok: false,
      mode: 'unsupported',
      message: 'This browser does not support notifications.',
    };
  }

  let perm: NotificationPermission = Notification.permission;
  if (perm === 'default') {
    perm = await Notification.requestPermission();
  }
  if (perm !== 'granted') {
    return {
      ok: false,
      mode: 'denied',
      message: 'Notification permission was denied in browser settings.',
    };
  }

  const current = loadNotificationPrefs();
  saveNotificationPrefs({ ...current, enabled: true });

  if (!isPushManagerSupported()) {
    return {
      ok: true,
      mode: 'local_sw',
      message: 'Device alerts enabled (browser push manager unavailable on this platform).',
    };
  }

  try {
    const { publicKey } = await apiFetch<{ publicKey: string }>('/api/push/vapid-public-key');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const appServerKey = urlBase64ToUint8Array(publicKey);
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });
    }
    const json = sub.toJSON();
    if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
      await apiFetch('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: {
            p256dh: json.keys.p256dh,
            auth: json.keys.auth,
          },
        }),
      });
      return {
        ok: true,
        mode: 'web_push',
        message: 'Background Web Push notifications subscribed on this device.',
      };
    }
  } catch {
    // Graceful fallback when running in browsers/sandboxes without remote push registration service
  }

  return {
    ok: true,
    mode: 'local_sw',
    message: 'On-device Service Worker notifications enabled.',
  };
}

export async function unsubscribeCurrentDeviceFromPush(): Promise<boolean> {
  try {
    let endpoint: string | undefined;
    if (isPushManagerSupported()) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        endpoint = sub.endpoint;
        await sub.unsubscribe();
      }
    }
    await apiFetch('/api/push/subscribe', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    });
    const current = loadNotificationPrefs();
    saveNotificationPrefs({ ...current, enabled: false });
    return true;
  } catch {
    return false;
  }
}

export async function sendServerOrDeviceTestPush(): Promise<{
  ok: boolean;
  via: 'web_push' | 'local_sw' | 'none';
}> {
  try {
    const res = await apiFetch<{
      ok: boolean;
      delivery: { sent: number; failed: number; total: number };
    }>('/api/push/test', { method: 'POST' });
    if (res.delivery?.sent > 0) {
      return { ok: true, via: 'web_push' };
    }
  } catch {
    // fall through to local SW notification test
  }

  const localOk = await sendDeviceNotification(
    'Dry Ground Reminder Test',
    'Reminder: Live House Meeting is Sunday at 6:00 PM, and weekly rent is due Friday by 8:00 PM.'
  );
  return { ok: localOk, via: localOk ? 'local_sw' : 'none' };
}

export async function sendDeviceNotification(
  title: string,
  body: string,
  tag = 'dryground-alert'
): Promise<boolean> {
  if (!isNotificationApiSupported()) return false;
  if (Notification.permission !== 'granted') return false;

  const options: NotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag,
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
