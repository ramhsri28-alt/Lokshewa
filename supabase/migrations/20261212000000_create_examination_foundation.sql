-- Product roadmap Stage 1 · core study and examination foundation
--
-- Structure only. This migration adds no syllabus content, no questions, no
-- examination result and no official PSC value. Every configuration column is
-- nullable on purpose: null means "not captured yet".
--
-- Forward only: never edit this file after it is applied. Add a new migration.

-- 1. Examination ------------------------------------------------------------

create table if not exists public.examinations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint examinations_code_format check (code ~ '^[a-z0-9-]{2,64}$'),
  constraint examinations_name_length check (char_length(name) between 1 and 120),
  constraint examinations_status_allowed check (status in ('draft', 'active', 'retired'))
);

comment on table public.examinations is
  'One examination. Reference data. Populated by a migration, read by everyone signed in.';

-- 2. Paper ------------------------------------------------------------------

create table if not exists public.papers (
  id uuid primary key default gen_random_uuid(),
  examination_id uuid not null references public.examinations (id) on delete restrict,
  code text not null,
  name text not null,
  position smallint not null,
  status text not null default 'reserved',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint papers_code_allowed check (code in ('paper-1', 'paper-2', 'paper-3')),
  constraint papers_position_allowed check (position between 1 and 3),
  constraint papers_name_length check (char_length(name) between 1 and 60),
  constraint papers_status_allowed check (status in ('reserved', 'draft', 'active', 'retired')),
  constraint papers_code_unique_per_examination unique (examination_id, code),
  constraint papers_position_unique_per_examination unique (examination_id, position)
);

comment on table public.papers is
  'A paper of an examination. Paper II and Paper III exist as reserved rows only.';

-- 3. Syllabus version -------------------------------------------------------

create table if not exists public.syllabus_versions (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.papers (id) on delete restrict,
  version_label text not null,
  publication_date date,
  effective_date date,
  source_reference text,
  verification_status text not null default 'unknown',
  approval_status text not null default 'pending',
  is_active boolean not null default false,
  superseded_by_version_id uuid references public.syllabus_versions (id) on delete restrict,
  verified_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint syllabus_versions_label_length check (char_length(version_label) between 1 and 64),
  constraint syllabus_versions_verification_allowed
    check (verification_status in ('unknown', 'draft', 'verified', 'approved', 'retired')),
  constraint syllabus_versions_approval_allowed
    check (approval_status in ('pending', 'approved', 'rejected')),
  constraint syllabus_versions_source_length
    check (source_reference is null or char_length(source_reference) between 1 and 2000),
  constraint syllabus_versions_unique_per_paper unique (paper_id, version_label),
  -- An active version must be both verified and approved.
  constraint syllabus_versions_active_requires_approval
    check (not is_active or (verification_status = 'approved' and approval_status = 'approved')),
  -- A verified or approved version must cite a source.
  constraint syllabus_versions_source_required_when_reviewed
    check (
      verification_status in ('unknown', 'draft')
      or (source_reference is not null and char_length(trim(source_reference)) > 0)
    ),
  -- A retired version records what replaced it, so history is traceable.
  constraint syllabus_versions_retired_has_successor
    check (
      verification_status <> 'retired'
      or superseded_by_version_id is not null
    ),
  constraint syllabus_versions_no_self_successor
    check (superseded_by_version_id is distinct from id)
);

comment on table public.syllabus_versions is
  'Versioned syllabus metadata. A new version never overwrites an old one.';

-- Only one active syllabus version per paper.
create unique index if not exists syllabus_versions_one_active_per_paper
  on public.syllabus_versions (paper_id)
  where is_active;

create index if not exists syllabus_versions_paper_id_idx
  on public.syllabus_versions (paper_id);

-- 4. Subject -> Chapter -> Topic -------------------------------------------

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.papers (id) on delete restrict,
  syllabus_version_id uuid not null references public.syllabus_versions (id) on delete restrict,
  title text not null,
  position smallint not null,
  status text not null default 'draft',
  source_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subjects_title_length check (char_length(title) between 1 and 200),
  constraint subjects_position_positive check (position >= 1),
  constraint subjects_status_allowed check (status in ('reserved', 'draft', 'active', 'retired')),
  constraint subjects_source_length
    check (source_reference is null or char_length(source_reference) between 1 and 2000),
  constraint subjects_title_unique_per_version unique (syllabus_version_id, title)
);

comment on table public.subjects is
  'Subjects of one syllabus version. Empty until official syllabus data is verified.';

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete restrict,
  title text not null,
  position smallint not null,
  status text not null default 'draft',
  source_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chapters_title_length check (char_length(title) between 1 and 200),
  constraint chapters_position_positive check (position >= 1),
  constraint chapters_status_allowed check (status in ('reserved', 'draft', 'active', 'retired')),
  constraint chapters_source_length
    check (source_reference is null or char_length(source_reference) between 1 and 2000),
  constraint chapters_title_unique_per_subject unique (subject_id, title)
);

