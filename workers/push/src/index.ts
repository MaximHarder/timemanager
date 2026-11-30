import { sendNotification, setVapidDetails } from 'web-push';

export interface Env {
  PUSH_KV: KVNamespace;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
  /** Shared with client VITE_PUSH_API_KEY (static SPA; raises bar, not full auth). */
  PUSH_API_KEY: string;
  /** Comma-separated origins, e.g. https://time.maharder.de,http://localhost:3001 */
  ALLOWED_ORIGINS?: string;
}

type MilestoneType =
  | 'pause_start'
  | 'planned_end'
  | 'projected_end'
  | 'overtime'
  | 'max';

interface Milestone {
  id: string;
  fireAtISO: string;
  type: MilestoneType;
  fired?: boolean;
}

interface DaySchedule {
  date: string;
  milestones: Milestone[];
  subscription: PushSubscriptionJSON;
}

const TITLES: Record<MilestoneType, string> = {
  pause_start: 'Pause beginnt',
  planned_end: 'Geplantes Arbeitsende erreicht',
  projected_end: 'Voraussichtliches Arbeitsende erreicht',
  overtime: 'Geplante Überstunden erreicht',
  max: 'Maximale Arbeitszeit erreicht',
};

const MILESTONE_TYPES = new Set<string>(Object.keys(TITLES));
const MAX_MILESTONES = 20;

function allowedOrigins(env: Env): string[] {
  const raw =
    env.ALLOWED_ORIGINS ||
    'https://time.maharder.de,http://localhost:3001,http://127.0.0.1:3001';
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function corsHeaders(env: Env, request: Request): HeadersInit {
  const origin = request.headers.get('Origin') || '';
  const allowed = allowedOrigins(env);
  const allowOrigin = allowed.includes(origin) ? origin : allowed[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Push-Key',
    Vary: 'Origin',
  };
}

function json(env: Env, request: Request, data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(env, request) },
  });
}

function requirePushKey(request: Request, env: Env): boolean {
  if (!env.PUSH_API_KEY) return false;
  const provided = request.headers.get('X-Push-Key') || '';
  const expected = env.PUSH_API_KEY;
  if (provided.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) {
    mismatch |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return mismatch === 0;
}

async function endpointHash(endpoint: string): Promise<string> {
  const data = new TextEncoder().encode(endpoint);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function configureVapid(env: Env): void {
  setVapidDetails(
    env.VAPID_SUBJECT || 'mailto:abuse@maharder.de',
    env.VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY
  );
}

function isValidScheduleDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = Date.parse(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed)) return false;
  const today = new Date();
  const utcNoon = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), 12);
  const dayMs = 24 * 60 * 60 * 1000;
  return Math.abs(parsed - utcNoon) <= dayMs;
}

async function handleSubscribe(request: Request, env: Env): Promise<Response> {
  if (!requirePushKey(request, env)) {
    return json(env, request, { error: 'unauthorized' }, 401);
  }
  const body = (await request.json()) as PushSubscriptionJSON;
  if (!body?.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
    return json(env, request, { error: 'endpoint and keys required' }, 400);
  }
  const key = `sub:${await endpointHash(body.endpoint)}`;
  await env.PUSH_KV.put(key, JSON.stringify(body));
  return json(env, request, { ok: true, id: key });
}

