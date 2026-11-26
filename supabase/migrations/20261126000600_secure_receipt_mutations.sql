begin;

create or replace function public.attach_expense_receipt(
  p_expense_id uuid,
  p_path text,
  p_file_name text,
  p_content_type text,
  p_size integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_previous_path text;
begin
  select e.household_id, e.receipt_path
  into v_household_id, v_previous_path
  from public.expenses e
  where e.id = p_expense_id;

  if not found or not public.can_edit_household(v_household_id) then
    raise exception 'Permission denied';
  end if;
  if p_path is null or p_path not like ('receipts/' || v_household_id::text || '/' || p_expense_id::text || '/%') then
    raise exception 'Invalid receipt path';
  end if;
  if p_content_type not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
    or p_size is null or p_size < 1 or p_size > 3145728 then
    raise exception 'Invalid receipt file';
  end if;
  if p_file_name is null or length(p_file_name) < 1 or length(p_file_name) > 120 then
    raise exception 'Invalid receipt filename';
  end if;

  update public.expenses
  set receipt_path = p_path,
      receipt_file_name = p_file_name,
      receipt_content_type = p_content_type,
      receipt_size = p_size
  where id = p_expense_id;

  return v_previous_path;
end;
$$;

create or replace function public.remove_expense_receipt(p_expense_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_previous_path text;
begin
  select e.household_id, e.receipt_path
  into v_household_id, v_previous_path
  from public.expenses e
  where e.id = p_expense_id;

  if not found or not public.can_edit_household(v_household_id) then
    raise exception 'Permission denied';
  end if;

  update public.expenses
  set receipt_path = null,
      receipt_file_name = null,
      receipt_content_type = null,
      receipt_size = null
  where id = p_expense_id;

  return v_previous_path;
end;
$$;

revoke all on function public.attach_expense_receipt(uuid, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.remove_expense_receipt(uuid) from public, anon, authenticated;
grant execute on function public.attach_expense_receipt(uuid, text, text, text, integer) to authenticated;
grant execute on function public.remove_expense_receipt(uuid) to authenticated;

commit;
