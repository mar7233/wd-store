// Retrieval over the store knowledge base (kb_chunks): vector search + full-text search,
// merged with reciprocal rank fusion. Falls back to full-text only when embeddings are unavailable.
import { admin } from '../supa.ts';
import { embed, embeddingsAvailable } from './llm.ts';
import type { Tracer } from './tracer.ts';

export type Passage = { doc_id: string; title: string; content: string; score: number };

export const langOf = (s: string) => (/[؀-ۿ]/.test(s) ? 'ar' : 'en');

export async function retrieve(query: string, tracer: Tracer, k = 4): Promise<Passage[]> {
  const db = admin();
  const lang = langOf(query);
  const t = Date.now();
  const lists: Passage[][] = [];
  let vecError: string | null = null;

  if (embeddingsAvailable()) {
    try {
      const v = await embed(query, 'RETRIEVAL_QUERY');
      const { data, error } = await db.rpc('match_kb', { p_embedding: JSON.stringify(v), p_lang: lang, p_k: 6 });
      if (error) throw new Error(error.message);
      lists.push((data ?? []).filter((p: Passage) => p.score > 0.45));
    } catch (e) { vecError = String((e as Error).message ?? e); }
  }
  const { data: fts } = await db.rpc('kb_text_search', { p_query: query, p_lang: lang, p_k: 6 });
  lists.push(fts ?? []);

  // reciprocal rank fusion
  const fused = new Map<string, Passage & { rrf: number }>();
  for (const list of lists) {
    list.forEach((p, i) => {
      const key = p.doc_id + '|' + p.content.slice(0, 60);
      const cur = fused.get(key) ?? { ...p, rrf: 0 };
      cur.rrf += 1 / (60 + i);
      fused.set(key, cur);
    });
  }
  const out = [...fused.values()].sort((a, b) => b.rrf - a.rrf).slice(0, k)
    .map(({ rrf, ...p }) => ({ ...p, score: Math.round(rrf * 10000) / 10000 }));

  tracer.span('retrieval', 'kb_hybrid', { query, lang },
    { vector: lists.length > 1 ? lists[0].length : 'off', fts: (fts ?? []).length, vecError, hits: out.map((p) => p.doc_id) },
    true, Date.now() - t);
  return out;
}

// Embed every chunk that has no vector yet (or all of them with force). Used by the admin "Re-index" button.
export async function reindex(force = false) {
  if (!embeddingsAvailable()) return { ok: false, reason: 'NO_EMBEDDINGS' };
  const db = admin();
  let q = db.from('kb_chunks').select('id,title,content');
  if (!force) q = q.is('embedding', null);
  const { data, error } = await q.limit(200);
  if (error) return { ok: false, reason: error.message.includes('embedding') ? 'NO_VECTOR_EXTENSION' : error.message };
  let done = 0, lastError: string | null = null;
  const failed: number[] = [];
  for (const c of data ?? []) {
    try {
      const v = await embed(c.content, 'RETRIEVAL_DOCUMENT', c.title);
      const { error: e } = await db.from('kb_chunks').update({ embedding: JSON.stringify(v) }).eq('id', c.id);
      if (e) throw e;
      done++;
    } catch (e) { failed.push(c.id); lastError = String((e as Error)?.message ?? e).slice(0, 300); }
  }
  return { ok: failed.length === 0, embedded: done, failed: failed.length, total: (data ?? []).length, error: lastError };
}
