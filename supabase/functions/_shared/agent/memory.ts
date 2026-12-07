// Memory.
//   Short-term: the conversation lives in agent_messages; only the latest turns are sent to the model.
//   Compaction: once a conversation grows past KEEP_RECENT + COMPACT_BATCH messages, the older ones are folded
//               into agent_conversations.summary by a cheap model and the summary is sent instead.
//   Long-term: agent_memory rows the customer asked WD to remember, injected into the system prompt.
import { admin } from '../supa.ts';
import { complete, type ChatMsg } from './llm.ts';
import type { Tracer } from './tracer.ts';

const KEEP_RECENT = 10;
const COMPACT_BATCH = 6;

export type Conversation = { id: string; summary: string; history: ChatMsg[] };

// Load (or create) a conversation the caller is allowed to use.
// Signed-in: must be hers (a visitor conversation is adopted when she signs in). Visitor: only visitor conversations.
export async function openConversation(id: string | null, userId: string | null, channel: string): Promise<Conversation> {
  const db = admin();
  if (id && /^[0-9a-f-]{36}$/i.test(id)) {
    const { data: c } = await db.from('agent_conversations').select('id,user_id,summary,summarized_upto').eq('id', id).maybeSingle();
    if (c && (c.user_id === userId || (c.user_id === null && userId))) {
      if (c.user_id === null && userId) await db.from('agent_conversations').update({ user_id: userId }).eq('id', c.id);
      const { data: rows } = await db.from('agent_messages').select('role,content')
        .eq('conversation_id', c.id).gt('id', c.summarized_upto).order('id', { ascending: false }).limit(KEEP_RECENT + COMPACT_BATCH);
      return { id: c.id, summary: c.summary, history: (rows ?? []).reverse() as ChatMsg[] };
    }
  }
  const { data, error } = await db.from('agent_conversations').insert({ user_id: userId, channel }).select('id').single();
  if (error) throw new Error(error.message);
  return { id: data.id, summary: '', history: [] };
}

export async function saveTurn(conversationId: string, user: string, assistant: string) {
  const db = admin();
  await db.from('agent_messages').insert([
    { conversation_id: conversationId, role: 'user', content: user.slice(0, 6000) },
    { conversation_id: conversationId, role: 'assistant', content: (assistant || '…').slice(0, 6000) },
  ]);
  await db.from('agent_conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversationId);
}

// Fold the oldest unsummarised messages into the running summary when there are too many.
export async function compactIfNeeded(conversationId: string, tracer: Tracer) {
  const db = admin();
  const { data: c } = await db.from('agent_conversations').select('summary,summarized_upto').eq('id', conversationId).single();
  if (!c) return;
  const { data: rows } = await db.from('agent_messages').select('id,role,content')
    .eq('conversation_id', conversationId).gt('id', c.summarized_upto).order('id');
  if (!rows || rows.length <= KEEP_RECENT + COMPACT_BATCH) return;
  const old = rows.slice(0, rows.length - KEEP_RECENT);
  const transcript = old.map((m) => `${m.role === 'user' ? 'Customer' : 'WD'}: ${m.content}`).join('\n').slice(0, 12000);
  const t = Date.now();
  try {
    const r = await complete(
      'You maintain the running summary of a customer-service chat for a fashion store. Merge the previous summary with the new messages. ' +
      'Keep only what matters later: what she wants, sizes, products and looks discussed, order numbers and their status, requests prepared and whether she confirmed them, open questions. ' +
      'Do not include phone numbers, emails or addresses. Write at most 120 words, in the language of the chat.',
      `Previous summary:\n${c.summary || '(none)'}\n\nNew messages:\n${transcript}`,
      { maxTokens: 400 },
    );
    if (!r.text) return;
    await db.from('agent_conversations').update({ summary: r.text.slice(0, 2000), summarized_upto: old[old.length - 1].id }).eq('id', conversationId);
    tracer.span('compact', 'summarize', { messages: old.length }, { summary_chars: r.text.length, model: r.model }, true, Date.now() - t);
  } catch (e) {
    tracer.span('compact', 'summarize', { messages: old.length }, { error: String((e as Error).message) }, false, Date.now() - t);
  }
}

// Long-term memory and saved body profile of a signed-in customer.
export async function loadMemory(userId: string | null) {
  if (!userId) return { facts: [] as { key: string; value: string }[], profile: null as any };
  const db = admin();
  const [{ data: facts }, { data: prof }] = await Promise.all([
    db.from('agent_memory').select('key,value').eq('user_id', userId),
    db.from('profiles').select('full_name,size_profile').eq('id', userId).maybeSingle(),
  ]);
  return { facts: facts ?? [], profile: prof };
}
