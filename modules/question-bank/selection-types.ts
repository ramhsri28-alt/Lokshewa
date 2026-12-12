import type { QuestionDifficulty, QuestionStatus } from '../../shared/types/question-bank';

/** The fields selection needs. Kept small so a test can build one easily. */
export interface SelectableQuestion {
  id: string;
  paperId: string;
  subjectId: string | null;
  chapterId: string | null;
  topicId: string | null;
  sourceDocumentId: string | null;
  sourceChapterId: string | null;
  difficulty: QuestionDifficulty;
  status: QuestionStatus;
  duplicateKey: string;
}
