-- Discount codes + WhatsApp order notifications.

-- ---------- coupons ----------
create table coupons (
  code text primary key check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,24}$'),
  kind text not null check (kind in ('percent', 'fixed', 'free_shipping')),
  value numeric(10, 2) not null default 0 check (value >= 0),
  min_subtotal numeric(10, 2) not null default 0,
  max_uses int check (max_uses is null or max_uses > 0),
  uses int not null default 0,
  once_per_phone boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  check (kind <> 'percent' or value <= 90)
);
alter table coupons enable row level security;
create policy "coupons staff" on coupons for all using (is_admin()) with check (is_admin());

alter table orders add column coupon_code text references coupons on update cascade,
                   add column coupon_discount numeric(10, 2) not null default 0,
                   add column locale text not null default 'ar' check (locale in ('ar', 'en')),
                   add column whatsapp_opt_in boolean not null default true;

-- Shared rule: is this code usable for this base amount (after the full-look discount) and phone?
-- Returns the money off (shipping handled by the caller for free_shipping) or raises a COUPON_* error.
create or replace function coupon_check(p_code text, p_base numeric, p_phone text, p_lock boolean default false)
returns coupons
language plpgsql security definer set search_path = public as $$
declare c coupons;
begin
  if p_lock then
    select * into c from coupons where code = upper(trim(p_code)) for update;
  else
    select * into c from coupons where code = upper(trim(p_code));
  end if;
  if not found or not c.active then raise exception 'COUPON_INVALID'; end if;
  if (c.starts_at is not null and now() < c.starts_at) or (c.ends_at is not null and now() > c.ends_at) then
    raise exception 'COUPON_EXPIRED';
  end if;
  if c.max_uses is not null and c.uses >= c.max_uses then raise exception 'COUPON_USED_UP'; end if;
  if p_base < c.min_subtotal then raise exception 'COUPON_MIN:%', c.min_subtotal; end if;
  if c.once_per_phone and length(norm_phone(p_phone)) >= 10 and exists (
       select 1 from orders o where o.coupon_code = c.code and norm_phone(o.phone) = norm_phone(p_phone)
          and o.status not in ('cancelled')) then
    raise exception 'COUPON_ALREADY_USED';
  end if;
  return c;
end $$;

create or replace function coupon_money(c coupons, p_base numeric) returns numeric
language sql immutable as $$
  select case c.kind when 'percent' then round(p_base * c.value / 100, 2)
                     when 'fixed' then least(c.value, p_base)
                     else 0 end;
$$;

