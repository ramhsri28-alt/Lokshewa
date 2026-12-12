'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { requestJson } from '@/lib/client-api';
import { Button } from '@/components/ui/button';
import { QUESTION_STATUS_LABELS } from '@shared/constants/question-bank';
import { QUESTION_TRANSITIONS } from '@modules/question-bank';
import type { QuestionStatus } from '@shared/types/question-bank';

/** Approve, reject, archive, return or restore one question. */
export function QuestionActions({
  questionId,
  status,
}: {
  questionId: string;
  status: QuestionStatus;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function change(next: QuestionStatus) {
    setBusy(true);
    setMessage(null);
    const result = await requestJson(`/api/v1/questions/${questionId}/status`, 'POST', {
      status: next,
      reason: null,
    });
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    router.refresh();
  }

  const targets = QUESTION_TRANSITIONS[status];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {targets.map((target) => (
          <Button
            key={target}
            type="button"
            variant={target === 'approved' ? 'primary' : 'secondary'}
            disabled={busy}
            onClick={() => change(target)}
          >
            {labelFor(target)}
          </Button>
        ))}
      </div>
      {message ? <p className="text-sm text-red-700">{message}</p> : null}
    </div>
  );
}

function labelFor(status: QuestionStatus): string {
  switch (status) {
    case 'approved':
      return 'Approve';
    case 'rejected':
      return 'Reject';
    case 'needs_review':
      return 'Send to review';
    case 'archived':
      return 'Archive';
    case 'draft':
      return 'Restore to draft';
    default:
      return QUESTION_STATUS_LABELS[status];
  }
}
