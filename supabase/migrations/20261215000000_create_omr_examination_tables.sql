-- Stage 4: OMR Examination migration
-- Adds forward-only tables for OMR scan storage, sheet identity, detection results, and corrections.
-- All tables use row-level security; ownership is checked both here and in RPCs.
-- Note: security-definer functions must begin with set search_path = '' (enforced by test).
--
-- Creation order follows foreign-key dependencies (verified 2026-12-12):
--   profiles, examination_attempts            (earlier migrations)
--   -> examination_omr_sheets                 (needs profiles, examination_attempts)
--   -> examination_omr_scans                  (needs profiles, examination_omr_sheets)
--   -> examination_omr_detections             (needs examination_omr_scans)
--   -> examination_omr_corrections            (needs examination_omr_scans)
-- There is no circular dependency: no OMR table references a table created later.

-- 1. OMR sheets: stored template geometry and token
create table if not exists public.examination_omr_sheets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  attempt_id uuid not null references public.examination_attempts (id) on delete cascade,
  sheet_token text not null,
  question_count integer not null check (question_count > 0 and question_count <= 500),
  page_count integer not null check (page_count > 0),
  layout jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.examination_omr_sheets is
'Frozen sheet template: question order, option counts, bubble positions, and identity block geometry. Links to the attempt that generated it.';

-- 2. OMR scans: one row per photographed/scanned page
create table if not exists public.examination_omr_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  sheet_id uuid not null references public.examination_omr_sheets (id) on delete cascade,
  page_number integer not null,
  storage_path text not null,
  original_filename text not null,
  mime_type text not null,
  byte_size integer not null check (byte_size > 0 and byte_size <= 10485760), -- max 10 MB
  checksum text not null,
  status text not null default 'uploaded' check (status in ('uploaded', 'processing', 'needs_review', 'ready', 'superseded', 'failed')),
  error_code text null,
  error_message text null,
  image_width integer null,
  image_height integer null,
  quality jsonb null,
  detected_markers integer null default 0,
  processed_at timestamptz null,
  superseded_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.examination_omr_scans is
'One scanned/photographed page of an OMR sheet. Linked to the sheet template it belongs to.';

-- 3. OMR detections: machine reading of one scan
create table if not exists public.examination_omr_detections (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.examination_omr_scans (id) on delete cascade,
  question_reference text not null,
  question_position integer not null,
  page_number integer not null,
  detected_options integer[] not null default '{}',
  detected_option integer null,
  confidence numeric(3,3) not null default 0,
  status text not null default 'empty' check (status in ('clear', 'empty', 'multiple', 'uncertain', 'out_of_range')),
  reason text null,
  fill_ratios jsonb not null default '[]',
  created_at timestamptz not null default now()
);

comment on table public.examination_omr_detections is
'Machine reading results for one scan. One row per question. Corrections are stored separately in examination_omr_corrections.';

-- 4. OMR corrections: manual overrides of machine detections
create table if not exists public.examination_omr_corrections (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.examination_omr_scans (id) on delete cascade,
  question_reference text not null,
  question_position integer not null,
  previous_option integer null,
  corrected_option integer null,
  action text not null default 'accept' check (action in ('accept', 'correct', 'invalidate', 'unanswered')),
  note text null,
  source text not null default 'machine' check (source in ('machine', 'manual')),
  created_at timestamptz not null default now()
);

comment on table public.examination_omr_corrections is
'Manual corrections to machine detections. source="machine" means the correction overwrote a prior machine reading; source="manual" means a new manual entry. Corrections are append-only; the prior machine reading is never modified.';

-- 5. Enable RLS on all new tables
alter table public.examination_omr_scans enable row level security;
alter table public.examination_omr_sheets enable row level security;
alter table public.examination_omr_detections enable row level security;
alter table public.examination_omr_corrections enable row level security;

-- Client roles need table grants before policies apply. Anon gets nothing;
-- authenticated rows are still limited by the ownership policies below.
-- The grants and revokes that enforce this are in section 5 below.
revoke all on table public.examination_omr_scans from anon;
revoke all on table public.examination_omr_sheets from anon;
revoke all on table public.examination_omr_detections from anon;
revoke all on table public.examination_omr_corrections from anon;

