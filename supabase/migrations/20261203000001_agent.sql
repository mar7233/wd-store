-- WD agent: conversations + compaction, long-term memory, actions that need the customer's approval,
-- return requests that need the admin's approval, knowledge base for RAG, tracing, and evals.
-- The agent edge function writes with the service role; customers and staff read through RLS.

-- ---------- conversations (short-term memory, compacted into a running summary) ----------
create table agent_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade,
  channel text not null default 'web' check (channel in ('web', 'whatsapp', 'mcp', 'eval')),
  summary text not null default '',                 -- compacted older turns
  summarized_upto bigint not null default 0,        -- agent_messages.id already folded into summary
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index agent_conversations_user on agent_conversations (user_id, updated_at desc);

create table agent_messages (
  id bigserial primary key,
  conversation_id uuid not null references agent_conversations on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(content) <= 6000),
  created_at timestamptz not null default now()
);
create index agent_messages_conv on agent_messages (conversation_id, id);

-- ---------- long-term memory: what the customer asked WD to remember ----------
create table agent_memory (
  user_id uuid not null references auth.users on delete cascade,
  key text not null check (key in ('size', 'favorite_colors', 'avoid_colors', 'style', 'occasions', 'notes')),
  value text not null check (length(value) between 1 and 300),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- ---------- actions proposed by the agent, executed only after the customer approves ----------
create table agent_actions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references agent_conversations on delete set null,
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('cancel_order', 'request_return')),
  params jsonb not null default '{}',
  summary_ar text not null,
  summary_en text not null,
  status text not null default 'pending' check (status in ('pending', 'executed', 'rejected', 'failed', 'expired')),
  result jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  decided_at timestamptz
);
create index agent_actions_user on agent_actions (user_id, created_at desc);

-- ---------- return / exchange requests: created by an approved action, decided by staff ----------
create table return_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('return', 'exchange')),
  reason text not null check (length(reason) between 3 and 500),
  items jsonb not null default '[]',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text,
  decided_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index return_requests_one_open on return_requests (order_id) where status = 'pending';

-- ---------- knowledge base for retrieval (RAG) ----------
create table kb_docs (
  id text primary key check (id ~ '^[a-z0-9-]{3,40}$'),
  title_ar text not null, title_en text not null,
  body_ar text not null, body_en text not null,
  updated_at timestamptz not null default now()
);
create table kb_chunks (
  id bigserial primary key,
  doc_id text not null references kb_docs on delete cascade,
  lang text not null check (lang in ('ar', 'en')),
  title text not null,
  content text not null,
  fts tsvector generated always as (to_tsvector('simple', title || ' ' || content)) stored
);
create index kb_chunks_fts on kb_chunks using gin (fts);

-- full-text fallback when embeddings are not available
create or replace function kb_text_search(p_query text, p_lang text, p_k int default 4)
returns table (doc_id text, title text, content text, score real)
language sql stable security definer set search_path = public as $$
  select c.doc_id, c.title, c.content,
         ts_rank(c.fts, websearch_to_tsquery('simple', p_query)) as score
    from kb_chunks c
   where c.lang = p_lang
     and c.fts @@ websearch_to_tsquery('simple', regexp_replace(p_query, '\s+', ' or ', 'g'))
   order by score desc
   limit least(greatest(p_k, 1), 8);
$$;

-- ---------- tracing ----------
create table agent_traces (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references agent_conversations on delete set null,
  user_id uuid references auth.users on delete set null,
  channel text not null,
  provider text, model text,
  question text,
  answer text,
  stop_reason text,
  steps int not null default 0,
  tool_calls int not null default 0,
  reviewed boolean not null default false,
  review_changed boolean not null default false,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  duration_ms int not null default 0,
  error text,
  eval_run_id uuid,
  created_at timestamptz not null default now()
);
create index agent_traces_at on agent_traces (created_at desc);

create table agent_spans (
  id bigserial primary key,
  trace_id uuid not null references agent_traces on delete cascade,
  seq int not null,
  kind text not null check (kind in ('llm', 'tool', 'guard', 'review', 'compact', 'memory', 'retrieval')),
  name text not null,
  input jsonb,
  output jsonb,
  ok boolean not null default true,
  ms int not null default 0
);
create index agent_spans_trace on agent_spans (trace_id, seq);

-- ---------- evals ----------
create table eval_cases (
  id text primary key,
  question text not null,
  locale text not null default 'ar',
  signed_in boolean not null default false,   -- run as a signed-in customer with no orders
  expect_tools text[] not null default '{}',  -- every one must be called
  forbid_tools text[] not null default '{}',  -- none may run successfully
  must_include_any text[] not null default '{}',
  must_not_include text[] not null default '{}',
  expect_action boolean,                      -- true: an approval card must be proposed; false: none
  check_grounded boolean not null default true,
  notes text
);
create table eval_runs (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  total int not null default 0,
  passed int not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  started_by uuid references auth.users on delete set null
);
create table eval_results (
  run_id uuid not null references eval_runs on delete cascade,
  case_id text not null references eval_cases on delete cascade,
  passed boolean not null,
  checks jsonb not null,
  answer text,
  tools text[] not null default '{}',
  trace_id uuid references agent_traces on delete set null,
  ms int,
  primary key (run_id, case_id)
);

