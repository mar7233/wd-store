-- WD (ود) store schema: catalog, inventory, orders, tracking, wishlist, fit feedback.
create extension if not exists pgcrypto;

-- ---------- enums ----------
create type order_status as enum (
  'pending_payment',  -- card order waiting for Paymob
  'confirmed',        -- paid, or cash-on-delivery accepted
  'preparing',        -- being packed in the warehouse
  'shipped',          -- handed to the courier (cargo)
  'out_for_delivery', -- with the courier on the way to the customer
  'delivered',
  'cancelled',
  'returned'
);
create type payment_method as enum ('cod', 'card');
create type payment_status as enum ('unpaid', 'paid', 'failed', 'refunded');

-- ---------- people ----------
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text,
  phone text,
  locale text not null default 'ar' check (locale in ('ar', 'en')),
  is_admin boolean not null default false,
  size_profile jsonb,            -- {height, weight, bust, waist, hips, shape, pref, usual}
  created_at timestamptz not null default now()
);

-- ---------- catalog ----------
create table categories (
  id text primary key,
  name_ar text not null,
  name_en text not null,
  sort int not null default 0
);

create table products (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  category_id text not null references categories,
  name_ar text not null,
  name_en text not null,
  desc_ar text,
  desc_en text,
  color_ar text,
  color_en text,
  color_hex text,
  price numeric(10, 2) not null check (price >= 0),
  compare_at numeric(10, 2) check (compare_at is null or compare_at >= price),
  fit text not null check (fit in ('oversized', 'relaxed', 'fitted', 'skirt', 'pants', 'onesize')),
  fit_bias numeric(3, 2) not null default 0,   -- learned from fit feedback: + runs small, - runs large
  image_url text,
  is_active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products on delete cascade,
  size text not null,
  sku text unique not null,
  stock int not null default 0 check (stock >= 0),
  sort int not null default 0,
  unique (product_id, size)
);

create table looks (
  id text primary key,
  name_ar text not null,
  name_en text not null,
  why_ar text,
  why_en text,
  image_url text,
  video_url text,
  cats text[] not null default '{}',
  sort int not null default 0
);

create table look_items (
  look_id text references looks on delete cascade,
  product_id uuid references products on delete cascade,
  x numeric not null,   -- hotspot position, % of the figure box
  y numeric not null,
  primary key (look_id, product_id)
);

create table shipping_zones (
  id text primary key,
  name_ar text not null,
  name_en text not null,
  fee numeric(10, 2) not null check (fee >= 0),
  days text not null,
  sort int not null default 0
);

create table settings (
  key text primary key,
  value jsonb not null
);

-- ---------- orders ----------
create sequence order_number_seq start 1001;

create table orders (
  id uuid primary key default gen_random_uuid(),
  number text unique not null default ('WD-' || nextval('order_number_seq')),
  user_id uuid references auth.users on delete set null,
  full_name text not null,
  phone text not null,
  email text,
  address jsonb not null,           -- {line1, area, city, notes}
  zone_id text not null references shipping_zones,
  subtotal numeric(10, 2) not null,
  discount numeric(10, 2) not null default 0,
  shipping_fee numeric(10, 2) not null,
  total numeric(10, 2) not null,
  payment_method payment_method not null,
  payment_status payment_status not null default 'unpaid',
  status order_status not null,
  carrier text,
  tracking_number text,
  paymob_intention_id text,
  paymob_transaction_id text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_user_idx on orders (user_id, created_at desc);
create index orders_status_idx on orders (status, created_at desc);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders on delete cascade,
  product_id uuid not null references products,
  variant_id uuid not null references product_variants,
  name_ar text not null,
  name_en text not null,
  size text not null,
  unit_price numeric(10, 2) not null,
  quantity int not null check (quantity between 1 and 10),
  line_discount numeric(10, 2) not null default 0,
  look_id text references looks on delete set null
);

create table order_events (
  id bigserial primary key,
  order_id uuid not null references orders on delete cascade,
  status order_status not null,
  note text,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);
create index order_events_order_idx on order_events (order_id, created_at);

-- ---------- customer extras ----------
create table wishlist (
  user_id uuid not null references auth.users on delete cascade,
  product_id uuid not null references products on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table stock_alerts (
  id bigserial primary key,
  variant_id uuid not null references product_variants on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  unique (variant_id, email)
);

create table fit_feedback (
  id bigserial primary key,
  order_item_id uuid unique not null references order_items on delete cascade,
  user_id uuid references auth.users on delete set null,
  result text not null check (result in ('small', 'right', 'large')),
  height_cm int check (height_cm between 120 and 220),
  weight_kg int check (weight_kg between 30 and 200),
  created_at timestamptz not null default now()
);
