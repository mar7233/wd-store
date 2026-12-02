-- 1) Orders need a signed-in customer: visitors can no longer call place_order.
revoke execute on function place_order(jsonb, jsonb, payment_method, text) from public, anon;
grant execute on function place_order(jsonb, jsonb, payment_method, text) to authenticated;

-- 2) Admin second step by email code instead of an authenticator app.
--    A session counts as verified when it is two-step (aal2) or when the admin signed in with an
--    email one-time code (amr method "otp") within the last 12 hours.
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin from profiles p where p.id = auth.uid()), false)
     and (
       setting_num('require_admin_mfa', 1) = 0
       or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
       or exists (
         select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
          where a ->> 'method' in ('otp', 'magiclink')
            and (a ->> 'timestamp')::bigint > extract(epoch from now())::bigint - 12 * 3600
       )
     );
$$;
