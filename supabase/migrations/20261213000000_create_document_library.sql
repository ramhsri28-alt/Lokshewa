-- Product roadmap Stage 2 · PDF intelligence and notes
--
-- Structure and access rules only. This migration adds no study content, no
-- syllabus mapping and no generated note. A `null` means "not known yet".
--
-- Forward only: never edit this file after it is applied. Add a new migration.

-- 1. Document ---------------------------------------------------------------

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  description text,
  original_filename text not null,
  -- Set to null when the user deletes the original file. Extracted text stays.
  storage_path text,
  mime_type text not null,
  source_format text not null,
  file_size_bytes bigint not null,
  page_count integer,
  status text not null default 'uploaded',
  progress_percent smallint not null default 0,
  pages_processed integer not null default 0,
  pages_total integer,
  error_code text,
  error_message text,
  processing_started_at timestamptz,
  processing_finished_at timestamptz,
  original_deleted_at timestamptz,
  -- Optional syllabus mapping. Null means unmapped; mapping is never required.
  syllabus_topic_id uuid references public.topics (id) on delete set null,
  syllabus_mapping_status text not null default 'unmapped',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_title_length check (char_length(title) between 1 and 200),
  constraint documents_description_length
    check (description is null or char_length(description) between 1 and 2000),
  constraint documents_filename_length
    check (char_length(original_filename) between 1 and 260),
  constraint documents_storage_path_length
    check (storage_path is null or char_length(storage_path) between 1 and 400),
  constraint documents_mime_length check (char_length(mime_type) between 3 and 160),
  constraint documents_format_allowed check (source_format in ('pdf', 'png', 'jpg', 'txt')),
  constraint documents_size_range
    check (file_size_bytes between 1 and 20971520),
  constraint documents_page_count_range
    check (page_count is null or page_count between 1 and 5000),
  constraint documents_status_allowed
    check (status in ('uploaded', 'queued', 'processing', 'partially_processed',
                      'completed', 'failed', 'deletion_pending', 'deleted')),
  constraint documents_progress_range check (progress_percent between 0 and 100),
  constraint documents_pages_processed_non_negative check (pages_processed >= 0),
  constraint documents_pages_total_range
    check (pages_total is null or pages_total between 1 and 5000),
  constraint documents_pages_processed_within_total
    check (pages_total is null or pages_processed <= pages_total),
  constraint documents_error_code_length
    check (error_code is null or char_length(error_code) between 1 and 64),
  constraint documents_error_message_length
    check (error_message is null or char_length(error_message) between 1 and 500),
  constraint documents_mapping_status_allowed
    check (syllabus_mapping_status in ('unmapped', 'suggested', 'confirmed')),
  -- A confirmed mapping needs a real topic. An unconfirmed one must not claim a topic.
  constraint documents_confirmed_mapping_has_topic
    check (syllabus_mapping_status <> 'confirmed' or syllabus_topic_id is not null),
  constraint documents_unmapped_has_no_topic
    check (syllabus_mapping_status = 'confirmed' or syllabus_topic_id is null),
  -- A deleted original is recorded with a timestamp, and its path is cleared.
  constraint documents_deleted_original_consistency
    check (
      (original_deleted_at is null and storage_path is not null)
      or (original_deleted_at is not null and storage_path is null)
    )
);

comment on table public.documents is
  'One uploaded study file per row. Private: only the owner can read it.';
comment on column public.documents.storage_path is
  'Private storage key. Null after the user deletes the original file.';

create index if not exists documents_user_id_idx on public.documents (user_id);
create index if not exists documents_status_idx on public.documents (status);

-- 2. Document page ----------------------------------------------------------

create table if not exists public.document_pages (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  page_number integer not null,
  text_content text not null default '',
  char_count integer not null default 0,
  extraction_method text not null default 'none',
  confidence numeric(4, 3),
  needs_review boolean not null default false,
  status text not null default 'pending',
  error_code text,
  error_message text,
  section_index integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint document_pages_number_positive check (page_number between 1 and 5000),
  constraint document_pages_char_count_non_negative check (char_count >= 0),
  constraint document_pages_method_allowed
    check (extraction_method in ('none', 'text_layer', 'ocr', 'manual')),
  constraint document_pages_confidence_range
    check (confidence is null or (confidence >= 0 and confidence <= 1)),
  constraint document_pages_status_allowed
    check (status in ('pending', 'extracted', 'failed', 'skipped')),
  constraint document_pages_error_message_length
    check (error_message is null or char_length(error_message) between 1 and 500),
  constraint document_pages_section_index_non_negative
    check (section_index is null or section_index >= 0),
  -- Uncertain OCR output must never be presented as verified content.
  constraint document_pages_ocr_needs_review
    check (
      extraction_method <> 'ocr'
      or needs_review
      or (confidence is not null and confidence >= 0.8)
    ),
  -- One row per page per document: reprocessing upserts, never duplicates.
  constraint document_pages_unique_per_document unique (document_id, page_number)
);

