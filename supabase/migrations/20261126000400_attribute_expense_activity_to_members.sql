alter table public.household_expense_activity add column if not exists actor_name text not null default 'Household member';
create or replace function public.log_household_expense_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_name text;
begin
  v_actor_name := coalesce(nullif(btrim(auth.jwt() -> 'user_metadata' ->> 'display_name'), ''), 'Household member');
  if tg_op = 'INSERT' then
    insert into public.household_expense_activity (household_id, actor_id, actor_name, expense_id, event_type, expense_title, amount, expense_date)
    values (new.household_id, auth.uid(), v_actor_name, new.id, 'created', new.title, new.amount, new.expense_date);
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.household_expense_activity (household_id, actor_id, actor_name, expense_id, event_type, expense_title, amount, expense_date)
    values (new.household_id, auth.uid(), v_actor_name, new.id, 'updated', new.title, new.amount, new.expense_date);
    return new;
  else
    insert into public.household_expense_activity (household_id, actor_id, actor_name, expense_id, event_type, expense_title, amount, expense_date)
    values (old.household_id, auth.uid(), v_actor_name, old.id, 'deleted', old.title, old.amount, old.expense_date);
    return old;
  end if;
end;
$$;
revoke all on function public.log_household_expense_activity() from public, anon, authenticated;