-- Minimum grants, matching the queries in services/database/omr-repository.ts
-- and modules/omr/printed-service.ts (verified 2026-12-12 audit):
--   sheets:      insert + select only. The app never updates a sheet.
--   scans:       insert + select only. The app never updates a scan; a failed
--                read is stored as a new row with status 'failed'.
--   detections:  insert + select only. A machine reading is never changed.
--   corrections: insert + select only. Corrections are append-only; a new
--                correction row supersedes an older one. No update, no delete.
-- No delete grant is given on any OMR table, so no policy can allow a delete.
revoke all on table public.examination_omr_sheets from public;
revoke all on table public.examination_omr_scans from public;
revoke all on table public.examination_omr_detections from public;
revoke all on table public.examination_omr_corrections from public;

grant select, insert on table public.examination_omr_sheets to authenticated;
grant select, insert on table public.examination_omr_scans to authenticated;
grant select, insert on table public.examination_omr_detections to authenticated;
grant select, insert on table public.examination_omr_corrections to authenticated;

-- 6. RLS policies: users can only access their own data
-- One policy per action, like the question-bank migration. A policy only
-- opens the action it names, so an insert policy can never widen to update.
-- The auth.uid() call is wrapped in (select ...) so PostgreSQL evaluates it
-- once per query instead of once per row. The logic is unchanged.

-- examination_omr_scans: read and add own rows. No update, no delete.
create policy "examination_omr_scans_select_own"
  on public.examination_omr_scans for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.examination_omr_sheets s
      where s.id = sheet_id and s.user_id = (select auth.uid())
    )
  );

create policy "examination_omr_scans_insert_own"
  on public.examination_omr_scans for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.examination_omr_sheets s
      where s.id = sheet_id and s.user_id = (select auth.uid())
    )
  );

-- examination_omr_sheets: read and add own rows. No update, no delete.
create policy "examination_omr_sheets_select_own"
  on public.examination_omr_sheets for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.examination_attempts a
      where a.id = attempt_id and a.user_id = (select auth.uid())
    )
  );

create policy "examination_omr_sheets_insert_own"
  on public.examination_omr_sheets for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.examination_attempts a
      where a.id = attempt_id and a.user_id = (select auth.uid())
    )
  );

-- examination_omr_detections: the machine reading is never changed.
-- Read and add only, owned through the parent scan.
create policy "examination_omr_detections_select_own"
  on public.examination_omr_detections for select to authenticated
  using (
    exists (
      select 1 from public.examination_omr_scans s
      where s.id = scan_id and s.user_id = (select auth.uid())
    )
  );

create policy "examination_omr_detections_insert_own"
  on public.examination_omr_detections for insert to authenticated
  with check (
    exists (
      select 1 from public.examination_omr_scans s
      where s.id = scan_id and s.user_id = (select auth.uid())
    )
  );

-- examination_omr_corrections: APPEND-ONLY. Read and add only.
-- There is deliberately no update policy and no delete policy, and the grant
-- above has no update or delete either. A correction cannot be edited, moved
-- to another scan, or removed; the app adds a new row to supersede it.
create policy "examination_omr_corrections_select_own"
  on public.examination_omr_corrections for select to authenticated
  using (
    exists (
      select 1 from public.examination_omr_scans s
      where s.id = scan_id and s.user_id = (select auth.uid())
    )
  );

create policy "examination_omr_corrections_insert_own"
  on public.examination_omr_corrections for insert to authenticated
  with check (
    exists (
      select 1 from public.examination_omr_scans s
      where s.id = scan_id and s.user_id = (select auth.uid())
    )
  );

-- 7. Indexes for performance
create index if not exists examination_omr_scans_user_id_idx on public.examination_omr_scans (user_id);
create index if not exists examination_omr_scans_sheet_id_idx on public.examination_omr_scans (sheet_id);
create index if not exists examination_omr_scans_status_idx on public.examination_omr_scans (status);
create index if not exists examination_omr_scans_created_at_idx on public.examination_omr_scans (created_at);

create index if not exists examination_omr_sheets_attempt_id_idx on public.examination_omr_sheets (attempt_id);
create index if not exists examination_omr_sheets_user_id_idx on public.examination_omr_sheets (user_id);

create index if not exists examination_omr_detections_scan_id_idx on public.examination_omr_detections (scan_id);
create index if not exists examination_omr_detections_question_idx on public.examination_omr_detections (question_reference, question_position);

create index if not exists examination_omr_corrections_scan_id_idx on public.examination_omr_corrections (scan_id);
create index if not exists examination_omr_corrections_question_idx on public.examination_omr_corrections (question_reference);

-- 8. No update triggers: no client role holds UPDATE on these tables (see the
-- grants in section 5), so an updated_at trigger would never fire. If a later
-- stage adds a scan status change, add UPDATE narrowly then, with its trigger.