comment on table public.chapters is
  'Chapters of one subject. Structure only; no invented chapter titles.';

create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters (id) on delete restrict,
  title text not null,
  position smallint not null,
  status text not null default 'draft',
  source_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint topics_title_length check (char_length(title) between 1 and 200),
  constraint topics_position_positive check (position >= 1),
  constraint topics_status_allowed check (status in ('reserved', 'draft', 'active', 'retired')),
  constraint topics_source_length
    check (source_reference is null or char_length(source_reference) between 1 and 2000),
  constraint topics_title_unique_per_chapter unique (chapter_id, title)
);

comment on table public.topics is
  'Topics of one chapter. PDF notes, questions and OMR items link here later.';

-- 5. Examination configuration ---------------------------------------------

create table if not exists public.examination_configurations (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.papers (id) on delete restrict,
  syllabus_version_id uuid references public.syllabus_versions (id) on delete restrict,
  version_label text not null,
  status text not null default 'unknown',
  is_active boolean not null default false,
  duration_minutes integer,
  total_questions integer,
  marks_per_question numeric(6, 2),
  total_marks numeric(8, 2),
  negative_marks_per_wrong_answer numeric(6, 2),
  passing_marks numeric(8, 2),
  question_selection_rules jsonb not null default '{}'::jsonb,
  randomize_question_order boolean not null default false,
  randomize_option_order boolean not null default false,
  availability text not null default 'unavailable',
  verified_at timestamptz,
  approved_at timestamptz,
  retired_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint examination_configurations_label_length
    check (char_length(version_label) between 1 and 64),
  constraint examination_configurations_status_allowed
    check (status in ('unknown', 'draft', 'verified', 'approved', 'retired')),
  constraint examination_configurations_availability_allowed
    check (availability in ('unavailable', 'scheduled', 'available', 'closed')),
  constraint examination_configurations_duration_range
    check (duration_minutes is null or duration_minutes between 1 and 1440),
  constraint examination_configurations_question_range
    check (total_questions is null or total_questions between 1 and 500),
  constraint examination_configurations_marks_positive
    check (marks_per_question is null or (marks_per_question > 0 and marks_per_question <= 1000)),
  constraint examination_configurations_total_marks_non_negative
    check (total_marks is null or total_marks >= 0),
  constraint examination_configurations_negative_non_negative
    check (negative_marks_per_wrong_answer is null or negative_marks_per_wrong_answer >= 0),
  constraint examination_configurations_passing_non_negative
    check (passing_marks is null or passing_marks >= 0),
  constraint examination_configurations_penalty_not_above_marks
    check (
      negative_marks_per_wrong_answer is null
      or marks_per_question is null
      or negative_marks_per_wrong_answer <= marks_per_question
    ),
  constraint examination_configurations_passing_not_above_total
    check (passing_marks is null or total_marks is null or passing_marks <= total_marks),
  constraint examination_configurations_unique_per_paper unique (paper_id, version_label),
  -- An active configuration must be approved and complete.
  constraint examination_configurations_active_requires_approval
    check (not is_active or status = 'approved'),
  constraint examination_configurations_active_is_complete
    check (
      not is_active
      or (
        duration_minutes is not null
        and total_questions is not null
        and marks_per_question is not null
        and total_marks is not null
        and negative_marks_per_wrong_answer is not null
      )
    ),
  -- A verified or approved configuration must say when it was reviewed.
  constraint examination_configurations_verified_has_timestamp
    check (status not in ('verified', 'approved') or verified_at is not null),
  constraint examination_configurations_approved_has_timestamp
    check (status <> 'approved' or approved_at is not null)
);

comment on table public.examination_configurations is
  'One versioned configuration per paper. Values are nullable until verified.';

create unique index if not exists examination_configurations_one_active_per_paper
  on public.examination_configurations (paper_id)
  where is_active;

create index if not exists examination_configurations_paper_id_idx
  on public.examination_configurations (paper_id);

-- 6. Examination attempt ----------------------------------------------------

