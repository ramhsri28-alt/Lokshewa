import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDir = path.resolve(__dirname, '../../../supabase/migrations');
const file = '20261213000000_create_document_library.sql';
const sql = readFileSync(path.join(migrationsDir, file), 'utf8');
const lower = sql.toLowerCase();

const TABLES = [
  'documents',
  'document_pages',
  'document_processing_sections',
  'document_chapters',
  'document_sections',
  'study_notes',
  'study_note_sources',
];

describe('document library migration', () => {
  it('creates every table additively and enables row level security', () => {
    for (const table of TABLES) {
      expect(lower).toContain(`create table if not exists public.${table} (`);
      expect(lower).toContain(`alter table public.${table} enable row level security;`);
    }
  });

  it('adds no policy for anonymous users and revokes access from them', () => {
    expect(lower).not.toContain('to anon');
    expect(lower).toContain('revoke all on table public.documents from anon;');
  });

  it('lets a user reach only their own rows', () => {
    expect(lower).toContain('create policy "documents_select_own"');
    expect(lower).toContain('(select auth.uid()) = user_id');
    expect(lower).toContain('create policy "documents_delete_own"');
    expect(lower).toContain('create policy "document_pages_select_own"');
    expect(lower).toContain('create policy "study_notes_select_own"');
    expect(lower).toContain('create policy "study_note_sources_select_own"');
  });

  it('inherits child ownership from the parent document or note', () => {
    expect(lower).toContain('where d.id = document_id and d.user_id = (select auth.uid())');
    expect(lower).toContain('where c.id = chapter_id and c.user_id = (select auth.uid())');
    expect(lower).toContain('where n.id = note_id and n.user_id = (select auth.uid())');
  });

  it('keeps one page per document and one section per index', () => {
    expect(lower).toContain('unique (document_id, page_number)');
    expect(lower).toContain('unique (document_id, section_index)');
  });

  it('never treats an uncertain OCR result as verified text', () => {
    expect(lower).toContain('constraint document_pages_ocr_needs_review');
    expect(lower).toContain('confidence >= 0.8');
  });

  it('freezes an approved note and keeps note revisions traceable', () => {
    expect(lower).toContain('create or replace function public.enforce_approved_note_immutability()');
    expect(lower).toContain('create trigger study_notes_immutable_when_approved');
    expect(lower).toContain('revision_of_note_id');
    expect(lower).toContain('revoke execute on function public.enforce_approved_note_immutability() from public;');
  });

  it('keeps the original file private and owner-scoped in storage', () => {
    expect(lower).toContain("values ('documents', 'documents', false, 20971520)");
    expect(lower).toContain('create policy "documents_storage_select_own"');
    expect(lower).toContain('(storage.foldername(name))[1] = (select auth.uid())::text');
    expect(lower).toContain('on storage.objects for select to authenticated');
  });

  it('keeps extracted text when the original file is deleted', () => {
    expect(lower).toContain('constraint documents_deleted_original_consistency');
    expect(lower).toContain('original_deleted_at');
    expect(lower).not.toMatch(/drop table/);
    expect(lower).not.toContain('truncate');
  });

  it('makes syllabus mapping optional and never confirms a mapping without a topic', () => {
    expect(lower).toContain("syllabus_mapping_status text not null default 'unmapped'");
    expect(lower).toContain('syllabus_mapping_status <> \'confirmed\' or syllabus_topic_id is not null');
  });
});
