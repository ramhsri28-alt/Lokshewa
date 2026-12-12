-- Product roadmap Stage 3 · question bank and MCQ practice
--
-- Structure and access rules only. No question, option, answer key or practice
-- result is inserted here. A `null` means "not recorded yet".
--
-- Forward only: never edit this file after it is applied. Add a new migration.

-- 1. Question ---------------------------------------------------------------

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  paper_id uuid not null references public.papers (id) on delete restrict,
  subject_id uuid references public.subjects (id) on delete set null,
  chapter_id uuid references public.chapters (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  source_document_id uuid references public.documents (id) on delete set null,
  source_chapter_id uuid references public.document_chapters (id) on delete set null,
  question_type text not null default 'mcq_single',
  stem text not null,
  explanation text,
  difficulty text not null default 'unknown',
  status text not null default 'draft',
  origin text not null default 'manual',
  generation_provider text,
  ai_model text,
  duplicate_key text not null,
  current_version integer not null default 1,
  -- Optional syllabus mapping. Kept off the question until a verified topic exists.
  syllabus_mapping_status text not null default 'unmapped',
  approved_at timestamptz,
  rejected_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint questions_stem_length check (char_length(trim(stem)) between 5 and 4000),
  constraint questions_explanation_length
    check (explanation is null or char_length(explanation) between 1 and 4000),
  constraint questions_type_allowed check (question_type in ('mcq_single')),
  constraint questions_difficulty_allowed
    check (difficulty in ('unknown', 'easy', 'medium', 'hard')),
  constraint questions_status_allowed
    check (status in ('draft', 'needs_review', 'approved', 'rejected', 'archived')),
  constraint questions_origin_allowed check (origin in ('manual', 'generated')),
  constraint questions_duplicate_key_length
    check (char_length(duplicate_key) between 5 and 500),
  constraint questions_version_positive check (current_version >= 1),
  constraint questions_mapping_status_allowed
    check (syllabus_mapping_status in ('unmapped', 'suggested', 'confirmed', 'needs_review')),
  -- A confirmed mapping needs a real topic, and an unmapped one must not carry one.
  constraint questions_confirmed_mapping_has_topic
    check (syllabus_mapping_status <> 'confirmed' or topic_id is not null),
  constraint questions_unmapped_has_no_topic
    check (syllabus_mapping_status <> 'unmapped' or topic_id is null),
  -- A generated question records its provider.
  constraint questions_generated_has_provider
    check (origin <> 'generated' or (generation_provider is not null and char_length(generation_provider) >= 1)),
  constraint questions_approved_has_timestamp
    check (status <> 'approved' or approved_at is not null),
  constraint questions_rejected_has_timestamp
    check (status <> 'rejected' or rejected_at is not null),
  constraint questions_archived_has_timestamp
    check (status <> 'archived' or archived_at is not null)
);

comment on table public.questions is
  'One MCQ. Private to its owner. Approved questions only reach practice and simulation.';
comment on column public.questions.duplicate_key is
  'Normalised stem. A partial unique index blocks an exact duplicate that is not archived.';

create index if not exists questions_user_id_idx on public.questions (user_id);
create index if not exists questions_paper_id_idx on public.questions (paper_id);
create index if not exists questions_status_idx on public.questions (user_id, status);
create index if not exists questions_topic_id_idx on public.questions (topic_id);

-- One live question per normalised stem per user. Archived rows are exempt.
create unique index if not exists questions_unique_live_duplicate_key
  on public.questions (user_id, duplicate_key)
  where status <> 'archived';

-- 2. Options ----------------------------------------------------------------

create table if not exists public.question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  position smallint not null,
  text text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint question_options_position_allowed check (position between 1 and 6),
  constraint question_options_text_length check (char_length(trim(text)) between 1 and 1000),
  constraint question_options_unique_position unique (question_id, position)
);

comment on table public.question_options is
  'Answer options of one question. The correct option is NOT stored here.';

create index if not exists question_options_question_id_idx
  on public.question_options (question_id);

-- 3. Question version -------------------------------------------------------

