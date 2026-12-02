-- Explicit API grants, so the project works whether or not "Grant API access to new tables
-- automatically" was ticked when the Supabase project was created. RLS still decides which rows.

grant usage on schema public to anon, authenticated, service_role;

-- catalogue: everyone reads, staff write (RLS: is_admin())
grant select on categories, products, product_variants, looks, look_items, shipping_zones, settings to anon, authenticated;
grant insert, update, delete on categories, products, product_variants, looks, look_items, shipping_zones, settings to authenticated;

-- personal data: readable through RLS only
grant select on orders, order_items, order_events, fit_feedback, profiles to authenticated;
grant select, insert, delete on wishlist to authenticated;
grant insert on stock_alerts to anon, authenticated;
grant select on stock_alerts to authenticated;

-- staff tables (RLS: is_admin())
grant select, insert, update, delete on coupons to authenticated;
grant select on notifications, audit_log to authenticated;
grant select on admin_order_list to authenticated;

grant usage, select on all sequences in schema public to anon, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- functions the site calls directly
grant execute on function place_order(jsonb, jsonb, payment_method, text) to anon, authenticated;
grant execute on function track_order(text, text) to anon, authenticated;
grant execute on function coupon_quote(text, numeric, text) to anon, authenticated;
grant execute on function is_admin() to anon, authenticated;
grant execute on function submit_fit_feedback(uuid, text) to authenticated;
grant execute on function admin_set_status(uuid, order_status, text, text, text) to authenticated;
grant execute on function admin_save_product(jsonb) to authenticated;
grant execute on function admin_delete_product(uuid) to authenticated;
grant execute on function delete_my_account() to authenticated;
grant execute on function mark_order_payment(text, boolean, text) to service_role;
grant execute on function rate_limit_key(text, text, int, int) to service_role;
