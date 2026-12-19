import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Migration ordering guard.
 *
 * Supabase applies migrations in filename order and refuses a new migration
 * whose version is lower than the last applied one. The prefixes here run past
 * the calendar date on purpose, so a file generated from today's clock can sort
 * before a migration it depends on. This test fails in that case, which turns a
 * silent order break into an error before a push.
 */

const migrationsDir = path.resolve(__dirname, '../../../supabase/migrations');

/** The order the schema needs. A new migration goes at the end of this list. */
const EXPECTED_ORDER = [
  '20261211000000_create_profiles.sql',
  '20261211000100_create_user_preferences.sql',
  '20261212000000_create_examination_foundation.sql',
  '20261213000000_create_document_library.sql',
  '20261214000000_create_question_bank.sql',
  '20261215000000_create_omr_examination_tables.sql',
  '20261216000000_create_ai_study_companion.sql',
  '20261217000000_create_ai_rate_limits.sql',
  '20261218000000_fix_attempt_evaluation_transition.sql',
  '20261219000000_create_current_affairs.sql',
  '20261220000000_add_current_affairs_followups.sql',
  '20261221000000_create_ai_owner_settings.sql',
  '20261222000000_add_user_onboarding.sql',
  '20261223000000_add_progress_tools.sql',
  '20261224000000_add_piece3_study_extras.sql',
];

function migrationFiles(): string[] {
  return readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort();
}

describe('migration order', () => {
  it('matches the dependency order', () => {
    expect(migrationFiles()).toEqual(EXPECTED_ORDER);
  });

  it('uses one unique 14-digit prefix per file', () => {
    const prefixes = migrationFiles().map((name) => name.slice(0, 14));
    expect(new Set(prefixes).size).toBe(prefixes.length);
    for (const prefix of prefixes) {
      expect(prefix).toMatch(/^\d{14}$/);
    }
  });

  it('puts the AI migration after every table it reads', () => {
    const files = migrationFiles();
    const aiIndex = files.findIndex((name) => name.includes('ai_study_companion'));
    expect(aiIndex).toBeGreaterThan(0);
    for (const dependency of [
      'create_profiles',
      'create_document_library',
      'create_question_bank',
      'create_omr_examination_tables',
    ]) {
      expect(files.findIndex((name) => name.includes(dependency))).toBeLessThan(aiIndex);
    }
  });

  it('puts the rate-limit migration after profiles and the AI tables', () => {
    const files = migrationFiles();
    const index = files.findIndex((name) => name.includes('ai_rate_limits'));
    expect(files.findIndex((name) => name.includes('create_profiles'))).toBeLessThan(index);
    expect(files.findIndex((name) => name.includes('ai_study_companion'))).toBeLessThan(index);
  });

  it('puts the evaluation-transition fix after the question bank', () => {
    const files = migrationFiles();
    const index = files.findIndex((name) => name.includes('fix_attempt_evaluation'));
    expect(index).toBeGreaterThan(0);
    expect(files.findIndex((name) => name.includes('create_examination_foundation'))).toBeLessThan(index);
    expect(files.findIndex((name) => name.includes('create_question_bank'))).toBeLessThan(index);
  });

  it('puts the current-affairs migrations last, after profiles', () => {
    const files = migrationFiles();
    const index = files.findIndex((name) => name.includes('create_current_affairs'));
    expect(index).toBe(files.length - 6);
    expect(files.findIndex((name) => name.includes('create_profiles'))).toBeLessThan(index);
  });

  it('puts the current-affairs follow-ups after the current-affairs tables', () => {
    const files = migrationFiles();
    const index = files.findIndex((name) => name.includes('add_current_affairs_followups'));
    expect(index).toBe(files.length - 5);
    expect(files.findIndex((name) => name.includes('create_current_affairs'))).toBeLessThan(index);
    expect(files.findIndex((name) => name.includes('create_examination_foundation'))).toBeLessThan(index);
  });
});