create table if not exists public.question_versions (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  version_number integer not null,
  stem text not null,
  explanation text,
  difficulty text not null default 'unknown',
  -- Frozen copy of the option text so an old attempt stays readable.
  options_snapshot jsonb not null,
  change_note text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint question_versions_number_positive check (version_number >= 1),
  constraint question_versions_stem_length check (char_length(trim(stem)) between 5 and 4000),
  constraint question_versions_difficulty_allowed
    check (difficulty in ('unknown', 'easy', 'medium', 'hard')),
  constraint question_versions_snapshot_is_array check (jsonb_typeof(options_snapshot) = 'array'),
  constraint question_versions_unique_number unique (question_id, version_number)
);

comment on table public.question_versions is
  'Immutable snapshot of a question at one revision. Never overwritten.';

create index if not exists question_versions_question_id_idx
  on public.question_versions (question_id);

-- The correct option per version. No client grant and no policy: it is reachable
-- only through a security-definer function that checks ownership and state.
create table if not exists public.question_version_keys (
  version_id uuid primary key references public.question_versions (id) on delete cascade,
  correct_positions smallint[] not null,
  created_at timestamptz not null default now(),
  constraint question_version_keys_non_empty check (cardinality(correct_positions) >= 1),
  constraint question_version_keys_positions_allowed
    check (
      array_position(correct_positions, null) is null
      and correct_positions <@ array[1, 2, 3, 4, 5, 6]::smallint[]
    )
);

comment on table public.question_version_keys is
  'Answer key of one question version. No direct read access; grading uses a function.';

alter table public.question_version_keys enable row level security;
revoke all on table public.question_version_keys from anon;
revoke all on table public.question_version_keys from authenticated;

-- 4. Source reference -------------------------------------------------------

create table if not exists public.question_sources (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  document_id uuid references public.documents (id) on delete set null,
  document_chapter_id uuid references public.document_chapters (id) on delete set null,
  page_number integer,
  page_end integer,
  excerpt text,
  source_type text not null default 'document',
  verification_status text not null default 'unverified',
  created_at timestamptz not null default now(),
  constraint question_sources_page_positive
    check (page_number is null or page_number between 1 and 5000),
  constraint question_sources_page_order
    check (page_end is null or page_number is null or page_end >= page_number),
  constraint question_sources_excerpt_length
    check (excerpt is null or char_length(excerpt) between 1 and 1000),
  constraint question_sources_type_allowed
    check (source_type in ('document', 'manual', 'other')),
  constraint question_sources_verification_allowed
    check (verification_status in ('unverified', 'page_checked', 'original_deleted', 'not_applicable'))
);

comment on table public.question_sources is
  'Where one question came from: document, chapter, page range and excerpt.';

create index if not exists question_sources_question_id_idx
  on public.question_sources (question_id);
create index if not exists question_sources_document_id_idx
  on public.question_sources (document_id);

-- 5. Tags -------------------------------------------------------------------

create table if not exists public.question_tags (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  tag text not null,
  created_at timestamptz not null default now(),
  constraint question_tags_length check (char_length(trim(tag)) between 1 and 40),
  constraint question_tags_unique unique (question_id, tag)
);

comment on table public.question_tags is
  'Free labels for filtering. No predefined official tag list.';

create index if not exists question_tags_question_id_idx
  on public.question_tags (question_id);
create index if not exists question_tags_tag_idx on public.question_tags (tag);

-- 6. Review history ---------------------------------------------------------

create table if not exists public.question_reviews (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  action text not null,
  reason text,
  validation_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint question_reviews_action_allowed
    check (action in ('submitted', 'approved', 'rejected', 'returned', 'archived', 'restored', 'revised')),
  constraint question_reviews_reason_length
    check (reason is null or char_length(reason) between 1 and 1000)
);

comment on table public.question_reviews is
  'Append-only review log. One row per review action.';

create index if not exists question_reviews_question_id_idx
  on public.question_reviews (question_id);

-- 7. Practice result --------------------------------------------------------
-- Attempt rows are frozen after submission, so grading writes results here.

