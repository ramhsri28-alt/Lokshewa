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

  it('keeps anon out and gives signed-in users table access', () => {
    for (const table of EXPECTED_ORDER) {
      expect(lower).toContain(`revoke all on table public.${table} from anon`);
      expect(lower).toContain(`grant select, insert, update on table public.${table} to authenticated`);
    }
    expect(lower).not.toContain('to anon');
    expect(lower).not.toContain('grant all on table public.examination_omr');
  });

  it('limits policies to the signed-in user and to owned rows', () => {
    expect(lower).toContain('create policy "users own their scans" on public.examination_omr_scans');
    expect(lower).toContain('create policy "users own their sheets" on public.examination_omr_sheets');
    expect(lower).toContain('create policy "users own their detections" on public.examination_omr_detections');
    expect(lower).toContain('create policy "users own their corrections" on public.examination_omr_corrections');
    expect(lower).toContain('auth.uid() = user_id');
    expect(lower).toContain('s.user_id = auth.uid()');
    expect(lower).toContain('a.user_id = auth.uid()');
    expect(lower).toContain('for all to authenticated');
    expect(lower).toContain('for select to authenticated');
  });

  it('reuses the shared updated_at function and does not redefine it', () => {
    // Check code only: strip comment lines so words in prose do not fail the test.
    const codeOnly = lower.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
    expect(codeOnly).not.toContain('create or replace function public.handle_updated_at');
    expect(codeOnly).not.toContain('set search_path');
    expect(lower).not.toMatch(/create or replace function public\.handle_updated_at\s*\(/);
    expect(lower).not.toMatch(/^set search_path/m);
    expect(lower).toContain('create trigger examination_omr_scans_set_updated_at');
    expect(lower).toContain('create trigger examination_omr_sheets_set_updated_at');
    expect(lower).toContain('execute function public.set_updated_at()');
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
