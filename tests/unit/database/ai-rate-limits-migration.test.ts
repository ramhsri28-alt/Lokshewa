import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDir = path.resolve(__dirname, '../../../supabase/migrations');
const file = '20261217000000_create_ai_rate_limits.sql';
const sql = readFileSync(path.join(migrationsDir, file), 'utf8');
const lower = sql.toLowerCase();

describe('shared AI rate limit migration', () => {
  it('creates one private counter table with row level security', () => {
    expect(lower).toContain('create table if not exists public.ai_rate_limits (');
    expect(lower).toContain('user_id uuid not null references public.profiles (id) on delete cascade');
    expect(lower).toContain('primary key (user_id, window_start)');
    expect(lower).toContain('alter table public.ai_rate_limits enable row level security;');
  });

  it('gives no client role a grant and no policy on the table', () => {
    expect(lower).not.toContain('to anon');
    expect(lower).toContain('revoke all on table public.ai_rate_limits from anon;');
    expect(lower).toContain('revoke all on table public.ai_rate_limits from authenticated;');
    expect(lower).not.toContain('create policy');
    expect(lower).not.toContain('grant select');
    expect(lower).not.toContain('grant insert');
    expect(lower).not.toContain('grant update');
    expect(lower).not.toContain('grant delete');
  });

  it('counts in one atomic statement with a locked row', () => {
    expect(lower).toContain('on conflict (user_id, window_start) do update');
    expect(lower).toContain('where target.hits < p_limit');
    expect(lower).toContain('security definer');
    expect(lower).toContain("set search_path = ''");
  });

  it('refuses another user id and an unsigned caller', () => {
    expect(lower).toContain('p_user_id <> v_caller');
    expect(lower).toContain("errcode = '42501'");
    expect(lower).toContain("errcode = '28000'");
    expect(lower).toContain('a rate limit needs a signed-in user');
  });

  it('bounds the limit and the window', () => {
    expect(lower).toContain('p_limit < 1 or p_limit > 1000');
    expect(lower).toContain('p_window_seconds < 1 or p_window_seconds > 3600');
  });

  it('opens the consume function to signed-in users only', () => {
    expect(lower).toContain(
      'revoke execute on function public.consume_ai_rate_limit(uuid, integer, integer) from public;',
    );
    expect(lower).toContain(
      'grant execute on function public.consume_ai_rate_limit(uuid, integer, integer) to authenticated;',
    );
  });

  it('keeps the purge function for service_role only and unscheduled', () => {
    expect(lower).toContain(
      'revoke execute on function public.purge_ai_rate_limits(integer) from authenticated;',
    );
    expect(lower).toContain(
      'grant execute on function public.purge_ai_rate_limits(integer) to service_role;',
    );
    expect(lower).not.toContain('cron.schedule');
    expect(lower).not.toContain('pg_cron');
  });

  it('stores no prompt, answer, key or study content', () => {
    expect(lower).not.toContain('content text');
    expect(lower).not.toContain('api_key');
    expect(lower).not.toContain('prompt');
    expect(lower).not.toContain('sb_secret');
    expect(lower).not.toContain('service_role_key');
  });

  it('adds no table to the official question bank and copies no answer key', () => {
    expect(lower).not.toContain('insert into public.questions');
    expect(lower).not.toContain('correct_answer');
    expect(lower).not.toContain('question_version_keys');
  });

  it('is forward only and deletes only through the counter function', () => {
    expect(lower).not.toContain('drop table');
    expect(lower).not.toContain('truncate');
    // The only row removal is the purge function. Expired rows are removed
    // only there, by service_role, never by a client.
    const deletes = lower.match(/delete from public\.ai_rate_limits/g) ?? [];
    expect(deletes).toHaveLength(1);
  });
});
