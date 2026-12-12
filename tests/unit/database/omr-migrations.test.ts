import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationFile = '20261215000000_create_omr_examination_tables.sql';
const sql = readFileSync(
  path.resolve(__dirname, '../../../supabase/migrations', migrationFile),
  'utf8',
);
const lower = sql.toLowerCase();

function tableBlocks(): { table: string; body: string; index: number }[] {
  const blocks: { table: string; body: string; index: number }[] = [];
  const pattern = /create table if not exists public\.([a-z_]+) \(([\s\S]*?)\n\);/g;
  for (const match of sql.matchAll(pattern)) {
    blocks.push({ table: match[1]!, body: match[2]!, index: match.index });
  }
  return blocks;
}

const blocks = tableBlocks();
const tables = blocks.map((block) => block.table);
const positionOf = new Map(blocks.map((block) => [block.table, block.index]));

// Code only: comment lines are removed so words in prose cannot fail a check
// (and real statements cannot hide inside a comment).
const code = sql
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n');
const codeLower = code.toLowerCase();
const codeOnly = codeLower;

const EXPECTED_ORDER = [
  'examination_omr_sheets',
  'examination_omr_scans',
  'examination_omr_detections',
  'examination_omr_corrections',
];

describe('OMR migration', () => {
  it('creates the four OMR tables in dependency order', () => {
    expect(tables).toEqual(EXPECTED_ORDER);
  });

  it('creates every referenced OMR table before the tables that use it', () => {
    for (const block of blocks) {
      for (const match of block.body.matchAll(/references public\.([a-z_]+) \(/g)) {
        const referenced = match[1]!;
        if (!EXPECTED_ORDER.includes(referenced)) continue;
        expect(positionOf.get(referenced)!).toBeLessThan(block.index);
      }
    }
  });

  it('references only tables that earlier migrations create', () => {
    const allowed = new Set([
      'profiles',
      'examination_attempts',
      ...EXPECTED_ORDER,
    ]);
    for (const match of lower.matchAll(/references public\.([a-z_]+) \(/g)) {
      expect(allowed.has(match[1]!)).toBe(true);
    }
  });

  it('references the id column of each target table', () => {
    for (const match of lower.matchAll(/references public\.([a-z_]+) \(([a-z_]+)\)/g)) {
      expect(match[2]).toBe('id');
    }
  });

  it('enables row level security on every OMR table', () => {
    for (const table of EXPECTED_ORDER) {
      expect(lower).toContain(`alter table public.${table} enable row level security`);
    }
  });

  it('keeps anon out and gives signed-in users the minimum grants the app needs', () => {
    for (const table of EXPECTED_ORDER) {
      expect(lower).toContain(`revoke all on table public.${table} from anon`);
      expect(lower).toContain(`revoke all on table public.${table} from public`);
      expect(lower).toContain(`grant select, insert on table public.${table} to authenticated`);
    }
    expect(lower).not.toContain('to anon');
    expect(codeLower).not.toMatch(/grant[^;]*\bupdate\b[^;]*on table public\.examination_omr/);
    expect(codeLower).not.toMatch(/grant[^;]*\bdelete\b[^;]*on table public\.examination_omr/);
    expect(codeLower).not.toMatch(/grant all[^;]*on table public\.examination_omr/);
    expect(codeLower).not.toContain('for all to authenticated');
    expect(codeLower).not.toContain('for update to authenticated');
    expect(codeLower).not.toContain('for delete to authenticated');
    expect(codeLower).not.toContain('for update to public');
    expect(codeLower).not.toContain('for delete to public');
  });

  it('keeps corrections append-only at the database level', () => {
    // Read and add only: no update grant, no delete grant, no update or delete policy.
    expect(lower).not.toContain('examination_omr_corrections_update');
    expect(lower).not.toContain('examination_omr_corrections_delete');
    expect(lower).not.toContain('on public.examination_omr_corrections for update');
    expect(lower).not.toContain('on public.examination_omr_corrections for delete');
    expect(lower).not.toContain('on public.examination_omr_corrections for all');
    expect(lower).toContain('create policy "examination_omr_corrections_select_own"');
    expect(lower).toContain('create policy "examination_omr_corrections_insert_own"');
    // Ownership is inherited from the parent scan, so a correction cannot be
    // added to, moved to, or read from another user's scan.
    expect(lower).toContain(
      's.id = scan_id and s.user_id = (select auth.uid())',
    );
  });

  it('limits policies to the signed-in user and to owned rows', () => {
    for (const table of EXPECTED_ORDER) {
      const short = table.replace('examination_omr_', '');
      expect(lower).toContain(`create policy "examination_omr_${short}_select_own"`);
      expect(lower).toContain(`create policy "examination_omr_${short}_insert_own"`);
    }
    expect(lower).toContain('(select auth.uid()) = user_id');
    expect(lower).toContain('s.user_id = (select auth.uid())');
    expect(lower).toContain('a.user_id = (select auth.uid())');
    expect(lower).toContain('for select to authenticated');
    expect(lower).toContain('for insert to authenticated');
    // An insert must also prove it links to the user's own parent row.
    // Otherwise a user could attach a sheet to another user's attempt, or a
    // scan to another user's sheet, by setting the link field themselves.
    const insertBlocks = codeLower.match(/create policy "examination_omr_[a-z_]+_insert_own"[\s\S]*?;/g) ?? [];
    expect(insertBlocks.length).toBe(4);
    const sheetInsert = insertBlocks.find((block) => block.includes('examination_omr_sheets for insert'))!;
    expect(sheetInsert).toContain('a.id = attempt_id and a.user_id = (select auth.uid())');
    const scanInsert = insertBlocks.find((block) => block.includes('examination_omr_scans for insert'))!;
    expect(scanInsert).toContain('s.id = sheet_id and s.user_id = (select auth.uid())');
    const detectionInsert = insertBlocks.find((block) => block.includes('examination_omr_detections for insert'))!;
    expect(detectionInsert).toContain('s.id = scan_id and s.user_id = (select auth.uid())');
    const correctionInsert = insertBlocks.find((block) => block.includes('examination_omr_corrections for insert'))!;
    expect(correctionInsert).toContain('s.id = scan_id and s.user_id = (select auth.uid())');
    // No permissive policy: with RLS on and no matching policy, access is denied.
    expect(lower).not.toContain('for all to authenticated');
    expect(lower).not.toContain('for all to public');
  });

  it('adds no update trigger, because no client role can update these tables', () => {
    const codeOnly = lower.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
    expect(codeOnly).not.toContain('create trigger');
    expect(codeOnly).not.toContain('create or replace function public.handle_updated_at');
    expect(codeOnly).not.toContain('set search_path');
    expect(lower).not.toMatch(/create or replace function public\.handle_updated_at\s*\(/);
    expect(lower).not.toMatch(/^set search_path/m);
  });

  it('keeps the table checks and indexes', () => {
    expect(lower).toContain('byte_size integer not null check (byte_size > 0 and byte_size <= 10485760)');
    expect(lower).toContain("status in ('clear', 'empty', 'multiple', 'uncertain', 'out_of_range')");
    expect(lower).toContain("action in ('accept', 'correct', 'invalidate', 'unanswered')");
    expect(lower).toContain('create index if not exists examination_omr_scans_user_id_idx');
    expect(lower).toContain('create index if not exists examination_omr_detections_scan_id_idx');
    expect(lower).toContain('create index if not exists examination_omr_corrections_question_idx');
  });
});
