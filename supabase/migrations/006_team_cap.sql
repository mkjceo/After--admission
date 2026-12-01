-- At most 10 rows (owner + active members + pending invites) per business, race-proof.
create or replace function public.enforce_team_cap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.business_id::text));
  if (select count(*) from public.business_members where business_id = new.business_id) >= 10 then
    raise exception 'team_full';
  end if;
  return new;
end; $$;
revoke all on function public.enforce_team_cap() from public, anon, authenticated;
create trigger business_members_team_cap before insert on public.business_members
  for each row execute function public.enforce_team_cap();
