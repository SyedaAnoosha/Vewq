-- 0005 · Deny by default. Row Level Security is on (and forced) for every table,
-- and app roles get no direct table access. Read policies and booking functions
-- are added in later migrations, each with tests. Until then: nobody sees anything.
do $$
declare t text;
begin
  foreach t in array array['agencies', 'profiles', 'working_hours', 'properties',
                           'app_settings', 'viewings', 'magic_links', 'audit_log']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;
