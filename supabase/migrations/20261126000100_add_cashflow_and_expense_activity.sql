create table if not exists public.household_income (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete restrict,
  income_date date not null,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  amount numeric(12,2) not null check (amount > 0),
  note text,
  created_at timestamptz not null default now()
);
alter table public.household_income enable row level security;
grant select, insert, update, delete on public.household_income to authenticated;
drop policy if exists household_income_select_member on public.household_income;
create policy household_income_select_member on public.household_income for select to authenticated using (public.is_household_member(household_id));
drop policy if exists household_income_insert_editor on public.household_income;
create policy household_income_insert_editor on public.household_income for insert to authenticated with check (created_by = auth.uid() and public.can_edit_household(household_id));
drop policy if exists household_income_update_editor on public.household_income;
create policy household_income_update_editor on public.household_income for update to authenticated using (public.can_edit_household(household_id)) with check (public.can_edit_household(household_id));
drop policy if exists household_income_delete_editor on public.household_income;
create policy household_income_delete_editor on public.household_income for delete to authenticated using (public.can_edit_household(household_id));

create table if not exists public.bill_schedules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete restrict,
  category_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  amount numeric(12,2) not null check (amount > 0),
  payment_mode text not null check (payment_mode in ('Cash', 'Online')),
  frequency text not null check (frequency in ('once', 'weekly', 'monthly', 'yearly')),
  next_due date not null,
  schedule_day smallint not null check (schedule_day between 1 and 31),
  schedule_month smallint check (schedule_month between 1 and 12),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint bill_schedules_category_household_fkey foreign key (category_id, household_id) references public.expense_categories(id, household_id) on delete set null (category_id)
);
alter table public.bill_schedules enable row level security;
grant select, insert, update, delete on public.bill_schedules to authenticated;
drop policy if exists bill_schedules_select_member on public.bill_schedules;
create policy bill_schedules_select_member on public.bill_schedules for select to authenticated using (public.is_household_member(household_id));
drop policy if exists bill_schedules_insert_editor on public.bill_schedules;
create policy bill_schedules_insert_editor on public.bill_schedules for insert to authenticated with check (created_by = auth.uid() and public.can_edit_household(household_id));
drop policy if exists bill_schedules_update_editor on public.bill_schedules;
create policy bill_schedules_update_editor on public.bill_schedules for update to authenticated using (public.can_edit_household(household_id)) with check (public.can_edit_household(household_id));
drop policy if exists bill_schedules_delete_editor on public.bill_schedules;
create policy bill_schedules_delete_editor on public.bill_schedules for delete to authenticated using (public.can_edit_household(household_id));

alter table public.expenses add column if not exists bill_schedule_id uuid references public.bill_schedules(id) on delete set null;
alter table public.expenses add column if not exists bill_occurrence_date date;
create unique index if not exists expenses_bill_occurrence_unique on public.expenses (bill_schedule_id, bill_occurrence_date) where bill_schedule_id is not null;

create table if not exists public.household_expense_activity (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  expense_id uuid not null,
  event_type text not null check (event_type in ('created', 'updated', 'deleted')),
  expense_title text not null,
  amount numeric(12,2) not null,
  expense_date date not null,
  created_at timestamptz not null default now()
);
alter table public.household_expense_activity enable row level security;
grant select on public.household_expense_activity to authenticated;
drop policy if exists household_expense_activity_select_member on public.household_expense_activity;
create policy household_expense_activity_select_member on public.household_expense_activity for select to authenticated using (public.is_household_member(household_id));

create or replace function public.log_household_expense_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.household_expense_activity (household_id, actor_id, expense_id, event_type, expense_title, amount, expense_date)
    values (new.household_id, auth.uid(), new.id, 'created', new.title, new.amount, new.expense_date);
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.household_expense_activity (household_id, actor_id, expense_id, event_type, expense_title, amount, expense_date)
    values (new.household_id, auth.uid(), new.id, 'updated', new.title, new.amount, new.expense_date);
    return new;
  else
    insert into public.household_expense_activity (household_id, actor_id, expense_id, event_type, expense_title, amount, expense_date)
    values (old.household_id, auth.uid(), old.id, 'deleted', old.title, old.amount, old.expense_date);
    return old;
  end if;
end;
$$;
revoke all on function public.log_household_expense_activity() from public, anon, authenticated;
drop trigger if exists expenses_log_household_activity on public.expenses;
create trigger expenses_log_household_activity after insert or update or delete on public.expenses for each row execute function public.log_household_expense_activity();

create or replace function public.mark_bill_paid(p_bill_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bill public.bill_schedules%rowtype;
  v_expense_id uuid;
  v_next_month date;
  v_last_day integer;
  v_next_due date;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  select * into v_bill from public.bill_schedules where id = p_bill_id for update;
  if not found or not public.can_edit_household(v_bill.household_id) or not v_bill.active then
    raise exception 'Bill is unavailable';
  end if;
  insert into public.expenses (expense_date, title, amount, payment_mode, user_id, household_id, category_id, bill_schedule_id, bill_occurrence_date)
  values (v_bill.next_due, v_bill.title, v_bill.amount, v_bill.payment_mode, auth.uid(), v_bill.household_id, v_bill.category_id, v_bill.id, v_bill.next_due)
  on conflict (bill_schedule_id, bill_occurrence_date) where bill_schedule_id is not null do nothing
  returning id into v_expense_id;
  if v_expense_id is null then
    raise exception 'This bill occurrence has already been recorded';
  end if;
  if v_bill.frequency = 'once' then
    update public.bill_schedules set active = false where id = v_bill.id;
  elsif v_bill.frequency = 'weekly' then
    update public.bill_schedules set next_due = v_bill.next_due + 7 where id = v_bill.id;
  elsif v_bill.frequency = 'yearly' then
    update public.bill_schedules set next_due = (v_bill.next_due + interval '1 year')::date where id = v_bill.id;
  else
    v_next_month := (date_trunc('month', v_bill.next_due::timestamp) + interval '1 month')::date;
    v_last_day := extract(day from (date_trunc('month', v_next_month::timestamp) + interval '1 month' - interval '1 day'))::integer;
    v_next_due := v_next_month + least(v_bill.schedule_day, v_last_day) - 1;
    update public.bill_schedules set next_due = v_next_due where id = v_bill.id;
  end if;
  return v_expense_id;
end;
$$;
revoke all on function public.mark_bill_paid(uuid) from public, anon;
grant execute on function public.mark_bill_paid(uuid) to authenticated;
