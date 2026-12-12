import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationFile = '20261214000000_create_question_bank.sql';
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

describe('question bank migration', () => {
  it('creates the question-bank tables', () => {
    expect(tables).toEqual([
      'questions',
      'question_options',
      'question_versions',
      'question_version_keys',
      'question_sources',
      'question_tags',
      'question_reviews',
      'practice_attempt_results',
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

  it('gives no client access to the answer key table and no policy on it', () => {
    expect(lower).toContain('revoke all on table public.question_version_keys from authenticated');
    expect(lower).not.toContain('create policy "question_version_keys');
    expect(lower).not.toContain('grant select on table public.question_version_keys');
  });

  it('keeps the correct answer out of the readable version snapshot', () => {
    const byTable = new Map(tableBlocks().map((block) => [block.table, block.body]));
    const versions = byTable.get('question_versions') ?? '';
    expect(versions).not.toContain('correct_positions');
    expect(versions).toContain('options_snapshot jsonb not null');
    const options = byTable.get('question_options') ?? '';
    expect(options).not.toContain('is_correct');
    expect(options).not.toContain('correct');
  });

  it('blocks an exact live duplicate with a partial unique index', () => {
    expect(lower).toContain('create unique index if not exists questions_unique_live_duplicate_key');
    expect(lower).toContain('on public.questions (user_id, duplicate_key)');
    expect(lower).toContain("where status <> 'archived'");
  });

  it('scopes every owned row to the signed-in user', () => {
    for (const policy of [
      'questions_select_own',
      'questions_insert_own',
      'questions_update_own',
      'questions_delete_own',
      'question_options_select_own',
      'question_versions_select_own',
      'question_sources_select_own',
      'question_tags_select_own',
      'question_reviews_select_own',
      'practice_attempt_results_select_own',
    ]) {
      expect(lower).toContain(`create policy "${policy}"`);
    }
    expect(lower).toContain('(select auth.uid()) = user_id');
  });

  it('does not let a client write a version or a review twice', () => {
    expect(lower).toContain('grant select, insert on table public.question_versions to authenticated');
    expect(lower).not.toContain('update on table public.question_versions to authenticated');
    expect(lower).toContain('grant select, insert on table public.question_reviews to authenticated');
    expect(lower).not.toContain('update on table public.question_reviews to authenticated');
  });

  it('extends the existing attempt tables instead of adding a second attempt system', () => {
    expect(lower).toContain('alter table public.examination_attempts');
    expect(lower).toContain('add column if not exists mode text not null');
    expect(lower).toContain('alter column configuration_id drop not null');
    expect(lower).not.toMatch(/create table if not exists public\.(practice_attempts|mcq_attempts)/);
  });

  it('allows only the three practice modes', () => {
    expect(lower).toContain(
      "check (mode in ('topic_practice', 'subject_test', 'exam_simulation'))",
    );
  });

  it('defines the answer-key functions as security definer with an empty search path', () => {
    for (const fn of [
      'create_question_version',
      'get_question_key',
      'check_practice_answer',
      'grade_practice_attempt',
    ]) {
      expect(lower).toContain(`function public.${fn}`);
      expect(lower).toContain(`revoke execute on function public.${fn}`);
      expect(lower).toContain(`grant execute on function public.${fn}`);
    }
    const definerCount = (lower.match(/security definer/g) ?? []).length;
    const searchPathCount = (lower.match(/set search_path = ''/g) ?? []).length;
    expect(definerCount).toBeGreaterThanOrEqual(4);
    expect(searchPathCount).toBe(definerCount);
  });

  it('checks the owner and the attempt state inside the answer functions', () => {
    expect(lower).toContain('(select auth.uid())');
    expect(lower).toContain('insufficient_privilege');
    expect(lower).toContain('only a submitted attempt can be graded');
    expect(lower).toContain("using errcode = 'insufficient_privilege'");
  });

  it('keeps an attempt question frozen with its version and snapshot', () => {
    expect(lower).toContain('question_version_id uuid');
    expect(lower).toContain('question_snapshot jsonb');
    expect(lower).toContain('question_version_number');
    expect(lower).toContain('practice_attempt_results');
    expect(lower).toContain('awarded_marks numeric');
  });

  it('is forward only and inserts no question content', () => {
    expect(lower).not.toContain('drop table');
    expect(lower).not.toContain('drop schema');
    expect(lower).not.toContain('truncate');
    expect(lower).not.toMatch(/insert into public\.questions \(/);
    expect(lower).not.toMatch(/insert into public\.question_options \(/);
  });
});
