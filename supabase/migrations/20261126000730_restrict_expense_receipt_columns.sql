begin;

revoke insert, update on table public.expenses from authenticated;
revoke insert (id, created_at, expense_date, title, amount, payment_mode, user_id, household_id, category_id, recurring_schedule_id, recurring_occurrence_date, receipt_path, receipt_file_name, receipt_content_type, receipt_size, bill_schedule_id, bill_occurrence_date, import_fingerprint) on table public.expenses from authenticated;
revoke update (id, created_at, expense_date, title, amount, payment_mode, user_id, household_id, category_id, recurring_schedule_id, recurring_occurrence_date, receipt_path, receipt_file_name, receipt_content_type, receipt_size, bill_schedule_id, bill_occurrence_date, import_fingerprint) on table public.expenses from authenticated;

grant insert (expense_date, title, amount, payment_mode, user_id, household_id, category_id, import_fingerprint) on table public.expenses to authenticated;
grant update (expense_date, title, amount, payment_mode, category_id) on table public.expenses to authenticated;

commit;
