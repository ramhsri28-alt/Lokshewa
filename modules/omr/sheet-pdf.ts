import { OMR_LAYOUT, OMR_PAGE } from '../../shared/constants/omr';
import type { OmrPageLayout } from '../../shared/types/omr';
import { encodeIdBits } from './id-block';
import { idCellCenter, questionsOnPage } from './layout';

/**
 * A small, dependency-free PDF writer for the printable OMR sheet.
 *
 * The sheet is plain A4: four solid corner markers, a checksummed identity block,
 * numbered questions and one bubble per available option. The geometry comes from
 * `layout.ts`, so the printed page and the detector share one coordinate system.
 */

function ascii(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeText(value: string): string {
  return ascii(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function rect(x: number, y: number, width: number, height: number): string {
  return `${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f`;
}

function circle(x: number, y: number, radius: number): string {
  const k = radius * 0.5523;
  return [
    `${x + radius} ${y} m`,
    `${(x + radius).toFixed(2)} ${(y + k).toFixed(2)} ${(x + k).toFixed(2)} ${(y + radius).toFixed(2)} ${x} ${(y + radius).toFixed(2)} c`,
    `${(x - k).toFixed(2)} ${(y + radius).toFixed(2)} ${(x - radius).toFixed(2)} ${(y + k).toFixed(2)} ${(x - radius).toFixed(2)} ${y} c`,
    `${(x - radius).toFixed(2)} ${(y - k).toFixed(2)} ${(x - k).toFixed(2)} ${(y - radius).toFixed(2)} ${x} ${(y - radius).toFixed(2)} c`,
    `${(x + k).toFixed(2)} ${(y - radius).toFixed(2)} ${(x + radius).toFixed(2)} ${(y - k).toFixed(2)} ${(x + radius).toFixed(2)} ${y} c`,
    'f',
  ].join('\n');
}

function text(value: string, x: number, y: number, size: number): string {
  return `BT /F1 ${size.toFixed(2)} Tf 0 0 0 rg ${x.toFixed(2)} ${y.toFixed(2)} Td (${escapeText(value)}) Tj ET`;
}

export interface OmrSheetPdfInput {
  title: string;
  subtitle: string;
  sheetToken: string;
  layout: OmrPageLayout;
}

function pageContent(input: OmrSheetPdfInput, page: number): string {
  const parts: string[] = ['0 0 0 rg'];

  for (const marker of input.layout.fiducials) {
    parts.push(rect(marker.x - OMR_LAYOUT.fiducialSize / 2, marker.y - OMR_LAYOUT.fiducialSize / 2, OMR_LAYOUT.fiducialSize, OMR_LAYOUT.fiducialSize));
  }

  const block = input.layout.idBlock;
  const bits = encodeIdBits({
    token: input.sheetToken,
    page,
    pageCount: input.layout.pageCount,
  });
  const blockWidth =
    block.columns * block.cell + (block.columns - 1) * block.gap;
  const blockHeight = block.rows * block.cell + (block.rows - 1) * block.gap;
  parts.push(rect(block.x - 2, block.y - 2, blockWidth + 4, blockHeight + 4));
  parts.push(rect(block.x - 1, block.y - 1, blockWidth + 2, blockHeight + 2));
  // Re-draw an inner white field so the frame stays visible but the cells start clean.
  parts.push('1 1 1 rg');
  parts.push(rect(block.x - 1, block.y - 1, blockWidth + 2, blockHeight + 2));
  parts.push('0 0 0 rg');

  for (let index = 0; index < bits.length; index += 1) {
    if (bits[index] !== '1') continue;
    const center = idCellCenter(block, index);
    parts.push(rect(center.x - block.cell / 2, center.y - block.cell / 2, block.cell, block.cell));
  }

  parts.push(text(input.title, OMR_LAYOUT.gridLeft, OMR_PAGE.height - 52, 12));
  parts.push(text(input.subtitle, OMR_LAYOUT.gridLeft, OMR_PAGE.height - 66, 8));
  parts.push(
    text(
      `Sheet ${input.sheetToken}  ·  page ${page} of ${input.layout.pageCount}`,
      OMR_LAYOUT.gridLeft,
      OMR_PAGE.height - 78,
      8,
    ),
  );

  for (const question of questionsOnPage(input.layout, page)) {
    const column = Math.floor(((question.position - 1) % input.layout.questionsPerPage) / OMR_LAYOUT.rowsPerPage);
    const labelX = OMR_LAYOUT.gridLeft + column * OMR_LAYOUT.columnWidth;
    parts.push(text(`${question.position}.`, labelX, question.bubbles[0]!.y - 3, 9));
    for (const bubble of question.bubbles) {
      parts.push(circle(bubble.x, bubble.y, OMR_LAYOUT.bubbleRadius));
      parts.push(text(String(bubble.option), bubble.x - 1.6, bubble.y - OMR_LAYOUT.bubbleRadius - 7, 5));
    }
  }

  parts.push(
    text(
      'Fill one bubble per question with a dark pen. Fill it fully. Do not fold the sheet. Keep all four corner markers visible.',
      OMR_LAYOUT.gridLeft,
      48,
      7,
    ),
  );
  parts.push(
    text(
      'Machine-read sheet. The identity block and corner markers must stay clean.',
      OMR_LAYOUT.gridLeft,
      36,
      7,
    ),
  );

  return parts.join('\n');
}

export function buildOmrSheetPdf(input: OmrSheetPdfInput): Uint8Array {
  const pageCount = Math.max(1, input.layout.pageCount);
  const contents: string[] = [];
  for (let page = 1; page <= pageCount; page += 1) {
    contents.push(pageContent(input, page));
  }

  const objects: string[] = [];
  const add = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = add('');
  const pagesId = add('');
  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  const pageIds: number[] = [];
  for (const content of contents) {
    const stream = `q\n${content}\nQ`;
    const contentId = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    pageIds.push(
      add(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${OMR_PAGE.width.toFixed(2)} ${OMR_PAGE.height.toFixed(2)}] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      ),
    );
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

  const xrefOffset = output.length;
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    output += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = new Uint8Array(output.length);
  for (let index = 0; index < output.length; index += 1) {
    bytes[index] = output.charCodeAt(index) & 0xff;
  }
  return bytes;
}
