-- Row level security: the catalog is public, everything personal is owner-only, staff use is_admin().
alter table profiles enable row level security;
alter table categories enable row level security;
alter table products enable row level security;
alter table product_variants enable row level security;
alter table looks enable row level security;
alter table look_items enable row level security;
alter table shipping_zones enable row level security;
alter table settings enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table order_events enable row level security;
alter table wishlist enable row level security;
alter table stock_alerts enable row level security;
alter table fit_feedback enable row level security;

-- catalog: anyone reads, admins write
create policy "catalog read" on categories for select using (true);
create policy "catalog admin" on categories for all using (is_admin()) with check (is_admin());
create policy "products read" on products for select using (is_active or is_admin());
create policy "products admin" on products for all using (is_admin()) with check (is_admin());
create policy "variants read" on product_variants for select using (true);
create policy "variants admin" on product_variants for all using (is_admin()) with check (is_admin());
create policy "looks read" on looks for select using (true);
create policy "looks admin" on looks for all using (is_admin()) with check (is_admin());
create policy "look items read" on look_items for select using (true);
create policy "look items admin" on look_items for all using (is_admin()) with check (is_admin());
create policy "zones read" on shipping_zones for select using (true);
create policy "zones admin" on shipping_zones for all using (is_admin()) with check (is_admin());
create policy "settings read" on settings for select using (true);
create policy "settings admin" on settings for all using (is_admin()) with check (is_admin());

-- profiles: own row; is_admin can only be changed by staff
create policy "profile self read" on profiles for select using (id = auth.uid() or is_admin());
create policy "profile self update" on profiles for update using (id = auth.uid()) with check (id = auth.uid());
-- Supabase grants table-wide UPDATE by default; narrow it so nobody can make themselves admin.
revoke update on profiles from authenticated, anon;
grant update (full_name, phone, locale, size_profile) on profiles to authenticated;

-- orders: buyers read their own, staff read all; writes only through functions
create policy "orders own read" on orders for select using (user_id = auth.uid() or is_admin());
create policy "items own read" on order_items for select
  using (exists (select 1 from orders o where o.id = order_id and (o.user_id = auth.uid() or is_admin())));
create policy "events own read" on order_events for select
  using (exists (select 1 from orders o where o.id = order_id and (o.user_id = auth.uid() or is_admin())));

-- wishlist: own rows only
create policy "wishlist own" on wishlist for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- back-in-stock alerts: anyone may ask, staff read
create policy "alerts insert" on stock_alerts for insert with check (true);
create policy "alerts admin read" on stock_alerts for select using (is_admin());

-- fit feedback: written through submit_fit_feedback, readable by owner and staff
create policy "fit read" on fit_feedback for select using (user_id = auth.uid() or is_admin());

-- staff dashboard view (security_invoker: RLS of the caller still applies)
create view admin_order_list with (security_invoker = true) as
  select o.id, o.number, o.created_at, o.full_name, o.phone, o.status, o.payment_method, o.payment_status,
         o.total, o.carrier, o.tracking_number, z.name_ar as zone_ar, z.name_en as zone_en,
         (select coalesce(sum(quantity), 0) from order_items i where i.order_id = o.id) as pieces
    from orders o join shipping_zones z on z.id = o.zone_id;

-- optional: release unpaid card orders every 10 minutes (enable pg_cron in the dashboard first)
-- select cron.schedule('cancel-unpaid', '*/10 * * * *', $$select cancel_unpaid_orders()$$);
