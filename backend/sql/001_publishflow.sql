-- PublishFlow schema for Supabase/Postgres.
-- Amounts are integer paise. Apply this in the Supabase SQL editor before
-- pointing a future Supabase repository at these tables.
-- BookWebStore already had users, books, cart, and book_genres. New columns
-- are added with IF NOT EXISTS so existing rows can be kept.

create extension if not exists pgcrypto;

alter table if exists users add column if not exists role text default 'customer';

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

alter table if exists books add column if not exists subtitle text default '';
alter table if exists books add column if not exists author_name text;
alter table if exists books add column if not exists author_user_id uuid;
alter table if exists books add column if not exists isbn text;
alter table if exists books add column if not exists category_id uuid;
alter table if exists books add column if not exists language text default 'English';
alter table if exists books add column if not exists publisher text;
alter table if exists books add column if not exists price_paise integer;
alter table if exists books add column if not exists stock integer default 0;
alter table if exists books add column if not exists publication_date date;
alter table if exists books add column if not exists status text default 'draft';
alter table if exists books add column if not exists manuscript_id uuid;
alter table if exists books add column if not exists created_at timestamptz default now();
alter table if exists books add column if not exists updated_at timestamptz default now();

create unique index if not exists books_isbn_unique on books (isbn) where isbn is not null and isbn <> '';
create index if not exists books_status_idx on books (status);
create index if not exists books_author_idx on books (author_user_id);

create table if not exists author_profiles (
  user_id uuid primary key,
  display_name text,
  bio text,
  phone text,
  address text,
  verification_status text not null default 'unverified',
  bank_cipher text,
  bank_last4 text,
  bank_name text,
  ifsc text,
  tax_cipher text,
  tax_last4 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists manuscripts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null,
  title text not null,
  description text default '',
  category_id uuid,
  metadata jsonb not null default '{}',
  status text not null,
  document_filename text,
  document_mime text,
  cover_filename text,
  book_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists manuscripts_author_idx on manuscripts (author_id, status);

create table if not exists manuscript_events (
  id uuid primary key default gen_random_uuid(),
  manuscript_id uuid not null references manuscripts(id),
  from_status text,
  to_status text not null,
  actor_id uuid,
  note text default '',
  visibility text not null default 'author',
  created_at timestamptz not null default now()
);

create table if not exists royalty_agreements (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null,
  book_id uuid,
  rate_bps integer not null check (rate_bps between 0 and 10000),
  effective_from timestamptz not null,
  effective_to timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists royalty_agreements_author_idx on royalty_agreements (author_id, effective_from);

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null,
  status text not null,
  shipping jsonb not null,
  items jsonb not null,
  subtotal_paise integer not null,
  total_paise integer not null,
  razorpay_order_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_customer_idx on orders (customer_id, created_at desc);

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id),
  provider text not null,
  provider_order_id text,
  provider_payment_id text not null unique,
  amount_paise integer not null,
  status text not null,
  mode text not null,
  reference text,
  created_at timestamptz not null default now()
);

create table if not exists royalty_ledger (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null,
  book_id uuid,
  order_id uuid,
  entry_type text not null,
  quantity integer not null default 0,
  gross_paise integer not null,
  rate_bps integer not null,
  amount_paise integer not null,
  status text not null,
  reference_id text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists royalty_ledger_author_idx on royalty_ledger (author_id, created_at desc);

create table if not exists payout_requests (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null,
  amount_paise integer not null check (amount_paise > 0),
  status text not null,
  reference text,
  note text,
  mode text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists payout_events (
  id uuid primary key default gen_random_uuid(),
  payout_id uuid not null references payout_requests(id),
  status text not null,
  actor_id uuid,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  type text not null,
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications (user_id, created_at desc);

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists password_resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  admin_id uuid,
  token text,
  token_hash text,
  expires_at timestamptz not null,
  used boolean not null default false,
  created_at timestamptz not null default now()
);
