-- Piece 2 · progress and study tools
-- Note last-reviewed time for spaced repetition, and per-user daily quiz sets.

alter table public.study_notes
  add column if not exists last_reviewed_at timestamptz;

create table if not exists public.current_affairs_daily_quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  quiz_date date not null,
  questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, quiz_date)
);

comment on table public.current_affairs_daily_quizzes is
  'One 5-question quiz per user per day, generated from current affairs briefs.';

alter table public.current_affairs_daily_quizzes enable row level security;

revoke all on table public.current_affairs_daily_quizzes from anon;
grant select, insert on table public.current_affairs_daily_quizzes to authenticated;

create policy "current_affairs_daily_quizzes_select_own"
  on public.current_affairs_daily_quizzes
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "current_affairs_daily_quizzes_insert_own"
  on public.current_affairs_daily_quizzes
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);