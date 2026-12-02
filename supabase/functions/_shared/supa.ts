// Shared helpers for edge functions (Deno).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

// Strict CORS: only the site's own origins (ALLOWED_ORIGINS, comma separated; defaults to SITE_URL). No wildcard.
const ALLOWED = (Deno.env.get('ALLOWED_ORIGINS') ?? Deno.env.get('SITE_URL') ?? '')
  .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

export function corsFor(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ALLOWED.includes(origin) ? origin : ALLOWED[0] ?? 'null',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
export const originAllowed = (req: Request) => {
  const origin = req.headers.get('Origin');
  return !origin || ALLOWED.includes(origin);
};

export const json = (body: unknown, status = 200, req?: Request) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...(req ? corsFor(req) : {}), 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });

// Service-role client: bypasses RLS, use only for server-side work.
export const admin = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

// Client acting as the caller (RLS applies), built from the request's JWT.
export const asCaller = (req: Request) =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });

export const clientIp = (req: Request) =>
  req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';

// Per-IP fixed-window limit backed by the rate_limits table. Returns false when the caller is over the limit.
export async function allow(req: Request, bucket: string, max: number, windowSeconds: number) {
  const { error } = await admin().rpc('rate_limit_key', { p_bucket: bucket, p_key: clientIp(req), p_max: max, p_window_seconds: windowSeconds });
  return !error;
}

// Operational alert (Slack / Discord / Google Chat incoming webhook). Never includes customer personal data.
export async function alert(source: string, message: string) {
  const url = Deno.env.get('ALERT_WEBHOOK_URL');
  console.error(`[${source}] ${message}`);
  if (!url) return;
  try {
    await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: `WD · ${source}: ${message}`, content: `WD · ${source}: ${message}` }) });
  } catch (_) { /* alerting must never break the request */ }
}
