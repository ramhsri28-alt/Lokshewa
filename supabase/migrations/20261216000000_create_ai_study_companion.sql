-- Stage 5 · AI study companion
--
-- Structure and access rules only. No conversation, memory, citation or
-- generated question is inserted here.
--
-- Forward only: never edit this file after it is applied. Add a new migration.
--
-- Boundaries kept by this migration:
--   * Learning data, document metadata, AI conversations, AI memory and
--     embedding records are separate tables with separate policies.
--   * A message and a citation are append-only. The client has no update grant.
--   * An AI-generated question lives in its own table. It never enters
--     public.questions until a person reviews and approves it elsewhere.
--   * Answer keys stay in their own question table, which no client role can
--     read. Nothing in this file copies a key.

-- 1. Conversation -----------------------------------------------------------

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  status text not null default 'active',
  -- Last provider and model used. Null means no answer yet.
  provider text,
  model text,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_conversations_title_length check (char_length(trim(title)) between 1 and 80),
  constraint ai_conversations_status_allowed check (status in ('active', 'archived'))
);

comment on table public.ai_conversations is
  'One AI study conversation. Private: only the owner can read it.';

create index if not exists ai_conversations_user_id_idx
  on public.ai_conversations (user_id, updated_at desc);

-- 2. Message ----------------------------------------------------------------

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null,
  content text not null,
  provider text,
  model text,
  -- A local test provider answer. Never shown as real AI output.
  is_mock boolean not null default false,
  finish_reason text,
  error_kind text,
  prompt_tokens integer,
  completion_tokens integer,
  created_at timestamptz not null default now(),
  constraint ai_messages_role_allowed check (role in ('user', 'assistant')),
  constraint ai_messages_content_length check (char_length(content) between 1 and 8000),
  constraint ai_messages_token_counts
    check ((prompt_tokens is null or prompt_tokens >= 0)
       and (completion_tokens is null or completion_tokens >= 0)),
  constraint ai_messages_error_kind_allowed
    check (error_kind is null or error_kind in
      ('provider_not_configured', 'timeout', 'rate_limit', 'quota', 'auth',
       'bad_request', 'network', 'unknown')),
  -- A mock answer must say so on its provider column too.
  constraint ai_messages_mock_has_provider
    check (is_mock = false or provider = 'mock'),
  -- Only an assistant row carries provider and model.
  constraint ai_messages_answer_metadata
    check (role = 'assistant' or (provider is null and model is null and is_mock = false))
);

comment on table public.ai_messages is
  'Append-only chat turns. No update policy: a stored turn cannot be edited.';

create index if not exists ai_messages_conversation_id_idx
  on public.ai_messages (conversation_id, created_at);

-- 3. Citation ---------------------------------------------------------------

create table if not exists public.ai_message_citations (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.ai_messages (id) on delete cascade,
  source_type text not null,
  document_id uuid references public.documents (id) on delete set null,
  page_number integer,
  note_id uuid references public.study_notes (id) on delete set null,
  question_id uuid references public.questions (id) on delete set null,
  -- The foreign key is added below, once ai_memories exists.
  memory_id uuid,
  excerpt text,
  -- True only when the app read the referenced row itself.
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  constraint ai_message_citations_source_allowed
    check (source_type in
      ('document_page', 'study_note', 'question', 'examination_result', 'memory')),
  constraint ai_message_citations_page_range
    check (page_number is null or page_number between 1 and 5000),
  constraint ai_message_citations_excerpt_length
    check (excerpt is null or char_length(excerpt) between 1 and 500),
  -- A document page citation must carry a document. A page needs a document.
  constraint ai_message_citations_page_has_document
    check (page_number is null or document_id is not null),
  constraint ai_message_citations_note_has_note
    check (source_type <> 'study_note' or note_id is not null),
  constraint ai_message_citations_question_has_question
    check (source_type <> 'question' or question_id is not null),
  constraint ai_message_citations_memory_has_memory
    check (source_type <> 'memory' or memory_id is not null)
);

comment on table public.ai_message_citations is
  'Source reference of one answer. A page number exists only when a page row exists.';

create index if not exists ai_message_citations_message_id_idx
  on public.ai_message_citations (message_id);

-- 4. Saved memory -----------------------------------------------------------

