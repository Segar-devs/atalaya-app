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

export async function extractPdf(uri: string): Promise<PdfExtraction> {
  if (!pdfAvailable()) {
    throw new Error(
      'Este APK no incluye el lector de PDF. Reinstala la versión más reciente.',
    );
  }

  const result = await PDFText.extract(uri);
  const rawPages: unknown[] = Array.isArray(result.pages) ? result.pages : [];

  const pages: PdfPage[] = rawPages
    .map((item, index) => ({ page: index + 1, text: textOf(item).trim() }))
    .filter((item) => item.text.length > 0);

  // Algunos extractores devuelven `fullText` vacío y el texto repartido por
  // páginas: en ese caso se reconstruye desde las páginas para no marcar un PDF
  // legible como «escaneado».
  const nativeText = String(result.fullText ?? '').trim();
  const fullText = (nativeText || pages.map((item) => item.text).join('\n\n')).trim();

  const pageCount = pages.length || Number(result.stats?.pageCount ?? 0) || 0;

  return {
    pages,
    fullText,
    pageCount,
    scanned: fullText.length < 200,
  };
}
