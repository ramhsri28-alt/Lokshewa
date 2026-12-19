import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import { mapDatabaseError } from './errors';
import { listDocumentsForUser } from './documents-repository';
import { listNotesForUser } from './notes-repository';

export interface SearchResult {
  type: 'note' | 'document' | 'page';
  id: string;
  title: string;
  snippet: string;
  href: string;
}

function snippet(text: string, q: string): string {
  const lower = text.toLowerCase();
  const idx = lower.indexOf(q.toLowerCase());
  if (idx < 0) return text.slice(0, 120);
  const start = Math.max(0, idx - 60);
  const end = Math.min(text.length, idx + q.length + 60);
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
}

export async function searchUserContent(
  client: SupabaseClient,
  userId: string,
  q: string,
): Promise<ApiResult<SearchResult[]>> {
  const term = q.trim();
  if (term.length < 2) return { data: [], error: null };

  const pattern = `%${term}%`;
  const results: SearchResult[] = [];

  // Notes
  const { data: notes, error: noteError } = await client
    .from('study_notes')
    .select('id, title, body')
    .eq('user_id', userId)
    .or(`title.ilike.${pattern},body.ilike.${pattern}`)
    .limit(20);
  if (noteError) return { data: null, error: mapDatabaseError(noteError) };
  for (const row of (notes ?? []) as { id: string; title: string; body: string }[]) {
    results.push({
      type: 'note',
      id: row.id,
      title: row.title,
      snippet: snippet(row.body || row.title, term),
      href: `/notes/${row.id}`,
    });
  }

  // Documents
  const { data: docs, error: docError } = await client
    .from('documents')
    .select('id, title, original_filename')
    .eq('user_id', userId)
    .or(`title.ilike.${pattern},original_filename.ilike.${pattern}`)
    .limit(20);
  if (docError) return { data: null, error: mapDatabaseError(docError) };
  for (const row of (docs ?? []) as { id: string; title: string; original_filename: string }[]) {
    results.push({
      type: 'document',
      id: row.id,
      title: row.title || row.original_filename,
      snippet: row.original_filename,
      href: `/documents/${row.id}`,
    });
  }

  // Pages (OCR text) within user documents
  const docsList = await listDocumentsForUser(client, userId);
  const docIds = (docsList.data ?? []).map((d) => d.id);
  if (docIds.length > 0) {
    const { data: pages, error: pageError } = await client
      .from('document_pages')
      .select('document_id, text_content')
      .in('document_id', docIds)
      .ilike('text_content', pattern)
      .limit(20);
    if (pageError) return { data: null, error: mapDatabaseError(pageError) };
    const docTitleMap = new Map((docsList.data ?? []).map((d) => [d.id, d.title]));
    for (const row of (pages ?? []) as { document_id: string; text_content: string }[]) {
      results.push({
        type: 'page',
        id: row.document_id,
        title: docTitleMap.get(row.document_id) ?? 'Document',
        snippet: snippet(row.text_content, term),
        href: `/documents/${row.document_id}`,
      });
    }
  }

  return { data: results, error: null };
}