create table if not exists public.ai_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  category text not null,
  content text not null,
  -- Normalised content. The unique index below stops an uncontrolled duplicate.
  content_key text not null,
  confidence numeric(4, 3),
  -- False until the user confirms an AI-derived statement.
  verified boolean not null default false,
  status text not null default 'active',
  source_reference text,
  source_document_id uuid references public.documents (id) on delete set null,
  last_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_memories_category_allowed
    check (category in ('conversation_summary', 'learning_preference', 'learning_progress',
                        'weak_topic', 'recurring_mistake', 'revision_history')),
  constraint ai_memories_content_length check (char_length(trim(content)) between 3 and 2000),
  constraint ai_memories_content_key_length check (char_length(content_key) between 3 and 300),
  constraint ai_memories_confidence_range
    check (confidence is null or (confidence >= 0 and confidence <= 1)),
  constraint ai_memories_status_allowed check (status in ('active', 'archived', 'deleted')),
  constraint ai_memories_reference_length
    check (source_reference is null or char_length(source_reference) between 1 and 500)
);

comment on table public.ai_memories is
  'One inspectable AI memory per user. The user can edit or delete every row.';

create index if not exists ai_memories_user_id_idx on public.ai_memories (user_id, category);

-- One live memory per user, category and normalised text.
create unique index if not exists ai_memories_unique_active_content
  on public.ai_memories (user_id, category, content_key)
  where status = 'active';

-- A citation may point at a saved memory. The table exists from here on.
alter table public.ai_message_citations
  drop constraint if exists ai_message_citations_memory_id_fkey;
alter table public.ai_message_citations
  add constraint ai_message_citations_memory_id_fkey
  foreign key (memory_id) references public.ai_memories (id) on delete set null;

-- 5. AI-generated draft question --------------------------------------------

create table if not exists public.ai_generated_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  document_id uuid references public.documents (id) on delete set null,
  page_numbers integer[] not null default '{}',
  stem text not null,
  options jsonb not null,
  correct_positions smallint[] not null default '{}',
  explanation text,
  status text not null default 'draft',
  -- A fixed value. This row is never an official question.
  origin text not null default 'ai_generated',
  provider text not null,
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_generated_questions_stem_length
    check (char_length(trim(stem)) between 5 and 4000),
  constraint ai_generated_questions_options_array
    check (jsonb_typeof(options) = 'array'),
  constraint ai_generated_questions_positions_range
    check (correct_positions <@ array[1, 2, 3, 4, 5, 6]::smallint[]),
  constraint ai_generated_questions_position_count
    check (cardinality(correct_positions) = 1),
  constraint ai_generated_questions_pages_range
    check (page_numbers = '{}'::integer[]
           or (1 <= all(page_numbers) and 5000 >= all(page_numbers))),
  constraint ai_generated_questions_pages_count
    check (coalesce(array_length(page_numbers, 1), 0) <= 200),
  constraint ai_generated_questions_explanation_length
    check (explanation is null or char_length(explanation) between 1 and 2000),
  constraint ai_generated_questions_status_allowed
    check (status in ('draft', 'approved', 'rejected')),
  constraint ai_generated_questions_origin_fixed check (origin = 'ai_generated'),
  constraint ai_generated_questions_provider_length
    check (char_length(provider) between 1 and 40)
);

comment on table public.ai_generated_questions is
  'Draft question written by AI. It is NOT an official question and is never read by practice.';

create index if not exists ai_generated_questions_user_id_idx
  on public.ai_generated_questions (user_id, status);

-- 6. Retrieval chunk and embedding record ----------------------------------
-- Provider independent: the optional embedding is JSON, not a pgvector column,
-- so no extension is required. A later migration can add a vector index.

create table if not exists public.ai_content_chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  source_type text not null,
  source_id uuid not null,
  document_id uuid references public.documents (id) on delete cascade,
  page_number integer,
  chunk_index integer not null default 0,
  content text not null,
  content_hash text not null,
  embedding jsonb,
  embedding_model text,
  embedding_dimensions integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_content_chunks_source_allowed
    check (source_type in ('document_page', 'study_note', 'question')),
  constraint ai_content_chunks_page_range
    check (page_number is null or page_number between 1 and 5000),
  constraint ai_content_chunks_index_range check (chunk_index >= 0),
  constraint ai_content_chunks_content_length
    check (char_length(content) between 1 and 8000),
  constraint ai_content_chunks_hash_length
    check (char_length(content_hash) between 8 and 128),
  constraint ai_content_chunks_embedding_shape
    check (embedding is null or jsonb_typeof(embedding) = 'array'),
  constraint ai_content_chunks_dimensions_range
    check (embedding_dimensions is null or embedding_dimensions between 1 and 8192),
  constraint ai_content_chunks_embedding_has_model
    check (embedding is null or embedding_model is not null)
);

comment on table public.ai_content_chunks is
  'Optional retrieval index. Keyword retrieval works without it; an embedding is a later upgrade.';

