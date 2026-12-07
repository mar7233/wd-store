-- Arabic-aware keyword retrieval. The 'simple' text-search config does not handle Arabic prefixes
-- (ل، ب، و، ال...) or spelling variants, so "لاسترجاع" never matched "استرجاعها" (found by the evals).
-- Keyword search now normalises both sides, strips common prefixes from query words and matches stems,
-- combined with the full-text rank. Vector search (embeddings) still runs alongside it in the agent.

create or replace function kb_norm(t text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(
           translate(lower(coalesce(t, '')), 'أإآٱىة٠١٢٣٤٥٦٧٨٩ـ', 'اااايه0123456789'),
           '[ً-ْٰ]', '', 'g');
$$;

create or replace function kb_text_search(p_query text, p_lang text, p_k int default 4)
returns table (doc_id text, title text, content text, score real)
language sql stable security definer set search_path = public as $$
  with words as (
    -- strip common Arabic prefixes and suffixes; matching is by substring, so a shorter stem still matches
    select distinct regexp_replace(regexp_replace(w, '^(وال|بال|فال|كال|لل|ال|و|ب|ل|ف)', ''), '(ها|ات|ون|ين|يه|ه|ا)$', '') as stem
      from regexp_split_to_table(kb_norm(p_query), '[^[:alnum:]]+') as w
     where length(w) >= 3
  ), stems as (
    select stem from words
     where length(stem) >= 3
       and stem not in ('the', 'and', 'how', 'what', 'can', 'you', 'for', 'with', 'are', 'does', 'have', 'many', 'much', 'this', 'that', 'your', 'from')
  ), scored as (
    select c.doc_id, c.title, c.content,
           (select count(*) from stems s where kb_norm(c.title || ' ' || c.content) like '%' || s.stem || '%')::real
           + ts_rank(c.fts, websearch_to_tsquery('simple', regexp_replace(p_query, '\s+', ' or ', 'g'))) as score
      from kb_chunks c
     where c.lang = p_lang
  )
  select doc_id, title, content, score from scored
   where score > 0
   order by score desc
   limit least(greatest(p_k, 1), 8);
$$;

revoke execute on function kb_text_search(text, text, int) from public, anon, authenticated;
grant execute on function kb_text_search(text, text, int) to service_role;