create table if not exists public.practice_attempt_results (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.examination_attempts (id) on delete cascade,
  question_reference text not null,
  question_id uuid references public.questions (id) on delete set null,
  question_version_id uuid references public.question_versions (id) on delete set null,
  answered boolean not null,
  is_correct boolean not null,
  selected_options text[] not null default '{}',
  correct_positions smallint[] not null default '{}',
  awarded_marks numeric(6, 2) not null default 0,
  created_at timestamptz not null default now(),
  constraint practice_attempt_results_marks_finite check (awarded_marks between -1000 and 1000),
  constraint practice_attempt_results_unique unique (attempt_id, question_reference)
);

comment on table public.practice_attempt_results is
  'Per-question grading of one submitted attempt. Kept forever with the attempt.';

create index if not exists practice_attempt_results_attempt_id_idx
  on public.practice_attempt_results (attempt_id);

-- 8. Extend the existing attempt foundation --------------------------------

-- Practice modes have no examination configuration; the full simulation requires
-- one. The rule is enforced by a check below, not by a blanket NOT NULL.
alter table public.examination_attempts alter column configuration_id drop not null;

alter table public.examination_attempts
  add column if not exists mode text not null default 'exam_simulation',
  add column if not exists correct_count integer not null default 0,
  add column if not exists wrong_count integer not null default 0,
  add column if not exists unanswered_count integer not null default 0,
  add column if not exists negative_marks numeric(8, 2) not null default 0,
  add column if not exists duration_seconds integer;

alter table public.examination_attempts
  add constraint examination_attempts_mode_allowed
    check (mode in ('topic_practice', 'subject_test', 'exam_simulation')),
  add constraint examination_attempts_negative_marks_non_negative
    check (negative_marks >= 0),
  add constraint examination_attempts_counts_non_negative
    check (correct_count >= 0 and wrong_count >= 0 and unanswered_count >= 0),
  add constraint examination_attempts_duration_non_negative
    check (duration_seconds is null or duration_seconds >= 0),
  add constraint examination_attempts_simulation_has_configuration
    check (mode <> 'exam_simulation' or configuration_id is not null);

alter table public.examination_attempt_questions
  add column if not exists question_id uuid references public.questions (id) on delete set null,
  add column if not exists question_version_id uuid references public.question_versions (id) on delete set null,
  add column if not exists question_version_number integer,
  add column if not exists question_snapshot jsonb not null default '{}'::jsonb;

alter table public.examination_attempt_questions
  add constraint examination_attempt_questions_snapshot_object
    check (jsonb_typeof(question_snapshot) = 'object'),
  add constraint examination_attempt_questions_version_positive
    check (question_version_number is null or question_version_number >= 1);

-- 9. Functions --------------------------------------------------------------

