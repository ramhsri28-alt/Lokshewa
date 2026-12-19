-- Stage 1 · user onboarding (exam date, study hours, daily target)
-- Stored on the existing per-user preferences row. Forward only.

alter table public.user_preferences
  add column if not exists exam_date date,
  add column if not exists study_hours_per_day numeric(4, 2),
  add column if not exists daily_question_target integer,
  add column if not exists onboarding_completed_at timestamptz;

alter table public.user_preferences
  add constraint user_preferences_study_hours_range
    check (study_hours_per_day is null or (study_hours_per_day >= 0.5 and study_hours_per_day <= 24)),
  add constraint user_preferences_daily_target_range
    check (daily_question_target is null or (daily_question_target >= 1 and daily_question_target <= 500));

comment on column public.user_preferences.exam_date is
  'The user chosen Loksewa exam date. Used for the dashboard countdown.';
comment on column public.user_preferences.study_hours_per_day is
  'Planned study hours per day from onboarding.';
comment on column public.user_preferences.daily_question_target is
  'Daily MCQ target from onboarding.';
comment on column public.user_preferences.onboarding_completed_at is
  'When the user finished onboarding. Null means show the onboarding card.';