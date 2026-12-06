import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';

import { fileBase, type ExportDocument } from './export-document';
import { buildPdfBytes } from './pdf-export';

export * from './export-document';

const PDF_MIME = 'application/pdf';

/**
 * PDF generado en el propio teléfono, sin WebView ni servicio de impresión.
 * `expo-print` se colgaba minutos en HyperOS; esto tarda milisegundos.
 */
export async function exportPdf(document: ExportDocument): Promise<string> {
  const bytes = buildPdfBytes(document);
  const target = new File(Paths.cache, `${fileBase(document)}.pdf`);
  if (target.exists) {
    target.delete();
  }
  target.create();
  await target.write(bytes);
  return target.uri;
}

export async function shareFile(uri: string, mimeType: string, title: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Compartir no está disponible en este dispositivo.');
  }
  await Sharing.shareAsync(uri, {
    mimeType,
    dialogTitle: title,
    UTI: mimeType === PDF_MIME ? 'com.adobe.pdf' : undefined,
  });
}

export async function shareText(document: ExportDocument): Promise<void> {
  const sources = document.sources
    .slice()
    .sort((a, b) => a.n - b.n)
    .map((source) =>
      source.doc_index
        ? `[D${source.doc_index} pág. ${source.page ?? '—'}] ${source.title}`
        : `[${source.n}] ${source.title} — ${source.url}`,
    )
    .join('\n');
  await Share.share({
    message: `${document.title}\n\n${document.question}\n\n${document.markdown}\n\n${
      document.language === 'es' ? 'Fuentes' : 'Sources'
    }:\n${sources}`,
  });
}

export async function exportAndSharePdf(document: ExportDocument): Promise<void> {
  const uri = await exportPdf(document);
  await shareFile(uri, PDF_MIME, 'Compartir PDF');
}
