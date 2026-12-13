/**
 * Disposable PostgreSQL validation for the Stage 5.2 shared AI rate limit.
 *
 * Runs every migration file against PGlite (a real PostgreSQL 17 engine in
 * WebAssembly) with a minimal Supabase-like platform: auth/storage schemas,
 * anon/authenticated/service_role roles, and auth.uid() reading the JWT claims
 * setting, exactly as PostgREST sets it.
 *
 * Usage:
 *   npm i --no-save @electric-sql/pglite   (one-time, not a project dependency)
 *   node scripts/validate-rate-limits-postgres.mjs
 *
 * Exit code 0 means every check passed. Nothing here connects to a network
 * database. Nothing here touches a remote Supabase project.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIG_DIR = path.join(root, 'supabase/migrations');
const files = readdirSync(MIG_DIR).filter((f) => f.endsWith('.sql')).sort();

const db = await PGlite.create('memory://');
let failures = 0;
const okFail = (label, ok, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  => ' + detail : ''}`);
  return ok;
};
const firstLine = (e) => (e.message || String(e)).split('\n')[0];

const platformSql = `
create schema if not exists auth;
create schema if not exists storage;
create table auth.users (
  id uuid primary key, email text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  raw_app_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
create table storage.buckets (
  id text primary key, name text, public boolean default false, file_size_limit bigint
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid
);
create function storage.foldername(name text) returns text[]
  language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
create function auth.uid() returns uuid language plpgsql stable as $$
declare v text := nullif(current_setting('request.jwt.claims', true), '');
begin
  if v is null then return null; end if;
  return (v::jsonb ->> 'sub')::uuid;
end $$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
`;

try {
  await db.exec(platformSql);
  okFail('platform setup (auth/storage stubs, roles)', true);
} catch (e) {
  okFail('platform setup (auth/storage stubs, roles)', false, firstLine(e));
}

for (const f of files) {
  try {
    await db.exec(readFileSync(path.join(MIG_DIR, f), 'utf8'));
    okFail(`migration applies: ${f}`, true);
  } catch (e) {
    okFail(`migration applies: ${f}`, false, firstLine(e));
  }
}

// --- Structure checks -------------------------------------------------------
const counts = await db.query(
  `select count(*)::int as tables,
          count(*) filter (where relrowsecurity)::int as with_rls
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'`);
okFail(
  'all tables exist with RLS on',
  counts.rows[0].tables === 37 && counts.rows[0].with_rls === 37,
  JSON.stringify(counts.rows[0]),
);

const policies = await db.query(
  `select count(*)::int as n from pg_policies where schemaname = 'public'`);
okFail('public policy count stays 95 (new table has no policy)', policies.rows[0].n === 95,
  `found ${policies.rows[0].n}`);

const rlTable = await db.query(
  `select relrowsecurity from pg_class where relname = 'ai_rate_limits'`);
okFail('ai_rate_limits has RLS on', rlTable.rows[0]?.relrowsecurity === true);

const rlPolicy = await db.query(
  `select count(*)::int as n from pg_policies where tablename = 'ai_rate_limits'`);
okFail('ai_rate_limits has no policy', rlPolicy.rows[0].n === 0, `found ${rlPolicy.rows[0].n}`);

const badGrants = await db.query(
  `select table_name, grantee, privilege_type from information_schema.table_privileges
   where table_schema = 'public' and table_name = 'ai_rate_limits'
     and grantee in ('anon', 'authenticated', 'PUBLIC')`);
okFail('no table grant to anon/authenticated/PUBLIC', badGrants.rows.length === 0,
  JSON.stringify(badGrants.rows));

const execChecks = [
  ['anon', 'consume_ai_rate_limit(uuid,integer,integer)', false],
  ['authenticated', 'consume_ai_rate_limit(uuid,integer,integer)', true],
  ['authenticated', 'purge_ai_rate_limits(integer)', false],
  ['service_role', 'purge_ai_rate_limits(integer)', true],
];
for (const [role, fn, expected] of execChecks) {
  const r = await db.query(
    `select has_function_privilege($1, 'public.${fn}', 'EXECUTE') as ok`, [role]);
  okFail(`${role} ${expected ? 'can' : 'cannot'} execute ${fn}`, r.rows[0].ok === expected,
    `got ${r.rows[0].ok}`);
}

// --- Behaviour checks -------------------------------------------------------
const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';

await db.exec(`
insert into auth.users (id, email) values ('${A}', 'a@test'), ('${B}', 'b@test');
`);

async function asUser(userId) {
  const claims = userId ? JSON.stringify({ sub: userId }) : '';
  const role = userId ? 'authenticated' : 'anon';
  await db.exec(
    `set role ${role}; select set_config('request.jwt.claims', '${claims.replace(/'/g, "''")}', false);`);
}
async function resetRole() {
  await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`).catch(() => {});
}
async function consume(userId, pUser, limit = 2, windowSeconds = 60) {
  await asUser(userId);
  try {
    const r = await db.query(
      `select allowed, remaining from public.consume_ai_rate_limit($1, $2, $3)`,
      [pUser, limit, windowSeconds]);
    await resetRole();
    return r.rows[0] ?? null;
  } catch (e) {
    await resetRole();
    throw e;
  }
}
async function expectError(label, userId, pUser, limit = 2, windowSeconds = 60) {
  try {
    const row = await consume(userId, pUser, limit, windowSeconds);
    okFail(label, false, `got ${JSON.stringify(row)}`);
  } catch (e) {
    okFail(label, true, firstLine(e));
  }
}

const a1 = await consume(A, A);
okFail('A first request allowed with 1 left', a1?.allowed === true && a1?.remaining === 1,
  JSON.stringify(a1));
const a2 = await consume(A, A);
okFail('A second request allowed with 0 left', a2?.allowed === true && a2?.remaining === 0,
  JSON.stringify(a2));
const a3 = await consume(A, A);
okFail('A third request refused', a3?.allowed === false && a3?.remaining === 0,
  JSON.stringify(a3));

const b1 = await consume(B, B);
okFail('B has an independent limit', b1?.allowed === true && b1?.remaining === 1,
  JSON.stringify(b1));

await expectError('A cannot consume for B', A, B);
await expectError('B cannot consume for A', B, A);
await expectError('anon cannot consume', null, A);
await expectError('limit 0 refused', A, A, 0);
await expectError('window 0 refused', A, A, 2, 0);

// Expired window: age the stored rows, then a new window must allow again.
await db.exec(`update public.ai_rate_limits set window_start = window_start - interval '2 minutes'`);
const a4 = await consume(A, A);
okFail('A allowed again in a new window', a4?.allowed === true, JSON.stringify(a4));

// Purge: role gate.
try {
  await asUser(A);
  await db.exec(`select public.purge_ai_rate_limits(3600)`);
  await resetRole();
  okFail('authenticated cannot purge', false, 'it succeeded');
} catch (e) {
  await resetRole();
  okFail('authenticated cannot purge', true, firstLine(e));
}

await db.exec(`set role service_role`);
const purged = await db.query(`select public.purge_ai_rate_limits(3600) as n`);
await db.exec(`reset role`);
okFail('service_role purge returns a count', typeof purged.rows[0].n === 'number',
  JSON.stringify(purged.rows[0]));

// Direct table access is denied to client roles.
async function expectStmt(label, userId, sql, expectOk) {
  try {
    await asUser(userId);
    await db.exec(sql);
    await resetRole();
    okFail(label, expectOk, expectOk ? '' : 'statement succeeded');
  } catch (e) {
    await resetRole();
    okFail(label, !expectOk, firstLine(e));
  }
}
await expectStmt('A cannot read the counter table', A,
  `select * from public.ai_rate_limits`, false);
await expectStmt('A cannot write the counter table', A,
  `insert into public.ai_rate_limits (user_id, window_start, hits) values ('${A}', now(), 99)`, false);
await expectStmt('A cannot delete the counter table rows', A,
  `delete from public.ai_rate_limits where user_id = '${A}'`, false);
await expectStmt('B cannot read A counter rows', B,
  `select * from public.ai_rate_limits where user_id = '${A}'`, false);

await db.close();
console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