create table if not exists public.examination_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  paper_id uuid not null references public.papers (id) on delete restrict,
  configuration_id uuid not null references public.examination_configurations (id) on delete restrict,
  configuration_snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'draft',
  started_at timestamptz,
  submitted_at timestamptz,
  evaluated_at timestamptz,
  time_limit_seconds integer,
  score numeric(8, 2),
  max_score numeric(8, 2),
  result_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint examination_attempts_status_allowed
    check (status in ('draft', 'in_progress', 'submitted', 'evaluated', 'abandoned')),
  constraint examination_attempts_time_limit_positive
    check (time_limit_seconds is null or time_limit_seconds > 0),
  constraint examination_attempts_started_has_timestamp
    check (status not in ('in_progress', 'submitted', 'evaluated') or started_at is not null),
  constraint examination_attempts_submitted_has_timestamp
    check (status not in ('submitted', 'evaluated') or submitted_at is not null),
  constraint examination_attempts_evaluated_has_timestamp
    check (status <> 'evaluated' or evaluated_at is not null),
  constraint examination_attempts_evaluated_has_score
    check (status <> 'evaluated' or score is not null)
);

comment on table public.examination_attempts is
  'One user attempt at one paper. Submitted attempts are frozen and kept forever.';

create index if not exists examination_attempts_user_id_idx
  on public.examination_attempts (user_id);
create index if not exists examination_attempts_paper_id_idx
  on public.examination_attempts (paper_id);

create table if not exists public.examination_attempt_questions (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.examination_attempts (id) on delete cascade,
  -- Opaque until the question bank exists. Never a foreign key to a table that
  -- does not exist yet.
  question_reference text not null,
  position smallint not null,
  question_type text not null default 'mcq_single',
  option_count smallint,
  selected_options text[],
  marked_for_review boolean not null default false,
  is_answered boolean not null default false,
  awarded_marks numeric(6, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint examination_attempt_questions_reference_length
    check (char_length(question_reference) between 1 and 200),
  constraint examination_attempt_questions_position_positive check (position >= 1),
  constraint examination_attempt_questions_type_allowed
    check (question_type in ('mcq_single', 'mcq_multiple')),
  constraint examination_attempt_questions_option_count_range
    check (option_count is null or option_count between 2 and 10),
  constraint examination_attempt_questions_answered_matches_options
    check (is_answered = (coalesce(cardinality(selected_options), 0) > 0)),
  constraint examination_attempt_questions_position_unique unique (attempt_id, position),
  constraint examination_attempt_questions_reference_unique unique (attempt_id, question_reference)
);

comment on table public.examination_attempt_questions is
  'Frozen question order and answers of one attempt. No question content lives here.';

create index if not exists examination_attempt_questions_attempt_id_idx
  on public.examination_attempt_questions (attempt_id);

-- 7. Immutability: a submitted attempt cannot change ------------------------

create or replace function public.enforce_attempt_immutability()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Owner, paper and configuration are fixed for the life of the attempt.
  if new.user_id is distinct from old.user_id
     or new.paper_id is distinct from old.paper_id
     or new.configuration_id is distinct from old.configuration_id
     or new.configuration_snapshot is distinct from old.configuration_snapshot
     or new.started_at is distinct from old.started_at
     or new.time_limit_seconds is distinct from old.time_limit_seconds then
    raise exception 'An attempt cannot change its owner, paper or configuration.'
      using errcode = 'check_violation';
  end if;

  if old.status = 'evaluated' then
    raise exception 'An evaluated attempt is read-only.' using errcode = 'check_violation';
  end if;

  if old.status in ('submitted', 'evaluated') then
    if new.status is distinct from old.status
       or new.submitted_at is distinct from old.submitted_at then
      raise exception 'A submitted attempt is read-only.' using errcode = 'check_violation';
    end if;
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'draft' and new.status in ('in_progress', 'abandoned'))
      or (old.status = 'in_progress' and new.status in ('submitted', 'abandoned'))
      or (old.status = 'submitted' and new.status = 'evaluated')
    ) then
      raise exception 'Attempt status cannot change from % to %.', old.status, new.status
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_attempt_immutability() from public;

create trigger examination_attempts_immutable_after_submit
  before update on public.examination_attempts
  for each row
  execute function public.enforce_attempt_immutability();

create or replace function public.enforce_attempt_question_immutability()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  parent_status text;
begin
  select a.status into parent_status
  from public.examination_attempts a
  where a.id = coalesce(new.attempt_id, old.attempt_id);

  if parent_status in ('submitted', 'evaluated') then
    raise exception 'Answers cannot change after submission.' using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_attempt_question_immutability() from public;

create trigger examination_attempt_questions_immutable_after_submit
  before insert or update or delete on public.examination_attempt_questions
  for each row
  execute function public.enforce_attempt_question_immutability();

-- 8. updated_at triggers ----------------------------------------------------

create trigger examinations_set_updated_at
  before update on public.examinations
  for each row execute function public.set_updated_at();

create trigger papers_set_updated_at
  before update on public.papers
  for each row execute function public.set_updated_at();

create trigger syllabus_versions_set_updated_at
  before update on public.syllabus_versions
  for each row execute function public.set_updated_at();

create trigger subjects_set_updated_at
  before update on public.subjects
  for each row execute function public.set_updated_at();

