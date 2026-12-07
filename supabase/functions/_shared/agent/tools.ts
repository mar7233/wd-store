// Agent tools. Each tool declares who may use it (access) and what it does (kind):
//   access 'public' : anyone, including visitors and WhatsApp
//   access 'user'   : signed-in customers only; the user id comes from the verified JWT, never from the model
//   kind 'read'     : looks something up
//   kind 'memory'   : saves something the customer explicitly asked WD to remember
//   kind 'action'   : prepares a change that only happens after the customer presses Confirm (human in the loop)
// Tools run with the service role, so every user tool filters by ctx.userId itself.
import { admin } from '../supa.ts';
import { TOOLS as BASE_TOOLS } from '../assistantSpec.js';
import { recommendSize } from '../sizeAdvisor.js';
import { retrieve } from './rag.ts';
import type { Tracer } from './tracer.ts';

export type UiAction =
  | { type: 'product'; slug: string }
  | { type: 'look'; id: string }
  | { type: 'order'; number: string }
  | { type: 'goto'; route: string }
  | { type: 'signin' }
  | { type: 'cart'; slug: string; size: string; name_ar: string; name_en: string; price: number }
  | { type: 'citation'; doc_id: string; title: string }
  | { type: 'approval'; id: string; kind: string; number: string; summary_ar: string; summary_en: string };

export type ToolCtx = {
  locale: 'ar' | 'en';
  channel: 'web' | 'whatsapp' | 'mcp' | 'eval';
  userId: string | null;
  customerPhone?: string;
  conversationId: string | null;
  ui: UiAction[];
  tracer: Tracer;
  proposals: number; // action proposals made this turn
};

type Tool = {
  name: string;
  description: string;
  input_schema: any;
  access: 'public' | 'user';
  kind: 'read' | 'memory' | 'action';
  run: (input: Record<string, any>, ctx: ToolCtx) => Promise<unknown>;
};

const base = (name: string) => BASE_TOOLS.find((t: any) => t.name === name)!;
const MAX_PROPOSALS = 2;
const RETURN_DAYS = 14;
const MEMORY_KEYS = ['size', 'favorite_colors', 'avoid_colors', 'style', 'occasions', 'notes'];

const ui = (ctx: ToolCtx, a: UiAction) => {
  if (!ctx.ui.some((x) => JSON.stringify(x) === JSON.stringify(a))) ctx.ui.push(a);
};

// The customer's own order by number, or null.
async function myOrder(ctx: ToolCtx, number: string) {
  const { data } = await admin().from('orders')
    .select('id,number,status,total,payment_method,payment_status,created_at,carrier,tracking_number,order_items(name_ar,name_en,size,quantity),order_events(status,created_at)')
    .eq('user_id', ctx.userId!).eq('number', String(number).toUpperCase().replace(/^WD(\d)/, 'WD-$1')).maybeSingle();
  return data;
}
const deliveredAt = (o: any) =>
  (o.order_events ?? []).filter((e: any) => e.status === 'delivered').map((e: any) => e.created_at).sort().pop() ?? null;

async function propose(ctx: ToolCtx, kind: 'cancel_order' | 'request_return', params: Record<string, unknown>, number: string, summary_ar: string, summary_en: string) {
  if (ctx.proposals >= MAX_PROPOSALS) return { error: 'TOO_MANY_ACTIONS', note: 'Ask the customer to confirm the pending request first.' };
  ctx.proposals++;
  const { data, error } = await admin().from('agent_actions').insert({
    conversation_id: ctx.conversationId, user_id: ctx.userId, kind, params, summary_ar, summary_en,
  }).select('id').single();
  if (error) throw new Error(error.message);
  ui(ctx, { type: 'approval', id: data.id, kind, number, summary_ar, summary_en });
  return {
    status: 'awaiting_customer_approval',
    note: 'Nothing has changed yet. A confirmation card is shown to the customer; the request happens only if she presses Confirm. Tell her that, and do not say it is done.',
  };
}

