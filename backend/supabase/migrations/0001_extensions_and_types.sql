-- 0001 · Extensions, private schema, enums.
create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- Private schema for helper functions. Not exposed through the REST API.
create schema if not exists app;
revoke all on schema app from public;

create type public.app_role as enum ('admin', 'agent', 'landlord');
create type public.viewing_status as enum ('booked', 'confirmed', 'cancelled');