comment on table public.document_pages is
  'Extracted text of one page. Kept when the original file is deleted.';

create index if not exists document_pages_document_id_idx
  on public.document_pages (document_id);
create index if not exists document_pages_status_idx
  on public.document_pages (document_id, status);

-- 3. Processing section (chunk) --------------------------------------------

create table if not exists public.document_processing_sections (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  section_index integer not null,
  page_start integer not null,
  page_end integer not null,
  status text not null default 'pending',
  attempts integer not null default 0,
  error_code text,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint document_processing_sections_index_non_negative check (section_index >= 0),
  constraint document_processing_sections_pages_positive
    check (page_start between 1 and 5000 and page_end between 1 and 5000),
  constraint document_processing_sections_page_order check (page_end >= page_start),
  constraint document_processing_sections_status_allowed
    check (status in ('pending', 'processing', 'completed', 'failed')),
  constraint document_processing_sections_attempts_non_negative check (attempts >= 0),
  constraint document_processing_sections_unique_per_document
    unique (document_id, section_index)
);

comment on table public.document_processing_sections is
  'One page range of a document. A failed section is retried without touching the others.';

create index if not exists document_processing_sections_document_id_idx
  on public.document_processing_sections (document_id);

-- 4. Chapter and section ----------------------------------------------------

create table if not exists public.document_chapters (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  position integer not null default 1,
  page_start integer not null,
  page_end integer not null,
  origin text not null default 'manual',
  status text not null default 'suggested',
  syllabus_topic_id uuid references public.topics (id) on delete set null,
  syllabus_mapping_status text not null default 'unmapped',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint document_chapters_title_length check (char_length(title) between 1 and 200),
  constraint document_chapters_position_positive check (position >= 1),
  constraint document_chapters_pages_positive
    check (page_start between 1 and 5000 and page_end between 1 and 5000),
  constraint document_chapters_page_order check (page_end >= page_start),
  constraint document_chapters_origin_allowed check (origin in ('detected', 'manual')),
  constraint document_chapters_status_allowed check (status in ('suggested', 'confirmed')),
  constraint document_chapters_mapping_status_allowed
    check (syllabus_mapping_status in ('unmapped', 'suggested', 'confirmed')),
  constraint document_chapters_confirmed_mapping_has_topic
    check (syllabus_mapping_status <> 'confirmed' or syllabus_topic_id is not null),
  constraint document_chapters_unmapped_has_no_topic
    check (syllabus_mapping_status = 'confirmed' or syllabus_topic_id is null)
);

comment on table public.document_chapters is
  'A page range the user treats as a chapter. Detected chapters stay suggested until confirmed.';

create index if not exists document_chapters_document_id_idx
  on public.document_chapters (document_id);
create index if not exists document_chapters_user_id_idx
  on public.document_chapters (user_id);

create table if not exists public.document_sections (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.document_chapters (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  title text not null,
  position integer not null default 1,
  page_start integer not null,
  page_end integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint document_sections_title_length check (char_length(title) between 1 and 200),
  constraint document_sections_position_positive check (position >= 1),
  constraint document_sections_pages_positive
    check (page_start between 1 and 5000 and page_end between 1 and 5000),
  constraint document_sections_page_order check (page_end >= page_start)
);

comment on table public.document_sections is
  'A named part of a chapter with its own page range.';

create index if not exists document_sections_chapter_id_idx
  on public.document_sections (chapter_id);
create index if not exists document_sections_document_id_idx
  on public.document_sections (document_id);

-- 5. Study note -------------------------------------------------------------

create table if not exists public.study_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  document_id uuid references public.documents (id) on delete cascade,
  chapter_id uuid references public.document_chapters (id) on delete set null,
  section_id uuid references public.document_sections (id) on delete set null,
  kind text not null default 'freeform',
  title text not null,
  body text not null default '',
  language text not null default 'ne',
  status text not null default 'draft',
  generation_source text not null default 'manual',
  generation_provider text,
  ai_model text,
  revision_of_note_id uuid references public.study_notes (id) on delete set null,
  syllabus_topic_id uuid references public.topics (id) on delete set null,
  syllabus_mapping_status text not null default 'unmapped',
  approved_at timestamptz,
  rejected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint study_notes_kind_allowed
    check (kind in ('chapter_notes', 'revision_summary', 'important_facts', 'flashcards',
                    'mnemonics', 'mcq_drafts', 'predicted_questions', 'freeform')),
  constraint study_notes_title_length check (char_length(title) between 1 and 200),
  constraint study_notes_body_length check (char_length(body) <= 100000),
  constraint study_notes_language_allowed check (language in ('ne', 'en')),
  constraint study_notes_status_allowed
    check (status in ('draft', 'generated', 'needs_review', 'approved', 'rejected')),
  constraint study_notes_generation_source_allowed
    check (generation_source in ('manual', 'deterministic', 'ai_pending')),
  constraint study_notes_mapping_status_allowed
    check (syllabus_mapping_status in ('unmapped', 'suggested', 'confirmed')),
  constraint study_notes_confirmed_mapping_has_topic
    check (syllabus_mapping_status <> 'confirmed' or syllabus_topic_id is not null),
  constraint study_notes_unmapped_has_no_topic
    check (syllabus_mapping_status = 'confirmed' or syllabus_topic_id is null),
  -- An approved note records when it was approved. A rejected one, when rejected.
  constraint study_notes_approved_has_timestamp
    check (status <> 'approved' or approved_at is not null),
  constraint study_notes_rejected_has_timestamp
    check (status <> 'rejected' or rejected_at is not null),
  constraint study_notes_no_self_revision check (revision_of_note_id is distinct from id)
);

