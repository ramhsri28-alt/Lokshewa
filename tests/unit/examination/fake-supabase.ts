import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * A tiny in-memory stand-in for the Supabase query builder used in tests.
 * It supports only the methods the examination repositories call. It does not
 * emulate row-level security; tests check ownership rules separately.
 */

type Row = Record<string, unknown>;

function matches(row: Row, filters: ((row: Row) => boolean)[]): boolean {
  return filters.every((filter) => filter(row));
}

class FakeQuery implements PromiseLike<{ data: Row[] | null; error: null }> {
  private filters: ((row: Row) => boolean)[] = [];
  private orderSpec: { column: string; ascending: boolean } | null = null;
  private limitCount: number | null = null;
  private insertRows: Row[] | null = null;
  private upsertRows: Row[] | null = null;
  private updatePatch: Row | null = null;

  constructor(
    private readonly rows: Row[],
    private readonly keyColumns: string[] = ['id'],
  ) {}

  select(): this {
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
    this.orderSpec = { column, ascending: options.ascending ?? true };
    return this;
  }

  limit(count: number): this {
    this.limitCount = count;
    return this;
  }

  insert(row: Row | Row[]): this {
    this.insertRows = Array.isArray(row) ? row : [row];
    return this;
  }

  upsert(rows: Row[]): this {
    this.upsertRows = rows;
    return this;
  }

  update(patch: Row): this {
    this.updatePatch = patch;
    return this;
  }

  private sorted(rows: Row[]): Row[] {
    if (!this.orderSpec) return rows;
    const { column, ascending } = this.orderSpec;
    return [...rows].sort((a, b) => {
      const left = a[column];
      const right = b[column];
      if (left === right) return 0;
      const result = (left as never) < (right as never) ? -1 : 1;
      return ascending ? result : -result;
    });
  }

  private resolve(): Row[] {
    if (this.insertRows) {
      const created = this.insertRows.map((row) => ({
        id: `generated-${this.rows.length + 1}`,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...row,
      }));
      this.rows.push(...created);
      return created;
    }

    if (this.upsertRows) {
      const saved = this.upsertRows.map((row) => {
        const existing = this.rows.find((candidate) =>
          this.keyColumns.every((column) => candidate[column] === row[column]),
        );
        if (existing) {
          Object.assign(existing, row);
          return existing;
        }
        const created = {
          id: `generated-${this.rows.length + 1}`,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...row,
        };
        this.rows.push(created);
        return created;
      });
      return saved;
    }

    if (this.updatePatch) {
      const target = this.rows.filter((row) => matches(row, this.filters));
      for (const row of target) {
        Object.assign(row, this.updatePatch, { updated_at: new Date().toISOString() });
      }
      return this.limitCount === null ? this.sorted(target) : this.sorted(target).slice(0, this.limitCount);
    }

    return this.sorted(this.rows.filter((row) => matches(row, this.filters)));
  }

  then<TResult1 = { data: Row[] | null; error: null }, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: Row[] | null; error: null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve({ data: this.resolve(), error: null }).then(onfulfilled, onrejected);
  }

  async maybeSingle(): Promise<{ data: Row | null; error: null }> {
    return { data: this.resolve()[0] ?? null, error: null };
  }

  async single(): Promise<{ data: Row | null; error: { code: string } | null }> {
    const row = this.resolve()[0];
    return row ? { data: row, error: null } : { data: null, error: { code: 'PGRST116' } };
  }
}

export interface FakeTables {
  papers?: Row[];
  syllabus_versions?: Row[];
  examination_configurations?: Row[];
  examination_attempts?: Row[];
  examination_attempt_questions?: Row[];
}

export interface FakeClient {
  client: SupabaseClient;
  tables: Record<string, Row[]>;
}

export function createFakeClient(input: FakeTables = {}): FakeClient {
  const tables: Record<string, Row[]> = {
    papers: input.papers ?? [],
    syllabus_versions: input.syllabus_versions ?? [],
    examination_configurations: input.examination_configurations ?? [],
    examination_attempts: input.examination_attempts ?? [],
    examination_attempt_questions: input.examination_attempt_questions ?? [],
    subjects: [],
    chapters: [],
    topics: [],
  };

  const client = {
    from(table: string) {
      const rows = (tables[table] ??= []);
      const keyColumns =
        table === 'examination_attempt_questions'
          ? ['attempt_id', 'question_reference']
          : table === 'practice_attempt_results'
            ? ['attempt_id', 'question_reference']
            : ['id'];
      return new FakeQuery(rows, keyColumns);
    },
    rpc(name: string, args: Record<string, unknown>) {
      if (name === 'grade_practice_attempt') {
        const attemptId = args.p_attempt_id as string;
        const attemptQuestions = tables.examination_attempt_questions ?? [];
        const keys = tables.question_version_keys ?? [];
        const rows = attemptQuestions
          .filter((row) => row.attempt_id === attemptId)
          .map((row) => {
            const key = keys.find((candidate) => candidate.version_id === row.question_version_id);
            const picked = ((row.selected_options as string[] | null) ?? []).map((value) => Number(value));
            const correct = (key?.correct_positions as number[] | null) ?? [];
            const answered = picked.length > 0;
            const isCorrect =
              answered && correct.length > 0 && picked.every((value) => correct.includes(value)) && correct.every((value) => picked.includes(value));
            return {
              question_reference: row.question_reference as string,
              answered,
              is_correct: isCorrect,
              correct_positions: correct,
            };
          });
        return Promise.resolve({ data: rows, error: null });
      }
      return Promise.resolve({ data: [], error: null });
    },
  } as unknown as SupabaseClient;

  return { client, tables };
}

export const PAPER_ROW = {
  id: 'paper-1-id',
  examination_id: 'examination-id',
  code: 'paper-1',
  name: 'Paper I',
  position: 1,
  status: 'draft',
  created_at: '2026-12-12T00:00:00.000Z',
  updated_at: '2026-12-12T00:00:00.000Z',
};

export const CONFIGURATION_ROW = {
  id: 'configuration-id',
  paper_id: 'paper-1-id',
  syllabus_version_id: null,
  version_label: 'fixture-v1',
  status: 'approved',
  is_active: true,
  duration_minutes: 120,
  total_questions: 100,
  marks_per_question: 1,
  total_marks: 100,
  negative_marks_per_wrong_answer: 0.25,
  passing_marks: 40,
  question_selection_rules: {},
  randomize_question_order: false,
  randomize_option_order: false,
  availability: 'available',
  verified_at: '2026-12-12T00:00:00.000Z',
  approved_at: '2026-12-12T00:00:00.000Z',
  retired_at: null,
  created_at: '2026-12-12T00:00:00.000Z',
  updated_at: '2026-12-12T00:00:00.000Z',
};

export function attemptRow(overrides: Row = {}): Row {
  return {
    id: 'attempt-1',
    user_id: 'user-1',
    paper_id: 'paper-1-id',
    configuration_id: 'configuration-id',
    configuration_snapshot: { versionLabel: 'fixture-v1' },
    status: 'draft',
    started_at: null,
    submitted_at: null,
    evaluated_at: null,
    time_limit_seconds: 7200,
    score: null,
    max_score: null,
    result_reference: null,
    created_at: '2026-12-12T00:00:00.000Z',
    updated_at: '2026-12-12T00:00:00.000Z',
    ...overrides,
  };
}
