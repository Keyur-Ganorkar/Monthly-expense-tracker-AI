begin;

create or replace function public.is_household_member(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_memberships m
    where m.household_id = p_household_id and m.user_id = (select auth.uid())
  )
$$;

create or replace function public.can_edit_household(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_memberships m
    where m.household_id = p_household_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'editor')
  )
$$;

create or replace function public.is_household_owner(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_memberships m
    where m.household_id = p_household_id
      and m.user_id = (select auth.uid())
      and m.role = 'owner'
  )
$$;

revoke all on function public.is_household_member(uuid) from public, anon;
revoke all on function public.can_edit_household(uuid) from public, anon;
revoke all on function public.is_household_owner(uuid) from public, anon;
grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.can_edit_household(uuid) to authenticated;
grant execute on function public.is_household_owner(uuid) to authenticated;

alter table public.expenses enable row level security;
grant select, insert, update, delete on public.expenses to authenticated;

drop policy if exists expenses_select_household on public.expenses;
create policy expenses_select_household on public.expenses
  for select to authenticated
  using (public.is_household_member(household_id));

drop policy if exists expenses_insert_household on public.expenses;
create policy expenses_insert_household on public.expenses
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and public.can_edit_household(household_id)
    and (
      category_id is null
      or exists (
        select 1 from public.expense_categories c
        where c.id = expenses.category_id and c.household_id = expenses.household_id
      )
    )
  );

drop policy if exists expenses_update_household on public.expenses;
create policy expenses_update_household on public.expenses
  for update to authenticated
  using (public.can_edit_household(household_id))
  with check (
    public.can_edit_household(household_id)
    and (
      category_id is null
      or exists (
        select 1 from public.expense_categories c
        where c.id = expenses.category_id and c.household_id = expenses.household_id
      )
    )
  );

drop policy if exists expenses_delete_household on public.expenses;
create policy expenses_delete_household on public.expenses
  for delete to authenticated
  using (public.can_edit_household(household_id));

commit;
