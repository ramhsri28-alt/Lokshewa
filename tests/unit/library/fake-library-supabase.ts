import type { SupabaseClient } from '@supabase/supabase-js';
import type { DocumentStorage } from '@services/storage/document-storage';
import type { ApiResult } from '@shared/types/api';

/**
 * In-memory stand-in for the Supabase query builder, limited to the calls the
 * document and note repositories make. It does not emulate row-level security:
 * ownership is checked separately by the repositories and the service.
 */

type Row = Record<string, unknown>;

interface FakeError {
  code: string;
  message: string;
}

export class FakeQuery implements PromiseLike<{ data: Row[] | null; error: FakeError | null }> {
  private filters: ((row: Row) => boolean)[] = [];
  private orderSpec: { column: string; ascending: boolean } | null = null;
  private orderSpecs: Array<{ column: string; ascending: boolean }> = [];
  private operation: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
  private payload: Row | Row[] | null = null;
  private upsertOptions: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  private rangeSpec: { from: number; to: number } | null = null;
  private limitSpec: number | null = null;
  private wantCount = false;
  private preSliceCount: number | null = null;
  private orSpec: string | null = null;
  private notNullSpec: string | null = null;

  constructor(
    private readonly db: Record<string, Row[]>,
    private readonly table: string,
  ) {}

  private rows(): Row[] {
    return (this.db[this.table] ??= []);
  }

