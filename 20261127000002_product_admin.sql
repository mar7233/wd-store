-- Staff can add, edit, hide and delete pieces from the admin page.

-- Create or update a product with its sizes in one transaction.
-- p: {id?, slug, category_id, name_ar, name_en, desc_ar, desc_en, color_ar, color_en, color_hex,
--     price, fit, image_url, is_active, sort, sizes: [{size, stock}]}
create or replace function admin_save_product(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_slug text := lower(trim(p ->> 'slug'));
  v_s jsonb;
  v_ord int := 0;
  v_keep text[];
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  if v_slug !~ '^[a-z0-9][a-z0-9-]{2,59}$' then raise exception 'PRODUCT_SLUG'; end if;
  if coalesce(trim(p ->> 'name_ar'), '') = '' or coalesce(trim(p ->> 'name_en'), '') = '' then raise exception 'PRODUCT_NAME'; end if;
  if (p ->> 'price')::numeric is null or (p ->> 'price')::numeric < 0 or (p ->> 'price')::numeric > 100000 then raise exception 'PRODUCT_PRICE'; end if;
  if not exists (select 1 from categories where id = p ->> 'category_id') then raise exception 'PRODUCT_CATEGORY'; end if;
  if coalesce(p ->> 'color_hex', '#000000') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'PRODUCT_COLOR'; end if;
  if jsonb_typeof(p -> 'sizes') <> 'array' or jsonb_array_length(p -> 'sizes') = 0 then raise exception 'PRODUCT_SIZES'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'sizes') x
              where x ->> 'size' not in ('XS', 'S', 'M', 'L', 'XL', 'XXL', 'S/M', 'L/XL', 'OS')
                 or coalesce((x ->> 'stock')::int, -1) not between 0 and 10000) then
    raise exception 'PRODUCT_SIZES';
  end if;
  if coalesce(p ->> 'image_url', '') <> '' and p ->> 'image_url' !~ '^(https://|/assets/)' then raise exception 'PRODUCT_IMAGE'; end if;

  if coalesce(p ->> 'id', '') = '' then
    insert into products (slug, category_id, name_ar, name_en, desc_ar, desc_en, color_ar, color_en, color_hex,
                          price, fit, image_url, is_active, sort)
    values (v_slug, p ->> 'category_id', trim(p ->> 'name_ar'), trim(p ->> 'name_en'), p ->> 'desc_ar', p ->> 'desc_en',
            p ->> 'color_ar', p ->> 'color_en', p ->> 'color_hex', (p ->> 'price')::numeric, p ->> 'fit',
            nullif(p ->> 'image_url', ''), coalesce((p ->> 'is_active')::boolean, true),
            coalesce((p ->> 'sort')::int, (select coalesce(max(sort), 0) + 1 from products)))
    returning id into v_id;
  else
    update products set slug = v_slug, category_id = p ->> 'category_id', name_ar = trim(p ->> 'name_ar'),
           name_en = trim(p ->> 'name_en'), desc_ar = p ->> 'desc_ar', desc_en = p ->> 'desc_en',
           color_ar = p ->> 'color_ar', color_en = p ->> 'color_en', color_hex = p ->> 'color_hex',
           price = (p ->> 'price')::numeric, fit = p ->> 'fit',
           image_url = coalesce(nullif(p ->> 'image_url', ''), image_url),
           is_active = coalesce((p ->> 'is_active')::boolean, is_active)
     where id = (p ->> 'id')::uuid
    returning id into v_id;
    if v_id is null then raise exception 'NOT_FOUND'; end if;
  end if;

  for v_s in select * from jsonb_array_elements(p -> 'sizes') loop
    insert into product_variants (product_id, size, sku, stock, sort)
    values (v_id, v_s ->> 'size', upper(v_slug) || '-' || replace(v_s ->> 'size', '/', ''), (v_s ->> 'stock')::int, v_ord)
    on conflict (product_id, size) do update set stock = excluded.stock, sort = excluded.sort;
    v_ord := v_ord + 1;
  end loop;

  -- sizes no longer offered: delete them, or zero their stock if they were already ordered
  v_keep := array(select x ->> 'size' from jsonb_array_elements(p -> 'sizes') x);
  update product_variants v set stock = 0
   where v.product_id = v_id and v.size <> all (v_keep)
     and exists (select 1 from order_items oi where oi.variant_id = v.id);
  delete from product_variants v
   where v.product_id = v_id and v.size <> all (v_keep)
     and not exists (select 1 from order_items oi where oi.variant_id = v.id);
  return v_id;
end $$;

-- Delete a product. Pieces that were already ordered are hidden instead, so order history stays intact.
create or replace function admin_delete_product(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  if exists (select 1 from order_items where product_id = p_id) then
    update products set is_active = false where id = p_id;
    return 'hidden';
  end if;
  delete from products where id = p_id;
  return 'deleted';
end $$;

revoke all on function admin_save_product(jsonb) from public, anon;
revoke all on function admin_delete_product(uuid) from public, anon;
grant execute on function admin_save_product(jsonb) to authenticated;
grant execute on function admin_delete_product(uuid) to authenticated;

-- Product images: public bucket, only staff can upload; 2 MB, images only.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('products', 'products', true, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
    on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

    execute $p$create policy "product images staff insert" on storage.objects for insert to authenticated
             with check (bucket_id = 'products' and public.is_admin())$p$;
    execute $p$create policy "product images staff update" on storage.objects for update to authenticated
             using (bucket_id = 'products' and public.is_admin())$p$;
    execute $p$create policy "product images staff delete" on storage.objects for delete to authenticated
             using (bucket_id = 'products' and public.is_admin())$p$;
  end if;
end $$;
