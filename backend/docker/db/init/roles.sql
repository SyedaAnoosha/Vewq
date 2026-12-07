-- Set passwords for the Supabase service roles from POSTGRES_PASSWORD.
-- Based on Supabase's self-host roles.sql; trimmed to the services Vewq runs.
\set pgpass `echo "$POSTGRES_PASSWORD"`

ALTER USER authenticator WITH PASSWORD :'pgpass';
ALTER USER supabase_auth_admin WITH PASSWORD :'pgpass';
