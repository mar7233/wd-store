-- Visitors only need the two storefront settings; internal ones (require_admin_mfa, functions_url) stay admin-only.
drop policy if exists "settings read" on settings;
create policy "settings read" on settings for select
  using (key in ('free_shipping_over', 'bundle_discount') or is_admin());
