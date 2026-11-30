-- Helper functions, least-privilege grants, RLS policies, DB functions. (Already applied.)
create or replace function public.is_business_member(b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.business_members m
    where m.business_id = b and m.user_id = (select auth.uid()) and m.status = 'active');
$$;
create or replace function public.is_business_owner(b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.business_members m
    where m.business_id = b and m.user_id = (select auth.uid()) and m.status = 'active' and m.role = 'owner');
$$;
revoke all on function public.is_business_member(uuid) from public, anon;
revoke all on function public.is_business_owner(uuid) from public, anon;
grant execute on function public.is_business_member(uuid) to authenticated;
grant execute on function public.is_business_owner(uuid) to authenticated;

revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

grant select (id, owner_id, name, slug, public_key, industry, description, ai_tone, ai_instructions,
              working_hours, plan_tier, conversations_included, created_at, updated_at, avatar_url,
              widget_theme_color, location, widget_wallpaper_url, first_order_celebrated_at, payment_failed_at)
  on public.businesses to authenticated;
grant update (name, industry, description, ai_tone, ai_instructions, working_hours, avatar_url,
              widget_theme_color, widget_wallpaper_url, location, first_order_celebrated_at)
  on public.businesses to authenticated;
grant select, insert, delete on public.business_members to authenticated;
grant select, insert, update, delete on public.knowledge_items to authenticated;
grant select on public.knowledge_gaps to authenticated;
grant update (resolved) on public.knowledge_gaps to authenticated;
grant select on public.customer_conversations to authenticated;
grant update (status, ai_paused) on public.customer_conversations to authenticated;
grant select on public.customer_messages to authenticated;
grant insert (conversation_id, business_id, sender, content) on public.customer_messages to authenticated;
grant select on public.orders to authenticated;
grant update (status) on public.orders to authenticated;
grant select, insert, update, delete on public.payment_methods to authenticated;
grant select on public.business_links to anon, authenticated;
grant insert, delete on public.business_links to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select on public.usage_counters to authenticated;
grant insert on public.error_logs to anon, authenticated;

create policy businesses_select on public.businesses for select to authenticated using (public.is_business_member(id));
create policy businesses_update on public.businesses for update to authenticated
  using (public.is_business_owner(id)) with check (public.is_business_owner(id));
create policy members_select on public.business_members for select to authenticated using (public.is_business_member(business_id));
create policy members_invite on public.business_members for insert to authenticated
  with check (public.is_business_owner(business_id) and role = 'staff' and status = 'pending' and user_id is null);
create policy members_remove on public.business_members for delete to authenticated
  using (public.is_business_owner(business_id) and role <> 'owner');
create policy knowledge_all on public.knowledge_items for all to authenticated
  using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));
create policy gaps_select on public.knowledge_gaps for select to authenticated using (public.is_business_member(business_id));
create policy gaps_update on public.knowledge_gaps for update to authenticated
  using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));
create policy conversations_select on public.customer_conversations for select to authenticated using (public.is_business_member(business_id));
create policy conversations_update on public.customer_conversations for update to authenticated
  using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));
create policy messages_select on public.customer_messages for select to authenticated using (public.is_business_member(business_id));
create policy messages_owner_reply on public.customer_messages for insert to authenticated
  with check (sender = 'owner' and public.is_business_member(business_id)
    and exists (select 1 from public.customer_conversations c
                where c.id = conversation_id and c.business_id = customer_messages.business_id));
create policy orders_select on public.orders for select to authenticated using (public.is_business_member(business_id));
create policy orders_update on public.orders for update to authenticated
  using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));
create policy payment_methods_owner on public.payment_methods for all to authenticated
  using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));
create policy links_public_read on public.business_links for select to anon, authenticated using (true);
create policy links_owner_insert on public.business_links for insert to authenticated with check (public.is_business_owner(business_id));
create policy links_owner_delete on public.business_links for delete to authenticated using (public.is_business_owner(business_id));
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid()) and public.is_business_member(business_id))
  with check (user_id = (select auth.uid()) and public.is_business_member(business_id));
create policy push_owner_remove on public.push_subscriptions for delete to authenticated using (public.is_business_owner(business_id));
create policy usage_select on public.usage_counters for select to authenticated using (public.is_business_member(business_id));
create policy error_logs_insert on public.error_logs for insert to anon, authenticated with check (true);

create or replace function public.claim_pending_invites()
returns integer language plpgsql security definer set search_path = public, auth as $$
declare v_email text; v_confirmed timestamptz; v_count integer;
begin
  if auth.uid() is null then return 0; end if;
  select lower(email), email_confirmed_at into v_email, v_confirmed from auth.users where id = auth.uid();
  if v_email is null or v_confirmed is null then return 0; end if;
  update public.business_members set user_id = auth.uid(), status = 'active'
   where status = 'pending' and user_id is null and lower(invited_email) = v_email;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.claim_pending_invites() from public, anon;
grant execute on function public.claim_pending_invites() to authenticated;

create or replace function public.check_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  insert into public.rate_limits as r (key, window_start, count) values (p_key, now(), 1)
  on conflict (key) do update set
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end,
    count        = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.count + 1 end
  returning r.count into v_count;
  return v_count <= p_limit;
end;
$$;
revoke all on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;

create or replace function public.increment_usage(
  p_business_id uuid, p_period_month date, p_messages integer, p_new_conversation boolean)
returns table (conversations_count integer, messages_count integer)
language plpgsql security definer set search_path = public as $$
begin
  return query
  insert into public.usage_counters as u (business_id, period_month, conversations_count, messages_count)
  values (p_business_id, p_period_month, case when p_new_conversation then 1 else 0 end, greatest(p_messages, 0))
  on conflict (business_id, period_month) do update set
    conversations_count = u.conversations_count + case when p_new_conversation then 1 else 0 end,
    messages_count = u.messages_count + greatest(p_messages, 0)
  returning u.conversations_count, u.messages_count;
end;
$$;
revoke all on function public.increment_usage(uuid, date, integer, boolean) from public, anon, authenticated;
grant execute on function public.increment_usage(uuid, date, integer, boolean) to service_role;

create or replace function public.touch_conversation_on_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.customer_conversations set updated_at = now() where id = new.conversation_id;
  return new;
end;
$$;
revoke all on function public.touch_conversation_on_message() from public, anon, authenticated;
create trigger customer_messages_touch_conversation
  after insert on public.customer_messages for each row execute function public.touch_conversation_on_message();

create or replace function public.get_order_public(p_id uuid)
returns table (id uuid, items text, delivery_details text, status text, created_at timestamptz,
  business_id uuid, business_name text, business_slug text, business_avatar_url text, business_theme_color text)
language sql stable security definer set search_path = public as $$
  select o.id, o.items, o.delivery_details, o.status, o.created_at, b.id, b.name, b.slug, b.avatar_url, b.widget_theme_color
  from public.orders o join public.businesses b on b.id = o.business_id where o.id = p_id;
$$;
revoke all on function public.get_order_public(uuid) from public;
grant execute on function public.get_order_public(uuid) to anon, authenticated;

create or replace view public.public_business_profiles as
  select id, name, slug, public_key, description, industry, avatar_url,
         widget_theme_color, widget_wallpaper_url, location, working_hours, plan_tier
  from public.businesses;
grant select on public.public_business_profiles to anon, authenticated;

alter publication supabase_realtime add table public.customer_conversations, public.customer_messages;
