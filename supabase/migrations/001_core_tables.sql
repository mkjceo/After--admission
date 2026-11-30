-- SAMA core schema. Every table is scoped to a business. (Already applied to the live project.)
create extension if not exists pgcrypto with schema extensions;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end;
$$;

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  slug text not null unique,
  public_key text not null unique default replace(gen_random_uuid()::text, '-', ''),
  industry text check (industry is null or char_length(industry) <= 100),
  description text check (description is null or char_length(description) <= 600),
  ai_tone text not null default 'friendly and professional',
  ai_instructions text,
  working_hours text check (working_hours is null or char_length(working_hours) <= 200),
  plan_tier text not null default 'starter' check (plan_tier in ('starter','growth','business')),
  conversations_included integer not null default 300,
  avatar_url text,
  widget_theme_color text not null default '#14213D',
  widget_wallpaper_url text,
  location text check (location is null or char_length(location) <= 200),
  first_order_celebrated_at timestamptz,
  payment_failed_at timestamptz,
  paystack_customer_code text,
  paystack_authorization_code text,
  last_billed_period date,
  quota_warned_period date,
  quota_limit_notified_period date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger businesses_updated_at before update on public.businesses
  for each row execute function public.set_updated_at();

create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  invited_email text not null,
  role text not null default 'staff' check (role in ('owner','staff')),
  status text not null default 'pending' check (status in ('pending','active')),
  created_at timestamptz not null default now()
);
create unique index business_members_business_email_key on public.business_members (business_id, lower(invited_email));
create unique index business_members_business_user_key on public.business_members (business_id, user_id) where user_id is not null;
create index business_members_user_idx on public.business_members (user_id);

create table public.knowledge_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  type text not null check (type in ('product','faq','policy')),
  title text not null check (char_length(title) between 1 and 120),
  content text not null check (char_length(content) between 1 and 4000),
  price numeric(14,2) check (price is null or (price >= 0 and price <= 1000000000)),
  currency text not null default 'NGN',
  image_url text,
  image_phash text check (image_phash is null or image_phash ~ '^[0-9a-f]{16}$'),
  stock_quantity integer check (stock_quantity is null or (stock_quantity >= 0 and stock_quantity <= 1000000)),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index knowledge_items_business_idx on public.knowledge_items (business_id);
create trigger knowledge_items_updated_at before update on public.knowledge_items
  for each row execute function public.set_updated_at();

create table public.knowledge_gaps (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  question text not null,
  occurrences integer not null default 1,
  resolved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, question)
);
create trigger knowledge_gaps_updated_at before update on public.knowledge_gaps
  for each row execute function public.set_updated_at();

create table public.customer_conversations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_ref text not null check (char_length(customer_ref) <= 100),
  status text not null default 'open' check (status in ('open','handed_off','resolved')),
  ai_paused boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customer_conversations_business_updated_idx on public.customer_conversations (business_id, updated_at desc);

create table public.customer_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.customer_conversations (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  sender text not null check (sender in ('customer','ai','owner')),
  content text not null default '',
  image_url text,
  created_at timestamptz not null default now()
);
create index customer_messages_conversation_created_idx on public.customer_messages (conversation_id, created_at);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  conversation_id uuid references public.customer_conversations (id) on delete set null,
  customer_ref text not null,
  items text not null,
  delivery_details text,
  status text not null default 'new' check (status in ('new','confirmed','fulfilled','cancelled')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','paid','failed')),
  paystack_reference text,
  amount_paid numeric(14,2),
  payment_link text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_business_created_idx on public.orders (business_id, created_at desc);
create trigger orders_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  method_type text not null check (method_type in ('paystack_link','flutterwave_link','bank_transfer')),
  label text,
  link text,
  bank_name text,
  account_name text,
  account_number text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payment_methods_business_idx on public.payment_methods (business_id);
create trigger payment_methods_updated_at before update on public.payment_methods
  for each row execute function public.set_updated_at();

create table public.business_links (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  label text not null check (char_length(label) <= 60),
  url text not null,
  description text check (description is null or char_length(description) <= 200),
  created_at timestamptz not null default now()
);
create index business_links_business_idx on public.business_links (business_id);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  unique (business_id, endpoint)
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table public.usage_counters (
  business_id uuid not null references public.businesses (id) on delete cascade,
  period_month date not null,
  conversations_count integer not null default 0,
  messages_count integer not null default 0,
  primary key (business_id, period_month)
);

create table public.error_logs (
  id bigint generated always as identity primary key,
  source text not null default 'client',
  message text not null check (char_length(message) <= 2000),
  stack text check (stack is null or char_length(stack) <= 8000),
  path text check (path is null or char_length(path) <= 300),
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  count integer not null default 0
);

alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.knowledge_items enable row level security;
alter table public.knowledge_gaps enable row level security;
alter table public.customer_conversations enable row level security;
alter table public.customer_messages enable row level security;
alter table public.orders enable row level security;
alter table public.payment_methods enable row level security;
alter table public.business_links enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.usage_counters enable row level security;
alter table public.error_logs enable row level security;
alter table public.rate_limits enable row level security;
