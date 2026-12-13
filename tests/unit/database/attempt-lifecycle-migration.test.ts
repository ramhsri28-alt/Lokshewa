import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationFile = '20261218000000_fix_attempt_evaluation_transition.sql';
const sql = readFileSync(
  path.resolve(__dirname, '../../../supabase/migrations', migrationFile),
  'utf8',
);
const lower = sql.toLowerCase();
const code = sql
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n');
const codeLower = code.toLowerCase();

describe('attempt evaluation transition migration', () => {
  it('redefines the immutability trigger function', () => {
    expect(codeLower).toContain(
      'create or replace function public.enforce_attempt_immutability()',
    );
    expect(codeLower).toContain('revoke execute on function public.enforce_attempt_immutability() from public');
  });

  it('permits only the submitted -> evaluated close', () => {
    expect(codeLower).toContain(
      "or (old.status = 'submitted' and new.status = 'evaluated')",
    );
    expect(codeLower).toContain("new.status <> 'evaluated'");
  });

  it('keeps submitted_at frozen', () => {
    expect(codeLower).toContain(
      'new.submitted_at is distinct from old.submitted_at',
    );
  });

  it('keeps owner, paper, configuration, snapshot, started_at and time limit frozen', () => {
    for (const column of [
      'user_id',
      'paper_id',
      'configuration_id',
      'configuration_snapshot',
      'started_at',
      'time_limit_seconds',
    ]) {
      expect(codeLower).toContain(`new.${column} is distinct from old.${column}`);
    }
  });

  it('keeps evaluated attempts read-only and the other transitions unchanged', () => {
    expect(codeLower).toContain("old.status = 'evaluated'");
    expect(codeLower).toContain(
      "(old.status = 'draft' and new.status in ('in_progress', 'abandoned'))",
    );
    expect(codeLower).toContain(
      "(old.status = 'in_progress' and new.status in ('submitted', 'abandoned'))",
    );
  });

  it('changes no tables, grants or policies', () => {
    expect(codeLower).not.toContain('create table');
    expect(codeLower).not.toContain('grant ');
    expect(codeLower).not.toContain('create policy');
    expect(codeLower).not.toContain('alter table');
    expect(codeLower).not.toContain('drop ');
  });

  it('runs with an empty search path', () => {
    expect(codeLower).toContain("set search_path = ''");
  });
});