-- Public preview for the checkout page. Errors come back as {valid:false, error}.
create or replace function coupon_quote(p_code text, p_base numeric, p_phone text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c coupons;
begin
  begin
    c := coupon_check(p_code, coalesce(p_base, 0), p_phone, false);
  exception when others then
    return jsonb_build_object('valid', false, 'error', sqlerrm);
  end;
  return jsonb_build_object('valid', true, 'code', c.code, 'kind', c.kind, 'value', c.value,
                            'min_subtotal', c.min_subtotal, 'discount', coupon_money(c, p_base));
end $$;

-- ---------- place_order with an optional coupon ----------
drop function if exists place_order(jsonb, jsonb, payment_method);
create or replace function place_order(p_items jsonb, p_customer jsonb, p_payment payment_method, p_coupon text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order orders;
  v_item jsonb;
  v_var record;
  v_qty int;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_coupon coupons;
  v_coupon_off numeric := 0;
  v_fee numeric;
  v_zone shipping_zones;
  v_rate numeric := setting_num('bundle_discount', 0.10);
  v_free numeric := setting_num('free_shipping_over', 2500);
  v_look record;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART';
  end if;
  if jsonb_array_length(p_items) > 30 then raise exception 'TOO_MANY_ITEMS'; end if;
  if coalesce(trim(p_customer ->> 'full_name'), '') = '' then raise exception 'NAME_REQUIRED'; end if;
  if length(norm_phone(p_customer ->> 'phone')) < 10 then raise exception 'PHONE_INVALID'; end if;
  if coalesce(trim(p_customer #>> '{address,line1}'), '') = '' then raise exception 'ADDRESS_REQUIRED'; end if;

  select * into v_zone from shipping_zones where id = p_customer ->> 'zone_id';
  if not found then raise exception 'ZONE_INVALID'; end if;

  insert into orders (user_id, full_name, phone, email, address, zone_id, subtotal, discount,
                      shipping_fee, total, payment_method, status, notes, locale, whatsapp_opt_in)
  values (auth.uid(), trim(p_customer ->> 'full_name'), trim(p_customer ->> 'phone'),
          nullif(trim(p_customer ->> 'email'), ''), p_customer -> 'address', v_zone.id, 0, 0, 0, 0,
          p_payment, (case when p_payment = 'cod' then 'confirmed' else 'pending_payment' end)::order_status,
          left(p_customer ->> 'notes', 500),
          case when p_customer ->> 'locale' = 'en' then 'en' else 'ar' end,
          coalesce((p_customer ->> 'whatsapp_opt_in')::boolean, true))
  returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := greatest(1, least(10, coalesce((v_item ->> 'quantity')::int, 1)));
    -- lock the variant row so two customers cannot buy the last piece at once
    select v.id, v.size, v.stock, p.id as product_id, p.name_ar, p.name_en, p.price, p.is_active
      into v_var
      from product_variants v join products p on p.id = v.product_id
     where v.id = (v_item ->> 'variant_id')::uuid
     for update of v;
    if not found or not v_var.is_active then raise exception 'ITEM_UNAVAILABLE'; end if;
    if v_var.stock < v_qty then raise exception 'OUT_OF_STOCK:%', v_var.name_en || ' ' || v_var.size; end if;

    update product_variants set stock = stock - v_qty where id = v_var.id;
    insert into order_items (order_id, product_id, variant_id, name_ar, name_en, size, unit_price, quantity, look_id)
    values (v_order.id, v_var.product_id, v_var.id, v_var.name_ar, v_var.name_en, v_var.size, v_var.price, v_qty,
            nullif(v_item ->> 'look_id', ''));
    v_subtotal := v_subtotal + v_var.price * v_qty;
  end loop;

  -- "complete the look" discount: every sold piece of a look is in this order, tagged with that look
  for v_look in
    select oi.look_id
      from order_items oi
     where oi.order_id = v_order.id and oi.look_id is not null
     group by oi.look_id
    having count(distinct oi.product_id) = (select count(*) from look_items li where li.look_id = oi.look_id)
       and count(distinct oi.product_id) >= 2
  loop
    update order_items set line_discount = round(unit_price * quantity * v_rate, 2)
     where order_id = v_order.id and look_id = v_look.look_id;
  end loop;
  select coalesce(sum(line_discount), 0) into v_discount from order_items where order_id = v_order.id;

  -- coupon on top of the full-look discount; locked so max_uses cannot be overshot
  if coalesce(trim(p_coupon), '') <> '' then
    v_coupon := coupon_check(p_coupon, v_subtotal - v_discount, p_customer ->> 'phone', true);
    v_coupon_off := coupon_money(v_coupon, v_subtotal - v_discount);
    update coupons set uses = uses + 1 where code = v_coupon.code;
  end if;

  v_fee := case when v_subtotal - v_discount >= v_free or v_coupon.kind = 'free_shipping' then 0 else v_zone.fee end;

  update orders set subtotal = v_subtotal, discount = v_discount + v_coupon_off, shipping_fee = v_fee,
                    coupon_code = v_coupon.code, coupon_discount = v_coupon_off,
                    total = v_subtotal - v_discount - v_coupon_off + v_fee
   where id = v_order.id
  returning * into v_order;

  insert into order_events (order_id, status, note, created_by)
  values (v_order.id, v_order.status, null, auth.uid());

  return jsonb_build_object('id', v_order.id, 'number', v_order.number, 'total', v_order.total,
                            'status', v_order.status, 'payment_method', v_order.payment_method);
end $$;

-- cancelled / returned orders give back their stock and their coupon use
create or replace function restock_order(p_order uuid) returns void
language sql security definer set search_path = public as $$
  update product_variants v set stock = v.stock + oi.quantity
    from order_items oi where oi.order_id = p_order and oi.variant_id = v.id;
  update coupons c set uses = greatest(0, c.uses - 1)
    from orders o where o.id = p_order and o.coupon_code = c.code;
$$;

-- ---------- WhatsApp notification log ----------
-- The notify-whatsapp edge function is called by a database webhook on order_events INSERT
-- and writes one row here per attempt (sent / failed / skipped).
create table notifications (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders on delete cascade,
  event_id bigint unique references order_events on delete set null,
  channel text not null default 'whatsapp',
  to_phone text,
  status text not null check (status in ('sent', 'failed', 'skipped')),
  body text,
  provider_id text,
  error text,
  created_at timestamptz not null default now()
);
create index notifications_order_idx on notifications (order_id);
alter table notifications enable row level security;
create policy "notifications staff read" on notifications for select using (is_admin());

-- ---------- grants ----------
revoke all on function place_order(jsonb, jsonb, payment_method, text) from public;
grant execute on function place_order(jsonb, jsonb, payment_method, text) to anon, authenticated;
revoke all on function coupon_check(text, numeric, text, boolean) from public, anon, authenticated;
grant execute on function coupon_quote(text, numeric, text) to anon, authenticated;
