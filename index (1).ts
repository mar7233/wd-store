// Paymob "transaction processed" callback. Verifies the HMAC, then marks the order paid or failed.
// Secret: PAYMOB_HMAC_SECRET (Paymob dashboard > Settings > Account info > HMAC)
// Deploy with --no-verify-jwt: Paymob does not send a Supabase token.
import { admin, alert } from '../_shared/supa.ts';

const FIELDS = [
  'amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id',
  'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment',
  'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type',
  'source_data.type', 'success',
];

const pick = (obj: Record<string, unknown>, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const given = url.searchParams.get('hmac') ?? '';
  const secret = Deno.env.get('PAYMOB_HMAC_SECRET');
  if (!secret) return new Response('not configured', { status: 503 });
  let payload: { type?: string; obj?: Record<string, unknown> };
  try { payload = await req.json(); } catch { return new Response('bad json', { status: 400 }); }
  const obj = payload.obj;
  if (payload.type !== 'TRANSACTION' || !obj) return new Response('ignored', { status: 200 });

  const message = FIELDS.map((f) => {
    const v = pick(obj, f);
    return typeof v === 'boolean' ? String(v) : v ?? '';
  }).join('');
  const expected = await hmacHex(secret, message);
  if (!safeEqual(expected, given.toLowerCase())) {
    await alert('paymob-webhook', 'Rejected a callback with an invalid HMAC signature');
    return new Response('invalid', { status: 401 });
  }

  const reference = String(pick(obj, 'order.merchant_order_id') ?? '');
  const ok = obj.success === true && obj.pending === false && obj.is_voided !== true && obj.is_refunded !== true;
  const { error } = await admin().rpc('mark_order_payment', {
    p_number: reference, p_success: ok, p_transaction: String(obj.id),
  });
  if (error) {
    await alert('paymob-webhook', `Could not record payment for ${reference}: ${error.message}`);
    return new Response('error', { status: 500 });
  }
  return new Response('ok', { status: 200 });
});
