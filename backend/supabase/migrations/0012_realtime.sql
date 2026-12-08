-- 0012 · Live diary. Changes to viewings are streamed by Supabase Realtime.
-- Realtime checks each subscriber's RLS policies before sending a change, so a user
-- only hears about viewings they could read anyway (same rules as 0006).
alter publication supabase_realtime add table public.viewings;
