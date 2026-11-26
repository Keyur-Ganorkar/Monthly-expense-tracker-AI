begin;

alter default privileges for role postgres in schema public
  revoke all privileges on tables from anon, authenticated;

commit;
