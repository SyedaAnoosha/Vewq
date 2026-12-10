-- Deny by default: force RLS on every table and revoke direct access.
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
