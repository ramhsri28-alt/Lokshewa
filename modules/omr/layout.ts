import { OMR_LAYOUT, OMR_PAGE } from '../../shared/constants/omr';
import type { OmrBubble, OmrIdBlock, OmrPageLayout, OmrPoint, OmrSheetQuestion } from '../../shared/types/omr';

/**
 * Canonical sheet geometry.
 *
 * One pure function decides where every fiducial, identity cell and answer
 * bubble sits, in PostScript points with the origin at the bottom left of A4. The
 * PDF writer and the detector both read this same geometry, so a printed bubble
 * and a sampled bubble can never drift apart.
 */

export interface LayoutQuestionInput {
  questionReference: string;
  questionVersionId: string | null;
  optionCount: number;
}

export function questionsPerPage(): number {
  return OMR_LAYOUT.rowsPerPage * OMR_LAYOUT.columnsPerPage;
}

export function pageCountFor(questionCount: number): number {
  return Math.max(1, Math.ceil(questionCount / questionsPerPage()));
}

export function fiducialCenters(): OmrPoint[] {
  const inset = OMR_LAYOUT.fiducialInset;
  const half = OMR_LAYOUT.fiducialSize / 2;
  return [
    { x: inset + half, y: OMR_PAGE.height - inset - half },
    { x: OMR_PAGE.width - inset - half, y: OMR_PAGE.height - inset - half },
    { x: inset + half, y: inset + half },
    { x: OMR_PAGE.width - inset - half, y: inset + half },
  ];
}

export function idBlockGeometry(): Omit<OmrIdBlock, 'bits'> {
  const width =
    OMR_LAYOUT.idColumns * OMR_LAYOUT.idCell +
    (OMR_LAYOUT.idColumns - 1) * OMR_LAYOUT.idGap;
  const height =
    OMR_LAYOUT.idRows * OMR_LAYOUT.idCell + (OMR_LAYOUT.idRows - 1) * OMR_LAYOUT.idGap;
  return {
    x: (OMR_PAGE.width - width) / 2,
    y: OMR_PAGE.height - OMR_LAYOUT.idCell - (OMR_LAYOUT.idGap + OMR_LAYOUT.idCell) * OMR_LAYOUT.idRows - 8,
    columns: OMR_LAYOUT.idColumns,
    rows: OMR_LAYOUT.idRows,
    cell: OMR_LAYOUT.idCell,
    gap: OMR_LAYOUT.idGap,
  } satisfies Omit<OmrIdBlock, 'bits'>;
}

export function idCellCenter(block: Omit<OmrIdBlock, 'bits'>, index: number): OmrPoint {
  const column = index % block.columns;
  const row = Math.floor(index / block.columns);
  return {
    x: block.x + column * (block.cell + block.gap) + block.cell / 2,
    y: block.y + (block.rows - 1 - row) * (block.cell + block.gap) + block.cell / 2,
  };
}

export function bubbleCenter(positionOnPage: number, option: number): OmrPoint {
  const column = Math.floor(positionOnPage / OMR_LAYOUT.rowsPerPage);
  const row = positionOnPage % OMR_LAYOUT.rowsPerPage;
  const x =
    OMR_LAYOUT.gridLeft +
    column * OMR_LAYOUT.columnWidth +
    OMR_LAYOUT.bubbleFirstOffset +
    (option - 1) * OMR_LAYOUT.bubbleSpacing;
  const y = OMR_LAYOUT.gridTop - row * OMR_LAYOUT.rowHeight;
  return { x, y };
}

export function buildPageLayout(
  questions: readonly LayoutQuestionInput[],
  questionCount = questions.length,
): OmrPageLayout {
  const pageCount = pageCountFor(questionCount);
  const layoutQuestions: OmrSheetQuestion[] = [];

  questions.forEach((question, index) => {
    const page = Math.floor(index / questionsPerPage()) + 1;
    const positionOnPage = index % questionsPerPage();
    const bubbles: OmrBubble[] = [];
    for (let option = 1; option <= question.optionCount; option += 1) {
      bubbles.push({ option, ...bubbleCenter(positionOnPage, option) });
    }
    layoutQuestions.push({
      position: index + 1,
      page,
      questionReference: question.questionReference,
      questionVersionId: question.questionVersionId,
      optionCount: question.optionCount,
      bubbles,
    });
  });

  return {
    version: 1,
    pageWidth: OMR_PAGE.width,
    pageHeight: OMR_PAGE.height,
    pageCount,
    questionsPerPage: questionsPerPage(),
    questionCount: questions.length,
    fiducials: fiducialCenters(),
    idBlock: idBlockGeometry(),
    questions: layoutQuestions,
  };
}

/** A sheet is usable only when its stored geometry is internally consistent. */
export function isUsableLayout(layout: OmrPageLayout): boolean {
  if (layout.version !== 1 || layout.questionCount < 1) return false;
  if (layout.pageCount !== pageCountFor(layout.questionCount)) return false;
  if (layout.questions.length !== layout.questionCount) return false;
  if (layout.fiducials.length !== 4) return false;
  return layout.questions.every(
    (question) =>
      question.page >= 1 &&
      question.page <= layout.pageCount &&
      question.optionCount >= 2 &&
      question.optionCount <= 6 &&
      question.bubbles.length === question.optionCount &&
      question.bubbles.every(
        (bubble, index) =>
          bubble.option === index + 1 &&
          bubble.x > 0 &&
          bubble.x < layout.pageWidth &&
          bubble.y > 0 &&
          bubble.y < layout.pageHeight,
      ),
  );
}

/** Questions that belong to one printed page, in frozen order. */
export function questionsOnPage(
  layout: OmrPageLayout,
  page: number,
): OmrSheetQuestion[] {
  return layout.questions.filter((question) => question.page === page);
}