comment on table public.study_notes is
  'One editable study note. Approved notes are frozen; a change needs a new revision row.';

create index if not exists study_notes_user_id_idx on public.study_notes (user_id);
create index if not exists study_notes_document_id_idx on public.study_notes (document_id);
create index if not exists study_notes_chapter_id_idx on public.study_notes (chapter_id);

-- 6. Source reference of a note --------------------------------------------

create table if not exists public.study_note_sources (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.study_notes (id) on delete cascade,
  document_id uuid references public.documents (id) on delete cascade,
  page_number integer,
  chapter_id uuid references public.document_chapters (id) on delete set null,
  excerpt text,
  created_at timestamptz not null default now(),
  constraint study_note_sources_page_positive
    check (page_number is null or page_number between 1 and 5000),
  constraint study_note_sources_excerpt_length
    check (excerpt is null or char_length(excerpt) between 1 and 500),
  constraint study_note_sources_unique_page unique (note_id, page_number)
);

comment on table public.study_note_sources is
  'Page references behind one note. A note can point at many pages.';

create index if not exists study_note_sources_note_id_idx
  on public.study_note_sources (note_id);
create index if not exists study_note_sources_document_id_idx
  on public.study_note_sources (document_id);

-- 7. Immutability: an approved note is not replaced silently ----------------

create or replace function public.enforce_approved_note_immutability()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.status = 'approved' and (
    new.body is distinct from old.body
    or new.title is distinct from old.title
    or new.kind is distinct from old.kind
    or new.document_id is distinct from old.document_id
    or new.chapter_id is distinct from old.chapter_id
    or new.language is distinct from old.language
  ) then
    raise exception 'An approved note cannot be changed. Create a new revision instead.'
      using errcode = 'check_violation';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'draft' and new.status in ('needs_review', 'generated'))
      or (old.status = 'generated' and new.status in ('needs_review', 'draft'))
      or (old.status = 'needs_review' and new.status in ('approved', 'rejected', 'draft'))
      or (old.status = 'rejected' and new.status = 'draft')
      or (old.status = 'approved' and new.status = 'rejected')
    ) then
      raise exception 'Note status cannot change from % to %.', old.status, new.status
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_approved_note_immutability() from public;

create trigger study_notes_immutable_when_approved
  before update on public.study_notes
  for each row
  execute function public.enforce_approved_note_immutability();

-- 8. updated_at triggers ----------------------------------------------------

create trigger documents_set_updated_at
  before update on public.documents
  for each row execute function public.set_updated_at();

create trigger document_pages_set_updated_at
  before update on public.document_pages
  for each row execute function public.set_updated_at();

create trigger document_processing_sections_set_updated_at
  before update on public.document_processing_sections
  for each row execute function public.set_updated_at();

create trigger document_chapters_set_updated_at
  before update on public.document_chapters
  for each row execute function public.set_updated_at();

create trigger document_sections_set_updated_at
  before update on public.document_sections
  for each row execute function public.set_updated_at();

create trigger study_notes_set_updated_at
  before update on public.study_notes
  for each row execute function public.set_updated_at();

-- 9. Row level security -----------------------------------------------------
-- Every table is private. A user sees and changes only rows they own. Child
-- rows inherit ownership from their document, which is checked in the policy.

alter table public.documents enable row level security;
alter table public.document_pages enable row level security;
alter table public.document_processing_sections enable row level security;
alter table public.document_chapters enable row level security;
alter table public.document_sections enable row level security;
alter table public.study_notes enable row level security;
alter table public.study_note_sources enable row level security;

