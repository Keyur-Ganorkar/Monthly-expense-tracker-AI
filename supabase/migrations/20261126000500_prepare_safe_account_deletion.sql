begin;

alter table public.expenses alter column user_id drop not null;
alter table public.expenses drop constraint expenses_user_id_fkey;
alter table public.expenses add constraint expenses_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;

alter table public.household_income alter column created_by drop not null;
alter table public.household_income drop constraint household_income_created_by_fkey;
alter table public.household_income add constraint household_income_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;

alter table public.bill_schedules alter column created_by drop not null;
alter table public.bill_schedules drop constraint bill_schedules_created_by_fkey;
alter table public.bill_schedules add constraint bill_schedules_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;

alter table public.recurring_expenses alter column created_by drop not null;
alter table public.recurring_expenses drop constraint recurring_expenses_created_by_fkey;
alter table public.recurring_expenses add constraint recurring_expenses_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;

alter table public.household_invites alter column created_by drop not null;
alter table public.household_invites drop constraint household_invites_created_by_fkey;
alter table public.household_invites add constraint household_invites_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;

create or replace function public.prepare_account_deletion()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_household record;
  v_successor uuid;
begin
  if v_user is null then
    raise exception 'authentication required';
  end if;

  for v_household in
    select h.id
    from public.households h
    where h.owner_id = v_user
      and exists (select 1 from public.household_memberships m where m.household_id = h.id and m.user_id <> v_user)
  loop
    select m.user_id into v_successor
    from public.household_memberships m
    where m.household_id = v_household.id and m.user_id <> v_user and m.role = 'editor'
    order by m.created_at asc, m.user_id asc
    limit 1;

    if v_successor is null then
      raise exception 'promote a remaining household member to editor before deleting this account';
    end if;

    update public.households set owner_id = v_successor where id = v_household.id;
    update public.household_memberships set role = 'owner' where household_id = v_household.id and user_id = v_successor;
  end loop;

  delete from public.households h
  where h.owner_id = v_user
    and not exists (select 1 from public.household_memberships m where m.household_id = h.id and m.user_id <> v_user);

  delete from public.household_invites where created_by = v_user;
  update public.expenses set user_id = null where user_id = v_user;
  update public.household_income set created_by = null where created_by = v_user;
  update public.bill_schedules set created_by = null where created_by = v_user;
  update public.recurring_expenses set created_by = null where created_by = v_user;
  update public.household_expense_activity set actor_name = 'Former member' where actor_id = v_user;
end;
$$;

revoke all on function public.prepare_account_deletion() from public, anon;
grant execute on function public.prepare_account_deletion() to authenticated;

commit;
