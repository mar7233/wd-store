// Shared assistant engine for the site chat and the WhatsApp bot.
// Provider: Gemini when GEMINI_API_KEY is set (free tier on Flash models), otherwise Claude (ANTHROPIC_API_KEY).
// Optional secrets: GEMINI_MODEL (default gemini-3.5-flash), ASSISTANT_MODEL (Claude model id).
import { admin, alert } from './supa.ts';
import { TOOLS, systemPrompt } from './assistantSpec.js';
import { recommendSize } from './sizeAdvisor.js';

export type Msg = { role: 'user' | 'assistant'; content: string };
export type Ctx = { locale: string; channel: 'web' | 'whatsapp'; customerPhone?: string };

// Run one tool against the database. On WhatsApp the order lookup always uses the sender's own number,
// so a customer can only see her own orders.
export async function runTool(name: string, input: Record<string, any>, actions: any[], ctx: Ctx) {
  const db = admin();
  switch (name) {
    case 'track_order': {
      const phone = ctx.channel === 'whatsapp' ? ctx.customerPhone : input.phone;
      if (!input.number || !phone) return { found: false, reason: 'need order number and phone' };
      const { data, error } = await db.rpc('track_order', { p_number: String(input.number).toUpperCase(), p_phone: phone });
      if (error || !data) return { found: false };
      actions.push({ type: 'order', number: data.number });
      return { found: true, ...data };
    }
    case 'search_products': {
      let q = db.from('products')
        .select('slug,name_ar,name_en,price,color_en,category_id,fit,product_variants(size,stock)')
        .eq('is_active', true).limit(8);
      if (input.category) q = q.eq('category_id', input.category);
      if (input.max_price) q = q.lte('price', input.max_price);
      if (input.query) {
        const words = String(input.query).replace(/[%,()]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 4);
        q = q.or(words.flatMap((w) => [`name_ar.ilike.%${w}%`, `name_en.ilike.%${w}%`, `color_ar.ilike.%${w}%`, `color_en.ilike.%${w}%`]).join(','));
      }
      const { data } = await q;
      (data ?? []).slice(0, 4).forEach((p: any) => actions.push({ type: 'product', slug: p.slug }));
      return (data ?? []).map((p: any) => ({
        slug: p.slug, name_ar: p.name_ar, name_en: p.name_en, price: p.price, color: p.color_en, category: p.category_id,
        in_stock: p.product_variants.filter((v: any) => v.stock > 0).map((v: any) => v.size),
      }));
    }
    case 'size_advice': {
      const { data: p } = await db.from('products').select('fit,fit_bias,category_id,product_variants(size,sort)').eq('slug', input.slug).single();
      if (!p) return { error: 'unknown product' };
      const sizes = p.product_variants.sort((a: any, b: any) => a.sort - b.sort).map((v: any) => v.size);
      actions.push({ type: 'product', slug: input.slug });
      return recommendSize({ fit: p.fit, fit_bias: p.fit_bias, category: p.category_id, sizes }, input);
    }
    case 'show_look': {
      const { data } = await db.from('looks').select('id,name_ar,name_en,why_ar,why_en,look_items(products(slug,name_ar,name_en,price))').eq('id', input.look).single();
      if (data) actions.push({ type: 'look', id: data.id });
      return data ?? { error: 'unknown look' };
    }
  }
  return { error: 'unknown tool' };
}

function prompt(ctx: Ctx) {
  let p = systemPrompt(ctx.locale);
  if (ctx.channel === 'whatsapp') {
    p += `\nChannel: WhatsApp. Write plain text (no markdown tables or headings), at most about 6 short lines.
- The customer's phone number is already known, so for order questions ask only for the order number (like WD-1001).
- When you mention a product, include its link exactly as given in the tool result field "link" if present.`;
  }
  return p;
}

// ---------- Gemini ----------
// Convert the JSON-schema tool definitions to Gemini function declarations (uppercase OpenAPI types).
function toGeminiSchema(s: any): any {
  if (!s || typeof s !== 'object') return s;
  const out: any = {};
  if (s.type) out.type = String(s.type).toUpperCase();
  if (s.description) out.description = s.description;
  if (s.enum) out.enum = s.enum;
  if (s.required) out.required = s.required;
  if (s.properties) out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
  return out;
}
const GEMINI_TOOLS = [{ functionDeclarations: TOOLS.map((t: any) => ({ name: t.name, description: t.description, parameters: toGeminiSchema(t.input_schema) })) }];