create trigger chapters_set_updated_at
  before update on public.chapters
  for each row execute function public.set_updated_at();

create trigger topics_set_updated_at
  before update on public.topics
  for each row execute function public.set_updated_at();

create trigger examination_configurations_set_updated_at
  before update on public.examination_configurations
  for each row execute function public.set_updated_at();

create trigger examination_attempts_set_updated_at
  before update on public.examination_attempts
  for each row execute function public.set_updated_at();

create trigger examination_attempt_questions_set_updated_at
  before update on public.examination_attempt_questions
  for each row execute function public.set_updated_at();

-- 9. Row level security -----------------------------------------------------
--
-- Reference data is readable by every signed-in user and writable by nobody
-- through the API. There is no administrator role yet, so no write policy
-- exists. A future admin path needs a new migration and an ADR.

alter table public.examinations enable row level security;
alter table public.papers enable row level security;
alter table public.syllabus_versions enable row level security;
alter table public.subjects enable row level security;
alter table public.chapters enable row level security;
alter table public.topics enable row level security;
alter table public.examination_configurations enable row level security;
alter table public.examination_attempts enable row level security;
alter table public.examination_attempt_questions enable row level security;

revoke all on table public.examinations from anon;
revoke all on table public.papers from anon;
revoke all on table public.syllabus_versions from anon;
revoke all on table public.subjects from anon;
revoke all on table public.chapters from anon;
revoke all on table public.topics from anon;
revoke all on table public.examination_configurations from anon;
revoke all on table public.examination_attempts from anon;
revoke all on table public.examination_attempt_questions from anon;

grant select on table public.examinations to authenticated;
grant select on table public.papers to authenticated;
grant select on table public.syllabus_versions to authenticated;
grant select on table public.subjects to authenticated;
grant select on table public.chapters to authenticated;
grant select on table public.topics to authenticated;
grant select on table public.examination_configurations to authenticated;
grant select, insert, update on table public.examination_attempts to authenticated;
grant select, insert, update on table public.examination_attempt_questions to authenticated;

create policy "examinations_select_signed_in"
  on public.examinations
  for select
  to authenticated
  using (true);

create policy "papers_select_signed_in"
  on public.papers
  for select
  to authenticated
  using (true);

create policy "syllabus_versions_select_signed_in"
  on public.syllabus_versions
  for select
  to authenticated
  using (true);

create policy "subjects_select_signed_in"
  on public.subjects
  for select
  to authenticated
  using (true);

create policy "chapters_select_signed_in"
  on public.chapters
  for select
  to authenticated
  using (true);

create policy "topics_select_signed_in"
  on public.topics
  for select
  to authenticated
  using (true);

create policy "examination_configurations_select_signed_in"
  on public.examination_configurations
  for select
  to authenticated
  using (true);

create policy "examination_attempts_select_own"
  on public.examination_attempts
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "examination_attempts_insert_own"
  on public.examination_attempts
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "examination_attempts_update_own"
  on public.examination_attempts
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Attempt questions inherit ownership from their attempt.
create policy "examination_attempt_questions_select_own"
  on public.examination_attempt_questions
  for select
  to authenticated
  using (
    exists (
      select 1 from public.examination_attempts a
      where a.id = attempt_id and a.user_id = (select auth.uid())
    )
  );

create policy "examination_attempt_questions_insert_own"
  on public.examination_attempt_questions
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.examination_attempts a
      where a.id = attempt_id and a.user_id = (select auth.uid())
    )
  );

create policy "examination_attempt_questions_update_own"
  on public.examination_attempt_questions
  for update
  to authenticated
  using (
    exists (
      select 1 from public.examination_attempts a
      where a.id = attempt_id and a.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.examination_attempts a
      where a.id = attempt_id and a.user_id = (select auth.uid())
    )
  );

-- No delete policy anywhere: attempts and answers are kept as history.

-- 10. Structure rows --------------------------------------------------------
-- These rows are structure, not study content. Names are neutral labels. No
-- syllabus, no subject, no question and no configuration value is inserted.

insert into public.examinations (code, name, description, status)
values (
  'nayab-subba',
  'Non-Technical Nayab Subba',
  'Personal study workspace for the Nepal PSC Nayab Subba examination. Not an official PSC service.',
  'draft'
)
on conflict (code) do nothing;

insert into public.papers (examination_id, code, name, position, status)
select e.id, p.code, p.name, p.position, p.status
from public.examinations e
cross join (
  values
    ('paper-1', 'Paper I', 1::smallint, 'draft'),
    ('paper-2', 'Paper II', 2::smallint, 'reserved'),
    ('paper-3', 'Paper III', 3::smallint, 'reserved')
) as p (code, name, position, status)
where e.code = 'nayab-subba'
on conflict (examination_id, code) do nothing;