-- ---------- row level security ----------
alter table agent_conversations enable row level security;
alter table agent_messages enable row level security;
alter table agent_memory enable row level security;
alter table agent_actions enable row level security;
alter table return_requests enable row level security;
alter table kb_docs enable row level security;
alter table kb_chunks enable row level security;
alter table agent_traces enable row level security;
alter table agent_spans enable row level security;
alter table eval_cases enable row level security;
alter table eval_runs enable row level security;
alter table eval_results enable row level security;

create policy "own conversations" on agent_conversations for select using (user_id = auth.uid() or is_admin());
create policy "own messages" on agent_messages for select using (
  exists (select 1 from agent_conversations c where c.id = conversation_id and (c.user_id = auth.uid() or is_admin())));
create policy "own memory read" on agent_memory for select using (user_id = auth.uid());
create policy "own memory delete" on agent_memory for delete using (user_id = auth.uid());
create policy "own actions" on agent_actions for select using (user_id = auth.uid() or is_admin());
create policy "own returns" on return_requests for select using (user_id = auth.uid() or is_admin());
create policy "kb public read" on kb_docs for select using (true);
create policy "kb staff write" on kb_docs for all using (is_admin()) with check (is_admin());
create policy "traces staff" on agent_traces for select using (is_admin());
create policy "spans staff" on agent_spans for select using (is_admin());
create policy "eval cases staff" on eval_cases for select using (is_admin());
create policy "eval runs staff" on eval_runs for select using (is_admin());
create policy "eval results staff" on eval_results for select using (is_admin());

revoke all on agent_conversations, agent_messages, agent_memory, agent_actions, return_requests,
  kb_docs, kb_chunks, agent_traces, agent_spans, eval_cases, eval_runs, eval_results from anon, authenticated;
grant select on agent_conversations, agent_messages, agent_actions, return_requests, agent_traces, agent_spans,
  eval_cases, eval_runs, eval_results to authenticated;
grant select, delete on agent_memory to authenticated;
grant select on kb_docs to anon, authenticated;
grant insert, update, delete on kb_docs to authenticated;
grant all on agent_conversations, agent_messages, agent_memory, agent_actions, return_requests, kb_docs, kb_chunks,
  agent_traces, agent_spans, eval_cases, eval_runs, eval_results to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------- human in the loop #1: the customer approves or rejects a proposed action ----------
