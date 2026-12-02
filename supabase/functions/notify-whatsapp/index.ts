// Sends the customer a WhatsApp message whenever her order changes status.
// Called by the database (pg_net trigger on order_events, see migration 20261130000002) with {event_id}.
// No shared secret is needed: the function only trusts the event id, re-reads the event and the order
// from the database, and claims each event once, so a forged call can at most send the real message
// for a real event that would have been sent anyway. Deploy with verify_jwt = false.
//
// Secrets:
//   WHATSAPP_TOKEN            Meta WhatsApp Cloud API access token
//   WHATSAPP_PHONE_NUMBER_ID  the sender number id from the Meta app dashboard
//   WHATSAPP_TEMPLATE         approved template name (e.g. order_update) with 4 body params; empty = plain text
//   WHATSAPP_TEMPLATE_LANG_AR / _EN  template language codes (default ar / en)
//   SITE_URL
import { admin, alert, json } from '../_shared/supa.ts';
import { NOTIFY_STATUSES, orderMessage, templateParams, waPhone } from '../_shared/orderMessages.js';

const GRAPH = 'https://graph.facebook.com/v21.0';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const body = await req.json().catch(() => null);
  const eventId = Number(body?.event_id ?? body?.record?.id);
  if (!Number.isSafeInteger(eventId) || eventId <= 0) return json({ error: 'bad request' }, 400);

  const db = admin();
  const { data: ev } = await db.from('order_events').select('id, order_id, status').eq('id', eventId).maybeSingle();
  if (!ev) return json({ ignored: true });

  // claim the event: only the first call for an event goes on (retries and duplicates stop here)
  const { data: claimed } = await db.from('notifications')
    .insert({ order_id: ev.order_id, event_id: ev.id, channel: 'whatsapp', status: 'skipped', error: 'processing' })
    .select('id').maybeSingle();
  if (!claimed) return json({ duplicate: true });
  const log = (row: Record<string, unknown>) => db.from('notifications').update(row).eq('id', claimed.id);

  const { data: order, error } = await db.from('orders')
    .select('id, number, full_name, phone, status, carrier, tracking_number, locale, whatsapp_opt_in')
    .eq('id', ev.order_id).single();
  if (error || !order) { await log({ error: 'order not found' }); return json({ error: 'order not found' }, 404); }

  // use the status of this event (the order may have moved on since)
  const o = { ...order, status: ev.status };
  const to = waPhone(o.phone);
  if (!NOTIFY_STATUSES.includes(o.status)) { await log({ to_phone: to, error: 'status not notified' }); return json({ skipped: 'status' }); }
  if (!o.whatsapp_opt_in) { await log({ to_phone: to, error: 'opted out' }); return json({ skipped: 'opt-out' }); }
  if (!to) { await log({ error: 'bad phone' }); return json({ skipped: 'phone' }); }

  const token = Deno.env.get('WHATSAPP_TOKEN');
  const phoneId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
  const site = Deno.env.get('SITE_URL') ?? '';
  const template = Deno.env.get('WHATSAPP_TEMPLATE');
  const text = orderMessage(o, site);
  if (!token || !phoneId) { await log({ to_phone: to, body: text, error: 'WhatsApp not configured' }); return json({ skipped: 'config' }); }

  // Business-initiated messages need an approved template; plain text only works inside the 24-hour reply window.
  const message = template
    ? {
        type: 'template',
        template: {
          name: template,
          language: { code: o.locale === 'en' ? Deno.env.get('WHATSAPP_TEMPLATE_LANG_EN') ?? 'en' : Deno.env.get('WHATSAPP_TEMPLATE_LANG_AR') ?? 'ar' },
          components: [{ type: 'body', parameters: templateParams(o, site).map((t) => ({ type: 'text', text: String(t) })) }],
        },
      }
    : { type: 'text', text: { body: text, preview_url: true } };

  const res = await fetch(`${GRAPH}/${phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, ...message }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) {
    await log({ status: 'failed', to_phone: to, body: text, error: out?.error?.message ?? `HTTP ${res.status}` });
    await alert('notify-whatsapp', `WhatsApp send failed for ${o.number}: ${out?.error?.message ?? res.status}`);
    return json({ error: 'send failed' }, 502);
  }
  await log({ status: 'sent', error: null, to_phone: to, body: text, provider_id: out?.messages?.[0]?.id ?? null });
  return json({ sent: true });
});
