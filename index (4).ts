// WD assistant for the site chat (styling, sizing, order tracking) with tools.
// Body: { messages: [{role, content}], locale: 'ar'|'en' }
// Returns: { text, actions: [{type:'look', id} | {type:'product', slug} | {type:'order', number}] }
// Secrets: GEMINI_API_KEY (preferred, free tier) or ANTHROPIC_API_KEY; optional GEMINI_MODEL / ASSISTANT_MODEL
import { allow, corsFor, json, originAllowed } from '../_shared/supa.ts';
import { assistantConfigured, runAssistant } from '../_shared/assistantCore.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsFor(req) });
  if (req.method !== 'POST' || !originAllowed(req)) return json({ error: 'FORBIDDEN' }, 403, req);
  if (!assistantConfigured()) return json({ error: 'NOT_CONFIGURED' }, 503, req);
  if (!(await allow(req, 'assistant', 30, 600))) return json({ error: 'RATE_LIMITED' }, 429, req);
  let body: any;
  try { body = await req.json(); } catch (_) { return json({ error: 'BAD_REQUEST' }, 400, req); }
  const { messages, locale } = body ?? {};
  if (!Array.isArray(messages) || !messages.length || messages.length > 40) return json({ error: 'BAD_REQUEST' }, 400, req);
  try {
    const out = await runAssistant(messages, { locale: locale === 'en' ? 'en' : 'ar', channel: 'web' });
    return json(out, 200, req);
  } catch (_) {
    return json({ error: 'MODEL_ERROR' }, 502, req);
  }
});
