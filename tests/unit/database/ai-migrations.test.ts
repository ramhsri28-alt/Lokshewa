import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDir = path.resolve(__dirname, '../../../supabase/migrations');
const file = '20261216000000_create_ai_study_companion.sql';
const sql = readFileSync(path.join(migrationsDir, file), 'utf8');
const lower = sql.toLowerCase();

const TABLES = [
  'ai_conversations',
  'ai_messages',
  'ai_message_citations',
  'ai_memories',
  'ai_generated_questions',
  'ai_content_chunks',
];

describe('AI study companion migration', () => {
  it('creates every table additively and enables row level security', () => {
    for (const table of TABLES) {
      expect(lower).toContain(`create table if not exists public.${table} (`);
      expect(lower).toContain(`alter table public.${table} enable row level security;`);
    }
  });

  it('grants nothing to anon and has no anon policy', () => {
    expect(lower).not.toContain('to anon');
    for (const table of TABLES) {
      expect(lower).toContain(`revoke all on table public.${table} from anon;`);
    }
  });

  it('limits each row to the signed-in user', () => {
    expect(lower).toContain('(select auth.uid()) = user_id');
    expect(lower).toContain('create policy "ai_conversations_select_own"');
    expect(lower).toContain('create policy "ai_memories_update_own"');
    expect(lower).toContain('create policy "ai_generated_questions_select_own"');
    expect(lower).toContain('create policy "ai_content_chunks_delete_own"');
  });

  it('inherits message and citation ownership from the conversation', () => {
    expect(lower).toContain('where c.id = conversation_id and c.user_id = (select auth.uid())');
    expect(lower).toContain('where m.id = message_id and c.user_id = (select auth.uid())');
  });

  it('makes a chat turn append-only for the client', () => {
    expect(lower).toContain('grant select, insert, delete on table public.ai_messages to authenticated;');
    expect(lower).not.toContain('update on table public.ai_messages');
    expect(lower).not.toContain('create policy "ai_messages_update_own"');
  });

  it('stops an uncontrolled duplicate memory', () => {
    expect(lower).toContain('create unique index if not exists ai_memories_unique_active_content');
    expect(lower).toContain('where status = \'active\';');
    expect(lower).toContain("constraint ai_memories_category_allowed");
  });

  it('keeps an AI-generated question out of the official bank', () => {
    expect(lower).toContain("constraint ai_generated_questions_origin_fixed check (origin = 'ai_generated')");
    expect(lower).toContain("constraint ai_generated_questions_status_allowed");
    expect(lower).not.toContain('insert into public.questions');
    expect(lower).not.toContain('question_version_keys');
  });

  it('adds no answer key column and copies no key', () => {
    expect(lower).not.toContain('correct_answer');
    expect(lower).not.toContain('answer_key');
    expect(lower).not.toContain('service_role');
  });

  it('records a citation only with a real reference', () => {
    expect(lower).toContain('constraint ai_message_citations_page_has_document');
    expect(lower).toContain('constraint ai_message_citations_source_allowed');
    expect(lower).toContain('verified boolean not null default false');
  });

  it('keeps an embedding optional and provider independent', () => {
    expect(lower).toContain('embedding jsonb');
    expect(lower).toContain('create unique index if not exists ai_content_chunks_unique_chunk');
    expect(lower).not.toContain('vector(');
  });

  it('reuses the shared updated_at function and stays forward only', () => {
    expect(lower).toContain('execute function public.set_updated_at()');
    expect(lower).not.toContain('create or replace function public.set_updated_at');
    expect(lower).not.toContain('drop table');
    expect(lower).not.toContain('truncate');
    expect(lower).not.toMatch(/^\s*delete\s+from/m);
  });
});
