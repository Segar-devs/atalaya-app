import { strToU8, zipSync } from 'fflate';

import type { ExportDocument } from './export';
import { reportHeadings, stripLeadingH1 } from './export-document';

/** Genera un .docx válido (OOXML mínimo) sin backend ni dependencias nativas. */

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`;

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`;

const DOCUMENT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr>
    <w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Kicker">
    <w:name w:val="Kicker"/><w:basedOn w:val="Normal"/>
    <w:rPr><w:b/><w:color w:val="5E5A51"/><w:sz w:val="17"/><w:spacing w:val="30"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/><w:basedOn w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:color w:val="7A5A20"/><w:sz w:val="44"/></w:rPr>
    <w:pPr><w:spacing w:after="80"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/><w:basedOn w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:color w:val="7A5A20"/><w:sz w:val="30"/></w:rPr>
    <w:pPr><w:spacing w:before="240" w:after="80"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/><w:basedOn w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:color w:val="7A5A20"/><w:sz w:val="26"/></w:rPr>
    <w:pPr><w:spacing w:before="220" w:after="60"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/><w:basedOn w:val="Normal"/>
    <w:rPr><w:b/><w:color w:val="7A5A20"/><w:sz w:val="23"/></w:rPr>
    <w:pPr><w:spacing w:before="180" w:after="40"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Quote">
    <w:name w:val="Quote"/><w:basedOn w:val="Normal"/>
    <w:rPr><w:i/><w:color w:val="5E5A51"/></w:rPr>
    <w:pPr><w:ind w:left="360"/><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="D9B26F"/></w:pBdr></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Muted">
    <w:name w:val="Muted"/><w:basedOn w:val="Normal"/>
    <w:rPr><w:color w:val="5E5A51"/><w:sz w:val="18"/></w:rPr>
  </w:style>
