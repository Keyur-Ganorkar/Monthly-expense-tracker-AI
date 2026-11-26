alter table public.expenses add column if not exists import_fingerprint text;
create unique index if not exists expenses_household_import_fingerprint_unique on public.expenses (household_id, import_fingerprint);
