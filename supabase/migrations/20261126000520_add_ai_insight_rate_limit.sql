begin;

create table public.ai_insight_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_requested_at timestamptz not null
);
alter table public.ai_insight_rate_limits enable row level security;
revoke all on public.ai_insight_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.ai_insight_rate_limits to service_role;

create function public.consume_ai_insight_slot(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allowed boolean;
begin
  if auth.role() <> 'service_role' or p_user_id is null then
    raise exception 'not authorized';
  end if;

  insert into public.ai_insight_rate_limits (user_id, last_requested_at)
  values (p_user_id, now())
  on conflict (user_id) do update
    set last_requested_at = excluded.last_requested_at
    where public.ai_insight_rate_limits.last_requested_at < now() - interval '60 seconds'
  returning true into v_allowed;

  return coalesce(v_allowed, false);
end;
$$;

revoke all on function public.consume_ai_insight_slot(uuid) from public, anon, authenticated;
grant execute on function public.consume_ai_insight_slot(uuid) to service_role;

commit;