async function handleSchedule(request: Request, env: Env): Promise<Response> {
  if (!requirePushKey(request, env)) {
    return json(env, request, { error: 'unauthorized' }, 401);
  }
  const body = (await request.json()) as {
    date?: string;
    milestones?: Milestone[];
    subscription?: PushSubscriptionJSON;
  };
  if (!body.subscription?.endpoint || !body.date || !Array.isArray(body.milestones)) {
    return json(env, request, { error: 'date, milestones, subscription required' }, 400);
  }
  if (!isValidScheduleDate(body.date)) {
    return json(env, request, { error: 'date out of range' }, 400);
  }
  if (body.milestones.length > MAX_MILESTONES) {
    return json(env, request, { error: 'too many milestones' }, 400);
  }
  const cleaned: Milestone[] = [];
  for (const m of body.milestones) {
    if (!m?.id || !m.fireAtISO || !MILESTONE_TYPES.has(m.type)) continue;
    if (Number.isNaN(Date.parse(m.fireAtISO))) continue;
    cleaned.push({ id: String(m.id).slice(0, 64), fireAtISO: m.fireAtISO, type: m.type });
  }

  const hash = await endpointHash(body.subscription.endpoint);
  const subKey = `sub:${hash}`;
  await env.PUSH_KV.put(subKey, JSON.stringify(body.subscription));

  const dayKey = `day:${body.date}:${hash}`;
  const schedule: DaySchedule = {
    date: body.date,
    milestones: cleaned.map((m) => ({ ...m, fired: false })),
    subscription: body.subscription,
  };
  await env.PUSH_KV.put(dayKey, JSON.stringify(schedule), {
    expirationTtl: 60 * 60 * 48,
  });
  return json(env, request, { ok: true, dayKey });
}

async function handleUnsubscribe(request: Request, env: Env): Promise<Response> {
  if (!requirePushKey(request, env)) {
    return json(env, request, { error: 'unauthorized' }, 401);
  }
  const body = (await request.json()) as { endpoint?: string };
  if (!body.endpoint) return json(env, request, { error: 'endpoint required' }, 400);
  const hash = await endpointHash(body.endpoint);
  await env.PUSH_KV.delete(`sub:${hash}`);
  const today = new Date().toISOString().slice(0, 10);
  await env.PUSH_KV.delete(`day:${today}:${hash}`);
  return json(env, request, { ok: true });
}

async function sendDueMilestones(env: Env): Promise<void> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return;
  configureVapid(env);

  const today = new Date().toISOString().slice(0, 10);
  const now = Date.now();
  let cursor: string | undefined;

  do {
    const listed = await env.PUSH_KV.list({
      prefix: `day:${today}:`,
      cursor,
    });

    for (const key of listed.keys) {
      const raw = await env.PUSH_KV.get(key.name);
      if (!raw) continue;
      let schedule: DaySchedule;
      try {
        schedule = JSON.parse(raw) as DaySchedule;
      } catch {
        continue;
      }
      if (!schedule.subscription?.endpoint) continue;

      let changed = false;
      for (const milestone of schedule.milestones) {
        if (milestone.fired) continue;
        const fireAt = Date.parse(milestone.fireAtISO);
        if (Number.isNaN(fireAt) || fireAt > now) continue;

        const payload = JSON.stringify({
          title: TITLES[milestone.type] || 'Arbeitszeit',
          body: TITLES[milestone.type] || 'Erinnerung',
          data: { type: milestone.type, url: '/' },
        });

        try {
          await sendNotification(
            schedule.subscription as {
              endpoint: string;
              keys?: { p256dh?: string; auth?: string };
            },
            payload
          );
          milestone.fired = true;
          changed = true;
        } catch (err: unknown) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await env.PUSH_KV.delete(
              `sub:${await endpointHash(schedule.subscription.endpoint)}`
            );
            await env.PUSH_KV.delete(key.name);
            changed = false;
            break;
          }
        }
      }

      if (changed) {
        await env.PUSH_KV.put(key.name, JSON.stringify(schedule), {
          expirationTtl: 60 * 60 * 48,
        });
      }
    }

    cursor = listed.list_complete ? undefined : listed.cursor;
  } while (cursor);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(env, request) });
    }

    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/subscribe') {
      return handleSubscribe(request, env);
    }
    if (request.method === 'POST' && url.pathname === '/schedule') {
      return handleSchedule(request, env);
    }
    if (request.method === 'POST' && url.pathname === '/unsubscribe') {
      return handleUnsubscribe(request, env);
    }
    if (request.method === 'GET' && url.pathname === '/health') {
      return json(env, request, { ok: true });
    }
    return json(env, request, { error: 'not found' }, 404);
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(sendDueMilestones(env));
  },
};
