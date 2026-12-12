'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { requestJson } from '@/lib/client-api';
import { Button } from '@/components/ui/button';
import { Field, TextInput, inputClassName } from '@/components/ui/field';
import type { SyllabusTreeSubject } from '@services/database/examination-repository';
import { PRACTICE_MODE_LABELS } from '@shared/constants/question-bank';
import type { PracticeAttemptView } from '@shared/types/question-bank';

interface PaperOption {
  id: string;
  label: string;
  approvedQuestions: number;
  simulationReady: boolean;
  reason: string;
}

type Mode = 'topic_practice' | 'subject_test' | 'exam_simulation';

/** Start a practice attempt. Topic practice never needs a syllabus mapping. */
export function PracticeSetup({
  papers,
  syllabus,
}: {
  papers: PaperOption[];
  syllabus: SyllabusTreeSubject[];
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('topic_practice');
  const [paperId, setPaperId] = useState(papers[0]?.id ?? '');
  const [subjectId, setSubjectId] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [count, setCount] = useState('10');
  const [randomizeQuestions, setRandomizeQuestions] = useState(true);
  const [randomizeOptions, setRandomizeOptions] = useState(true);
  const [marksPerQuestion, setMarksPerQuestion] = useState('1');
  const [negativeMarks, setNegativeMarks] = useState('0');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const paper = papers.find((row) => row.id === paperId) ?? null;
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

  async function start() {
    setBusy(true);
    setMessage(null);

    const body =
      mode === 'exam_simulation'
        ? { mode, paperId }
        : mode === 'subject_test'
          ? {
              mode,
              paperId,
              subjectId,
              count: Number(count),
              randomizeQuestions,
              randomizeOptions,
              marksPerQuestion: Number(marksPerQuestion),
              negativeMarks: Number(negativeMarks),
              timeLimitMinutes: timeLimitMinutes === '' ? null : Number(timeLimitMinutes),
            }
          : {
              mode,
              paperId,
              count: Number(count),
              randomizeQuestions,
              randomizeOptions,
              marksPerQuestion: Number(marksPerQuestion),
              negativeMarks: Number(negativeMarks),
              subjectId: subjectId === '' ? null : subjectId,
              chapterId: chapterId === '' ? null : chapterId,
              topicId: topicId === '' ? null : topicId,
            };

    const result = await requestJson<PracticeAttemptView>('/api/v1/practice', 'POST', body);
    setBusy(false);
    if (!result.ok || !result.data) {
      setMessage(result.message);
      return;
    }
    router.push(`/practice/${result.data.attempt.id}`);
  }

  if (papers.length === 0) {
    return (
      <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        No paper exists yet. Practice needs a paper row from the examination structure.
      </p>
    );
  }

  return (
    <div className="space-y-4 rounded-md border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap gap-2">
        {(['topic_practice', 'subject_test', 'exam_simulation'] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setMode(value)}
            className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
              mode === value
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-800'
            }`}
          >
            {PRACTICE_MODE_LABELS[value]}
          </button>
        ))}
      </div>

      {mode === 'exam_simulation' ? (
        <p className="rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600">
          A simulation uses only an approved, active examination configuration. If no usable
          configuration exists, it stays closed. No duration, count or marking rule is guessed.
        </p>
      ) : (
        <p className="text-xs text-slate-600">
          These marks and the timer are your own practice settings. They are not official examination
          values. Unanswered questions are never penalised.
        </p>
      )}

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
            {papers.map((row) => (
              <option key={row.id} value={row.id}>
                {row.label} ({row.approvedQuestions} approved)
              </option>
            ))}
          </select>
        </Field>

        {mode === 'subject_test' ? (
          <Field id="subject" label="Subject">
            <select
              id="subject"
              value={subjectId}
              onChange={(event) => setSubjectId(event.target.value)}
              className={inputClassName}
            >
              <option value="">Choose a subject</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.title}
                </option>
              ))}
            </select>
            {subjects.length === 0 ? (
              <p className="text-xs text-slate-500">
                No stored subject exists for this paper. A subject test cannot start. Topic practice
                still works without a syllabus.
              </p>
            ) : null}
          </Field>
        ) : null}

        {mode === 'topic_practice' ? (
          <>
            <Field id="subject" label="Subject (optional)">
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
                <option value="">Any subject</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="chapter" label="Chapter (optional)">
              <select
                id="chapter"
                value={chapterId}
                onChange={(event) => {
                  setChapterId(event.target.value);
                  setTopicId('');
                }}
                disabled={chapters.length === 0}
                className={inputClassName}
              >
                <option value="">Any chapter</option>
                {chapters.map((chapter) => (
                  <option key={chapter.id} value={chapter.id}>
                    {chapter.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="topic" label="Topic (optional)">
              <select
                id="topic"
                value={topicId}
                onChange={(event) => setTopicId(event.target.value)}
                disabled={topics.length === 0}
                className={inputClassName}
              >
                <option value="">Any topic</option>
                {topics.map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    {topic.title}
                  </option>
                ))}
              </select>
            </Field>
          </>
        ) : null}

        {mode !== 'exam_simulation' ? (
          <>
            <Field id="count" label="Questions">
              <TextInput
                id="count"
                type="number"
                min={1}
                max={100}
                value={count}
                onChange={(event) => setCount(event.target.value)}
              />
            </Field>
            <Field id="marks" label="Marks per question">
              <TextInput
                id="marks"
                type="number"
                step="0.5"
                min={0.5}
                value={marksPerQuestion}
                onChange={(event) => setMarksPerQuestion(event.target.value)}
              />
            </Field>
            <Field id="negative" label="Penalty for a wrong answer" hint="Zero means no penalty.">
              <TextInput
                id="negative"
                type="number"
                step="0.25"
                min={0}
                value={negativeMarks}
                onChange={(event) => setNegativeMarks(event.target.value)}
              />
            </Field>
            {mode === 'subject_test' ? (
              <Field id="timer" label="Timer in minutes (optional)" hint="Empty means no timer.">
                <TextInput
                  id="timer"
                  type="number"
                  min={1}
                  max={300}
                  value={timeLimitMinutes}
                  onChange={(event) => setTimeLimitMinutes(event.target.value)}
                />
              </Field>
            ) : null}
          </>
        ) : null}
      </div>

      {mode !== 'exam_simulation' ? (
        <div className="flex flex-wrap gap-4 text-sm text-slate-700">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={randomizeQuestions}
              onChange={(event) => setRandomizeQuestions(event.target.checked)}
            />
            Shuffle question order
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={randomizeOptions}
              onChange={(event) => setRandomizeOptions(event.target.checked)}
            />
            Shuffle options
          </label>
        </div>
      ) : null}

      {mode === 'exam_simulation' && paper ? (
        <p
          className={`rounded-md border p-2 text-xs ${
            paper.simulationReady
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          {paper.simulationReady ? 'Ready: ' : 'Not ready. '}
          {paper.reason}
        </p>
      ) : null}

      {message ? (
        <p className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-800">
          {message}
        </p>
      ) : null}

      <Button
        type="button"
        onClick={start}
        disabled={busy || (mode === 'exam_simulation' && !paper?.simulationReady)}
      >
        {busy ? 'Starting…' : 'Start'}
      </Button>
    </div>
  );
}
