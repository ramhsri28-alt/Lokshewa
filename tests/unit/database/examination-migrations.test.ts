import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationFile = '20261212000000_create_examination_foundation.sql';
const sql = readFileSync(
  path.resolve(__dirname, '../../../supabase/migrations', migrationFile),
  'utf8',
);
const lower = sql.toLowerCase();

function tableBlocks(): { table: string; body: string }[] {
  const blocks: { table: string; body: string }[] = [];
  const pattern = /create table if not exists public\.([a-z_]+) \(([\s\S]*?)\n\);/g;
  for (const match of sql.matchAll(pattern)) {
    blocks.push({ table: match[1]!, body: match[2]! });
  }
  return blocks;
}

const tables = tableBlocks().map((block) => block.table);

describe('examination foundation migration', () => {
  it('creates the nine examination tables', () => {
    expect(tables).toEqual([
      'examinations',
      'papers',
      'syllabus_versions',
      'subjects',
      'chapters',
      'topics',
      'examination_configurations',
      'examination_attempts',
      'examination_attempt_questions',
    ]);
  });

  it('enables row level security on every table', () => {
    for (const table of tables) {
      expect(lower).toContain(`alter table public.${table} enable row level security`);
    }
  });

  it('revokes anon access on every table', () => {
    for (const table of tables) {
      expect(lower).toContain(`revoke all on table public.${table} from anon`);
    }
  });

  it('grants no delete permission on attempts or answers', () => {
    expect(lower).not.toMatch(/grant[^;]*delete[^;]*on table public\.examination_attempt/);
    expect(lower).not.toContain('for delete');
  });

  it('scopes attempts and answers to the signed-in user', () => {
    expect(lower).toContain('create policy "examination_attempts_select_own"');
    expect(lower).toContain('create policy "examination_attempts_insert_own"');
    expect(lower).toContain('create policy "examination_attempts_update_own"');
    expect(lower).toContain('(select auth.uid()) = user_id');
    expect(lower).toContain('create policy "examination_attempt_questions_select_own"');
    expect(lower).toContain('a.user_id = (select auth.uid())');
  });

  it('does not grant write access to reference data', () => {
    for (const table of [
      'examinations',
      'papers',
      'syllabus_versions',
      'subjects',
      'chapters',
      'topics',
      'examination_configurations',
    ]) {
      expect(lower).not.toContain(`grant select, insert on table public.${table}`);
      expect(lower).not.toContain(`grant select, insert, update on table public.${table}`);
    }
  });

  it('requires an active syllabus version to be approved and sourced', () => {
    expect(lower).toContain('syllabus_versions_active_requires_approval');
    expect(lower).toContain('syllabus_versions_source_required_when_reviewed');
    expect(lower).toContain('syllabus_versions_retired_has_successor');
    expect(lower).toContain('syllabus_versions_one_active_per_paper');
  });

  it('requires an active configuration to be approved and complete', () => {
    expect(lower).toContain('examination_configurations_active_requires_approval');
    expect(lower).toContain('examination_configurations_active_is_complete');
    expect(lower).toContain('examination_configurations_one_active_per_paper');
    expect(lower).toContain('examination_configurations_verified_has_timestamp');
  });

  it('keeps configuration values nullable instead of inventing them', () => {
    for (const column of [
      'duration_minutes integer,',
      'total_questions integer,',
      'marks_per_question numeric(6, 2),',
      'total_marks numeric(8, 2),',
      'negative_marks_per_wrong_answer numeric(6, 2),',
      'passing_marks numeric(8, 2),',
    ]) {
      expect(lower).toContain(column);
    }
  });

  it('blocks changes to a submitted attempt', () => {
    expect(lower).toContain('create or replace function public.enforce_attempt_immutability');
    expect(lower).toContain('a submitted attempt is read-only');
    expect(lower).toContain('enforce_attempt_question_immutability');
    expect(lower).toContain('answers cannot change after submission');
  });

  it('allows only the defined attempt status values', () => {
    expect(lower).toContain(
      "status in ('draft', 'in_progress', 'submitted', 'evaluated', 'abandoned')",
    );
  });

  it('inserts structure rows only, never syllabus content', () => {
    expect(lower).toContain("'nayab-subba'");
    expect(lower).toContain("('paper-1', 'paper i'");
    expect(lower).toContain("('paper-2', 'paper ii'");
    expect(lower).toContain("('paper-3', 'paper iii'");
    expect(lower).not.toMatch(/insert into public\.(subjects|chapters|topics)/);
    expect(lower).not.toMatch(/insert into public\.syllabus_versions/);
    expect(lower).not.toMatch(/insert into public\.examination_configurations/);
  });

  it('names the two reserved papers as reserved', () => {
    expect(lower).toContain("('paper-2', 'paper ii', 2::smallint, 'reserved')");
    expect(lower).toContain("('paper-3', 'paper iii', 3::smallint, 'reserved')");
  });

  it('links the structure with foreign keys', () => {
    const byTable = new Map(tableBlocks().map((block) => [block.table, block.body]));
    expect(byTable.get('papers')).toContain('references public.examinations (id)');
    expect(byTable.get('syllabus_versions')).toContain('references public.papers (id)');
    expect(byTable.get('subjects')).toContain('references public.syllabus_versions (id)');
    expect(byTable.get('chapters')).toContain('references public.subjects (id)');
    expect(byTable.get('topics')).toContain('references public.chapters (id)');
    expect(byTable.get('examination_attempts')).toContain('references public.profiles (id)');
    expect(byTable.get('examination_attempt_questions')).toContain(
      'references public.examination_attempts (id)',
    );
  });

  it('is forward only', () => {
    expect(lower).not.toContain('drop table');
    expect(lower).not.toContain('drop schema');
    expect(lower).not.toContain('truncate');
  });
});
