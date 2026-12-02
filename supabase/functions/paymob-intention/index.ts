// Creates a Paymob payment intention for a card order and returns the Unified Checkout URL.
// Body: { order_id: uuid, phone: string }  (phone must match the order, so links can't be guessed)
// Secrets: PAYMOB_SECRET_KEY, PAYMOB_PUBLIC_KEY, PAYMOB_INTEGRATION_ID, SITE_URL
import { admin, allow, alert, corsFor, json, originAllowed } from '../_shared/supa.ts';

const PAYMOB = Deno.env.get('PAYMOB_BASE_URL') ?? 'https://accept.paymob.com';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsFor(req) });
  if (req.method !== 'POST' || !originAllowed(req)) return json({ error: 'FORBIDDEN' }, 403, req);
  if (!(await allow(req, 'paymob_intention', 10, 600))) return json({ error: 'RATE_LIMITED' }, 429, req);
  try {
    const { order_id, phone } = await req.json();
    if (typeof order_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(order_id)) return json({ error: 'BAD_REQUEST' }, 400, req);
    const db = admin();
    const { data: order, error } = await db.from('orders').select('*').eq('id', order_id).single();
    if (error || !order) return json({ error: 'ORDER_NOT_FOUND' }, 404, req);
    const digits = (s: string) => (s || '').replace(/\D/g, '').slice(-10);
    if (digits(order.phone) !== digits(phone)) return json({ error: 'ORDER_NOT_FOUND' }, 404, req);
    if (order.payment_method !== 'card' || order.status !== 'pending_payment') return json({ error: 'NOT_PAYABLE' }, 409, req);

    const [first, ...rest] = String(order.full_name).trim().split(/\s+/);
    const amount = Math.round(Number(order.total) * 100);
    const site = Deno.env.get('SITE_URL') ?? '';
    const body = {
      amount,
      currency: 'EGP',
      payment_methods: [Number(Deno.env.get('PAYMOB_INTEGRATION_ID'))],
      items: [{ name: `WD order ${order.number}`, amount, description: `${order.number}`, quantity: 1 }],
      billing_data: {
        first_name: first || 'Customer',
        last_name: rest.join(' ') || 'WD',
        phone_number: order.phone,
        email: order.email || 'no-email@wd.store',
        street: order.address?.line1 || 'NA',
        city: order.address?.city || 'NA',
        country: 'EG',
        apartment: 'NA', floor: 'NA', building: 'NA', state: 'NA', postal_code: 'NA',
      },
      special_reference: order.number,
      notification_url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/paymob-webhook`,
      redirection_url: `${site}/?order=${encodeURIComponent(order.number)}#track`,
    };
    const res = await fetch(`${PAYMOB}/v1/intention/`, {
      method: 'POST',
      headers: { Authorization: `Token ${Deno.env.get('PAYMOB_SECRET_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const out = await res.json();
    if (!res.ok || !out.client_secret) {
      await alert('paymob-intention', `Paymob returned HTTP ${res.status} for ${order.number}`);
      return json({ error: 'PAYMOB_ERROR' }, 502, req);
    }
    await db.from('orders').update({ paymob_intention_id: String(out.id ?? '') }).eq('id', order.id);
    const url = `${PAYMOB}/unifiedcheckout/?publicKey=${Deno.env.get('PAYMOB_PUBLIC_KEY')}&clientSecret=${out.client_secret}`;
    return json({ url }, 200, req);
  } catch (e) {
    console.error(e);
    return json({ error: 'BAD_REQUEST' }, 400, req);
  }
});
