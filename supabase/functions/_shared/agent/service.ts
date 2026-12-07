// One customer turn, end to end: identity -> conversation + memory -> agent loop -> save -> trace -> compaction.
import { admin, alert } from '../supa.ts';
import { runAgent } from './agent.ts';
import { compactIfNeeded, loadMemory, openConversation, saveTurn } from './memory.ts';
import type { UiAction } from './tools.ts';

// Verified user id from the request's bearer token, or null for visitors (anon key or no token).
export async function userFromRequest(req: Request): Promise<string | null> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token || token === Deno.env.get('SUPABASE_ANON_KEY')) return null;
  const { data, error } = await admin().auth.getUser(token);
  return error || !data?.user ? null : data.user.id;
}

// Run background work after the response is sent (falls back to awaiting it outside Supabase).
export function later(p: Promise<unknown>) {
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(p.catch((e) => console.error(e)));
  else p.catch((e) => console.error(e));
}

export type TurnResult = { text: string; actions: UiAction[]; conversation_id: string; trace_id: string; stop_reason: string };

export async function chatTurn(opts: {
  userId: string | null; conversationId: string | null; message: string; locale: 'ar' | 'en';
  channel: 'web' | 'mcp' | 'eval'; evalRunId?: string | null; background?: boolean;
}): Promise<TurnResult & { toolLog: { name: string; ok: boolean; result: unknown }[] }> {
  const convo = await openConversation(opts.conversationId, opts.userId, opts.channel);
  const memory = await loadMemory(opts.userId);
  let out;
  try {
    out = await runAgent({
      history: convo.history, message: opts.message, summary: convo.summary, memory,
      ctx: { locale: opts.locale, channel: opts.channel, userId: opts.userId, conversationId: convo.id },
    });
  } catch (e) {
    await alert(`agent-${opts.channel}`, String((e as Error).message ?? e));
    throw e;
  }
  const finish = async () => {
    await saveTurn(convo.id, opts.message, out.text);
    await compactIfNeeded(convo.id, out.trace);
    await out.trace.flush({
      conversation_id: convo.id, user_id: opts.userId, channel: opts.channel, question: opts.message, answer: out.text,
      stop_reason: out.stopReason, steps: out.steps, tool_calls: out.toolCalls, reviewed: out.reviewed,
      review_changed: out.reviewChanged, eval_run_id: opts.evalRunId ?? null,
    });
  };
  if (opts.background === false) await finish(); else later(finish());
  return {
    text: out.text, actions: out.actions, conversation_id: convo.id, trace_id: out.trace.id,
    stop_reason: out.stopReason, toolLog: out.toolLog,
  };
}
