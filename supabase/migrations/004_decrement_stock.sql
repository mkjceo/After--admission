-- Atomically reduce stock for one product. Returns the new quantity, or NULL if the item is not
-- tracked, not found, or has too little stock. Only the chat edge function (service role) may call it.
create or replace function public.decrement_stock(p_item_id uuid, p_business_id uuid, p_qty integer)
returns integer language plpgsql security definer set search_path = public as $$
declare v_new integer;
begin
  if p_qty is null or p_qty < 1 then return null; end if;
  update public.knowledge_items set stock_quantity = stock_quantity - p_qty
   where id = p_item_id and business_id = p_business_id and stock_quantity is not null and stock_quantity >= p_qty
  returning stock_quantity into v_new;
  return v_new;
end;
$$;
revoke all on function public.decrement_stock(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.decrement_stock(uuid, uuid, integer) to service_role;
