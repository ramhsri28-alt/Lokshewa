/**
 * Disposable PostgreSQL validation for the Stage 4 OMR migration.
 *
 * Runs the real migration files against PGlite (a real PostgreSQL 17 engine
 * in WebAssembly) with a minimal Supabase-like platform: auth/storage
 * schemas, anon/authenticated/service_role roles, and auth.uid() reading
 * the JWT claims setting, exactly as PostgREST sets it.
 *
 * Usage:
 *   npm i --no-save @electric-sql/pglite   (one-time, not a project dependency)
 *   node scripts/validate-omr-postgres.mjs
 *
 * Exit code 0 means every check passed. Nothing here connects to a network
 * database or touches production.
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
const execFailFirstLine = (e) => (e.message || String(e)).split('\n')[0];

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
  okFail('platform setup (auth/storage stubs, roles)', false, execFailFirstLine(e));
}

for (const f of files) {
  try {
    await db.exec(readFileSync(path.join(MIG_DIR, f), 'utf8'));
    okFail(`migration applies: ${f}`, true);
  } catch (e) {
    okFail(`migration applies: ${f}`, false, execFailFirstLine(e));
  }
}

// --- Structure checks -------------------------------------------------------
const tables = await db.query(
  `select relname, relrowsecurity from pg_class
   where relname in ('examination_omr_sheets','examination_omr_scans',
                     'examination_omr_detections','examination_omr_corrections')
   order by relname`);
okFail('four OMR tables exist with RLS on',
  tables.rows.length === 4 && tables.rows.every((r) => r.relrowsecurity === true),
  JSON.stringify(tables.rows.map((r) => r.relname)));

const fks = await db.query(
  `select count(*)::int as n from information_schema.table_constraints
   where constraint_type = 'FOREIGN KEY' and table_name like 'examination_omr_%'`);
okFail('six OMR foreign keys', fks.rows[0].n === 6, `found ${fks.rows[0].n}`);

const pols = await db.query(
  `select count(*)::int as n from pg_policies
   where schemaname = 'public' and tablename like 'examination_omr_%'`);
okFail('eight OMR policies (select+insert per table)', pols.rows[0].n === 8, `found ${pols.rows[0].n}`);

const badGrants = await db.query(
  `select table_name, grantee, privilege_type from information_schema.table_privileges
   where table_schema = 'public' and table_name like 'examination_omr_%'
     and grantee in ('anon', 'authenticated', 'PUBLIC')
     and privilege_type in ('UPDATE', 'DELETE', 'TRUNCATE')`);
okFail('no UPDATE/DELETE/TRUNCATE grant to anon/authenticated/PUBLIC',
  badGrants.rows.length === 0, JSON.stringify(badGrants.rows));

// --- Repeatability ----------------------------------------------------------
// jsonb_typeof) is idempotent, but `create policy` is not: a second run must
// stop at the first existing policy and leave the schema unchanged.
const omrFile = files.find((f) => f.includes('omr'));
const polsBefore = pols.rows[0].n;
try {
  await db.exec(readFileSync(path.join(MIG_DIR, omrFile), 'utf8'));
  okFail('second run of OMR migration is rejected safely', false, 'it succeeded');
} catch (e) {
  const after = await db.query(
    `select count(*)::int as n from pg_policies
     where schemaname = 'public' and tablename like 'examination_omr_%'`);
  okFail('second run of OMR migration is rejected safely',
    after.rows[0].n === polsBefore, execFailFirstLine(e));
}

// --- Permission tests ---------------------------------------------------------
const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const sheetA = '51111111-1111-1111-1111-111111111111';
const sheetB = '52222222-2222-2222-2222-222222222222';
const scanA = 'c1111111-1111-1111-1111-111111111111';
const corrA = 'e1111111-1111-1111-1111-111111111111';
const chainsA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const chainsB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

await db.exec(`
insert into auth.users (id, email) values ('${A}', 'a@test'), ('${B}', 'b@test');
insert into public.examination_attempts (id, user_id, paper_id, mode, status, configuration_snapshot)
  select '${chainsA}', '${A}', id, 'topic_practice', 'draft', '{}'::jsonb
  from public.papers where code = 'paper-1';
insert into public.examination_attempts (id, user_id, paper_id, mode, status, configuration_snapshot)
  select '${chainsB}', '${B}', id, 'topic_practice', 'draft', '{}'::jsonb
  from public.papers where code = 'paper-1';
insert into public.examination_omr_sheets (id, user_id, attempt_id, sheet_token, question_count, page_count, layout)
  values ('${sheetA}', '${A}', '${chainsA}', 'tokA', 4, 1, '{}'::jsonb),
         ('${sheetB}', '${B}', '${chainsB}', 'tokB', 4, 1, '{}'::jsonb);
insert into public.examination_omr_scans (id, user_id, sheet_id, page_number, storage_path, original_filename, mime_type, byte_size, checksum)
  values ('${scanA}', '${A}', '${sheetA}', 1, 'omr/a/1', 'a.png', 'image/png', 100, 'sumA');
insert into public.examination_omr_detections (id, scan_id, question_reference, question_position, page_number, detected_option, confidence, status)
  values ('d1111111-1111-1111-1111-111111111111', '${scanA}', 'q1', 1, 1, 2, 0.900, 'clear');
insert into public.examination_omr_corrections (id, scan_id, question_reference, question_position, previous_option, corrected_option, action, source)
  values ('${corrA}', '${scanA}', 'q1', 1, 2, 1, 'correct', 'manual');
`);

async function asRole(userId) {
  const claims = userId ? JSON.stringify({ sub: userId }) : '';
  const role = userId ? 'authenticated' : 'anon';
  await db.exec(
    `set role ${role}; select set_config('request.jwt.claims', '${claims.replace(/'/g, "''")}', false);`);
}
async function resetRole() {
  await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`).catch(() => {});
}
async function expectRows(label, userId, sql, expectIds) {
  try {
    await asRole(userId);
    const r = await db.query(sql);
    await resetRole();
    const ids = (r.rows || []).map((row) => Object.values(row)[0]).sort();
    okFail(label, JSON.stringify(ids) === JSON.stringify([...expectIds].sort()), `rows: ${JSON.stringify(ids)}`);
  } catch (e) {
    await resetRole();
    // A hard denial also means "sees nothing".
    okFail(label, expectIds.length === 0, execFailFirstLine(e));
  }
}
async function expectStmt(label, userId, sql, expectOk) {
  try {
    await asRole(userId);
    await db.exec(sql);
    await resetRole();
    okFail(label, expectOk, expectOk ? '' : 'statement succeeded');
  } catch (e) {
    await resetRole();
    okFail(label, !expectOk, execFailFirstLine(e));
  }
}

await expectRows('A reads own sheet', A, `select id from public.examination_omr_sheets`, [sheetA]);
await expectRows('A reads own scan', A, `select id from public.examination_omr_scans`, [scanA]);
await expectRows('A reads own detections', A, `select id from public.examination_omr_detections`, ['d1111111-1111-1111-1111-111111111111']);
await expectRows('A reads own corrections', A, `select id from public.examination_omr_corrections`, [corrA]);
await expectStmt('A inserts own detection', A,
  `insert into public.examination_omr_detections (scan_id, question_reference, question_position, page_number) values ('${scanA}', 'q2', 2, 1)`, true);
await expectStmt('A appends own correction', A,
  `insert into public.examination_omr_corrections (scan_id, question_reference, question_position, corrected_option, action, source) values ('${scanA}', 'q1', 1, 3, 'correct', 'manual')`, true);

await expectRows('B reads no A sheets', B, `select id from public.examination_omr_sheets`, [sheetB]);
await expectRows('B reads no A scans', B, `select id from public.examination_omr_scans`, []);
await expectRows('B reads no A detections', B, `select id from public.examination_omr_detections`, []);
await expectRows('B reads no A corrections', B, `select id from public.examination_omr_corrections`, []);

await expectStmt('B cannot insert sheet on A attempt', B,
  `insert into public.examination_omr_sheets (user_id, attempt_id, sheet_token, question_count, page_count, layout) values ('${B}', '${chainsA}', 'tokX', 4, 1, '{}'::jsonb)`, false);
await expectStmt('B cannot spoof A user_id on sheet', B,
  `insert into public.examination_omr_sheets (user_id, attempt_id, sheet_token, question_count, page_count, layout) values ('${A}', '${chainsA}', 'tokX', 4, 1, '{}'::jsonb)`, false);
await expectStmt('B cannot insert scan on A sheet', B,
  `insert into public.examination_omr_scans (user_id, sheet_id, page_number, storage_path, original_filename, mime_type, byte_size, checksum) values ('${B}', '${sheetA}', 1, 'x', 'x.png', 'image/png', 10, 's')`, false);
await expectStmt('B cannot insert detection on A scan', B,
  `insert into public.examination_omr_detections (scan_id, question_reference, question_position, page_number) values ('${scanA}', 'q9', 9, 1)`, false);
await expectStmt('B cannot insert correction on A scan', B,
  `insert into public.examination_omr_corrections (scan_id, question_reference, question_position, corrected_option, action, source) values ('${scanA}', 'q9', 9, 1, 'correct', 'manual')`, false);

await expectStmt('A cannot update own correction', A,
  `update public.examination_omr_corrections set corrected_option = 4 where id = '${corrA}'`, false);
await expectStmt('A cannot delete own correction', A,
  `delete from public.examination_omr_corrections where id = '${corrA}'`, false);
await expectStmt('A cannot update own scan', A,
  `update public.examination_omr_scans set status = 'ready' where id = '${scanA}'`, false);
await expectStmt('A cannot update own detection', A,
  `update public.examination_omr_detections set detected_option = 1 where scan_id = '${scanA}'`, false);
await expectStmt('A cannot delete own sheet', A,
  `delete from public.examination_omr_sheets where id = '${sheetA}'`, false);
await expectStmt('B cannot update A correction', B,
  `update public.examination_omr_corrections set corrected_option = 4 where id = '${corrA}'`, false);

await expectRows('anon reads no sheets', null, `select id from public.examination_omr_sheets`, []);
await expectStmt('anon cannot insert sheet', null,
  `insert into public.examination_omr_sheets (user_id, attempt_id, sheet_token, question_count, page_count, layout) values ('${A}', '${chainsA}', 'tokX', 4, 1, '{}'::jsonb)`, false);

await expectStmt('A bad scan status rejected by check', A,
  `insert into public.examination_omr_scans (user_id, sheet_id, page_number, storage_path, original_filename, mime_type, byte_size, checksum, status) values ('${A}', '${sheetA}', 2, 'x', 'x.png', 'image/png', 10, 's', 'bogus')`, false);
await expectStmt('A oversize scan rejected by check', A,
  `insert into public.examination_omr_scans (user_id, sheet_id, page_number, storage_path, original_filename, mime_type, byte_size, checksum) values ('${A}', '${sheetA}', 2, 'x', 'x.png', 'image/png', 99999999, 's')`, false);

await db.close();
console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