// Models tried in order. Free-tier Flash models are often overloaded (HTTP 503) or rate limited (429),
// so on those errors the next model is tried. GEMINI_MODEL can override the list (comma separated).
const GEMINI_MODELS = (Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash,gemini-3.5-flash-lite,gemini-2.5-flash,gemini-2.5-flash-lite')
  .split(',').map((m) => m.trim()).filter(Boolean);
const RETRYABLE = new Set([404, 429, 500, 503, 504]);

async function geminiCall(model: string, body: unknown) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY')!, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  });
  const out = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, out };
}

async function runGemini(messages: Msg[], ctx: Ctx, actions: any[], decorate: (r: any) => any) {
  const contents: any[] = messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  let model = ''; // fixed after the first successful call (thought signatures belong to one model)
  for (let round = 0; round < 5; round++) {
    const body = {
      systemInstruction: { parts: [{ text: prompt(ctx) }] },
      contents,
      tools: GEMINI_TOOLS,
      generationConfig: { maxOutputTokens: 1024, temperature: 0.6 },
    };
    let out: any = null;
    const candidates = model ? [model] : GEMINI_MODELS;
    const errors: string[] = [];
    for (const m of candidates) {
      let r;
      try { r = await geminiCall(m, body); } catch (e) { errors.push(`${m}: ${(e as Error).name}`); continue; }
      if (r.ok) { model = m; out = r.out; break; }
      errors.push(`${m}: HTTP ${r.status} ${r.out?.error?.message ?? ''}`.slice(0, 160));
      if (!RETRYABLE.has(r.status)) break;
    }
    if (!out) throw new Error(`Gemini failed: ${errors.join(' | ')}`.slice(0, 600));
    const content = out?.candidates?.[0]?.content;
    if (!content?.parts) return '';
    // keep the model turn unchanged (it may carry thought signatures that Gemini needs back)
    contents.push(content);
    const calls = content.parts.filter((p: any) => p.functionCall);
    if (!calls.length) return content.parts.filter((p: any) => p.text && !p.thought).map((p: any) => p.text).join('\n').trim();
    const responses = [];
    for (const c of calls) {
      let result;
      try { result = decorate(await runTool(c.functionCall.name, c.functionCall.args ?? {}, actions, ctx)); } catch (e) { console.error(e); result = { error: 'tool failed' }; }
      responses.push({ functionResponse: { name: c.functionCall.name, response: { result } } });
    }
    contents.push({ role: 'user', parts: responses });
  }
  return '';
}

// ---------- Claude ----------
async function runClaude(messages: Msg[], ctx: Ctx, actions: any[], decorate: (r: any) => any) {
  const model = Deno.env.get('ASSISTANT_MODEL') ?? 'claude-haiku-5-5';
  const convo: any[] = messages.map((m) => ({ role: m.role, content: m.content }));
  for (let round = 0; round < 5; round++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': Deno.env.get('ANTHROPIC_API_KEY')!, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 700, system: prompt(ctx), tools: TOOLS, messages: convo }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Claude HTTP ${res.status}`);
    convo.push({ role: 'assistant', content: out.content });
    const calls = out.content.filter((c: any) => c.type === 'tool_use');
    if (out.stop_reason !== 'tool_use' || !calls.length) return out.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n').trim();
    const results = [];
    for (const c of calls) {
      let result;
      try { result = decorate(await runTool(c.name, c.input ?? {}, actions, ctx)); } catch (e) { console.error(e); result = { error: 'tool failed' }; }
      results.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(result) });
    }
    convo.push({ role: 'user', content: results });
  }
  return '';
}

export const assistantConfigured = () => !!(Deno.env.get('GEMINI_API_KEY') || Deno.env.get('ANTHROPIC_API_KEY'));

// Run the assistant on a conversation. Returns the reply text and UI actions.
// decorate lets a channel add fields to tool results (e.g. product links on WhatsApp).
export async function runAssistant(history: Msg[], ctx: Ctx, decorate: (r: any) => any = (r) => r) {
  const messages = history.slice(-12).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, 2000) })) as Msg[];
  while (messages.length && messages[0].role !== 'user') messages.shift();
  if (!messages.length) return { text: '', actions: [] };
  const actions: any[] = [];
  try {
    const text = Deno.env.get('GEMINI_API_KEY')
      ? await runGemini(messages, ctx, actions, decorate)
      : await runClaude(messages, ctx, actions, decorate);
    return { text, actions };
  } catch (e) {
    await alert(`assistant-${ctx.channel}`, String((e as Error).message ?? e));
    throw e;
  }
}
