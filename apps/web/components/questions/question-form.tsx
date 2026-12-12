'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { requestJson } from '@/lib/client-api';
import { Button } from '@/components/ui/button';
import { Field, TextInput, inputClassName } from '@/components/ui/field';
import type { SyllabusTreeSubject } from '@services/database/examination-repository';
import {
  QUESTION_DIFFICULTIES,
  QUESTION_DIFFICULTY_LABELS,
  QUESTION_MAPPING_LABELS,
  QUESTION_MAPPING_STATUSES,
} from '@shared/constants/question-bank';
import type {
  QuestionDetail,
  QuestionDifficulty,
  QuestionMappingStatus,
} from '@shared/types/question-bank';

interface SimpleOption {
  id: string;
  label: string;
}

interface SourceDraft {
  documentId: string;
  pageNumber: string;
  pageEnd: string;
  excerpt: string;
}

export interface QuestionFormProps {
  mode: 'create' | 'edit';
  questionId?: string;
  papers: SimpleOption[];
  syllabus: SyllabusTreeSubject[];
  documents: SimpleOption[];
  initial?: QuestionDetail | null;
}

const MAX_SOURCES = 3;

/** Create or edit one single-answer question. The key stays server-side. */
export function QuestionForm({
  mode,
  questionId,
  papers,
  syllabus,
  documents,
  initial,
}: QuestionFormProps) {
  const router = useRouter();
  const question = initial?.question ?? null;

  const [paperId, setPaperId] = useState(question?.paperId ?? papers[0]?.id ?? '');
  const [subjectId, setSubjectId] = useState(question?.subjectId ?? '');
  const [chapterId, setChapterId] = useState(question?.chapterId ?? '');
  const [topicId, setTopicId] = useState(question?.topicId ?? '');
  const [mappingStatus, setMappingStatus] = useState(
    question?.syllabusMappingStatus ?? 'unmapped',
  );
  const [stem, setStem] = useState(question?.stem ?? '');
  const [optionTexts, setOptionTexts] = useState<string[]>(
    initial && initial.options.length > 0
      ? initial.options.map((option) => option.text)
      : ['', '', '', ''],
  );
  const [correctIndex, setCorrectIndex] = useState(() => {
    const firstCorrect = initial?.correctPositions[0] ?? 1;
    return Math.max(0, firstCorrect - 1);
  });
  const [explanation, setExplanation] = useState(question?.explanation ?? '');
  const [difficulty, setDifficulty] = useState(question?.difficulty ?? 'unknown');
  const [tags, setTags] = useState(initial?.tags.join(', ') ?? '');
  const [sources, setSources] = useState<SourceDraft[]>(() => {
    if (initial && initial.sources.length > 0) {
      return initial.sources.map((source) => ({
        documentId: source.documentId ?? '',
        pageNumber: source.pageNumber ? String(source.pageNumber) : '',
        pageEnd: source.pageEnd ? String(source.pageEnd) : '',
        excerpt: source.excerpt ?? '',
      }));
    }
    return [{ documentId: '', pageNumber: '', pageEnd: '', excerpt: '' }];
  });
  const [message, setMessage] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const subjects = useMemo(
    () => syllabus.filter((subject) => subject.paperId === paperId),
    [syllabus, paperId],
  );
  const chapters = useMemo(
    () => subjects.find((subject) => subject.id === subjectId)?.chapters ?? [],
    [subjects, subjectId],
  );
  const topics = useMemo(
    () => chapters.find((chapter) => chapter.id === chapterId)?.topics ?? [],
    [chapters, chapterId],
  );

  async function checkDuplicates() {
    if (stem.trim().length < 10) return;
    const result = await requestJson<{ exactId: string | null; similarity: number }>(
      '/api/v1/questions/duplicates',
      'POST',
      { stem, excludeId: questionId },
    );
    if (!result.ok || !result.data) return;
    if (result.data.exactId) {
      setDuplicateWarning('A live question has the same wording. Saving will be refused.');
    } else if (result.data.similarity >= 0.8) {
      setDuplicateWarning(
        'A similar question already exists. Check it before you save. Similar wording is allowed.',
      );
    } else {
      setDuplicateWarning(null);
    }
  }

  async function save() {
    setBusy(true);
    setMessage(null);

    const payload = {
      paperId,
      subjectId: subjectId === '' ? null : subjectId,
      chapterId: chapterId === '' ? null : chapterId,
      topicId: topicId === '' ? null : topicId,
      stem,
      explanation: explanation.trim() === '' ? null : explanation,
      difficulty,
      options: optionTexts.map((text) => ({ text })),
      correctPositions: [correctIndex + 1],
      tags: tags
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0),
      syllabusMappingStatus: mappingStatus,
      sources: sources
        .filter((source) => source.documentId !== '' || source.excerpt.trim() !== '')
        .map((source) => ({
          documentId: source.documentId === '' ? null : source.documentId,
          documentChapterId: null,
          pageNumber: source.pageNumber === '' ? null : Number(source.pageNumber),
          pageEnd: source.pageEnd === '' ? null : Number(source.pageEnd),
          excerpt: source.excerpt.trim() === '' ? null : source.excerpt,
          sourceType: source.documentId === '' ? 'manual' : 'document',
        })),
      ...(mode === 'edit' ? { changeNote: 'Edited in the question editor.' } : {}),
    };

    const result =
      mode === 'create'
        ? await requestJson<QuestionDetail>('/api/v1/questions', 'POST', payload)
        : await requestJson<QuestionDetail>(
            `/api/v1/questions/${questionId}`,
            'PATCH',
            payload,
          );
    setBusy(false);

    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    if (mode === 'create' && result.data) {
      router.push(`/questions/${result.data.question.id}`);
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Syllabus mapping (optional)</h2>
        <p className="text-xs text-slate-600">
          A question can stay unmapped. Nothing is guessed: the lists below come from the stored
          syllabus rows only.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="paper" label="Paper">
            <select
              id="paper"
              value={paperId}
              onChange={(event) => {
                setPaperId(event.target.value);
                setSubjectId('');
                setChapterId('');
                setTopicId('');
              }}
              className={inputClassName}
            >
              {papers.map((paper) => (
                <option key={paper.id} value={paper.id}>
                  {paper.label}
                </option>
              ))}
            </select>
          </Field>
          <Field id="mapping" label="Mapping state">
            <select
              id="mapping"
              value={mappingStatus}
              onChange={(event) => setMappingStatus(event.target.value as QuestionMappingStatus)}
              className={inputClassName}
            >
              {QUESTION_MAPPING_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {QUESTION_MAPPING_LABELS[status]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="subject" label="Subject">
            <select
              id="subject"
              value={subjectId}
              onChange={(event) => {
                setSubjectId(event.target.value);
                setChapterId('');
                setTopicId('');
              }}
              className={inputClassName}
            >
              <option value="">No subject</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.title}
                </option>
              ))}
            </select>
          </Field>
          <Field id="chapter" label="Chapter">
            <select
              id="chapter"
              value={chapterId}
              onChange={(event) => {
                setChapterId(event.target.value);
                setTopicId('');
              }}
              disabled={subjects.length === 0}
              className={inputClassName}
            >
              <option value="">No chapter</option>
              {chapters.map((chapter) => (
                <option key={chapter.id} value={chapter.id}>
                  {chapter.title}
                </option>
              ))}
            </select>
          </Field>
          <Field id="topic" label="Topic">
            <select
              id="topic"
              value={topicId}
              onChange={(event) => {
                setTopicId(event.target.value);
                if (event.target.value !== '' && mappingStatus === 'unmapped') {
                  setMappingStatus('confirmed');
                }
              }}
              disabled={topics.length === 0}
              className={inputClassName}
            >
              <option value="">No topic</option>
              {topics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.title}
                </option>
              ))}
            </select>
            {topics.length === 0 ? (
              <p className="text-xs text-slate-500">
                No stored topic is available for this chapter. Leave the question unmapped.
              </p>
            ) : null}
          </Field>
          <Field id="difficulty" label="Difficulty">
            <select
              id="difficulty"
              value={difficulty}
              onChange={(event) => setDifficulty(event.target.value as QuestionDifficulty)}
              className={inputClassName}
            >
              {QUESTION_DIFFICULTIES.map((value) => (
                <option key={value} value={value}>
                  {QUESTION_DIFFICULTY_LABELS[value]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </section>

      <section className="space-y-4 rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Question</h2>
        <Field id="stem" label="Question text">
          <textarea
            id="stem"
            value={stem}
            rows={3}
            onChange={(event) => setStem(event.target.value)}
            onBlur={checkDuplicates}
            className={inputClassName}
          />
        </Field>
        {duplicateWarning ? (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
            {duplicateWarning}
          </p>
        ) : null}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-800">Options and correct answer</legend>
          {optionTexts.map((text, index) => (
            <div key={index} className="flex items-center gap-2">
              <input
                type="radio"
                name="correct"
                checked={correctIndex === index}
                onChange={() => setCorrectIndex(index)}
                aria-label={`Option ${index + 1} is correct`}
              />
              <span className="w-5 text-xs text-slate-500">{index + 1}.</span>
              <TextInput
                value={text}
                onChange={(event) => {
                  const next = [...optionTexts];
                  next[index] = event.target.value;
                  setOptionTexts(next);
                }}
                placeholder={`Option ${index + 1}`}
              />
              {optionTexts.length > 2 ? (
                <button
                  type="button"
                  className="text-xs text-slate-600 underline"
                  onClick={() => {
                    const next = optionTexts.filter((_, position) => position !== index);
                    setOptionTexts(next);
                    setCorrectIndex((current) =>
                      current === index ? 0 : current > index ? current - 1 : current,
                    );
                  }}
                >
                  Remove
                </button>
              ) : null}
            </div>
          ))}
          {optionTexts.length < 6 ? (
            <button
              type="button"
              className="text-sm text-slate-700 underline"
              onClick={() => setOptionTexts([...optionTexts, ''])}
            >
              Add an option
            </button>
          ) : null}
          <p className="text-xs text-slate-500">
            Select the radio button next to the correct option. One correct option only.
          </p>
        </fieldset>

        <Field id="explanation" label="Explanation (optional)">
          <textarea
            id="explanation"
            value={explanation}
            rows={3}
            onChange={(event) => setExplanation(event.target.value)}
            className={inputClassName}
          />
        </Field>

        <Field id="tags" label="Tags" hint="Separate tags with a comma.">
          <TextInput id="tags" value={tags} onChange={(event) => setTags(event.target.value)} />
        </Field>
      </section>

      <section className="space-y-4 rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Source reference (optional)</h2>
        <p className="text-xs text-slate-600">
          A question without a source shows as unsourced. If the original file was deleted, the page
          cannot be checked again, and the source says so.
        </p>
        {sources.map((source, index) => (
          <div key={index} className="space-y-2 rounded-md border border-slate-200 p-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <Field id={`document-${index}`} label="Document">
                <select
                  id={`document-${index}`}
                  value={source.documentId}
                  onChange={(event) => {
                    const next = [...sources];
                    next[index] = { ...next[index]!, documentId: event.target.value };
                    setSources(next);
                  }}
                  className={inputClassName}
                >
                  <option value="">No document</option>
                  {documents.map((document) => (
                    <option key={document.id} value={document.id}>
                      {document.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id={`page-${index}`} label="Page">
                <TextInput
                  id={`page-${index}`}
                  type="number"
                  min={1}
                  value={source.pageNumber}
                  onChange={(event) => {
                    const next = [...sources];
                    next[index] = { ...next[index]!, pageNumber: event.target.value };
                    setSources(next);
                  }}
                />
              </Field>
              <Field id={`page-end-${index}`} label="Last page (optional)">
                <TextInput
                  id={`page-end-${index}`}
                  type="number"
                  min={1}
                  value={source.pageEnd}
                  onChange={(event) => {
                    const next = [...sources];
                    next[index] = { ...next[index]!, pageEnd: event.target.value };
                    setSources(next);
                  }}
                />
              </Field>
            </div>
            <Field id={`excerpt-${index}`} label="Excerpt (optional)">
              <textarea
                id={`excerpt-${index}`}
                value={source.excerpt}
                rows={2}
                onChange={(event) => {
                  const next = [...sources];
                  next[index] = { ...next[index]!, excerpt: event.target.value };
                  setSources(next);
                }}
                className={inputClassName}
              />
            </Field>
          </div>
        ))}
        {sources.length < MAX_SOURCES ? (
          <button
            type="button"
            className="text-sm text-slate-700 underline"
            onClick={() =>
              setSources([
                ...sources,
                { documentId: '', pageNumber: '', pageEnd: '', excerpt: '' },
              ])
            }
          >
            Add another source
          </button>
        ) : null}
      </section>

      {message ? (
        <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {message}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button type="button" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : mode === 'create' ? 'Save draft' : 'Save changes'}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => router.push('/questions')}
          disabled={busy}
        >
          Back to the bank
        </Button>
      </div>
    </div>
  );
}
