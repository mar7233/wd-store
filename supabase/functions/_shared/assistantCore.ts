// Compatibility entry for the WhatsApp bot: runs the same WD agent (tools, limits, review, tracing)
// on a WhatsApp history. WhatsApp senders are not signed in, so only public tools are available and
// order tracking is locked to the sender's own phone number.
import { llmConfigured } from './agent/llm.ts';
import { runAgent } from './agent/agent.ts';
import { later } from './agent/service.ts';

export type Msg = { role: 'user' | 'assistant'; content: string };
export type Ctx = { locale: string; channel: 'web' | 'whatsapp'; customerPhone?: string };

export const assistantConfigured = llmConfigured;

export async function runAssistant(history: Msg[], ctx: Ctx, decorate: (r: any) => any = (r) => r) {
  const msgs = history.slice(-12).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, 2000) })) as Msg[];
  const last = msgs.pop();
  if (!last || last.role !== 'user') return { text: '', actions: [] };
  const out = await runAgent({
    history: msgs, message: last.content,
    ctx: { locale: ctx.locale === 'en' ? 'en' : 'ar', channel: 'whatsapp', userId: null, conversationId: null, customerPhone: ctx.customerPhone },
    decorate: (_name, r) => decorate(r),
  });
  later(out.trace.flush({
    channel: 'whatsapp', question: last.content, answer: out.text, stop_reason: out.stopReason, steps: out.steps,
    tool_calls: out.toolCalls, reviewed: out.reviewed, review_changed: out.reviewChanged,
  }));
  return { text: out.text, actions: out.actions };
}