export const TOOLS: Tool[] = [
  // ---------------- research (read) ----------------
  {
    ...base('search_products'), access: 'public', kind: 'read',
    async run(input, ctx) {
      let q = admin().from('products')
        .select('slug,name_ar,name_en,price,color_en,category_id,fit,product_variants(size,stock)')
        .eq('is_active', true).limit(8);
      if (input.category) q = q.eq('category_id', input.category);
      if (input.max_price) q = q.lte('price', input.max_price);
      if (input.query) {
        const words = String(input.query).replace(/[%,()]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 4);
        q = q.or(words.flatMap((w) => [`name_ar.ilike.%${w}%`, `name_en.ilike.%${w}%`, `color_ar.ilike.%${w}%`, `color_en.ilike.%${w}%`]).join(','));
      }
      const { data } = await q;
      (data ?? []).slice(0, 4).forEach((p: any) => ui(ctx, { type: 'product', slug: p.slug }));
      return (data ?? []).map((p: any) => ({
        slug: p.slug, name_ar: p.name_ar, name_en: p.name_en, price: p.price, color: p.color_en, category: p.category_id, fit: p.fit,
        in_stock: p.product_variants.filter((v: any) => v.stock > 0).map((v: any) => v.size),
      }));
    },
  },
  {
    ...base('size_advice'),
    description: base('size_advice').description + ' For a signed-in customer the saved body profile is used when height/weight are not given.',
    input_schema: { ...base('size_advice').input_schema, required: ['slug'] },
    access: 'public', kind: 'read',
    async run(input, ctx) {
      const db = admin();
      let body = input;
      if ((!input.height || !input.weight) && ctx.userId) {
        const { data } = await db.from('profiles').select('size_profile').eq('id', ctx.userId).maybeSingle();
        if (data?.size_profile?.height) body = { ...data.size_profile, ...Object.fromEntries(Object.entries(input).filter(([, v]) => v != null)) };
      }
      if (!body.height || !body.weight) return { error: 'NEED_HEIGHT_WEIGHT' };
      const { data: p } = await db.from('products').select('fit,fit_bias,category_id,product_variants(size,sort)').eq('slug', input.slug).maybeSingle();
      if (!p) return { error: 'unknown product' };
      const sizes = p.product_variants.sort((a: any, b: any) => a.sort - b.sort).map((v: any) => v.size);
      ui(ctx, { type: 'product', slug: input.slug });
      return recommendSize({ fit: p.fit, fit_bias: p.fit_bias, category: p.category_id, sizes }, body);
    },
  },
  {
    ...base('show_look'), access: 'public', kind: 'read',
    async run(input, ctx) {
      const { data } = await admin().from('looks').select('id,name_ar,name_en,why_ar,why_en,look_items(products(slug,name_ar,name_en,price))').eq('id', input.look).maybeSingle();
      if (data) ui(ctx, { type: 'look', id: data.id });
      return data ?? { error: 'unknown look' };
    },
  },
  {
    name: 'search_policy',
    description: 'Search the WD policy knowledge base (returns, exchanges, refunds, cancellation, shipping fees and times, payment, sizing guide, garment care, privacy, contact hours). ALWAYS use this before answering any policy question, and answer only from the passages returned.',
    input_schema: { type: 'object', properties: { query: { type: 'string', description: 'the question, in the customer\'s language' } }, required: ['query'] },
    access: 'public', kind: 'read',
    async run(input, ctx) {
      const hits = await retrieve(String(input.query ?? '').slice(0, 300), ctx.tracer);
      for (const h of hits) ui(ctx, { type: 'citation', doc_id: h.doc_id, title: h.title });
      if (!hits.length) return { passages: [], note: 'No policy covers this. Say you are not sure and suggest contacting the WD team.' };
      return { passages: hits.map((h) => ({ source: h.title, text: h.content })) };
    },
  },
  {
    name: 'track_order',
    description: 'Visitors only: look up an order by its number (like WD-1001) and the phone number used at checkout. Signed-in customers should use list_my_orders instead.',
    input_schema: base('track_order').input_schema,
    access: 'public', kind: 'read',
    async run(input, ctx) {
      const phone = ctx.channel === 'whatsapp' ? ctx.customerPhone : input.phone;
      if (!input.number || !phone) return { found: false, reason: 'need order number and phone' };
      const { data, error } = await admin().rpc('track_order', { p_number: String(input.number).toUpperCase(), p_phone: phone });
      if (error || !data) return { found: false };
      ui(ctx, { type: 'order', number: data.number });
      return { found: true, ...data };
    },
  },
  {
    name: 'list_my_orders',
    description: 'Signed-in customers: list the customer\'s own recent orders with status, items, total, courier, tracking number and delivery date. Use it for any question about "my order(s)".',
    input_schema: { type: 'object', properties: { number: { type: 'string', description: 'optional order number to show only that order' } } },
    access: 'user', kind: 'read',
    async run(input, ctx) {
      let q = admin().from('orders')
        .select('number,status,total,payment_method,payment_status,created_at,carrier,tracking_number,order_items(name_ar,name_en,size,quantity),order_events(status,created_at)')
        .eq('user_id', ctx.userId!).order('created_at', { ascending: false }).limit(10);
      if (input.number) q = q.eq('number', String(input.number).toUpperCase());
      const { data } = await q;
      (data ?? []).slice(0, 3).forEach((o: any) => ui(ctx, { type: 'order', number: o.number }));
      return {
        orders: (data ?? []).map((o: any) => ({
          number: o.number, status: o.status, total: o.total, payment: `${o.payment_method}/${o.payment_status}`,
          placed: o.created_at.slice(0, 10), delivered: deliveredAt(o)?.slice(0, 10) ?? null,
          carrier: o.carrier, tracking: o.tracking_number,
          items: o.order_items.map((i: any) => `${i.quantity}× ${ctx.locale === 'ar' ? i.name_ar : i.name_en} (${i.size})`),
        })),
      };
    },
  },
  // ---------------- memory ----------------
  {
    name: 'remember_preference',
    description: 'Signed-in customers: save something the customer EXPLICITLY asks WD to remember for next time (usual size, favourite or avoided colours, style, occasions). Never call it on your own initiative.',
    input_schema: {
      type: 'object',
      properties: { key: { type: 'string', enum: MEMORY_KEYS }, value: { type: 'string', description: 'short, in the customer\'s words' } },
      required: ['key', 'value'],
    },
    access: 'user', kind: 'memory',
    async run(input, ctx) {
      if (!MEMORY_KEYS.includes(input.key)) return { error: 'bad key' };
      const value = String(input.value ?? '').trim().slice(0, 300);
      if (!value) return { error: 'empty value' };
      const { error } = await admin().from('agent_memory').upsert({ user_id: ctx.userId, key: input.key, value, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
      return { saved: true, note: 'She can see and delete it in My account.' };
    },
  },
  // ---------------- actions (customer approves) ----------------
  {
    name: 'add_to_cart',
    description: 'Offer an "Add to bag" button for one product in one size. The customer adds it herself by pressing the button.',
    input_schema: { type: 'object', properties: { slug: { type: 'string' }, size: { type: 'string' } }, required: ['slug', 'size'] },
    access: 'public', kind: 'action',
    async run(input, ctx) {
      const { data: p } = await admin().from('products').select('slug,name_ar,name_en,price,product_variants(size,stock)').eq('slug', input.slug).eq('is_active', true).maybeSingle();
      if (!p) return { error: 'unknown product' };
      const v = p.product_variants.find((x: any) => x.size === String(input.size).toUpperCase());
      if (!v) return { error: 'size not offered', sizes: p.product_variants.map((x: any) => x.size) };
      if (v.stock <= 0) return { error: 'out of stock in this size', in_stock: p.product_variants.filter((x: any) => x.stock > 0).map((x: any) => x.size) };
      ui(ctx, { type: 'cart', slug: p.slug, size: v.size, name_ar: p.name_ar, name_en: p.name_en, price: p.price });
      return { status: 'button_shown', note: 'An Add to bag button is shown; she adds it herself.' };
    },
  },
  {
    name: 'cancel_order',
    description: 'Signed-in customers: prepare cancelling one of her own orders. Only orders that are pending_payment, awaiting_confirmation or confirmed can be cancelled. Nothing happens until she presses Confirm.',
    input_schema: { type: 'object', properties: { number: { type: 'string' }, reason: { type: 'string' } }, required: ['number'] },
    access: 'user', kind: 'action',
    async run(input, ctx) {
      const o = await myOrder(ctx, input.number);
      if (!o) return { error: 'ORDER_NOT_FOUND', note: 'No order with this number on her account.' };
      if (!['pending_payment', 'awaiting_confirmation', 'confirmed'].includes(o.status)) return { error: 'CANNOT_CANCEL', status: o.status, note: 'Only orders not yet being prepared can be cancelled.' };
      return propose(ctx, 'cancel_order', { order_id: o.id, reason: String(input.reason ?? '').slice(0, 200) }, o.number,
        `إلغاء الطلب ${o.number} (${o.total} جنيه)`, `Cancel order ${o.number} (${o.total} EGP)`);
    },
  },
  {
    name: 'request_return',
    description: `Signed-in customers: prepare a return (refund) or exchange request for a delivered order, within ${RETURN_DAYS} days of delivery. Check the policy with search_policy first. Nothing is sent until she presses Confirm; then WD staff review it.`,
    input_schema: {
      type: 'object',
      properties: {
        number: { type: 'string' },
        kind: { type: 'string', enum: ['return', 'exchange'] },
        reason: { type: 'string', description: 'why, and for an exchange the wanted size or colour' },
        items: { type: 'array', items: { type: 'string' }, description: 'item names, if not the whole order' },
      },
      required: ['number', 'kind', 'reason'],
    },
    access: 'user', kind: 'action',
    async run(input, ctx) {
      const o = await myOrder(ctx, input.number);
      if (!o) return { error: 'ORDER_NOT_FOUND' };
      if (o.status !== 'delivered') return { error: 'NOT_DELIVERED', status: o.status };
      const d = deliveredAt(o);
      if (!d || Date.now() - Date.parse(d) > RETURN_DAYS * 864e5) return { error: 'WINDOW_PASSED', delivered: d?.slice(0, 10) ?? null, days: RETURN_DAYS };
      const kind = input.kind === 'exchange' ? 'exchange' : 'return';
      const reason = String(input.reason ?? '').slice(0, 400);
      if (reason.length < 3) return { error: 'NEED_REASON' };
      const items = Array.isArray(input.items) ? input.items.slice(0, 10).map((s: unknown) => String(s).slice(0, 80)) : [];
      return propose(ctx, 'request_return', { order_id: o.id, kind, reason, items }, o.number,
        `${kind === 'exchange' ? 'طلب استبدال' : 'طلب استرجاع'} للطلب ${o.number}: ${reason}`,
        `${kind === 'exchange' ? 'Exchange' : 'Return'} request for ${o.number}: ${reason}`);
    },
  },
];

export const toolSpecs = (ctx: Pick<ToolCtx, 'userId' | 'channel'>) =>
  TOOLS.filter((t) => !(ctx.userId && t.name === 'track_order'))   // signed in: use list_my_orders
    .filter((t) => !(ctx.channel === 'whatsapp' && t.access === 'user'))
    .map(({ name, description, input_schema }) => ({ name, description, input_schema }));

// Permission guard + execution. Returns the result passed back to the model.
export async function runTool(name: string, input: Record<string, any>, ctx: ToolCtx) {
  const tool = TOOLS.find((t) => t.name === name);
  const t0 = Date.now();
  if (!tool) {
    ctx.tracer.span('guard', 'unknown_tool', { name }, { blocked: true }, false, 0);
    return { error: 'UNKNOWN_TOOL' };
  }
  if (tool.access === 'user' && !ctx.userId) {
    ctx.tracer.span('guard', 'sign_in_required', { tool: name }, { blocked: true }, false, 0);
    if (ctx.channel === 'web') ui(ctx, { type: 'signin' });
    return { error: 'SIGN_IN_REQUIRED', note: ctx.channel === 'whatsapp' ? 'Ask her to do this on the WD website while signed in.' : 'Ask her to sign in first; a sign-in button is shown.' };
  }
  try {
    const out = await tool.run(input ?? {}, ctx);
    ctx.tracer.span('tool', name, input, out, !(out as any)?.error, Date.now() - t0);
    return out;
  } catch (e) {
    ctx.tracer.span('tool', name, input, { error: String((e as Error).message ?? e) }, false, Date.now() - t0);
    return { error: 'TOOL_FAILED' };
  }
}

export const toolMeta = (name: string) => TOOLS.find((t) => t.name === name);