revoke all on table public.documents from anon;
revoke all on table public.document_pages from anon;
revoke all on table public.document_processing_sections from anon;
revoke all on table public.document_chapters from anon;
revoke all on table public.document_sections from anon;
revoke all on table public.study_notes from anon;
revoke all on table public.study_note_sources from anon;

grant select, insert, update, delete on table public.documents to authenticated;
grant select, insert, update, delete on table public.document_pages to authenticated;
grant select, insert, update, delete on table public.document_processing_sections to authenticated;
grant select, insert, update, delete on table public.document_chapters to authenticated;
grant select, insert, update, delete on table public.document_sections to authenticated;
grant select, insert, update, delete on table public.study_notes to authenticated;
grant select, insert, update, delete on table public.study_note_sources to authenticated;

create policy "documents_select_own"
  on public.documents for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "documents_insert_own"
  on public.documents for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "documents_update_own"
  on public.documents for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "documents_delete_own"
  on public.documents for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Pages inherit the owner of their document.
create policy "document_pages_select_own"
  on public.document_pages for select to authenticated
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  );

create policy "document_pages_insert_own"
  on public.document_pages for insert to authenticated
  with check (
    exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  );

create policy "document_pages_update_own"
  on public.document_pages for update to authenticated
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  );

create policy "document_pages_delete_own"
  on public.document_pages for delete to authenticated
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  );

create policy "document_processing_sections_select_own"
  on public.document_processing_sections for select to authenticated
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  );

create policy "document_processing_sections_insert_own"
  on public.document_processing_sections for insert to authenticated
  with check (
    exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  );

create policy "document_processing_sections_update_own"
  on public.document_processing_sections for update to authenticated
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  );

create policy "document_processing_sections_delete_own"
  on public.document_processing_sections for delete to authenticated
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  );

-- Chapters record their owner and must also belong to that owner's document.
create policy "document_chapters_select_own"
  on public.document_chapters for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "document_chapters_insert_own"
  on public.document_chapters for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  );

create policy "document_chapters_update_own"
  on public.document_chapters for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "document_chapters_delete_own"
  on public.document_chapters for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Sections inherit the owner of their chapter.
create policy "document_sections_select_own"
  on public.document_sections for select to authenticated
  using (
    exists (
      select 1 from public.document_chapters c
      where c.id = chapter_id and c.user_id = (select auth.uid())
    )
  );

create policy "document_sections_insert_own"
  on public.document_sections for insert to authenticated
  with check (
    exists (
      select 1 from public.document_chapters c
      where c.id = chapter_id and c.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  );

create policy "document_sections_update_own"
  on public.document_sections for update to authenticated
  using (
    exists (
      select 1 from public.document_chapters c
      where c.id = chapter_id and c.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.document_chapters c
      where c.id = chapter_id and c.user_id = (select auth.uid())
    )
  );

create policy "document_sections_delete_own"
  on public.document_sections for delete to authenticated
  using (
    exists (
      select 1 from public.document_chapters c
      where c.id = chapter_id and c.user_id = (select auth.uid())
    )
  );

create policy "study_notes_select_own"
  on public.study_notes for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "study_notes_insert_own"
  on public.study_notes for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      document_id is null
      or exists (
        select 1 from public.documents d
        where d.id = document_id and d.user_id = (select auth.uid())
      )
    )
  );

create policy "study_notes_update_own"
  on public.study_notes for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "study_notes_delete_own"
  on public.study_notes for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Note sources inherit the owner of their note.
create policy "study_note_sources_select_own"
  on public.study_note_sources for select to authenticated
  using (
    exists (
      select 1 from public.study_notes n
      where n.id = note_id and n.user_id = (select auth.uid())
    )
  );

create policy "study_note_sources_insert_own"
  on public.study_note_sources for insert to authenticated
  with check (
    exists (
      select 1 from public.study_notes n
      where n.id = note_id and n.user_id = (select auth.uid())
    )
  );

create policy "study_note_sources_update_own"
  on public.study_note_sources for update to authenticated
  using (
    exists (
      select 1 from public.study_notes n
      where n.id = note_id and n.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.study_notes n
      where n.id = note_id and n.user_id = (select auth.uid())
    )
  );

create policy "study_note_sources_delete_own"
  on public.study_note_sources for delete to authenticated
  using (
    exists (
      select 1 from public.study_notes n
      where n.id = note_id and n.user_id = (select auth.uid())
    )
  );

-- 10. Private storage bucket ------------------------------------------------
-- One private bucket. Each object lives under a folder named after its owner's
-- user id, so a policy can compare the first path segment with auth.uid().

insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 20971520)
on conflict (id) do nothing;

create policy "documents_storage_select_own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "documents_storage_insert_own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "documents_storage_delete_own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
