-- Call the notify-whatsapp edge function for every new order event (pg_net, async, never blocks the order).
-- Set the functions base URL once:  update settings set value = '"https://<ref>.supabase.co/functions/v1"' where key = 'functions_url';
do $$ begin create extension if not exists pg_net; exception when others then raise notice 'pg_net not available: %', sqlerrm; end $$;

insert into settings (key, value) values ('functions_url', '""') on conflict (key) do nothing;

create or replace function notify_order_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_url text := (select value #>> '{}' from settings where key = 'functions_url');
begin
  if coalesce(v_url, '') <> '' then
    begin
      perform net.http_post(
        url := v_url || '/notify-whatsapp',
        body := jsonb_build_object('event_id', new.id),
        headers := '{"Content-Type": "application/json"}'::jsonb,
        timeout_milliseconds := 10000);
    exception when others then
      raise warning 'notify-whatsapp call failed: %', sqlerrm;   -- a notification problem never blocks an order
    end;
  end if;
  return null;
end $$;

drop trigger if exists order_events_whatsapp on order_events;
create trigger order_events_whatsapp after insert on order_events
  for each row execute function notify_order_event();

revoke all on function notify_order_event() from public, anon, authenticated;
