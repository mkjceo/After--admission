-- Some businesses sell very expensive items (luxury cars, property). Raise the price ceiling
-- from 1 billion to 100 billion naira; the column (numeric(14,2)) already holds far more.
alter table public.knowledge_items drop constraint if exists knowledge_items_price_check;
alter table public.knowledge_items add constraint knowledge_items_price_check
  check (price is null or (price >= 0 and price <= 100000000000));
