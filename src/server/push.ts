import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import * as webpushNamespace from 'web-push';
import { db } from '../db/index.ts';
import { privateUploads } from '../db/schema.ts';
import { isSafePushEndpointUrl } from '../utils/csvExport.ts';

const webpush = ((webpushNamespace as any).default || webpushNamespace) as typeof webpushNamespace;

const PUSH_SUB_KIND = 'push_subscription';

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  category?: string;
}

interface StoredPushSub {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent: string;
}

interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
  source: 'env' | 'ephemeral';
}

let vapidConfig: VapidConfig | null = null;

function hashEndpoint(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex');
}

function getVapidConfig(): VapidConfig {
  if (vapidConfig) return vapidConfig;

  const envPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:info@drygroundrecovery.com').trim();

  if (envPub && envPriv) {
    vapidConfig = {
      publicKey: envPub,
      privateKey: envPriv,
      subject,
      source: 'env',
    };
  } else {
    const generated = webpush.generateVAPIDKeys();
    vapidConfig = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject,
      source: 'ephemeral',
    };
  }

  webpush.setVapidDetails(vapidConfig.subject, vapidConfig.publicKey, vapidConfig.privateKey);
  return vapidConfig;
}

export function getPublicVapidInfo(): { publicKey: string; source: 'env' | 'ephemeral' } {
  const cfg = getVapidConfig();
  return { publicKey: cfg.publicKey, source: cfg.source };
}

export async function savePushSubscription(
  userId: number,
  sub: PushSubscriptionInput,
  userAgent = ''
): Promise<void> {
  if (!isSafePushEndpointUrl(sub.endpoint)) {
    throw new Error('Push subscription endpoint must be a valid public HTTPS URL.');
  }
  const endpointHash = hashEndpoint(sub.endpoint);
  const stored: StoredPushSub = {
    endpoint: sub.endpoint,
    keys: {
      p256dh: sub.keys.p256dh,
      auth: sub.keys.auth,
    },
    userAgent: userAgent.slice(0, 240),
  };
  const serialized = JSON.stringify(stored);

  // Deduplicate any existing record with the same endpoint hash
  await db
    .delete(privateUploads)
    .where(and(eq(privateUploads.kind, PUSH_SUB_KIND), eq(privateUploads.sha256Hash, endpointHash)));

  await db.insert(privateUploads).values({
    userId,
    kind: PUSH_SUB_KIND,
    fileName: `push-sub-${endpointHash.slice(0, 12)}.json`,
    mimeType: 'application/json',
    sizeBytes: Buffer.byteLength(serialized, 'utf8'),
    dataBase64: serialized,
    sha256Hash: endpointHash,
  });
}

export async function removePushSubscription(userId: number, endpoint?: string): Promise<number> {
  if (endpoint) {
    const endpointHash = hashEndpoint(endpoint);
    const deleted = await db
      .delete(privateUploads)
      .where(
        and(
          eq(privateUploads.userId, userId),
          eq(privateUploads.kind, PUSH_SUB_KIND),
          eq(privateUploads.sha256Hash, endpointHash)
        )
      )
      .returning({ id: privateUploads.id });
    return deleted.length;
  }

  const deleted = await db
    .delete(privateUploads)
    .where(and(eq(privateUploads.userId, userId), eq(privateUploads.kind, PUSH_SUB_KIND)))
    .returning({ id: privateUploads.id });
  return deleted.length;
}

export async function countUserPushSubscriptions(userId: number): Promise<number> {
  try {
    const rows = await db
      .select({ id: privateUploads.id })
      .from(privateUploads)
      .where(and(eq(privateUploads.userId, userId), eq(privateUploads.kind, PUSH_SUB_KIND)));
    return rows.length;
  } catch {
    return 0;
  }
}

export async function sendPushToUser(
  userId: number,
  payload: PushPayload
): Promise<{ sent: number; failed: number; total: number }> {
  try {
    getVapidConfig();
    const rows = await db
      .select({
        id: privateUploads.id,
        dataBase64: privateUploads.dataBase64,
      })
      .from(privateUploads)
      .where(and(eq(privateUploads.userId, userId), eq(privateUploads.kind, PUSH_SUB_KIND)));

    if (!rows.length) {
      return { sent: 0, failed: 0, total: 0 };
    }

    const body = JSON.stringify({
      title: payload.title.slice(0, 120),
      body: payload.body.slice(0, 320),
      tag: payload.tag || 'dryground-push',
      url: payload.url || '/',
      category: payload.category || 'general',
    });

    let sent = 0;
    let failed = 0;

    await Promise.all(
      rows.map(async (row) => {
        let parsed: StoredPushSub | null = null;
        try {
          parsed = JSON.parse(row.dataBase64) as StoredPushSub;
        } catch {
          failed++;
          return;
        }
        if (!parsed?.endpoint || !isSafePushEndpointUrl(parsed.endpoint)) {
          failed++;
          return;
        }
        try {
          await webpush.sendNotification(
            {
              endpoint: parsed.endpoint,
              keys: parsed.keys,
            },
            body,
            { TTL: 3600 }
          );
          sent++;
        } catch (err: any) {
          failed++;
          const statusCode = err?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await db
              .delete(privateUploads)
              .where(eq(privateUploads.id, row.id))
              .catch(() => {});
          }
        }
      })
    );

    return { sent, failed, total: rows.length };
  } catch (err) {
    console.error('sendPushToUser error:', err);
    return { sent: 0, failed: 0, total: 0 };
  }
}