create unique index if not exists ai_content_chunks_unique_chunk
  on public.ai_content_chunks
    (user_id, source_type, source_id, coalesce(page_number, 0), chunk_index);

-- 7. Updated-at triggers ----------------------------------------------------

drop trigger if exists ai_conversations_set_updated_at on public.ai_conversations;
create trigger ai_conversations_set_updated_at
  before update on public.ai_conversations
  for each row execute function public.set_updated_at();

drop trigger if exists ai_memories_set_updated_at on public.ai_memories;
create trigger ai_memories_set_updated_at
  before update on public.ai_memories
  for each row execute function public.set_updated_at();

drop trigger if exists ai_generated_questions_set_updated_at on public.ai_generated_questions;
create trigger ai_generated_questions_set_updated_at
  before update on public.ai_generated_questions
  for each row execute function public.set_updated_at();

drop trigger if exists ai_content_chunks_set_updated_at on public.ai_content_chunks;
create trigger ai_content_chunks_set_updated_at
  before update on public.ai_content_chunks
  for each row execute function public.set_updated_at();

-- 8. Row level security -----------------------------------------------------

alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_message_citations enable row level security;
alter table public.ai_memories enable row level security;
alter table public.ai_generated_questions enable row level security;
alter table public.ai_content_chunks enable row level security;

revoke all on table public.ai_conversations from anon;
revoke all on table public.ai_messages from anon;
revoke all on table public.ai_message_citations from anon;
revoke all on table public.ai_memories from anon;
revoke all on table public.ai_generated_questions from anon;
revoke all on table public.ai_content_chunks from anon;

grant select, insert, update, delete on table public.ai_conversations to authenticated;
-- No update grant: a stored turn is append-only.
grant select, insert, delete on table public.ai_messages to authenticated;
grant select, insert, delete on table public.ai_message_citations to authenticated;
grant select, insert, update, delete on table public.ai_memories to authenticated;
grant select, insert, update, delete on table public.ai_generated_questions to authenticated;
grant select, insert, update, delete on table public.ai_content_chunks to authenticated;

create policy "ai_conversations_select_own"
  on public.ai_conversations for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "ai_conversations_insert_own"
  on public.ai_conversations for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "ai_conversations_update_own"
  on public.ai_conversations for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "ai_conversations_delete_own"
  on public.ai_conversations for delete to authenticated
  using ((select auth.uid()) = user_id);

-- A message belongs to a conversation the caller owns.
create policy "ai_messages_select_own"
  on public.ai_messages for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.ai_conversations c
      where c.id = conversation_id and c.user_id = (select auth.uid())
    )
  );

create policy "ai_messages_insert_own"
  on public.ai_messages for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.ai_conversations c
      where c.id = conversation_id and c.user_id = (select auth.uid())
    )
  );

create policy "ai_messages_delete_own"
  on public.ai_messages for delete to authenticated
  using (user_id = (select auth.uid()));

-- A citation belongs to a message in a conversation the caller owns.
create policy "ai_message_citations_select_own"
  on public.ai_message_citations for select to authenticated
  using (
    exists (
      select 1 from public.ai_messages m
      join public.ai_conversations c on c.id = m.conversation_id
      where m.id = message_id and c.user_id = (select auth.uid())
    )
  );

create policy "ai_message_citations_insert_own"
  on public.ai_message_citations for insert to authenticated
  with check (
    exists (
      select 1 from public.ai_messages m
      join public.ai_conversations c on c.id = m.conversation_id
      where m.id = message_id and c.user_id = (select auth.uid())
    )
  );

create policy "ai_message_citations_delete_own"
  on public.ai_message_citations for delete to authenticated
  using (
    exists (
      select 1 from public.ai_messages m
      join public.ai_conversations c on c.id = m.conversation_id
      where m.id = message_id and c.user_id = (select auth.uid())
    )
  );

create policy "ai_memories_select_own"
  on public.ai_memories for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "ai_memories_insert_own"
  on public.ai_memories for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "ai_memories_update_own"
  on public.ai_memories for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "ai_memories_delete_own"
  on public.ai_memories for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "ai_generated_questions_select_own"
  on public.ai_generated_questions for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "ai_generated_questions_insert_own"
  on public.ai_generated_questions for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "ai_generated_questions_update_own"
  on public.ai_generated_questions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "ai_generated_questions_delete_own"
  on public.ai_generated_questions for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "ai_content_chunks_select_own"
  on public.ai_content_chunks for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "ai_content_chunks_insert_own"
  on public.ai_content_chunks for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "ai_content_chunks_update_own"
  on public.ai_content_chunks for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "ai_content_chunks_delete_own"
  on public.ai_content_chunks for delete to authenticated
  using ((select auth.uid()) = user_id);