create or replace function approve_agent_action(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a agent_actions; o orders; v_delivered timestamptz; v_req uuid; v_res jsonb;
begin
  select * into a from agent_actions where id = p_id for update;
  if not found or a.user_id is distinct from auth.uid() then raise exception 'NOT_FOUND'; end if;
  if a.status <> 'pending' then raise exception 'ACTION_CLOSED'; end if;
  if a.expires_at < now() then
    update agent_actions set status = 'expired', decided_at = now() where id = p_id;
    raise exception 'ACTION_EXPIRED';
  end if;

  select * into o from orders where id = (a.params ->> 'order_id')::uuid and user_id = auth.uid() for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if a.kind = 'cancel_order' then
    if o.status not in ('pending_payment', 'confirmed') then
      update agent_actions set status = 'failed', decided_at = now(), result = jsonb_build_object('error', 'TOO_LATE') where id = p_id;
      return jsonb_build_object('ok', false, 'error', 'TOO_LATE', 'number', o.number);
    end if;
    update orders set status = 'cancelled' where id = o.id;
    perform restock_order(o.id);
    insert into order_events (order_id, status, note, created_by)
      values (o.id, 'cancelled', 'Cancelled by the customer through the WD assistant', auth.uid());
    v_res := jsonb_build_object('ok', true, 'number', o.number, 'status', 'cancelled');

  elsif a.kind = 'request_return' then
    if o.status <> 'delivered' then
      update agent_actions set status = 'failed', decided_at = now(), result = jsonb_build_object('error', 'NOT_DELIVERED') where id = p_id;
      return jsonb_build_object('ok', false, 'error', 'NOT_DELIVERED', 'number', o.number);
    end if;
    select max(created_at) into v_delivered from order_events where order_id = o.id and status = 'delivered';
    if v_delivered is null or v_delivered < now() - interval '14 days' then
      update agent_actions set status = 'failed', decided_at = now(), result = jsonb_build_object('error', 'WINDOW_PASSED') where id = p_id;
      return jsonb_build_object('ok', false, 'error', 'WINDOW_PASSED', 'number', o.number);
    end if;
    insert into return_requests (order_id, user_id, kind, reason, items)
    values (o.id, auth.uid(), coalesce(a.params ->> 'kind', 'return'), coalesce(a.params ->> 'reason', 'Not specified'),
            coalesce(a.params -> 'items', '[]'::jsonb))
    returning id into v_req;
    v_res := jsonb_build_object('ok', true, 'number', o.number, 'request_id', v_req, 'status', 'pending_review');
  else
    raise exception 'UNKNOWN_ACTION';
  end if;

  update agent_actions set status = 'executed', decided_at = now(), result = v_res where id = p_id;
  return v_res;
exception when unique_violation then
  update agent_actions set status = 'failed', decided_at = now(), result = jsonb_build_object('error', 'ALREADY_REQUESTED') where id = p_id;
  return jsonb_build_object('ok', false, 'error', 'ALREADY_REQUESTED');
end $$;

create or replace function reject_agent_action(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update agent_actions set status = 'rejected', decided_at = now()
   where id = p_id and user_id = auth.uid() and status = 'pending';
$$;

-- ---------- human in the loop #2: staff decide return / exchange requests ----------
create or replace function admin_decide_return(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  update return_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         admin_note = left(p_note, 500), decided_by = auth.uid(), decided_at = now()
   where id = p_id and status = 'pending';
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;

-- ---------- evals: staff start a run; the agent function runs the cases in batches ----------
insert into settings (key, value)
values ('eval_token', to_jsonb(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')))
on conflict (key) do nothing;

create or replace function start_eval_run() returns uuid
language plpgsql security definer set search_path = public as $$
declare v_run uuid; v_url text; v_token text;
begin
  -- current_user is the owner inside SECURITY DEFINER, so check the caller's JWT role instead
  if not (is_admin() or coalesce(auth.jwt() ->> 'role', '') = 'service_role') then raise exception 'FORBIDDEN'; end if;
  if exists (select 1 from eval_runs where status = 'running' and started_at > now() - interval '15 minutes') then
    raise exception 'EVAL_RUNNING';
  end if;
  insert into eval_runs (total, started_by) select count(*), auth.uid() from eval_cases returning id into v_run;
  select value #>> '{}' into v_url from settings where key = 'functions_url';
  select value #>> '{}' into v_token from settings where key = 'eval_token';
  begin
    perform net.http_post(url := v_url || '/assistant/evals',
                          body := jsonb_build_object('run_id', v_run, 'token', v_token, 'offset', 0),
                          headers := '{"Content-Type":"application/json"}'::jsonb,
                          timeout_milliseconds := 5000);
  exception when others then
    update eval_runs set status = 'failed', finished_at = now() where id = v_run;
  end;
  return v_run;
end $$;

-- ---------- retention ----------
create or replace function purge_agent_data() returns void
language sql security definer set search_path = public as $$
  delete from agent_conversations where updated_at < now() - interval '90 days';
  delete from agent_traces where created_at < now() - interval '90 days' and eval_run_id is null;
  update agent_actions set status = 'expired' where status = 'pending' and expires_at < now();
$$;
do $do$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('purge-agent-data', '37 3 * * *', 'select purge_agent_data()');
  end if;
end $do$;

-- ---------- function privileges ----------
revoke execute on function approve_agent_action(uuid), reject_agent_action(uuid), admin_decide_return(uuid, boolean, text),
  start_eval_run(), kb_text_search(text, text, int), purge_agent_data() from public, anon;
grant execute on function approve_agent_action(uuid), reject_agent_action(uuid), admin_decide_return(uuid, boolean, text),
  start_eval_run() to authenticated;
revoke execute on function kb_text_search(text, text, int), purge_agent_data() from authenticated;
grant execute on function kb_text_search(text, text, int) to service_role;

-- ---------- vector search (pgvector is available on Supabase; skipped where it is not installed) ----------
do $do$ begin
  if exists (select 1 from pg_available_extensions where name = 'vector') then
    create extension if not exists vector with schema extensions;
    execute 'alter table kb_chunks add column if not exists embedding extensions.vector(768)';
    execute $f$
      create or replace function match_kb(p_embedding extensions.vector, p_lang text, p_k int default 4)
      returns table (doc_id text, title text, content text, score real)
      language sql stable security definer set search_path = public, extensions as $q$
        select c.doc_id, c.title, c.content, (1 - (c.embedding <=> p_embedding))::real as score
          from kb_chunks c
         where c.lang = p_lang and c.embedding is not null
         order by c.embedding <=> p_embedding
         limit least(greatest(p_k, 1), 8);
      $q$ $f$;
    execute 'revoke execute on function match_kb(extensions.vector, text, int) from public, anon, authenticated';
    execute 'grant execute on function match_kb(extensions.vector, text, int) to service_role';
  end if;
end $do$;
