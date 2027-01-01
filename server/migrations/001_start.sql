create table users (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,
  name text not null,
  password_hash text not null,
  is_admin boolean not null default false,
  is_blocked boolean not null default false,
  access_until timestamptz,
  created_at timestamptz not null default now()
);

create table sessions (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create index sessions_user on sessions (user_id);

create table reset_codes (
  user_id uuid primary key references users on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null
);

create table sellers (
  user_id uuid primary key references users on delete cascade,
  kind text not null check (kind in ('retailer', 'wholesaler', 'individual')),
  name text not null,
  phone text not null,
  whatsapp text,
  county text not null,
  area text not null,
  verified boolean not null default false
);

create table products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references sellers on delete cascade,
  title text not null,
  description text not null,
  category text not null,
  condition text not null,
  original_price integer not null,
  price integer not null check (price > 0 and price < original_price),
  unit text not null,
  quantity integer not null check (quantity >= 0),
  min_order integer not null check (min_order > 0),
  closes_on date not null,
  status text not null default 'active' check (status in ('active', 'sold', 'removed')),
  created_at timestamptz not null default now()
);
create index products_seller on products (seller_id);
create index products_public on products (created_at desc) where status = 'active';

create table photos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users on delete cascade,
  product_id uuid references products on delete cascade,
  position integer not null default 0,
  full_size bytea not null,
  thumb bytea not null,
  created_at timestamptz not null default now()
);
create index photos_product on photos (product_id, position);
create index photos_owner on photos (owner_id);

create table payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users on delete set null,
  method text not null check (method in ('stk', 'manual')),
  days integer not null check (days > 0),
  amount integer not null check (amount > 0),
  phone text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  mpesa_code text unique,
  checkout_id text unique,
  reason text,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index payments_user on payments (user_id, created_at desc);
create index payments_status on payments (status, created_at desc);

create table reports (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products on delete cascade,
  user_id uuid not null references users on delete cascade,
  reason text not null,
  details text not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (product_id, user_id)
);
