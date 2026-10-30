import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';

import type { AppSettings } from './settings';
import type {
  ApiSource,
  Confidence,
  Language,
  Mode,
  ResearchResult,
  SavedResearch,
} from './types';

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PDF_MIME = 'application/pdf';

export interface ExportDocument {
  title: string;
  question: string;
  markdown: string;
  sources: ApiSource[];
  confidence: Confidence;
  limitations: string[];
  mode: Mode;
  language: Language;
  createdAt: string;
}

export function documentFromResult(
  result: ResearchResult,
  language: Language,
): ExportDocument {
  return {
    title: titleFromMarkdown(result.answer.markdown, result.question),
    question: result.question,
    markdown: result.answer.markdown,
    sources: result.sources,
    confidence: result.answer.confidence,
    limitations: result.answer.limitations,
    mode: result.mode,
    language,
    createdAt: result.created_at,
  };
}

export function documentFromSaved(item: SavedResearch): ExportDocument {
  return {
    title: titleFromMarkdown(item.markdown, item.question),
    question: item.question,
    markdown: item.markdown,
    sources: item.sources,
    confidence: item.confidence,
    limitations: item.limitations,
    mode: item.mode,
    language: item.language,
    createdAt: item.createdAt,
  };
}

function titleFromMarkdown(markdown: string, fallback: string): string {
  const heading = markdown
    .split('\n')
    .map((line) => line.trim())
    .find((line) => /^#{1,3}\s+/.test(line));
  const candidate = heading ? heading.replace(/^#{1,3}\s+/, '').trim() : fallback.trim();
  const title = candidate.length >= 3 ? candidate : fallback.trim();
  return title.length > 90 ? `${title.slice(0, 89)}…` : title;
}

function slug(value: string, limit = 60): string {
  const clean = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return (clean || 'informe').slice(0, limit).replace(/-+$/g, '');
}

function stamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().slice(0, 10).replace(/-/g, '');
  }
  return date.toISOString().slice(0, 10).replace(/-/g, '');
}

