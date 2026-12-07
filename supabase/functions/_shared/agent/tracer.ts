// Tracing: every agent turn becomes one agent_traces row with ordered agent_spans
// (model calls, tool calls, guards, retrieval, review, compaction). Staff read them in the admin panel.
import { admin } from '../supa.ts';

export type SpanKind = 'llm' | 'tool' | 'guard' | 'review' | 'compact' | 'memory' | 'retrieval';
type Span = { seq: number; kind: SpanKind; name: string; input?: unknown; output?: unknown; ok: boolean; ms: number };

// Hide phone numbers and emails before anything is stored in a trace (dates like 2026-12-07 are kept).
export function redact(v: unknown): unknown {
  if (v == null) return v;
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  const clean = s
    .replace(/\+?\d[\d\s]{8,}\d/g, (m) => '•••' + m.replace(/\D/g, '').slice(-3))
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '•••@•••');
  const cut = clean.length > 4000 ? clean.slice(0, 4000) + '…' : clean;
  if (typeof v === 'string') return cut;
  try { return JSON.parse(cut); } catch (_) { return cut; }
}

export class Tracer {
  readonly id = crypto.randomUUID();
  private spans: Span[] = [];
  private t0 = Date.now();
  inTok = 0;
  outTok = 0;
  model = '';
  provider = '';

  span(kind: SpanKind, name: string, input: unknown, output: unknown, ok: boolean, ms: number) {
    this.spans.push({ seq: this.spans.length, kind, name, input: redact(input), output: redact(output), ok, ms: Math.round(ms) });
  }

  // Time an async step and record it as a span.
  async timed<T>(kind: SpanKind, name: string, input: unknown, fn: () => Promise<T>, view: (r: T) => unknown = (r) => r): Promise<T> {
    const t = Date.now();
    try {
      const r = await fn();
      this.span(kind, name, input, view(r), true, Date.now() - t);
      return r;
    } catch (e) {
      this.span(kind, name, input, { error: String((e as Error).message ?? e) }, false, Date.now() - t);
      throw e;
    }
  }

  get elapsed() { return Date.now() - this.t0; }
  get toolSpans() { return this.spans.filter((s) => s.kind === 'tool'); }

  async flush(row: {
    conversation_id?: string | null; user_id?: string | null; channel: string; question: string; answer: string;
    stop_reason: string; steps: number; tool_calls: number; reviewed: boolean; review_changed: boolean;
    error?: string | null; eval_run_id?: string | null;
  }) {
    const db = admin();
    const { error } = await db.from('agent_traces').insert({
      id: this.id, ...row, question: redact(row.question), answer: redact(row.answer),
      provider: this.provider, model: this.model, input_tokens: this.inTok, output_tokens: this.outTok, duration_ms: this.elapsed,
    });
    if (error) { console.error('trace insert', error.message); return; }
    if (this.spans.length) {
      const { error: e2 } = await db.from('agent_spans').insert(this.spans.map((s) => ({ ...s, trace_id: this.id })));
      if (e2) console.error('span insert', e2.message);
    }
  }
}
