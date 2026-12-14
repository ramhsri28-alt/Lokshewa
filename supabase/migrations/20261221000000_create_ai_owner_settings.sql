-- AI provider settings saved by the owner on the website Settings page.
--
-- One row for the owner account only. The key is stored in this project's
-- database. Row-level security allows the row to be read or changed only by
-- the owner account (user_id = auth.uid() and is_app_owner()). anon gets
-- nothing. No API route returns the key; the server reads it on the server
-- only and describe() never includes it.
--
-- Forward only: never edit this file after it is applied.

create table if not exists public.ai_owner_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  base_url text not null,
  model text not null,
  api_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_owner_settings_base_url_length check (char_length(base_url) between 1 and 500),
  constraint ai_owner_settings_base_url_https check (base_url like 'https://%'),
  constraint ai_owner_settings_model_length check (char_length(model) between 1 and 200),
  constraint ai_owner_settings_key_length check (char_length(api_key) between 1 and 500)
);

comment on table public.ai_owner_settings is
  'Owner-only AI provider settings saved from the website Settings page. Never returned by an API route.';

alter table public.ai_owner_settings enable row level security;

revoke all on table public.ai_owner_settings from anon, authenticated;

grant select, insert, update on table public.ai_owner_settings to authenticated;

drop policy if exists ai_owner_settings_select_own on public.ai_owner_settings;
create policy ai_owner_settings_select_own
  on public.ai_owner_settings for select
  to authenticated
  using ((select auth.uid()) = user_id and public.is_app_owner());

drop policy if exists ai_owner_settings_insert_own on public.ai_owner_settings;
create policy ai_owner_settings_insert_own
  on public.ai_owner_settings for insert
  to authenticated
  with check ((select auth.uid()) = user_id and public.is_app_owner());

drop policy if exists ai_owner_settings_update_own on public.ai_owner_settings;
create policy ai_owner_settings_update_own
  on public.ai_owner_settings for update
  to authenticated
  using ((select auth.uid()) = user_id and public.is_app_owner())
  with check ((select auth.uid()) = user_id and public.is_app_owner());

-- Server read path. Returns the row only when the caller is the owner.
-- Because of RLS the owner sees their own row; this function makes the
-- owner rule explicit and auditable in one place.
create or replace function public.get_ai_owner_settings_for_server()
returns table (base_url text, model text, api_key text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.base_url, s.model, s.api_key
  from public.ai_owner_settings s
  where s.user_id = auth.uid()
    and public.is_app_owner()
  limit 1;
$$;

comment on function public.get_ai_owner_settings_for_server() is
  'Returns owner AI settings for server use only. Empty when the caller is not the owner.';

revoke execute on function public.get_ai_owner_settings_for_server() from public, anon;
grant execute on function public.get_ai_owner_settings_for_server() to authenticated;
