begin;

drop function public.prepare_account_deletion();

create function public.prepare_account_deletion(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household record;
  v_successor uuid;
begin
  if auth.role() <> 'service_role' or p_user_id is null then
    raise exception 'not authorized';
  end if;

  for v_household in
    select h.id
    from public.households h
    where h.owner_id = p_user_id
      and exists (select 1 from public.household_memberships m where m.household_id = h.id and m.user_id <> p_user_id)
  loop
    select m.user_id into v_successor
    from public.household_memberships m
    where m.household_id = v_household.id and m.user_id <> p_user_id and m.role = 'editor'
    order by m.created_at asc, m.user_id asc
    limit 1;

    if v_successor is null then
      raise exception 'promote a remaining household member to editor before deleting this account';
    end if;

    update public.households set owner_id = v_successor where id = v_household.id;
    update public.household_memberships set role = 'owner' where household_id = v_household.id and user_id = v_successor;
  end loop;

  delete from public.households h
  where h.owner_id = p_user_id
    and not exists (select 1 from public.household_memberships m where m.household_id = h.id and m.user_id <> p_user_id);

  delete from public.household_invites where created_by = p_user_id;
  update public.expenses set user_id = null where user_id = p_user_id;
  update public.household_income set created_by = null where created_by = p_user_id;
  update public.bill_schedules set created_by = null where created_by = p_user_id;
  update public.recurring_expenses set created_by = null where created_by = p_user_id;
  update public.household_expense_activity set actor_name = 'Former member' where actor_id = p_user_id;
end;
$$;

revoke all on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;

commit;
