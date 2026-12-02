-- Hardening from the Supabase security advisor.

-- 1) fixed search_path on helper functions (prevents search_path hijacking)
alter function norm_phone(text) set search_path = public;
alter function setting_num(text, numeric) set search_path = public;
alter function touch_updated_at() set search_path = public;
alter function coupon_money(coupons, numeric) set search_path = public;
alter function client_ip() set search_path = public;

-- 2) trigger functions are never called through the API
revoke execute on function handle_new_user() from public, anon, authenticated;
revoke execute on function trg_alerts_rate() from public, anon, authenticated;
revoke execute on function trg_orders_rate() from public, anon, authenticated;

-- 3) functions that need a signed-in user: visitors cannot call them at all
--    (each one also checks is_admin() / auth.uid() inside)
revoke execute on function admin_set_status(uuid, order_status, text, text, text) from public, anon;
revoke execute on function admin_save_product(jsonb) from public, anon;
revoke execute on function admin_delete_product(uuid) from public, anon;
revoke execute on function delete_my_account() from public, anon;
revoke execute on function submit_fit_feedback(uuid, text) from public, anon;
