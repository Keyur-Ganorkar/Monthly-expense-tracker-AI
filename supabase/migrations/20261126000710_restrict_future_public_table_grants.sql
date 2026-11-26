begin;

revoke maintain, truncate, references, trigger on all tables in schema public from authenticated;

alter default privileges for role postgres in schema public
  revoke all privileges on tables from anon;
alter default privileges for role postgres in schema public
  revoke maintain, truncate, references, trigger on tables from authenticated;

commit;
