import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDir = path.resolve(__dirname, '../../../supabase/migrations');
const files = readdirSync(migrationsDir).filter((file) => file.endsWith('.sql')).sort();

function read(file: string): string {
  return readFileSync(path.join(migrationsDir, file), 'utf8');
}

describe('database migrations', () => {
  it('are present', () => {
    expect(files.length).toBeGreaterThanOrEqual(2);
  });

  it('use an ordered timestamp name', () => {
    for (const file of files) {
      expect(file).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
    }
  });

  it('have unique timestamps', () => {
    const stamps = files.map((file) => file.slice(0, 14));
    expect(new Set(stamps).size).toBe(stamps.length);
  });

  it('are forward only: no drop table and no delete', () => {
    for (const file of files) {
      const sql = read(file).toLowerCase();
      expect(sql).not.toContain('drop table');
      expect(sql).not.toContain('drop schema');
      expect(sql).not.toContain('truncate');
    }
  });

  it('enable row level security on every created table', () => {
    for (const file of files) {
      const sql = read(file).toLowerCase();
      const created = [...sql.matchAll(/create table if not exists public\.([a-z_]+)/g)].map(
        (match) => match[1],
      );
      for (const table of created) {
        expect(sql).toContain(`alter table public.${table} enable row level security`);
      }
    }
  });

  it('policies limit rows to the signed-in user', () => {
    const profiles = read('20261211000000_create_profiles.sql').toLowerCase();
    const preferences = read('20261211000100_create_user_preferences.sql').toLowerCase();

    expect(profiles).toContain('create policy "profiles_select_own"');
    expect(profiles).toContain('create policy "profiles_update_own"');
    expect(profiles).toContain('(select auth.uid()) = id');

    expect(preferences).toContain('create policy "user_preferences_select_own"');
    expect(preferences).toContain('create policy "user_preferences_update_own"');
    expect(preferences).toContain('(select auth.uid()) = user_id');
  });

  it('has no policy for anon', () => {
    for (const file of files) {
      expect(read(file).toLowerCase()).not.toContain('to anon');
    }
  });

  it('defines security definer functions with an explicit empty search path', () => {
    for (const file of files) {
      const sql = read(file).toLowerCase();
      if (!sql.includes('security definer')) continue;
      expect(sql).toContain("set search_path = ''");
      expect(sql).toContain('revoke execute on function');
    }
  });

  it('sets the Nepali and Kathmandu defaults', () => {
    const preferences = read('20261211000100_create_user_preferences.sql').toLowerCase();
    expect(preferences).toContain("default 'ne'");
    expect(preferences).toContain("default 'asia/kathmandu'");
  });
});