  select(_columns?: string, options?: { count?: string; head?: boolean }): this {
    if (options?.count) this.wantCount = true;
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  in(column: string, values: readonly unknown[]): this {
    const allowed = new Set(values);
    this.filters.push((row) => allowed.has(row[column]));
    return this;
  }

  order(column: string, options: { ascending?: boolean } = {}): this {
    const spec = { column, ascending: options.ascending ?? true };
    this.orderSpec = spec;
    this.orderSpecs.push(spec);
    return this;
  }

  range(from: number, to: number): this {
    this.rangeSpec = { from, to };
    return this;
  }

  limit(count: number): this {
    this.limitSpec = count;
    return this;
  }

  neq(column: string, value: unknown): this {
    this.filters.push((row) => row[column] !== value);
    return this;
  }

  gte(column: string, value: unknown): this {
    this.filters.push((row) => (row[column] as never) >= (value as never));
    return this;
  }

  lte(column: string, value: unknown): this {
    this.filters.push((row) => (row[column] as never) <= (value as never));
    return this;
  }

  is(column: string, value: unknown): this {
    // PostgREST "is null" matches a missing column too, because an inserted
    // row that omits the column takes the database default of null.
    this.filters.push((row) =>
      value === null ? row[column] === null || row[column] === undefined : row[column] === value,
    );
    return this;
  }

  not(column: string, _operator: string, value: string): this {
    this.notNullSpec = value === 'null' ? column : this.notNullSpec;
    return this;
  }

  or(spec: string): this {
    this.orSpec = spec;
    return this;
  }

  ilike(column: string, pattern: string): this {
    const needle = pattern.replace(/%/g, '').toLowerCase();
    this.filters.push((row) => String(row[column] ?? '').toLowerCase().includes(needle));
    return this;
  }

  insert(row: Row | Row[]): this {
    this.operation = 'insert';
    this.payload = row;
    return this;
  }

  upsert(rows: Row[], options: { onConflict?: string; ignoreDuplicates?: boolean } = {}): this {
    this.operation = 'upsert';
    this.payload = rows;
    this.upsertOptions = options;
    return this;
  }

  update(patch: Row): this {
    this.operation = 'update';
    this.payload = patch;
    return this;
  }

  delete(): this {
    this.operation = 'delete';
    return this;
  }

  private matches(row: Row): boolean {
    return this.filters.every((filter) => filter(row));
  }

  private sort(rows: Row[]): Row[] {
    if (!this.orderSpec) return rows;
    const specs = this.orderSpecs.length > 0 ? this.orderSpecs : [this.orderSpec];
    return [...rows].sort((left, right) => {
      for (const { column, ascending } of specs) {
        const a = left[column];
        const b = right[column];
        if (a === b) continue;
        const aNull = a === null || a === undefined;
        const bNull = b === null || b === undefined;
        if (aNull && bNull) continue;
        if (aNull) return ascending ? 1 : -1;
        if (bNull) return ascending ? -1 : 1;
        const cmp = String(a) < String(b) ? -1 : 1;
        return ascending ? cmp : -cmp;
      }
      return 0;
    });
  }

  private newRow(row: Row): Row {
    return {
      id: `generated-${this.rows().length + 1}-${Math.random().toString(36).slice(2, 8)}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      ...row,
    };
  }

  private applyView(rows: Row[]): Row[] {
    let out = rows;
    if (this.orSpec) {
      const spec = this.orSpec;
      out = out.filter((row) =>
        spec.split(',').some((part) => {
          const pieces = part.split('.');
          const column = pieces[0] ?? '';
          const value = pieces.slice(2).join('.').replace(/%/g, '');
          return String(row[column] ?? '').toLowerCase().includes(value.toLowerCase());
        }),
      );
    }
    if (this.notNullSpec) {
      const column = this.notNullSpec;
      out = out.filter((row) => row[column] !== null && row[column] !== undefined);
    }
    this.preSliceCount = out.length;
    if (this.rangeSpec) {
      out = out.slice(this.rangeSpec.from, this.rangeSpec.to + 1);
    } else if (this.limitSpec !== null) {
      out = out.slice(0, this.limitSpec);
    }
    return out;
  }

  resolveRows(): Row[] {
    const rows = this.rows();

    if (this.operation === 'delete') {
      for (let index = rows.length - 1; index >= 0; index -= 1) {
        const row = rows[index];
        if (row && this.matches(row)) rows.splice(index, 1);
      }
      return [];
    }

    if (this.operation === 'update') {
      const patch = (this.payload ?? {}) as Row;
      // A second .eq on the same column is a common builder pattern here;
      // the fake keeps every filter, so this matches existing behaviour.
      const updated = rows.filter((row) => this.matches(row));
      for (const row of updated) {
        Object.assign(row, patch, { updated_at: new Date().toISOString() });
      }
      return this.sort(updated);
    }

    if (this.operation === 'insert') {
      const incoming = Array.isArray(this.payload) ? this.payload : [this.payload ?? {}];
      const created = incoming.map((row) => this.newRow(row));
      rows.push(...created);
      return this.applyView(created);
    }

    if (this.operation === 'upsert') {
      const incoming = Array.isArray(this.payload) ? this.payload : [];
      const keys = (this.upsertOptions.onConflict ?? 'id').split(',').map((key) => key.trim());
      const saved: Row[] = [];
      for (const row of incoming) {
        const existing = rows.find((candidate) =>
          keys.every((key) => candidate[key] === row[key]),
        );
        if (existing) {
          if (!this.upsertOptions.ignoreDuplicates) {
            Object.assign(existing, row, { updated_at: new Date().toISOString() });
            saved.push(existing);
          }
          // With ignoreDuplicates, PostgREST returns only newly inserted rows.
        } else {
          const created = this.newRow(row);
          rows.push(created);
          saved.push(created);
        }
      }
      return saved;
    }

    return this.applyView(this.sort(rows.filter((row) => this.matches(row))));
  }

  then<TResult1 = { data: Row[] | null; error: FakeError | null; count?: number }, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: Row[] | null; error: FakeError | null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    const data = this.resolveRows();
    const payload = this.wantCount ? { data, error: null, count: this.preSliceCount ?? data.length } : { data, error: null };
    return Promise.resolve(payload).then(onfulfilled, onrejected) as PromiseLike<TResult1 | TResult2>;
  }

  async maybeSingle(): Promise<{ data: Row | null; error: FakeError | null }> {
    return { data: this.resolveRows()[0] ?? null, error: null };
  }

  async single(): Promise<{ data: Row | null; error: FakeError | null }> {
    const row = this.resolveRows()[0];
    return row ? { data: row, error: null } : { data: null, error: { code: 'PGRST116', message: 'No rows.' } };
  }
}

export interface LibraryFake {
  client: SupabaseClient;
  db: Record<string, Row[]>;
}

export function createLibraryFake(seed: Record<string, Row[]> = {}): LibraryFake {
  const db: Record<string, Row[]> = {
    documents: [],
    document_pages: [],
    document_processing_sections: [],
    document_chapters: [],
    document_sections: [],
    study_notes: [],
    study_note_sources: [],
    subjects: [],
    chapters: [],
    topics: [],
    ...seed,
  };

  const client = {
    from(table: string) {
      db[table] ??= [];
      return new FakeQuery(db, table);
    },
  } as unknown as SupabaseClient;

  return { client, db };
}

/** In-memory private file storage. */
export class FakeStorage implements DocumentStorage {
  readonly files = new Map<string, Uint8Array>();
  readonly removed: string[] = [];
  failRemove = false;
  failUpload = false;

  async upload(path: string, bytes: Uint8Array): Promise<ApiResult<{ path: string }>> {
    if (this.failUpload) {
      return { data: null, error: { code: 'storage_unavailable', message: 'Upload failed.' } };
    }
    this.files.set(path, bytes);
    return { data: { path }, error: null };
  }

  async download(path: string): Promise<ApiResult<Uint8Array>> {
    const bytes = this.files.get(path);
    if (!bytes) {
      return { data: null, error: { code: 'not_found', message: 'The original file is no longer in storage.' } };
    }
    // A fresh copy per read: the PDF reader detaches the buffer it is given.
    return { data: new Uint8Array(bytes), error: null };
  }

  async remove(path: string): Promise<ApiResult<void>> {
    if (this.failRemove) {
      return { data: null, error: { code: 'storage_unavailable', message: 'Removal failed.' } };
    }
    this.files.delete(path);
    this.removed.push(path);
    return { data: undefined, error: null };
  }

  async signedUrl(path: string): Promise<ApiResult<string>> {
    return { data: `https://storage.example/${path}?signature=test`, error: null };
  }
}

export function pdfFixtureFile(pages: string[]): Uint8Array {
  return buildTestPdf(pages);
}

/**
 * Build a small, real PDF with a text layer. The test fixture is generated, not
 * committed as a binary, and page 2 with an empty string is an image-only page.
 */
export function buildTestPdf(pages: string[]): Uint8Array {
  const objects: string[] = [];
  const add = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = add('');
  const pagesId = add('');
  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds: number[] = [];

  for (const text of pages) {
    const stream = text
      ? `BT /F1 14 Tf 72 720 Td (${text.replace(/[()\\]/g, '\\$&')}) Tj ET`
      : '';
    const contentId = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = add(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let output = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(output.length);
    output += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefStart = output.length;
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) output += `${String(offset).padStart(10, '0')} 00000 n \n`;
  output += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new Uint8Array(Buffer.from(output, 'latin1'));
}

export const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
