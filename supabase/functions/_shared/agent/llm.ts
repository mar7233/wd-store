// Model adapters. One tool-calling "session" interface over Gemini and Claude, a single-shot completion
// for small jobs (review, compaction, eval judging) and text embeddings for retrieval.
// Provider: Gemini when GEMINI_API_KEY is set (free tier), otherwise Claude (ANTHROPIC_API_KEY).

export type ToolSpec = { name: string; description: string; input_schema: any };
export type Call = { id: string; name: string; args: Record<string, any> };
export type StepOut = { text: string; calls: Call[]; model: string; inTok: number; outTok: number; fallbacks?: string[] };
export type ChatMsg = { role: 'user' | 'assistant'; content: string };

export interface Session {
  provider: 'gemini' | 'claude';
  step(opts?: { noTools?: boolean }): Promise<StepOut>;
  addResults(results: { call: Call; result: unknown }[]): void;
}

const env = (k: string) => Deno.env.get(k) ?? '';
export const useGemini = () => !!env('GEMINI_API_KEY');
export const llmConfigured = () => !!(env('GEMINI_API_KEY') || env('ANTHROPIC_API_KEY'));

// ---------- Gemini ----------
// Lite first (answers in about a second), tried twice because free-tier 503s are usually momentary, then Flash,
// which thinks before answering and needs a longer timeout. The 2.5 models are closed to new Gemini accounts.
const MAIN_MODELS = (env('GEMINI_MODEL') || 'gemini-3.5-flash-lite,gemini-3.5-flash-lite,gemini-3.5-flash')
  .split(',').map((m) => m.trim()).filter(Boolean);
const LITE_MODELS = (env('GEMINI_LITE_MODEL') || 'gemini-3.5-flash-lite,gemini-3.5-flash-lite,gemini-3.5-flash')
  .split(',').map((m) => m.trim()).filter(Boolean);
const RETRYABLE = new Set([404, 429, 500, 503, 504]);

