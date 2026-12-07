// WD agent edge function. Routes:
//   POST /assistant          chat. Body { message, conversation_id?, locale }  ->  { text, actions, conversation_id, trace_id }
//   POST /assistant/mcp      MCP server (JSON-RPC 2.0). Optional "Authorization: Bearer <customer access token>"
//   POST /assistant/evals    eval batch runner, called by start_eval_run() with the internal eval token
//   POST /assistant/reindex  staff (or internal token): embed knowledge-base chunks for vector search
// Secrets: GEMINI_API_KEY (preferred, free tier) or ANTHROPIC_API_KEY; optional GEMINI_MODEL, GEMINI_LITE_MODEL,
//          GEMINI_EMBED_MODEL, ASSISTANT_MODEL. Deploy with verify_jwt = false (identity is verified here).
import { allow, asCaller, corsFor, json, originAllowed } from '../_shared/supa.ts';
import { llmConfigured } from '../_shared/agent/llm.ts';
import { chatTurn, later, userFromRequest } from '../_shared/agent/service.ts';
import { mcpHttp } from '../_shared/agent/mcp.ts';
import { runEvalBatch, validEvalToken } from '../_shared/agent/evals.ts';
import { reindex } from '../_shared/agent/rag.ts';

const route = (req: Request) => {
  const parts = new URL(req.url).pathname.split('/').filter(Boolean);
  const i = parts.lastIndexOf('assistant');
  return i >= 0 ? (parts[i + 1] ?? '') : '';
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsFor(req) });
  const path = route(req);

  // Browser origins are restricted on every route (MCP: protection against DNS rebinding).
  if (req.method !== 'POST' || !originAllowed(req)) return json({ error: 'FORBIDDEN' }, 403, req);
  if (!llmConfigured()) return json({ error: 'NOT_CONFIGURED' }, 503, req);

  if (path === 'mcp') {
    if (!(await allow(req, 'mcp', 120, 600))) return json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Rate limited' } }, 429, req);
    const userId = await userFromRequest(req);
    return mcpHttp(req, userId, { ...corsFor(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  }

  if (path === 'evals') {
    let b: any;
    try { b = await req.json(); } catch (_) { return json({ error: 'BAD_REQUEST' }, 400); }
    if (!(await validEvalToken(b?.token))) return json({ error: 'FORBIDDEN' }, 403);
    const self = `${Deno.env.get('SUPABASE_URL')}/functions/v1/assistant/evals`;
    later(runEvalBatch(String(b.run_id), Number(b.offset) || 0, self, b.token));
    return json({ accepted: true }, 202);
  }

  if (path === 'reindex') {
    // staff (admin JWT) or the database itself (internal token, e.g. after a migration)
    let b: any = {};
    try { b = await req.json(); } catch (_) { /* empty body is fine */ }
    const { data: isAdmin } = await asCaller(req).rpc('is_admin');
    if (isAdmin !== true && !(await validEvalToken(b?.token))) return json({ error: 'FORBIDDEN' }, 403, req);
    return json(await reindex(!!b?.force), 200, req);
  }

  if (path !== '') return json({ error: 'NOT_FOUND' }, 404, req);

  // ---------- chat ----------
  if (!(await allow(req, 'assistant', 30, 600))) return json({ error: 'RATE_LIMITED' }, 429, req);
  let body: any;
  try { body = await req.json(); } catch (_) { return json({ error: 'BAD_REQUEST' }, 400, req); }
  const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 2000) : '';
  if (!message) return json({ error: 'BAD_REQUEST' }, 400, req);
  try {
    const userId = await userFromRequest(req);
    const { toolLog: _, ...out } = await chatTurn({
      userId, conversationId: body.conversation_id ?? null, message,
      locale: body.locale === 'en' ? 'en' : 'ar', channel: 'web',
    });
    return json(out, 200, req);
  } catch (_) {
    return json({ error: 'MODEL_ERROR' }, 502, req);
  }
});
