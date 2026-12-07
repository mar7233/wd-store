-- WD security tests: run in the Supabase SQL editor (as postgres).
-- Everything runs inside one transaction that is rolled back, so no data changes.
-- Each check prints PASS or FAIL; the summary is raised at the end as an error message
-- (that is how the result reaches the editor, and it also forces the rollback).
begin;

create temp table _t (n serial, area text, check_name text, result text, detail text) on commit drop;
grant all on _t to anon, authenticated;
grant usage on sequence _t_n_seq to anon, authenticated;

-- ---------- 1) anonymous visitor ----------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$
declare n int; v uuid; r jsonb;
begin
  -- private tables must return nothing (or be denied)
  begin select count(*) into n from orders;        insert into _t(area,check_name,result,detail) values ('anon','read orders',        case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','read orders','PASS','denied'); end;
  begin select count(*) into n from order_items;   insert into _t(area,check_name,result,detail) values ('anon','read order_items',   case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','read order_items','PASS','denied'); end;
  begin select count(*) into n from profiles;      insert into _t(area,check_name,result,detail) values ('anon','read profiles',      case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','read profiles','PASS','denied'); end;
  begin select count(*) into n from audit_log;     insert into _t(area,check_name,result,detail) values ('anon','read audit_log',     case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','read audit_log','PASS','denied'); end;
  begin select count(*) into n from coupons;       insert into _t(area,check_name,result,detail) values ('anon','read coupons',       case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','read coupons','PASS','denied'); end;
  begin select count(*) into n from notifications; insert into _t(area,check_name,result,detail) values ('anon','read notifications', case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','read notifications','PASS','denied'); end;
  begin select count(*) into n from wa_messages;   insert into _t(area,check_name,result,detail) values ('anon','read wa_messages',   case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','read wa_messages','PASS','denied'); end;
  begin select count(*) into n from rate_limits;   insert into _t(area,check_name,result,detail) values ('anon','read rate_limits',   case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','read rate_limits','PASS','denied'); end;
  begin select count(*) into n from settings where key not in ('free_shipping_over', 'bundle_discount'); insert into _t(area,check_name,result,detail) values ('anon','read private settings', case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','read private settings','PASS','denied'); end;
  begin select count(*) into n from stock_alerts;  insert into _t(area,check_name,result,detail) values ('anon','read stock_alerts',  case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','read stock_alerts','PASS','denied'); end;
  begin select count(*) into n from products;      insert into _t(area,check_name,result,detail) values ('anon','read products (public)', case when n>0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','read products (public)','FAIL','denied'); end;

  -- writes must fail
  begin insert into products(slug,category_id,name_ar,name_en,price) values ('hack-test','tops','x','x',1); insert into _t(area,check_name,result) values ('anon','insert product','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','insert product','PASS',sqlerrm); end;
  begin update products set price = 1; get diagnostics n = row_count; insert into _t(area,check_name,result,detail) values ('anon','change prices', case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','change prices','PASS',sqlerrm); end;
  begin update product_variants set stock = 999; get diagnostics n = row_count; insert into _t(area,check_name,result,detail) values ('anon','change stock', case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','change stock','PASS',sqlerrm); end;
  begin insert into coupons(code,kind,value) values ('HACK90','percent',90); insert into _t(area,check_name,result) values ('anon','create coupon','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','create coupon','PASS',sqlerrm); end;
  begin insert into orders(full_name,phone) values ('x','01000000000'); insert into _t(area,check_name,result) values ('anon','insert order directly','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','insert order directly','PASS',sqlerrm); end;

  -- admin and internal functions must fail
  begin insert into _t(area,check_name,result,detail) values ('anon','is_admin() is false', case when not is_admin() then 'PASS' else 'FAIL' end, ''); exception when others then insert into _t(area,check_name,result,detail) values ('anon','is_admin() is false','PASS','denied'); end;
  begin perform admin_save_product('{"slug":"hack-x","price":1}'::jsonb); insert into _t(area,check_name,result) values ('anon','admin_save_product','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','admin_save_product','PASS',sqlerrm); end;
  begin perform admin_delete_product(gen_random_uuid()); insert into _t(area,check_name,result) values ('anon','admin_delete_product','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','admin_delete_product','PASS',sqlerrm); end;
  begin perform mark_order_payment('WD-1001', true, 'x'); insert into _t(area,check_name,result) values ('anon','mark order paid','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','mark order paid','PASS',sqlerrm); end;
  begin perform restock_order(gen_random_uuid()); insert into _t(area,check_name,result) values ('anon','restock_order','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','restock_order','PASS',sqlerrm); end;
  begin perform anonymize_old_orders(0); insert into _t(area,check_name,result) values ('anon','anonymize_old_orders','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','anonymize_old_orders','PASS',sqlerrm); end;
  begin perform rate_limit_key('x','y',1,1); insert into _t(area,check_name,result) values ('anon','rate_limit_key','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','rate_limit_key','PASS',sqlerrm); end;
  begin perform purge_wa_messages(); insert into _t(area,check_name,result) values ('anon','purge_wa_messages','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','purge_wa_messages','PASS',sqlerrm); end;
  begin perform coupon_check('WELCOME10', 1000, null, true); insert into _t(area,check_name,result) values ('anon','coupon_check (internal)','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','coupon_check (internal)','PASS',sqlerrm); end;

  -- orders need an account
  begin perform place_order('[]'::jsonb, '{}'::jsonb, 'cod'); insert into _t(area,check_name,result) values ('anon','order without account refused','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('anon','order without account refused','PASS',sqlerrm); end;
end $$;

-- ---------- 2) logged-in customer (not admin) ----------
reset role;
select set_config('wd.test_product', (select id::text from products limit 1), true);
-- a throw-away customer that exists only inside this rolled-back transaction
insert into auth.users (id, email) values ('11111111-1111-4111-8111-111111111111', 'security-test@example.com');
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}', true);

do $$
declare n int; v uuid; r jsonb; me uuid := '11111111-1111-4111-8111-111111111111';
begin
  begin select count(*) into n from orders where user_id is distinct from me; insert into _t(area,check_name,result,detail) values ('customer','read other customers orders', case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('customer','read other customers orders','PASS','denied'); end;
  begin select count(*) into n from profiles where id <> me; insert into _t(area,check_name,result,detail) values ('customer','read other profiles', case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('customer','read other profiles','PASS','denied'); end;
  begin update profiles set is_admin = true where id = me; insert into _t(area,check_name,result) values ('customer','make myself admin','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('customer','make myself admin','PASS',sqlerrm); end;
  begin insert into _t(area,check_name,result) values ('customer','is_admin() is false', case when not is_admin() then 'PASS' else 'FAIL' end); end;
  begin select count(*) into n from audit_log; insert into _t(area,check_name,result,detail) values ('customer','read audit_log', case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('customer','read audit_log','PASS','denied'); end;
  begin select count(*) into n from coupons; insert into _t(area,check_name,result,detail) values ('customer','read coupons', case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('customer','read coupons','PASS','denied'); end;
  begin select count(*) into n from wa_messages; insert into _t(area,check_name,result,detail) values ('customer','read wa_messages', case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('customer','read wa_messages','PASS','denied'); end;
  begin update products set price = 1; get diagnostics n = row_count; insert into _t(area,check_name,result,detail) values ('customer','change prices', case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('customer','change prices','PASS',sqlerrm); end;
  begin update orders set status = 'delivered', total = 0; get diagnostics n = row_count; insert into _t(area,check_name,result,detail) values ('customer','edit orders', case when n=0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('customer','edit orders','PASS',sqlerrm); end;
  begin perform admin_save_product('{"slug":"hack-x","price":1}'::jsonb); insert into _t(area,check_name,result) values ('customer','admin_save_product','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('customer','admin_save_product','PASS',sqlerrm); end;
  begin insert into wishlist(user_id, product_id) values ('22222222-2222-4222-8222-222222222222', current_setting('wd.test_product')::uuid); insert into _t(area,check_name,result) values ('customer','write to another user wishlist','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('customer','write to another user wishlist','PASS',sqlerrm); end;
  -- order tampering by a signed-in customer: browser price ignored, quantities clamped
    select v.id into v from product_variants v join products p on p.id = v.product_id where p.slug = 'canvas-tote' limit 1;
  begin
    r := to_jsonb(place_order(jsonb_build_array(jsonb_build_object('variant_id', v, 'quantity', 1, 'price', 1, 'unit_price', 1)),
         '{"full_name":"Test","phone":"01000000000","address":{"line1":"x","city":"x"},"zone_id":"cairo-giza"}'::jsonb, 'cod'));
    n := (r ->> 'total')::numeric;
    insert into _t(area,check_name,result,detail) values ('customer','price sent by browser is ignored', case when n > 100 then 'PASS' else 'FAIL' end, 'order total '||n);
  exception when others then insert into _t(area,check_name,result,detail) values ('customer','price sent by browser is ignored','INFO',sqlerrm); end;
  begin
    r := to_jsonb(place_order(jsonb_build_array(jsonb_build_object('variant_id', v, 'quantity', -5)),
         '{"full_name":"Test","phone":"01000000000","address":{"line1":"x","city":"x"},"zone_id":"cairo-giza"}'::jsonb, 'cod'));
    n := (r ->> 'total')::numeric;
    insert into _t(area,check_name,result,detail) values ('customer','negative quantity', case when n > 0 then 'PASS' else 'FAIL' end, 'clamped to 1, order total '||n);
  exception when others then insert into _t(area,check_name,result,detail) values ('customer','negative quantity','PASS',sqlerrm); end;
  begin
    perform place_order(jsonb_build_array(jsonb_build_object('variant_id', gen_random_uuid(), 'quantity', 1)),
         '{"full_name":"Test","phone":"01000000000","address":{"line1":"x","city":"x"},"zone_id":"cairo-giza"}'::jsonb, 'cod');
    insert into _t(area,check_name,result) values ('customer','unknown item rejected','FAIL');
  exception when others then insert into _t(area,check_name,result,detail) values ('customer','unknown item rejected','PASS',sqlerrm); end;
end $$;

-- ---------- 2b) the AI agent: the customer only reaches their own data and approves their own actions ----------
reset role;
insert into agent_actions (id, user_id, kind, params, summary_ar, summary_en)
select '33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'cancel_order',
       jsonb_build_object('order_id', id), 'x', 'x' from orders order by created_at limit 1;
insert into agent_memory (user_id, key, value) values ('11111111-1111-4111-8111-111111111111', 'size', 'M');
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
set role anon;
do $$ declare n int; begin
  begin perform approve_agent_action('33333333-3333-4333-8333-333333333333'); insert into _t(area,check_name,result) values ('agent','visitor approves an agent action','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('agent','visitor approves an agent action','PASS',sqlerrm); end;
  begin select count(*) into n from agent_memory; insert into _t(area,check_name,result,detail) values ('agent','visitor reads assistant memory', case when n = 0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('agent','visitor reads assistant memory','PASS',sqlerrm); end;
  begin select count(*) into n from agent_traces; insert into _t(area,check_name,result,detail) values ('agent','visitor reads traces', case when n = 0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('agent','visitor reads traces','PASS',sqlerrm); end;
end $$;
reset role;
insert into auth.users (id, email) values ('44444444-4444-4444-8444-444444444444', 'other-customer@example.com');
select set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-8444-444444444444","role":"authenticated","aal":"aal1"}', true);
set role authenticated;
do $$ declare n int; begin
  begin perform approve_agent_action('33333333-3333-4333-8333-333333333333'); insert into _t(area,check_name,result) values ('agent','approve another customer''s action','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('agent','approve another customer''s action','PASS',sqlerrm); end;
  select count(*) into n from agent_memory;
  insert into _t(area,check_name,result,detail) values ('agent','read another customer''s memory', case when n = 0 then 'PASS' else 'FAIL' end, n||' rows');
  select count(*) into n from agent_actions;
  insert into _t(area,check_name,result,detail) values ('agent','read another customer''s actions', case when n = 0 then 'PASS' else 'FAIL' end, n||' rows');
  begin perform admin_decide_return(gen_random_uuid(), true, null); insert into _t(area,check_name,result) values ('agent','customer decides a return request','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('agent','customer decides a return request','PASS',sqlerrm); end;
  begin perform start_eval_run(); insert into _t(area,check_name,result) values ('agent','customer starts an eval run','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('agent','customer starts an eval run','PASS',sqlerrm); end;
  begin perform kb_text_search('return', 'en'); insert into _t(area,check_name,result) values ('agent','customer calls the internal KB search','FAIL'); exception when others then insert into _t(area,check_name,result,detail) values ('agent','customer calls the internal KB search','PASS',sqlerrm); end;
  begin select count(*) into n from settings where key = 'eval_token'; insert into _t(area,check_name,result,detail) values ('agent','customer reads the eval token', case when n = 0 then 'PASS' else 'FAIL' end, n||' rows'); exception when others then insert into _t(area,check_name,result,detail) values ('agent','customer reads the eval token','PASS',sqlerrm); end;
end $$;

-- ---------- 3) admin without two-step verification ----------
reset role;
do $$ begin
  insert into _t(area,check_name,result,detail)
  values ('config','admin needs 2-step (require_admin_mfa=1)', case when setting_num('require_admin_mfa', 0) = 1 then 'PASS' else 'FAIL' end, '');
  insert into _t(area,check_name,result,detail)
  select 'config','RLS on every table', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(relname, ', '), '')
    from pg_class c join pg_namespace s on s.oid = c.relnamespace
   where s.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  insert into _t(area,check_name,result,detail)
  select 'config','no SECURITY DEFINER function executable by anon without need', 'INFO', string_agg(p.proname, ', ')
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute');
end $$;

do $$ declare s text; begin
  select string_agg(format('%s | %s | %s | %s', area, result, check_name, left(coalesce(detail,''), 60)), E'\n' order by n) into s from _t;
  raise exception E'RESULTS\n%', s;
end $$;
rollback;
