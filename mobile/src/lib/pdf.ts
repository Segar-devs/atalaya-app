/**
 * Extracción de texto de PDF en el dispositivo.
 *
 * DeepSeek no acepta PDF (su Files API solo sube imágenes), así que el texto se
 * saca aquí antes de mandarlo al motor. Se guarda por páginas para poder citar
 * «documento, página 4», que es lo que hace verificable un informe.
 */
import { PDFText } from 'react-native-pdf-jsi';

export interface PdfPage {
  /** Número de página empezando en 1, como lo ve el lector. */
  page: number;
  text: string;
}

export interface PdfExtraction {
  pages: PdfPage[];
  fullText: string;
  pageCount: number;
  /** Menos de 200 caracteres en todo el documento: casi seguro escaneado. */
  scanned: boolean;
}

/** ¿Está el módulo nativo disponible en este build? */
export function pdfAvailable(): boolean {
  try {
    return PDFText.isAvailable();
  } catch {
    return false;
  }
}

function textOf(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (value && typeof value === 'object' && 'text' in value) {
    return String((value as { text?: unknown }).text ?? '');
  }
  return '';
}

/**
 * `PDFText.extract` devuelve las páginas como un `Map<índice0, texto>` (no como
 * array). Aquí se acepta Map, array u objeto para no perder el documento.
 */
function pagesFrom(raw: unknown): PdfPage[] {
  const entries: PdfPage[] = [];
  const push = (key: unknown, value: unknown) => {
    const index = Number(key);
    const text = textOf(value).trim();
    if (Number.isFinite(index) && text.length > 0) {
      entries.push({ page: Math.max(1, index + 1), text });
    }
  };

  if (raw instanceof Map) {
    for (const [key, value] of raw.entries()) {
      push(key, value);
    }
  } else if (Array.isArray(raw)) {
    raw.forEach((value, index) => push(index, value));
  } else if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      push(key, value);
    }
  }

  return entries.sort((a, b) => a.page - b.page);
}

export async function extractPdf(uri: string): Promise<PdfExtraction> {
  if (!pdfAvailable()) {
    throw new Error(
      'Este APK no incluye el lector de PDF. Reinstala la versión más reciente.',
    );
  }

  const result = await PDFText.extract(uri);
  const nativeText = String(result.fullText ?? '').trim();
  let pages = pagesFrom(result.pages);

  // Si el extractor devuelve texto completo pero no páginas, no se descarta el
  // documento: se guarda como una sola página para que se pueda citar.
  if (pages.length === 0 && nativeText) {
    pages = [{ page: 1, text: nativeText }];
  }

  const fullText = (nativeText || pages.map((item) => item.text).join('\n\n')).trim();
  const stats = result.stats as { totalPages?: number; pageCount?: number } | undefined;
  const pageCount =
    pages.length || Number(stats?.totalPages ?? 0) || Number(stats?.pageCount ?? 0) || 0;

  return {
    pages,
    fullText,
    pageCount,
    scanned: fullText.length < 200,
  };
}
