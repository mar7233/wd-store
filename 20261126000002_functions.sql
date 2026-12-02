-- Business logic. Customers never write orders directly: every write goes through
-- these SECURITY DEFINER functions, which recompute prices and stock on the server.

-- ---------- helpers ----------
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin from profiles p where p.id = auth.uid()), false);
$$;

create or replace function norm_phone(p text) returns text
language sql immutable as $$
  -- keep the last 10 digits so "+20 10 1234 5678" and "01012345678" match
  select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10);
$$;

create or replace function setting_num(k text, fallback numeric) returns numeric
language sql stable as $$
  select coalesce((select (value #>> '{}')::numeric from settings where key = k), fallback);
$$;

-- new auth user -> profile row
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, phone)
  values (new.id, new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'phone')
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger orders_touch before update on orders for each row execute function touch_updated_at();

-- ---------- place_order ----------
-- p_items:    [{"variant_id": uuid, "quantity": int, "look_id": text|null}]
-- p_customer: {"full_name","phone","email","address":{line1,area,city,notes},"zone_id","notes"}
create or replace function place_order(p_items jsonb, p_customer jsonb, p_payment payment_method)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order orders;
  v_item jsonb;
  v_var record;
  v_qty int;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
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
                      shipping_fee, total, payment_method, status, notes)
  values (auth.uid(), trim(p_customer ->> 'full_name'), trim(p_customer ->> 'phone'),
          nullif(trim(p_customer ->> 'email'), ''), p_customer -> 'address', v_zone.id, 0, 0, 0, 0,
          p_payment, (case when p_payment = 'cod' then 'confirmed' else 'pending_payment' end)::order_status,
          left(p_customer ->> 'notes', 500))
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

  v_fee := case when v_subtotal - v_discount >= v_free then 0 else v_zone.fee end;

  update orders set subtotal = v_subtotal, discount = v_discount, shipping_fee = v_fee,
                    total = v_subtotal - v_discount + v_fee
   where id = v_order.id
  returning * into v_order;

  insert into order_events (order_id, status, note, created_by)
  values (v_order.id, v_order.status,
          case when p_payment = 'cod' then 'Order received, cash on delivery' else 'Waiting for online payment' end,
          auth.uid());

  return jsonb_build_object('id', v_order.id, 'number', v_order.number, 'total', v_order.total,
                            'status', v_order.status, 'payment_method', v_order.payment_method);
end $$;

-- ---------- restock when an order is cancelled ----------
create or replace function restock_order(p_order uuid) returns void
language sql security definer set search_path = public as $$
  update product_variants v set stock = v.stock + oi.quantity
    from order_items oi where oi.order_id = p_order and oi.variant_id = v.id;
$$;

-- ---------- order tracking (public, by number + phone) ----------
create or replace function track_order(p_number text, p_phone text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_order orders;
begin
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

-- ---------- admin: move an order along ----------
create or replace function admin_set_status(p_order uuid, p_status order_status, p_note text default null,
                                            p_carrier text default null, p_tracking text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare v_old order_status;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  select status into v_old from orders where id = p_order for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_old in ('cancelled', 'returned') then raise exception 'ORDER_CLOSED'; end if;
  update orders set status = p_status,
                    carrier = coalesce(p_carrier, carrier),
                    tracking_number = coalesce(p_tracking, tracking_number),
                    payment_status = case when p_status = 'delivered' and payment_method = 'cod' then 'paid' else payment_status end
   where id = p_order;
  if p_status in ('cancelled', 'returned') then perform restock_order(p_order); end if;
  insert into order_events (order_id, status, note, created_by) values (p_order, p_status, p_note, auth.uid());
end $$;

-- ---------- payments (called by the Paymob webhook with the service role) ----------
create or replace function mark_order_payment(p_number text, p_success boolean, p_transaction text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_order orders;
begin
  select * into v_order from orders where number = p_number for update;
  if not found or v_order.payment_method <> 'card' then return; end if;
  if v_order.payment_status = 'paid' then return; end if;  -- idempotent
  if p_success then
    update orders set payment_status = 'paid', status = 'confirmed', paymob_transaction_id = p_transaction where id = v_order.id;
    insert into order_events (order_id, status, note) values (v_order.id, 'confirmed', 'Card payment received');
  else
    update orders set payment_status = 'failed', paymob_transaction_id = p_transaction where id = v_order.id;
  end if;
end $$;

-- card orders that were never paid release their stock after 45 minutes (run from pg_cron)
create or replace function cancel_unpaid_orders() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from orders
            where status = 'pending_payment' and payment_status <> 'paid'
              and created_at < now() - interval '45 minutes'
            for update skip locked loop
    update orders set status = 'cancelled' where id = r.id;
    perform restock_order(r.id);
    insert into order_events (order_id, status, note) values (r.id, 'cancelled', 'Payment not completed');
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- fit feedback: delivered items only, by the buyer ----------
create or replace function submit_fit_feedback(p_item uuid, p_result text) returns void
language plpgsql security definer set search_path = public as $$
declare v_ok boolean; v_profile jsonb;
begin
  select true into v_ok from order_items oi join orders o on o.id = oi.order_id
   where oi.id = p_item and o.user_id = auth.uid() and o.status = 'delivered';
  if not coalesce(v_ok, false) then raise exception 'NOT_ALLOWED'; end if;
  select size_profile into v_profile from profiles where id = auth.uid();
  insert into fit_feedback (order_item_id, user_id, result, height_cm, weight_kg)
  values (p_item, auth.uid(), p_result, round((v_profile ->> 'height')::numeric)::int, round((v_profile ->> 'weight')::numeric)::int)
  on conflict (order_item_id) do update set result = excluded.result;
  -- nudge the product's fit bias: many "small" answers mean the advisor should size up
  update products p set fit_bias = round(least(0.5, greatest(-0.5,
      (select (count(*) filter (where result = 'small') - count(*) filter (where result = 'large'))::numeric
              / greatest(count(*), 1) * 0.5
         from fit_feedback f join order_items oi on oi.id = f.order_item_id
        where oi.product_id = p.id))), 2)
   where p.id = (select product_id from order_items where id = p_item);
end $$;

-- ---------- grants ----------
revoke all on function place_order(jsonb, jsonb, payment_method) from public;
grant execute on function place_order(jsonb, jsonb, payment_method) to anon, authenticated;
grant execute on function track_order(text, text) to anon, authenticated;
grant execute on function admin_set_status(uuid, order_status, text, text, text) to authenticated;
grant execute on function submit_fit_feedback(uuid, text) to authenticated;
revoke all on function mark_order_payment(text, boolean, text) from public, anon, authenticated;
revoke all on function cancel_unpaid_orders() from public, anon, authenticated;
revoke all on function restock_order(uuid) from public, anon, authenticated;
