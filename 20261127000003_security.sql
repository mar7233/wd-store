-- Launch hardening: rate limits, audit log, admin MFA, privacy (account deletion, retention).

-- ---------- request context ----------
-- Client IP as seen by PostgREST (Supabase puts it in the request headers).
create or replace function client_ip() returns text
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip',
    split_part(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ',', 1),
    'unknown');
$$;

-- ---------- rate limits (fixed window, per bucket + key) ----------
create table rate_limits (
  bucket text not null,
  key text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (bucket, key, window_start)
);
alter table rate_limits enable row level security;  -- no policies: only the functions below touch it

create or replace function rate_limit_key(p_bucket text, p_key text, p_max int, p_window_seconds int)
returns void
language plpgsql security definer set search_path = public as $$
declare v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
        v_hits int;
begin
  insert into rate_limits (bucket, key, window_start, hits) values (p_bucket, coalesce(p_key, 'unknown'), v_start, 1)
  on conflict (bucket, key, window_start) do update set hits = rate_limits.hits + 1
  returning hits into v_hits;
  if v_hits > p_max then raise exception 'RATE_LIMITED' using errcode = 'P0429'; end if;
end $$;

-- per client IP; staff and server-side calls (service role) are not limited
create or replace function rate_limit(p_bucket text, p_max int, p_window_seconds int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or is_admin() then return; end if;
  perform rate_limit_key(p_bucket, client_ip(), p_max, p_window_seconds);
end $$;

create or replace function purge_rate_limits() returns void
language sql security definer set search_path = public as $$
  delete from rate_limits where window_start < now() - interval '1 day';
$$;

-- orders: at most 8 per IP per 10 minutes
create or replace function trg_orders_rate() returns trigger language plpgsql security definer set search_path = public as $$
begin perform rate_limit('place_order', 8, 600); return new; end $$;
create trigger orders_rate before insert on orders for each row execute function trg_orders_rate();

-- back-in-stock alerts: valid email, 10 per IP per hour
alter table stock_alerts add constraint stock_alerts_email_chk check (email ~* '^[^@\s]{1,64}@[^@\s]{1,255}\.[a-z]{2,}$' and length(email) <= 254);
create or replace function trg_alerts_rate() returns trigger language plpgsql security definer set search_path = public as $$
begin perform rate_limit('stock_alert', 10, 3600); return new; end $$;
create trigger alerts_rate before insert on stock_alerts for each row execute function trg_alerts_rate();

-- tracking: 20 lookups per IP per 10 minutes (stops guessing order numbers + phones)
create or replace function track_order(p_number text, p_phone text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_order orders;
begin
  perform rate_limit('track_order', 20, 600);
  if length(norm_phone(p_phone)) < 10 or length(coalesce(p_number, '')) > 20 then return null; end if;
  select * into v_order from orders
   where upper(trim(number)) = upper(trim(p_number))
     and norm_phone(phone) = norm_phone(p_phone);
  if not found then return null; end if;
  return jsonb_build_object(
    'number', v_order.number,
    'status', v_order.status,
    'payment_method', v_order.payment_method,
    'payment_status', v_order.payment_status,
    'total', v_order.total,
    'carrier', v_order.carrier,
    'tracking_number', v_order.tracking_number,
    'created_at', v_order.created_at,
    'zone_days', (select days from shipping_zones z where z.id = v_order.zone_id),
    'items', (select jsonb_agg(jsonb_build_object('name_ar', name_ar, 'name_en', name_en, 'size', size, 'quantity', quantity))
                from order_items where order_id = v_order.id),
    'events', (select jsonb_agg(jsonb_build_object('status', status, 'note', note, 'at', created_at) order by created_at)
                 from order_events where order_id = v_order.id)
  );
end $$;

-- coupon preview: 20 per IP per 10 minutes (stops guessing codes)
create or replace function coupon_quote(p_code text, p_base numeric, p_phone text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c coupons;
begin
  begin
    perform rate_limit('coupon_quote', 20, 600);
    c := coupon_check(p_code, coalesce(p_base, 0), p_phone, false);
  exception when others then
    return jsonb_build_object('valid', false, 'error', sqlerrm);
  end;
  return jsonb_build_object('valid', true, 'code', c.code, 'kind', c.kind, 'value', c.value,
                            'min_subtotal', c.min_subtotal, 'discount', coupon_money(c, p_base));
end $$;

-- ---------- admin requires two-factor sign-in (TOTP) when the setting is on ----------
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin from profiles p where p.id = auth.uid()), false)
     and (setting_num('require_admin_mfa', 1) = 0 or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');
$$;
insert into settings (key, value) values ('require_admin_mfa', '1') on conflict (key) do nothing;

-- ---------- audit log (append-only, staff read) ----------
create table audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  actor_role text,
  ip text,
  action text not null,           -- INSERT / UPDATE / DELETE
  table_name text not null,
  row_id text,
  changes jsonb                   -- changed columns only; personal data is masked
);
create index audit_log_at_idx on audit_log (at desc);
alter table audit_log enable row level security;
create policy "audit staff read" on audit_log for select using (is_admin());
revoke insert, update, delete, truncate on audit_log from anon, authenticated;

create or replace function audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}'::jsonb end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}'::jsonb end;
  v_diff jsonb := '{}'::jsonb;
  k text;
  masked text[] := array['full_name', 'phone', 'email', 'address', 'notes', 'size_profile'];