function fileBase(document: ExportDocument): string {
  return `atalaya-${slug(document.title)}-${stamp(document.createdAt)}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const INLINE_RE =
  /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[\d{1,2}\]|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;

function inlineHtml(text: string): string {
  return text
    .split(INLINE_RE)
    .map((part) => {
      if (!part) {
        return '';
      }
      const citation = /^\[(\d{1,2})\]$/.exec(part);
      if (citation) {
        return `<span class="cite">[${citation[1]}]</span>`;
      }
      const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
      if (link) {
        return `<a href="${escapeHtml(link[2])}">${escapeHtml(link[1])}</a>`;
      }
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return `<strong>${escapeHtml(part.slice(2, -2))}</strong>`;
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return `<em>${escapeHtml(part.slice(1, -1))}</em>`;
      }
      return escapeHtml(part);
    })
    .join('');
}

function markdownHtml(markdown: string): string {
  const blocks: string[] = [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let paragraph: string[] = [];
  let bullets: string[] = [];
  let ordered: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push(`<p>${inlineHtml(paragraph.join(' '))}</p>`);
      paragraph = [];
    }
  };
  const flushBullets = () => {
    if (bullets.length) {
      blocks.push(`<ul>${bullets.map((item) => `<li>${inlineHtml(item)}</li>`).join('')}</ul>`);
      bullets = [];
    }
  };
  const flushOrdered = () => {
    if (ordered.length) {
      blocks.push(`<ol>${ordered.map((item) => `<li>${inlineHtml(item)}</li>`).join('')}</ol>`);
      ordered = [];
    }
  };
  const flushAll = () => {
    flushParagraph();
    flushBullets();
    flushOrdered();
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushAll();
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushAll();
      blocks.push(`<h${heading[1].length}>${inlineHtml(heading[2])}</h${heading[1].length}>`);
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      flushParagraph();
      flushOrdered();
      bullets.push(line.replace(/^[-*]\s+/, ''));
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      flushParagraph();
      flushBullets();
      ordered.push(line.replace(/^\d+\.\s+/, ''));
      continue;
    }
    if (line.startsWith('>')) {
      flushAll();
      blocks.push(`<blockquote>${inlineHtml(line.replace(/^>\s?/, ''))}</blockquote>`);
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line)) {
      flushAll();
      blocks.push('<hr />');
      continue;
    }
    flushBullets();
    flushOrdered();
    paragraph.push(line);
  }
  flushAll();
  return blocks.join('\n');
}

const MODE_LABELS: Record<Language, Record<string, string>> = {
  es: { quick: 'rápido', deep: 'profundo', academic: 'académico', news: 'noticias' },
  en: { quick: 'quick', deep: 'deep', academic: 'academic', news: 'news' },
};

const CONFIDENCE_LABELS: Record<Language, Record<string, string>> = {
  es: { alta: 'alta', media: 'media', baja: 'baja' },
  en: { alta: 'high', media: 'medium', baja: 'low' },
};

export function documentHtml(document: ExportDocument): string {
  const language = document.language;
  const labels =
    language === 'es'
      ? {
          kicker: 'ATALAYA · INFORME DE INVESTIGACIÓN',
          question: 'Pregunta',
          sources: 'Fuentes',
          limitations: 'Limitaciones',
          mode: 'Modo',
          confidence: 'Confianza',
          footer: 'Generado con Atalaya',
        }
      : {
          kicker: 'ATALAYA · RESEARCH REPORT',
          question: 'Question',
          sources: 'Sources',
          limitations: 'Limitations',
          mode: 'Mode',
          confidence: 'Confidence',
          footer: 'Generated with Atalaya',
        };

  const date = new Date(document.createdAt);
  const dateLabel = Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(date);

  const sources = document.sources
    .slice()
    .sort((a, b) => a.n - b.n)
    .map(
      (source) =>
        `<div class="source"><span class="n">[${source.n}]</span> ${escapeHtml(
          source.title,
        )} — <a href="${escapeHtml(source.url)}">${escapeHtml(source.url)}</a>${
          source.is_pdf ? ' <span class="pdf">PDF</span>' : ''
        }</div>`,
    )
    .join('');

  const limitations = document.limitations.length
    ? `<div class="limits"><strong>${labels.limitations}</strong><ul>${document.limitations
        .map((item) => `<li>${escapeHtml(item)}</li>`)
        .join('')}</ul></div>`
    : '';

  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  @page { size: A4; margin: 18mm 16mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: Roboto, "Helvetica Neue", Arial, sans-serif;
    font-size: 10.5pt;
    line-height: 1.55;
    color: #1B1A17;
    -webkit-print-color-adjust: exact;
  }
  .kicker { font-size: 8pt; letter-spacing: 1.4pt; text-transform: uppercase; color: #5E5A51; font-weight: 700; }
  h1 { font-family: "Noto Serif", Georgia, serif; font-size: 22pt; line-height: 1.2; color: #7A5A20; margin: 6pt 0 4pt; }
  h2 { font-family: "Noto Serif", Georgia, serif; font-size: 14pt; color: #7A5A20; margin: 16pt 0 5pt; }
  h3 { font-size: 11.5pt; color: #7A5A20; margin: 12pt 0 4pt; }
  .meta { font-size: 8.5pt; color: #5E5A51; margin: 2pt 0 10pt; }
  hr { border: none; border-top: 0.6pt solid #D8D1C4; margin: 10pt 0 12pt; }
  p { margin: 0 0 8pt; }
  ul, ol { margin: 0 0 8pt 16pt; padding: 0; }
  li { margin-bottom: 3pt; }
  blockquote { margin: 8pt 0; padding-left: 10pt; border-left: 2pt solid #D9B26F; color: #5E5A51; font-style: italic; }
  .cite { color: #7A5A20; font-weight: 700; }
  a { color: #7A5A20; text-decoration: none; }
  code { font-family: monospace; font-size: 9.5pt; background: #EFEAE0; padding: 0 2pt; }
  .label { font-size: 8pt; font-weight: 700; letter-spacing: 1pt; text-transform: uppercase; color: #5E5A51; margin: 14pt 0 4pt; }
  .limits { background: #F5F1E8; border: 0.5pt solid #D8D1C4; padding: 8pt 10pt; margin: 12pt 0; }
  .limits ul { margin: 4pt 0 0 14pt; }
  .sources { margin-top: 6pt; }
  .source { font-size: 9pt; margin-bottom: 5pt; break-inside: avoid; }
  .n { color: #7A5A20; font-weight: 700; }
  .pdf { font-size: 7.5pt; color: #3F6B62; border: 0.5pt solid #3F6B62; padding: 0 3pt; border-radius: 2pt; }
  .footer { margin-top: 18pt; padding-top: 6pt; border-top: 0.5pt solid #D8D1C4; font-size: 8pt; color: #5E5A51; text-align: center; }
</style>
</head>
<body>
  <div class="kicker">${labels.kicker}</div>
  <h1>${escapeHtml(document.title)}</h1>
  <div class="meta">
    ${dateLabel ? `${dateLabel} · ` : ''}${labels.mode}: ${
      MODE_LABELS[language][document.mode] ?? document.mode
    } · ${labels.confidence}: ${CONFIDENCE_LABELS[language][document.confidence] ?? document.confidence}
  </div>
  <hr />
  <div class="label">${labels.question}</div>
  <p><em>${escapeHtml(document.question)}</em></p>
  ${markdownHtml(document.markdown)}
  ${limitations}
  ${
    sources
      ? `<div class="label">${labels.sources}</div><div class="sources">${sources}</div>`
      : ''
  }
  <div class="footer">${labels.footer}${dateLabel ? ` · ${dateLabel}` : ''}</div>
</body>
</html>`;
}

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
    .map((source) => `[${source.n}] ${source.title} — ${source.url}`)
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
