-- Any change to a conversation (status, AI paused/handed back, new message) moves updated_at forward.
-- The dashboard inbox merges conversation updates by updated_at; without this a slow background
-- refresh could overwrite a newer status with an older one that had the same timestamp.
create trigger customer_conversations_updated_at
  before update on public.customer_conversations
  for each row execute function public.set_updated_at();