begin
  for k in select jsonb_object_keys(v_old || v_new) loop
    if k in ('updated_at', 'created_at') then continue; end if;
    if (v_old -> k) is distinct from (v_new -> k) then
      v_diff := v_diff || jsonb_build_object(k,
        case when k = any (masked) then '"***"'::jsonb
             else jsonb_build_object('from', v_old -> k, 'to', v_new -> k) end);
    end if;
  end loop;
  if tg_op = 'UPDATE' and v_diff = '{}'::jsonb then return null; end if;
  insert into audit_log (actor, actor_role, ip, action, table_name, row_id, changes)
  values (auth.uid(), auth.role(), client_ip(), tg_op, tg_table_name,
          coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'code', v_old ->> 'code', v_new ->> 'key', v_old ->> 'key'), v_diff);
  return null;
end $$;

create trigger audit_products after insert or update or delete on products for each row execute function audit_row();
create trigger audit_variants after insert or update or delete on product_variants for each row execute function audit_row();
create trigger audit_coupons after insert or update or delete on coupons for each row execute function audit_row();
create trigger audit_settings after insert or update or delete on settings for each row execute function audit_row();
create trigger audit_zones after insert or update or delete on shipping_zones for each row execute function audit_row();
create trigger audit_profiles after update of is_admin on profiles for each row execute function audit_row();
create trigger audit_orders after update of status, payment_status, carrier, tracking_number on orders
  for each row execute function audit_row();

-- ---------- privacy ----------
-- The signed-in customer deletes her account. Orders are kept for accounting but anonymised.
create or replace function delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  update orders set full_name = 'Deleted customer', phone = '0000000000', email = null,
                    address = jsonb_build_object('city', address ->> 'city'), notes = null, user_id = null
   where user_id = v_uid;
  delete from stock_alerts where email = (select email from auth.users where id = v_uid);
  delete from auth.users where id = v_uid;   -- cascades to profile, wishlist, fit feedback
end $$;

-- Data retention: anonymise closed orders older than N months (run monthly from pg_cron).
create or replace function anonymize_old_orders(p_months int default 36) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update orders set full_name = 'Archived customer', phone = '0000000000', email = null,
                    address = jsonb_build_object('city', address ->> 'city'), notes = null
   where created_at < now() - make_interval(months => p_months)
     and status in ('delivered', 'cancelled', 'returned') and full_name <> 'Archived customer';
  get diagnostics n = row_count;
  delete from stock_alerts where created_at < now() - interval '12 months';
  delete from notifications where created_at < now() - interval '12 months';
  return n;
end $$;

-- ---------- grants ----------
revoke all on function rate_limit_key(text, text, int, int) from public, anon, authenticated;
grant execute on function rate_limit_key(text, text, int, int) to service_role;
revoke all on function rate_limit(text, int, int) from public, anon, authenticated;
revoke all on function purge_rate_limits() from public, anon, authenticated;
revoke all on function anonymize_old_orders(int) from public, anon, authenticated;
revoke all on function audit_row() from public, anon, authenticated;
revoke all on function delete_my_account() from public, anon;
grant execute on function delete_my_account() to authenticated;
grant execute on function track_order(text, text) to anon, authenticated;
grant execute on function coupon_quote(text, numeric, text) to anon, authenticated;

-- Scheduled jobs (enable pg_cron in the dashboard, then run once):
-- select cron.schedule('cancel-unpaid',   '*/10 * * * *', $$select cancel_unpaid_orders()$$);
-- select cron.schedule('purge-limits',    '17 3 * * *',   $$select purge_rate_limits()$$);
-- select cron.schedule('retention',       '41 4 1 * *',   $$select anonymize_old_orders(36)$$);
