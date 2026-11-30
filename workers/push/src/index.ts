import { sendNotification, setVapidDetails } from 'web-push';

export interface Env {
  PUSH_KV: KVNamespace;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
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

function corsHeaders(): HeadersInit {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders() },
  });
}

function endpointHash(endpoint: string): string {
  // Short stable key from endpoint (not secret; KV key only)
  let h = 0;
  for (let i = 0; i < endpoint.length; i++) {
    h = (Math.imul(31, h) + endpoint.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(16);
}

function configureVapid(env: Env): void {
  setVapidDetails(
    env.VAPID_SUBJECT || 'mailto:abuse@maharder.de',
    env.VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY
  );
}

async function handleSubscribe(request: Request, env: Env): Promise<Response> {
  const body = (await request.json()) as PushSubscriptionJSON;
  if (!body?.endpoint) return json({ error: 'endpoint required' }, 400);
  const key = `sub:${endpointHash(body.endpoint)}`;
  await env.PUSH_KV.put(key, JSON.stringify(body));
  return json({ ok: true, id: key });
}

async function handleSchedule(request: Request, env: Env): Promise<Response> {
  const body = (await request.json()) as {
    date?: string;
    milestones?: Milestone[];
    subscription?: PushSubscriptionJSON;
  };
  if (!body.subscription?.endpoint || !body.date || !Array.isArray(body.milestones)) {
    return json({ error: 'date, milestones, subscription required' }, 400);
  }
  const hash = endpointHash(body.subscription.endpoint);
  const subKey = `sub:${hash}`;
  await env.PUSH_KV.put(subKey, JSON.stringify(body.subscription));

  const dayKey = `day:${body.date}:${hash}`;
  const schedule: DaySchedule = {
    date: body.date,
    milestones: body.milestones.map((m) => ({ ...m, fired: false })),
    subscription: body.subscription,
  };
  await env.PUSH_KV.put(dayKey, JSON.stringify(schedule), {
    expirationTtl: 60 * 60 * 48,
  });
  return json({ ok: true, dayKey });
}

async function handleUnsubscribe(request: Request, env: Env): Promise<Response> {
  const body = (await request.json()) as { endpoint?: string };
  if (!body.endpoint) return json({ error: 'endpoint required' }, 400);
  const hash = endpointHash(body.endpoint);
  await env.PUSH_KV.delete(`sub:${hash}`);
  const today = new Date().toISOString().slice(0, 10);
  await env.PUSH_KV.delete(`day:${today}:${hash}`);
  return json({ ok: true });
}

async function sendDueMilestones(env: Env): Promise<void> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return;
  configureVapid(env);

  const today = new Date().toISOString().slice(0, 10);
  const now = Date.now();
  const listed = await env.PUSH_KV.list({ prefix: `day:${today}:` });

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
          await env.PUSH_KV.delete(`sub:${endpointHash(schedule.subscription.endpoint)}`);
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
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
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
      return json({ ok: true });
    }
    return json({ error: 'not found' }, 404);
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(sendDueMilestones(env));
  },
};
