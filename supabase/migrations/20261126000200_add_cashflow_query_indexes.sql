create index if not exists household_income_household_date_idx on public.household_income (household_id, income_date desc);
create index if not exists bill_schedules_household_due_idx on public.bill_schedules (household_id, next_due);
create index if not exists household_expense_activity_household_created_idx on public.household_expense_activity (household_id, created_at desc);
