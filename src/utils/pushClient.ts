import { NotificationMilestone } from './notificationMilestones';
import { getPublicEnv } from './env';

const SW_PATH = '/sw.js';

function pushApiBase(): string {
  return getPublicEnv('VITE_PUSH_API_URL').replace(/\/$/, '');
}

function vapidPublicKey(): string {
  return getPublicEnv('VITE_VAPID_PUBLIC_KEY');
}

function pushApiKey(): string {
  return getPublicEnv('VITE_PUSH_API_KEY');
}

/** Stable fingerprint so callers can skip unchanged schedule posts. */
export function milestonesFingerprint(milestones: NotificationMilestone[]): string {
  return milestones.map((m) => `${m.id}|${m.fireAtISO}|${m.type}`).join(';');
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

export async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register(SW_PATH);
  } catch {
    return null;
  }
}

export async function subscribeToPush(
  registration: ServiceWorkerRegistration
): Promise<PushSubscription | null> {
  const key = vapidPublicKey();
  if (!key || !('PushManager' in window)) return null;

  const existing = await registration.pushManager.getSubscription();
  if (existing) return existing;

  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
  });
}

async function postJson(path: string, body: unknown): Promise<boolean> {
  const base = pushApiBase();
  const key = pushApiKey();
  if (!base || !key) return false;
  try {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Push-Key': key,
      },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    // Worker unreachable — tracking must not fail
    return false;
  }
}

export async function syncPushSubscription(
  subscription: PushSubscription
): Promise<boolean> {
  return postJson('/subscribe', subscription.toJSON());
}

export async function scheduleMilestones(
  subscription: PushSubscription,
  milestones: NotificationMilestone[]
): Promise<boolean> {
  const date = new Date().toISOString().slice(0, 10);
  return postJson('/schedule', {
    date,
    milestones,
    subscription: subscription.toJSON(),
  });
}

export async function unsubscribePush(subscription: PushSubscription): Promise<boolean> {
  const endpoint = subscription.endpoint;
  try {
    await subscription.unsubscribe();
  } catch {
    // ignore local unsubscribe errors
  }
  return postJson('/unsubscribe', { endpoint });
}

/**
 * Ensure SW + subscription + schedule when permission is granted.
 * No-ops (returns false) when permission denied / missing config / API down.
 */
export async function syncDayPushSchedule(
  permission: NotificationPermission | 'unsupported',
  milestones: NotificationMilestone[]
): Promise<boolean> {
  if (permission !== 'granted') return false;
  if (!vapidPublicKey() || !pushApiBase() || !pushApiKey()) return false;

  const registration = await registerPushServiceWorker();
  if (!registration) return false;

  const subscription = await subscribeToPush(registration);
  if (!subscription) return false;

  await syncPushSubscription(subscription);
  return scheduleMilestones(subscription, milestones);
}
