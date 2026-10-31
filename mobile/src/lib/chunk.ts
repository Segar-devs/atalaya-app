/**
 * Troceado de documentos para el índice local.
 *
 * Cada fragmento guarda su página para que una cita pueda decir «documento 2,
 * página 4». Se corta por párrafos y se solapa un poco para que una idea que
 * cruza el corte no se pierda en la recuperación.
 */
import type { PdfPage } from './pdf';

export interface DocChunk {
  /** Posición global en el documento, empezando en 0. */
  index: number;
  page: number;
  text: string;
}

const TARGET = 900;
const MAX = 1400;
const OVERLAP = 180;

function splitLong(paragraph: string): string[] {
  if (paragraph.length <= MAX) {
    return [paragraph];
  }
  const pieces: string[] = [];
  let start = 0;
  while (start < paragraph.length) {
    pieces.push(paragraph.slice(start, start + MAX));
    start += MAX - OVERLAP;
  }
  return pieces;
}

/** Párrafos de la página, ya normalizados y sin vacíos. */
export function pageParagraphs(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n|\n(?=\s*[-•*]\s)/)
    .map((item) => item.replace(/\s+/g, ' ').trim())
    .filter((item) => item.length > 0);
}

export function chunkPages(pages: PdfPage[]): DocChunk[] {
  const chunks: DocChunk[] = [];
  let index = 0;

  for (const page of pages) {
    let buffer = '';
    const flush = () => {
      const text = buffer.trim();
      if (text.length >= 80) {
        chunks.push({ index: index++, page: page.page, text });
      }
      buffer = '';
    };

    for (const paragraph of pageParagraphs(page.text).flatMap(splitLong)) {
      if (buffer.length + paragraph.length + 1 <= TARGET) {
        buffer = buffer ? `${buffer}\n${paragraph}` : paragraph;
        continue;
      }
      if (buffer) {
        flush();
      }
      // El párrafo siguiente empieza el bloque nuevo; si es corto, se le sumará
      // el siguiente. El solape lo aporta el propio párrafo, no un corte a ciegas.
      buffer = paragraph;
    }
    flush();
  }

  return chunks;
}
