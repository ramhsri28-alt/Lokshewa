-- Stage 1 · user_preferences
-- Language and time zone per user. Defaults: Nepali, Asia/Kathmandu.
-- Forward only: never edit this file after it is applied. Add a new migration.

create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  preferred_language text not null default 'ne',
  timezone text not null default 'Asia/Kathmandu',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_preferences_language_allowed
    check (preferred_language in ('ne', 'en')),
  constraint user_preferences_timezone_length
    check (char_length(timezone) between 1 and 64)
);

comment on table public.user_preferences is
  'Per-user display preferences. No examination data, no progress data.';

alter table public.user_preferences enable row level security;

revoke all on table public.user_preferences from anon;
grant select, update on table public.user_preferences to authenticated;

create policy "user_preferences_select_own"
  on public.user_preferences
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "user_preferences_update_own"
  on public.user_preferences
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create trigger user_preferences_set_updated_at
  before update on public.user_preferences
  for each row
  execute function public.set_updated_at();

-- One preferences row per profile, created with the profile.
create or replace function public.handle_new_profile_preferences()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_profile_preferences() from public;
revoke execute on function public.handle_new_profile_preferences() from anon;
revoke execute on function public.handle_new_profile_preferences() from authenticated;

create trigger profiles_create_preferences
  after insert on public.profiles
  for each row
  execute function public.handle_new_profile_preferences();

-- Backfill any profile that existed before this migration.
insert into public.user_preferences (user_id)
select id from public.profiles
on conflict (user_id) do nothing;