async function geminiPost(model: string, method: string, body: unknown, timeoutMs = model.includes('lite') ? 12000 : 30000) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:${method}`, {
    method: 'POST',
    headers: { 'x-goog-api-key': env('GEMINI_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  return { ok: res.ok, status: res.status, out: await res.json().catch(() => ({})) as any };
}

// Try each model until one answers; returns the model that worked.
async function geminiGenerate(models: string[], body: unknown) {
  const errors: string[] = [];
  // A model pinned mid-conversation cannot be swapped, so it gets two more tries with a short back-off.
  const tries = models.length === 1 ? [models[0], models[0], models[0]] : models;
  for (const [i, m] of tries.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1200 * i));
    let r;
    try { r = await geminiPost(m, 'generateContent', body); } catch (e) { errors.push(`${m}: ${(e as Error).name}`); continue; }
    if (r.ok) return { model: m, out: r.out, errors };
    errors.push(`${m}: HTTP ${r.status} ${r.out?.error?.message ?? ''}`.slice(0, 160));
    if (!RETRYABLE.has(r.status)) break;
  }
  throw new Error(`Gemini failed: ${errors.join(' | ')}`.slice(0, 600));
}

// JSON schema -> Gemini OpenAPI subset (uppercase types)
function gSchema(s: any): any {
  if (!s || typeof s !== 'object') return s;
  const out: any = {};
  if (s.type) out.type = String(s.type).toUpperCase();
  if (s.description) out.description = s.description;
  if (s.enum) out.enum = s.enum;
  if (s.required) out.required = s.required;
  if (s.items) out.items = gSchema(s.items);
  if (s.properties) out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, gSchema(v)]));
  return out;
}

function geminiSession(system: string, messages: ChatMsg[], tools: ToolSpec[]): Session {
  const contents: any[] = messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const decl = [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parameters: gSchema(t.input_schema) })) }];
  let pinned = ''; // thought signatures belong to one model, so keep the model fixed after the first call
  let n = 0;
  return {
    provider: 'gemini',
    async step(opts = {}) {
      const body: any = {
        systemInstruction: { parts: [{ text: system }] },
        contents,
        generationConfig: { maxOutputTokens: 1024, temperature: 0.4 },
      };
      if (tools.length) {
        body.tools = decl;
        if (opts.noTools) body.toolConfig = { functionCallingConfig: { mode: 'NONE' } };
      }
      const { model, out, errors } = await geminiGenerate(pinned ? [pinned] : MAIN_MODELS, body);
      pinned = model;
      const content = out?.candidates?.[0]?.content ?? { role: 'model', parts: [] };
      content.parts ??= [];
      contents.push(content); // unchanged: it may carry thought signatures Gemini needs back
      const calls = content.parts.filter((p: any) => p.functionCall)
        .map((p: any) => ({ id: `g${n++}`, name: p.functionCall.name, args: p.functionCall.args ?? {} }));
      const text = content.parts.filter((p: any) => p.text && !p.thought).map((p: any) => p.text).join('\n').trim();
      const u = out?.usageMetadata ?? {};
      return { text, calls, model, inTok: u.promptTokenCount ?? 0, outTok: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0), fallbacks: errors };
    },
    addResults(results) {
      contents.push({
        role: 'user',
        parts: results.map(({ call, result }) => ({ functionResponse: { name: call.name, response: { result } } })),
      });
    },
  };
}

// ---------- Claude ----------
const CLAUDE_MODEL = () => env('ASSISTANT_MODEL') || 'claude-haiku-5-5';

async function claudePost(body: unknown) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': env('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const out = await res.json().catch(() => ({})) as any;
  if (!res.ok) throw new Error(`Claude HTTP ${res.status} ${out?.error?.message ?? ''}`.slice(0, 300));
  return out;
}

function claudeSession(system: string, messages: ChatMsg[], tools: ToolSpec[]): Session {
  const convo: any[] = messages.map((m) => ({ role: m.role, content: m.content }));
  return {
    provider: 'claude',
    async step(opts = {}) {
      const body: any = { model: CLAUDE_MODEL(), max_tokens: 900, system, messages: convo };
      if (tools.length) {
        body.tools = tools;
        if (opts.noTools) body.tool_choice = { type: 'none' };
      }
      const out = await claudePost(body);
      convo.push({ role: 'assistant', content: out.content });
      const calls = (out.content ?? []).filter((c: any) => c.type === 'tool_use').map((c: any) => ({ id: c.id, name: c.name, args: c.input ?? {} }));
      const text = (out.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n').trim();
      return { text, calls, model: out.model ?? CLAUDE_MODEL(), inTok: out.usage?.input_tokens ?? 0, outTok: out.usage?.output_tokens ?? 0 };
    },
    addResults(results) {
      convo.push({
        role: 'user',
        content: results.map(({ call, result }) => ({ type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(result) })),
      });
    },
  };
}

export const openSession = (system: string, messages: ChatMsg[], tools: ToolSpec[]): Session =>
  useGemini() ? geminiSession(system, messages, tools) : claudeSession(system, messages, tools);

// ---------- single-shot completion (cheap model) ----------
export async function complete(system: string, user: string, opts: { json?: boolean; maxTokens?: number } = {}) {
  const max = opts.maxTokens ?? 600;
  if (useGemini()) {
    const { model, out } = await geminiGenerate(LITE_MODELS, {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { maxOutputTokens: max, temperature: 0, ...(opts.json ? { responseMimeType: 'application/json' } : {}) },
    });
    const text = (out?.candidates?.[0]?.content?.parts ?? []).filter((p: any) => p.text && !p.thought).map((p: any) => p.text).join('').trim();
    return { text, model, inTok: out?.usageMetadata?.promptTokenCount ?? 0, outTok: out?.usageMetadata?.candidatesTokenCount ?? 0 };
  }
  const out = await claudePost({ model: CLAUDE_MODEL(), max_tokens: max, system, messages: [{ role: 'user', content: user }] });
  const text = (out.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('').trim();
  return { text, model: out.model, inTok: out.usage?.input_tokens ?? 0, outTok: out.usage?.output_tokens ?? 0 };
}

// Parse a JSON object out of a model reply (tolerates code fences and surrounding text).
export function parseJson(text: string): any {
  const s = text.replace(/```(json)?/g, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch (_) { return null; }
}

// ---------- embeddings (Gemini only; retrieval falls back to full-text search without them) ----------
export const EMBED_DIM = 768;
export const embeddingsAvailable = () => useGemini();

export async function embed(text: string, task: 'RETRIEVAL_QUERY' | 'RETRIEVAL_DOCUMENT', title?: string): Promise<number[]> {
  const model = env('GEMINI_EMBED_MODEL') || 'gemini-embedding-001';
  const r = await geminiPost(model, 'embedContent', {
    model: `models/${model}`,
    content: { parts: [{ text: text.slice(0, 6000) }] },
    // top-level fields: accepted by every Gemini embedding model on v1beta
    taskType: task, outputDimensionality: EMBED_DIM, ...(title && task === 'RETRIEVAL_DOCUMENT' ? { title } : {}),
  }, 15000);
  const v: number[] | undefined = r.out?.embedding?.values;
  if (!r.ok || !v?.length) throw new Error(`embed failed: HTTP ${r.status} ${r.out?.error?.message ?? ''}`.slice(0, 200));
  // truncated (non-default size) vectors must be re-normalised for cosine distance
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}
