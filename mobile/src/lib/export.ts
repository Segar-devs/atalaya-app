import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';

import {
  DOCX_MIME,
  documentHtml,
  fileBase,
  type ExportDocument,
} from './export-document';
import type { AppSettings } from './settings';

export * from './export-document';

const PDF_MIME = 'application/pdf';

export async function exportPdf(document: ExportDocument): Promise<string> {
  const { uri } = await Print.printToFileAsync({ html: documentHtml(document) });
  try {
    const target = new File(Paths.cache, `${fileBase(document)}.pdf`);
    if (target.exists) {
      target.delete();
    }
    await new File(uri).move(target);
    return target.uri;
  } catch {
    // Si el renombrado falla, el PDF original sigue siendo válido para compartir.
    return uri;
  }
}

export async function exportDocx(
  settings: AppSettings,
  document: ExportDocument,
): Promise<string> {
  if (!settings.token) {
    throw new Error('Configura el token en Ajustes para exportar a Word.');
  }

  const response = await fetch(`${settings.apiUrl}/api/export`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Atalaya-Token': settings.token,
    },
    body: JSON.stringify({
      format: 'docx',
      title: document.title,
      question: document.question,
      markdown: document.markdown,
      sources: document.sources.map((source) => ({
        n: source.n,
        title: source.title,
        url: source.url,
        domain: source.domain,
      })),
      confidence: document.confidence,
      limitations: document.limitations,
      mode: document.mode,
      language: document.language,
      created_at: document.createdAt,
    }),
  });

  if (!response.ok) {
    let message = `El servidor respondió ${response.status}.`;
    try {
      const body = (await response.json()) as {
        error?: { message?: string };
        detail?: string;
      };
      message = body.error?.message ?? body.detail ?? message;
    } catch {
      // sin JSON
    }
    throw new Error(message);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  const target = new File(Paths.cache, `${fileBase(document)}.docx`);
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

export async function exportAndShareDocx(
  settings: AppSettings,
  document: ExportDocument,
): Promise<void> {
  const uri = await exportDocx(settings, document);
  await shareFile(uri, DOCX_MIME, 'Compartir Word');
}
