-- Piece 3: flashcards, mnemonics and theme preference.

create table if not exists public.note_study_extras (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  note_id uuid not null references public.study_notes (id) on delete cascade,
  flashcards jsonb not null default '[]'::jsonb,
  mnemonics jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, note_id)
);

alter table public.note_study_extras enable row level security;

drop policy if exists "note_study_extras_select_own" on public.note_study_extras;
create policy "note_study_extras_select_own"
  on public.note_study_extras
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "note_study_extras_insert_own" on public.note_study_extras;
create policy "note_study_extras_insert_own"
  on public.note_study_extras
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "note_study_extras_update_own" on public.note_study_extras;
create policy "note_study_extras_update_own"
  on public.note_study_extras
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "note_study_extras_delete_own" on public.note_study_extras;
create policy "note_study_extras_delete_own"
  on public.note_study_extras
  for delete
  to authenticated
  using (auth.uid() = user_id);

create index if not exists note_study_extras_user_id_idx
  on public.note_study_extras (user_id);

create index if not exists note_study_extras_note_id_idx
  on public.note_study_extras (note_id);

alter table public.user_preferences
  add column if not exists theme_preference text not null default 'system';

alter table public.user_preferences
  drop constraint if exists user_preferences_theme_preference_check;

alter table public.user_preferences
  add constraint user_preferences_theme_preference_check
  check (theme_preference in ('light', 'dark', 'system'));