</w:styles>`;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const INLINE_RE = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;

function runs(text: string): string {
  return text
    .split(INLINE_RE)
    .map((part) => {
      if (!part) {
        return '';
      }
      let properties = '';
      let content = part;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        properties = '<w:b/>';
        content = part.slice(2, -2);
      } else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        properties =
          '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="19"/>';
        content = part.slice(1, -1);
      } else if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        properties = '<w:i/>';
        content = part.slice(1, -1);
      }
      return `<w:r>${
        properties ? `<w:rPr>${properties}</w:rPr>` : ''
      }<w:t xml:space="preserve">${escapeXml(content)}</w:t></w:r>`;
    })
    .join('');
}

function paragraph(text: string, style?: string, options?: { bullet?: boolean }): string {
  const properties = [
    style ? `<w:pStyle w:val="${style}"/>` : '',
    options?.bullet ? '<w:ind w:left="360" w:hanging="360"/>' : '',
  ].join('');
  return `<w:p>${properties ? `<w:pPr>${properties}</w:pPr>` : ''}${
    options?.bullet ? '<w:r><w:t xml:space="preserve">• </w:t></w:r>' : ''
  }${runs(text)}</w:p>`;
}

function rule(): string {
  return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D8D1C4"/></w:pBdr></w:pPr></w:p>';
}

function pageBreak(): string {
  return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
}

function markdownBody(markdown: string): string {
  const blocks: string[] = [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let buffer: string[] = [];

  const flush = () => {
    if (buffer.length) {
      blocks.push(paragraph(buffer.join(' ')));
      buffer = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      blocks.push(paragraph(heading[2], `Heading${heading[1].length}`));
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      flush();
      blocks.push(paragraph(line.replace(/^[-*]\s+/, ''), undefined, { bullet: true }));
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      flush();
      blocks.push(paragraph(line, undefined, { bullet: true }));
      continue;
    }
    if (line.startsWith('>')) {
      flush();
      blocks.push(paragraph(line.replace(/^>\s?/, ''), 'Quote'));
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line)) {
      flush();
      blocks.push(rule());
      continue;
    }
    buffer.push(line);
  }
  flush();
  return blocks.join('');
}

const MODE_LABELS: Record<string, string> = {
  quick: 'rápido',
  deep: 'profundo',
  academic: 'académico',
  news: 'noticias',
  docs: 'documentos',
  report: 'informe',
};

const CONFIDENCE_LABELS: Record<string, string> = {
  alta: 'alta',
  media: 'media',
  baja: 'baja',
};

export function docxFileName(document: ExportDocument): string {
  const slug = document.title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 60);
  const date = new Date(document.createdAt);
  const stamp = Number.isNaN(date.getTime())
    ? new Date().toISOString().slice(0, 10).replace(/-/g, '')
    : date.toISOString().slice(0, 10).replace(/-/g, '');
  return `atalaya-${slug || 'informe'}-${stamp}.docx`;
}

export function buildDocxBytes(document: ExportDocument): Uint8Array {
  const language = document.language;
  const labels =
    language === 'es'
      ? {
          kicker: 'ATALAYA · INFORME DE INVESTIGACIÓN',
          question: 'Pregunta',
          sources: 'Fuentes',
          toc: 'Índice',
          sections: 'secciones',
          limitations: 'Limitaciones',
          mode: 'Modo',
          confidence: 'Confianza',
          footer: 'Generado con Atalaya',
        }
      : {
          kicker: 'ATALAYA · RESEARCH REPORT',
          question: 'Question',
          sources: 'Sources',
          toc: 'Contents',
          sections: 'sections',
          limitations: 'Limitations',
          mode: 'Mode',
          confidence: 'Confidence',
          footer: 'Generated with Atalaya',
        };

  const created = new Date(document.createdAt);
  const dateLabel = Number.isNaN(created.getTime())
    ? ''
    : created.toISOString().slice(0, 10);

  const isReport = document.mode === 'report';
  const headings = isReport ? reportHeadings(document.markdown) : [];
  const sourcesLabel = isReport
    ? language === 'es'
      ? 'Bibliografía'
      : 'Bibliography'
    : labels.sources;

  const body: string[] = [];

  if (isReport) {
    body.push(
      paragraph(labels.kicker, 'Kicker'),
      paragraph(document.title, 'Title'),
      paragraph(document.question, 'Quote'),
      paragraph(
        `${dateLabel}  ·  ${headings.length} ${labels.sections}  ·  ${document.sources.length} ${
          language === 'es' ? 'fuentes' : 'sources'
        }`,
        'Muted',
      ),
      pageBreak(),
      paragraph(labels.toc, 'Heading2'),
      ...headings.map((title, index) => paragraph(`${index + 1}. ${title}`, 'Muted')),
      paragraph(sourcesLabel, 'Muted'),
      pageBreak(),
      markdownBody(stripLeadingH1(document.markdown)),
    );
  } else {
    body.push(
      paragraph(labels.kicker, 'Kicker'),
      paragraph(document.title, 'Title'),
      paragraph(
        `${dateLabel}  ·  ${labels.mode}: ${
          MODE_LABELS[document.mode] ?? document.mode
        }  ·  ${labels.confidence}: ${
          CONFIDENCE_LABELS[document.confidence] ?? document.confidence
        }`,
        'Muted',
      ),
      rule(),
      paragraph(labels.question.toUpperCase(), 'Kicker'),
      paragraph(document.question, 'Quote'),
      markdownBody(document.markdown),
    );
  }

  if (document.limitations.length) {
    body.push(paragraph(labels.limitations, 'Heading2'));
    for (const item of document.limitations) {
      body.push(paragraph(item, undefined, { bullet: true }));
    }
  }

  if (document.sources.length) {
    body.push(paragraph(sourcesLabel, 'Heading2'));
    for (const source of [...document.sources].sort((a, b) => a.n - b.n)) {
      const label = source.doc_index
        ? `[D${source.doc_index} pág. ${source.page ?? '—'}]`
        : `[${source.n}]`;
      const detail = source.doc_index
        ? source.title
        : `${source.title} — ${source.url}`;
      body.push(paragraph(`${label} ${detail}`, 'Muted'));
    }
  }

  body.push(rule(), paragraph(`${labels.footer}${dateLabel ? ` · ${dateLabel}` : ''}`, 'Muted'));

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${body.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1247" w:right="1134" w:bottom="1247" w:left="1134" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(document.title)}</dc:title>
  <dc:creator>Atalaya</dc:creator>
  <cp:lastModifiedBy>Atalaya</cp:lastModifiedBy>
  <dc:description>${escapeXml(document.question)}</dc:description>
  <dcterms:created xsi:type="dcterms:W3CDTF">${new Date(
    document.createdAt,
  ).toISOString()}</dcterms:created>
</cp:coreProperties>`;

  const archive = zipSync(
    {
      '[Content_Types].xml': strToU8(CONTENT_TYPES),
      '_rels/.rels': strToU8(RELS),
      'word/_rels/document.xml.rels': strToU8(DOCUMENT_RELS),
      'word/document.xml': strToU8(documentXml),
      'word/styles.xml': strToU8(STYLES),
      'docProps/core.xml': strToU8(coreXml),
    },
    { level: 6 },
  );
  return archive;
}