-- Create the next immutable version of a question and its answer key.
-- Callable by the owner only. It never overwrites an older version.
create or replace function public.create_question_version(
  p_question_id uuid,
  p_stem text,
  p_explanation text,
  p_difficulty text,
  p_options_snapshot jsonb,
  p_correct_positions smallint[],
  p_change_note text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_next integer;
  v_version_id uuid;
begin
  if not exists (
    select 1 from public.questions q
    where q.id = p_question_id and q.user_id = v_user
  ) then
    raise exception 'Question not found.' using errcode = 'insufficient_privilege';
  end if;

  if jsonb_typeof(p_options_snapshot) <> 'array' then
    raise exception 'The option snapshot must be an array.' using errcode = 'check_violation';
  end if;
  if p_correct_positions is null or cardinality(p_correct_positions) < 1 then
    raise exception 'A version needs at least one correct option.' using errcode = 'check_violation';
  end if;

  select coalesce(max(v.version_number), 0) + 1 into v_next
  from public.question_versions v
  where v.question_id = p_question_id;

  insert into public.question_versions (
    question_id, version_number, stem, explanation, difficulty, options_snapshot, change_note, created_by
  ) values (
    p_question_id, v_next, p_stem, p_explanation, p_difficulty, p_options_snapshot, p_change_note, v_user
  )
  returning id into v_version_id;

  insert into public.question_version_keys (version_id, correct_positions)
  values (v_version_id, p_correct_positions);

  update public.questions
  set current_version = v_next
  where id = p_question_id;

  return v_next;
end;
$$;

revoke execute on function public.create_question_version(uuid, text, text, text, jsonb, smallint[], text) from public;
grant execute on function public.create_question_version(uuid, text, text, text, jsonb, smallint[], text) to authenticated;

-- Correct options of the current version, for the owner's editor only.
create or replace function public.get_question_key(p_question_id uuid)
returns smallint[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_positions smallint[];
begin
  select k.correct_positions into v_positions
  from public.questions q
  join public.question_versions v
    on v.question_id = q.id and v.version_number = q.current_version
  join public.question_version_keys k on k.version_id = v.id
  where q.id = p_question_id and q.user_id = (select auth.uid());

  return v_positions;
end;
$$;

revoke execute on function public.get_question_key(uuid) from public;
grant execute on function public.get_question_key(uuid) to authenticated;

-- Correctness of one answered topic-practice question. Immediate feedback is the
-- point of that mode, so it is allowed while the attempt is open.
create or replace function public.check_practice_answer(
  p_attempt_id uuid,
  p_question_reference text
)
returns table (answered boolean, is_correct boolean, correct_positions smallint[])
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_mode text;
  v_status text;
  v_selected text[];
  v_version_id uuid;
begin
  select a.mode, a.status into v_mode, v_status
  from public.examination_attempts a
  where a.id = p_attempt_id and a.user_id = v_user;

  if v_mode is null then
    raise exception 'Attempt not found.' using errcode = 'insufficient_privilege';
  end if;
  if v_mode <> 'topic_practice' then
    raise exception 'Only topic practice shows an immediate answer.' using errcode = 'check_violation';
  end if;
  if v_status not in ('in_progress', 'submitted', 'evaluated') then
    raise exception 'This attempt is not open.' using errcode = 'check_violation';
  end if;

  select aq.selected_options, aq.question_version_id
    into v_selected, v_version_id
  from public.examination_attempt_questions aq
  where aq.attempt_id = p_attempt_id and aq.question_reference = p_question_reference;

  if not found then
    raise exception 'Question not found in this attempt.' using errcode = 'check_violation';
  end if;

  return query
  select
    cardinality(coalesce(v_selected, '{}'::text[])) > 0,
    (
      cardinality(coalesce(v_selected, '{}'::text[])) > 0
      and coalesce(k.correct_positions, '{}'::smallint[]) @> coalesce(
        array(
          select distinct (value)::smallint
          from unnest(v_selected) as value
          where value ~ '^[0-9]{1,2}$'
        ),
        '{}'::smallint[]
      )
      and coalesce(
        array(
          select distinct (value)::smallint
          from unnest(v_selected) as value
          where value ~ '^[0-9]{1,2}$'
        ),
        '{}'::smallint[]
      ) @> coalesce(k.correct_positions, '{}'::smallint[])
    ),
    coalesce(k.correct_positions, '{}'::smallint[])
  from public.question_version_keys k
  where k.version_id = v_version_id;
end;
$$;

revoke execute on function public.check_practice_answer(uuid, text) from public;
grant execute on function public.check_practice_answer(uuid, text) to authenticated;

-- Grade a submitted attempt against the exact question versions it froze.
-- Callable only after submission, so no key is exposed while an attempt is open.
create or replace function public.grade_practice_attempt(p_attempt_id uuid)
returns table (
  question_reference text,
  answered boolean,
  is_correct boolean,
  correct_positions smallint[]
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_status text;
begin
  select a.status into v_status
  from public.examination_attempts a
  where a.id = p_attempt_id and a.user_id = v_user;

  if v_status is null then
    raise exception 'Attempt not found.' using errcode = 'insufficient_privilege';
  end if;
  if v_status not in ('submitted', 'evaluated') then
    raise exception 'Only a submitted attempt can be graded.' using errcode = 'check_violation';
  end if;

  return query
  with selected as (
    select
      aq.question_reference,
      aq.question_version_id,
      coalesce(
        array(
          select distinct (value)::smallint
          from unnest(coalesce(aq.selected_options, '{}'::text[])) as value
          where value ~ '^[0-9]{1,2}$'
        ),
        '{}'::smallint[]
      ) as picked
    from public.examination_attempt_questions aq
    where aq.attempt_id = p_attempt_id
  )
  select
    s.question_reference,
    cardinality(s.picked) > 0 as answered,
    (
      cardinality(s.picked) > 0
      and cardinality(coalesce(k.correct_positions, '{}'::smallint[])) > 0
      and coalesce(k.correct_positions, '{}'::smallint[]) @> s.picked
      and s.picked @> coalesce(k.correct_positions, '{}'::smallint[])
    ) as is_correct,
    coalesce(k.correct_positions, '{}'::smallint[]) as correct_positions
  from selected s
  left join public.question_version_keys k on k.version_id = s.question_version_id
  order by s.question_reference;
end;
$$;

revoke execute on function public.grade_practice_attempt(uuid) from public;
grant execute on function public.grade_practice_attempt(uuid) to authenticated;

-- 10. updated_at triggers ---------------------------------------------------

create trigger questions_set_updated_at
  before update on public.questions
  for each row execute function public.set_updated_at();

create trigger question_options_set_updated_at
  before update on public.question_options
  for each row execute function public.set_updated_at();

-- 11. Row level security ----------------------------------------------------

alter table public.questions enable row level security;
alter table public.question_options enable row level security;
alter table public.question_versions enable row level security;
alter table public.question_sources enable row level security;
alter table public.question_tags enable row level security;
alter table public.question_reviews enable row level security;
alter table public.practice_attempt_results enable row level security;

revoke all on table public.questions from anon;
revoke all on table public.question_options from anon;
revoke all on table public.question_versions from anon;
revoke all on table public.question_sources from anon;
revoke all on table public.question_tags from anon;
revoke all on table public.question_reviews from anon;
revoke all on table public.practice_attempt_results from anon;

grant select, insert, update, delete on table public.questions to authenticated;
grant select, insert, update, delete on table public.question_options to authenticated;
grant select, insert on table public.question_versions to authenticated;
grant select, insert, update, delete on table public.question_sources to authenticated;
grant select, insert, update, delete on table public.question_tags to authenticated;
grant select, insert on table public.question_reviews to authenticated;
grant select, insert on table public.practice_attempt_results to authenticated;

create policy "questions_select_own"
  on public.questions for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "questions_insert_own"
  on public.questions for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "questions_update_own"
  on public.questions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "questions_delete_own"
  on public.questions for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "question_options_select_own"
  on public.question_options for select to authenticated
  using (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

create policy "question_options_insert_own"
  on public.question_options for insert to authenticated
  with check (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

create policy "question_options_update_own"
  on public.question_options for update to authenticated
  using (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

create policy "question_options_delete_own"
  on public.question_options for delete to authenticated
  using (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

-- A version is written by the function, not by a direct insert from the client.
create policy "question_versions_select_own"
  on public.question_versions for select to authenticated
  using (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

create policy "question_sources_select_own"
  on public.question_sources for select to authenticated
  using (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

create policy "question_sources_insert_own"
  on public.question_sources for insert to authenticated
  with check (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

create policy "question_sources_update_own"
  on public.question_sources for update to authenticated
  using (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

create policy "question_sources_delete_own"
  on public.question_sources for delete to authenticated
  using (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

create policy "question_tags_select_own"
  on public.question_tags for select to authenticated
  using (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

create policy "question_tags_insert_own"
  on public.question_tags for insert to authenticated
  with check (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

create policy "question_tags_delete_own"
  on public.question_tags for delete to authenticated
  using (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

-- Review history is append-only: select and insert, never update or delete.
create policy "question_reviews_select_own"
  on public.question_reviews for select to authenticated
  using (
    exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

create policy "question_reviews_insert_own"
  on public.question_reviews for insert to authenticated
  with check (
    reviewer_id = (select auth.uid())
    and exists (
      select 1 from public.questions q
      where q.id = question_id and q.user_id = (select auth.uid())
    )
  );

create policy "practice_attempt_results_select_own"
  on public.practice_attempt_results for select to authenticated
  using (
    exists (
      select 1 from public.examination_attempts a
      where a.id = attempt_id and a.user_id = (select auth.uid())
    )
  );

create policy "practice_attempt_results_insert_own"
  on public.practice_attempt_results for insert to authenticated
  with check (
    exists (
      select 1 from public.examination_attempts a
      where a.id = attempt_id and a.user_id = (select auth.uid())
    )
  );
