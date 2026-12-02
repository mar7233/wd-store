// WhatsApp bot: customers message the store number and the WD assistant answers them.
// Meta Cloud API webhook (configure in the Meta app: WhatsApp > Configuration > Webhook, field "messages").
//   GET  : verification handshake (hub.verify_token must equal WHATSAPP_VERIFY_TOKEN)
//   POST : incoming messages, signed with X-Hub-Signature-256 (HMAC-SHA256 of the raw body with WHATSAPP_APP_SECRET)
// Secrets: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET,
//          GEMINI_API_KEY (or ANTHROPIC_API_KEY), SITE_URL
// Deploy with verify_jwt = false (Meta does not send a Supabase JWT).
import { admin, alert } from '../_shared/supa.ts';
import { assistantConfigured, runAssistant, type Msg } from '../_shared/assistantCore.ts';

const GRAPH = 'https://graph.facebook.com/v21.0';
const text = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/plain' } });

// Constant-time comparison of two hex strings
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function validSignature(raw: string, header: string | null, secret: string) {
  if (!header?.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
  return safeEqual(hex, header.slice(7));
}

// WhatsApp ids are international numbers without "+" (2010xxxxxxxx); checkout stores local Egyptian numbers (010xxxxxxxx).
const localPhone = (waId: string) => (waId.startsWith('20') && waId.length === 12 ? '0' + waId.slice(2) : waId);
const looksArabic = (s: string) => /[؀-ۿ]/.test(s);

async function send(to: string, body: string) {
  const res = await fetch(`${GRAPH}/${Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: body.slice(0, 4000), preview_url: true } }),
  });
  if (!res.ok) {
    const out = await res.json().catch(() => ({}));
    await alert('whatsapp-webhook', `send failed: ${out?.error?.message ?? res.status}`);
  }
}

async function handleMessage(m: any) {
  const db = admin();
  const from = String(m.from ?? '');
  if (!/^\d{8,15}$/.test(from)) return;

  // each Meta message id is processed once (Meta retries webhooks)
  const { data: claimed } = await db.from('wa_messages')
    .insert({ wa_id: from, role: 'user', content: m.type === 'text' ? String(m.text?.body ?? '').slice(0, 2000) : `[${m.type}]`, provider_id: m.id })
    .select('id').maybeSingle();
  if (!claimed) return;

  const incoming = m.type === 'text' ? String(m.text?.body ?? '').trim() : '';
  const ar = !incoming || looksArabic(incoming);
  if (!incoming) {
    await send(from, ar ? 'أهلًا بكِ في ود ✦ أستطيع الرد على الرسائل النصية فقط، فاكتبي سؤالك من فضلك.' : 'Welcome to WD ✦ I can only read text messages, please type your question.');
    return;
  }

  // per-sender limit: 20 messages per 10 minutes
  const { error: limited } = await db.rpc('rate_limit_key', { p_bucket: 'wa-bot', p_key: from, p_max: 20, p_window_seconds: 600 });
  if (limited) return;

  // conversation memory: this sender's messages from the last 24 hours
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data: rows } = await db.from('wa_messages').select('role, content').eq('wa_id', from).gte('created_at', since)
    .order('created_at', { ascending: false }).limit(12);
  const history = (rows ?? []).reverse().filter((r: any) => !r.content.startsWith('[')) as Msg[];

  const site = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '');
  // give the model ready-made links so it never invents URLs
  const decorate = (r: any) => {
    if (!site) return r;
    if (Array.isArray(r)) return r.map((p) => (p?.slug ? { ...p, link: `${site}/#p-${p.slug}` } : p));
    if (r?.id && r?.look_items) return { ...r, link: `${site}/#looks` };
    if (r?.found && r?.number) return { ...r, link: `${site}/#track` };
    return r;
  };

  let reply = '';
  try {
    if (!assistantConfigured()) throw new Error('assistant not configured');
    ({ text: reply } = await runAssistant(history, { locale: ar ? 'ar' : 'en', channel: 'whatsapp', customerPhone: localPhone(from) }, decorate));
  } catch (_) { /* fall through to the fallback text */ }
  if (!reply) {
    reply = ar
      ? `أهلًا بكِ في ود ✦ لم أتمكن من الرد الآن. يمكنكِ تصفّح القطع وتتبّع طلبك من الموقع${site ? `: ${site}` : ''}`
      : `Welcome to WD ✦ I couldn't answer right now. You can browse and track your order on the site${site ? `: ${site}` : ''}`;
  }
  await db.from('wa_messages').insert({ wa_id: from, role: 'assistant', content: reply.slice(0, 4000) });
  await send(from, reply);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const expected = Deno.env.get('WHATSAPP_VERIFY_TOKEN');
    if (expected && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === expected) {
      return text(url.searchParams.get('hub.challenge') ?? '');
    }
    return text('forbidden', 403);
  }
  if (req.method !== 'POST') return text('method', 405);

  const secret = Deno.env.get('WHATSAPP_APP_SECRET');
  if (!secret || !Deno.env.get('WHATSAPP_TOKEN') || !Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')) return text('not configured', 503);
  const raw = await req.text();
  if (!(await validSignature(raw, req.headers.get('X-Hub-Signature-256'), secret))) return text('bad signature', 401);

  let body: any;
  try { body = JSON.parse(raw); } catch (_) { return text('bad request', 400); }
  const messages = (body?.entry ?? []).flatMap((e: any) => (e.changes ?? []).flatMap((c: any) => c.value?.messages ?? []));

  // answer Meta right away and do the work in the background (Meta retries slow webhooks)
  const work = (async () => { for (const m of messages.slice(0, 5)) { try { await handleMessage(m); } catch (e) { console.error(e); } } })();
  // @ts-ignore EdgeRuntime is provided by Supabase
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work); else await work;
  return text('ok');
});
