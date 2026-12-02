-- WhatsApp bot conversation log (used as short-term memory by the whatsapp-webhook function).
-- Only the service role reads or writes it: RLS on, no policies.
create table if not exists wa_messages (
  id bigint generated always as identity primary key,
  wa_id text not null check (wa_id ~ '^[0-9]{8,15}$'),
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(content) <= 4000),
  provider_id text unique,               -- Meta message id: each incoming message is handled once
  created_at timestamptz not null default now()
);
create index if not exists wa_messages_wa_id_created on wa_messages (wa_id, created_at desc);
alter table wa_messages enable row level security;
revoke all on wa_messages from anon, authenticated;
grant all on wa_messages to service_role;

-- privacy: keep bot conversations for 30 days only
create or replace function purge_wa_messages() returns void
language sql security definer set search_path = public as $$
  delete from wa_messages where created_at < now() - interval '30 days';
$$;
revoke all on function purge_wa_messages() from public, anon, authenticated;

-- schedule only where pg_cron is installed (it is on Supabase)
do $do$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('purge-wa-messages', '23 3 * * *', 'select purge_wa_messages()');
  end if;
end $do$;
