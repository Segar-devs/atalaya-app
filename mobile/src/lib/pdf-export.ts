/**
 * Generador de PDF propio (sin WebView ni servicio de impresión).
 *
 * `expo-print` monta un WebView y usa el adaptador de impresión de Android: en
 * algunos equipos (HyperOS/MIUI) tarda minutos o no termina nunca. Este
 * generador escribe el PDF directamente, en milisegundos y sin red, con el
 * mismo contenido: portada, índice, texto, limitaciones y bibliografía.
 *
 * Sin dependencias nativas: se puede probar en Node con `scripts/test-local.ts`.
 */
import type { ExportDocument } from './export-document';
import { reportHeadings, stripLeadingH1 } from './export-document';
import { parseBlocks } from './markdown';

const PAGE_WIDTH = 595.28; // A4 en puntos
const PAGE_HEIGHT = 841.89;
const MARGIN = 50;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BOTTOM = MARGIN + 10;
const TOP = PAGE_HEIGHT - MARGIN;

const FONT_REGULAR = 'F1';
const FONT_BOLD = 'F2';
const FONT_ITALIC = 'F3';

/** Caracteres tipográficos fuera de Latin-1 que WinAnsi sí conoce. */
const WIN_ANSI: Record<string, number> = {
  '€': 0x80,
  '‚': 0x82,
  'ƒ': 0x83,
  '„': 0x84,
  '…': 0x85,
  '†': 0x86,
  '‡': 0x87,
  'ˆ': 0x88,
  '‰': 0x89,
  'Š': 0x8a,
  '‹': 0x8b,
  'Œ': 0x8c,
  'Ž': 0x8e,
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '•': 0x95,
  '–': 0x96,
  '—': 0x97,
  '˜': 0x98,
  '™': 0x99,
  'š': 0x9a,
  '›': 0x9b,
  'œ': 0x9c,
  'ž': 0x9e,
  'Ÿ': 0x9f,
};

function toWinAnsi(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code === 0x09 || code === 0x0a || code === 0x0d) {
      out += ' ';
      continue;
    }
    if (code >= 0x20 && code <= 0x7e) {
      out += ch;
      continue;
    }
    if (code >= 0xa0 && code <= 0xff) {
      out += String.fromCharCode(code);
      continue;
    }
    const mapped = WIN_ANSI[ch];
    out += mapped !== undefined ? String.fromCharCode(mapped) : '?';
  }
  return out;
}

function pdfEscape(text: string): string {
  let out = '';
  for (const ch of toWinAnsi(text)) {
    if (ch === '(' || ch === ')' || ch === '\\') {
      out += `\\${ch}`;
    } else {
      out += ch;
    }
  }
  return out;
}

/** Ancho aproximado de un carácter (en em) para Helvetica. */
function charWidth(ch: string): number {
  if (ch === ' ') return 0.28;
  if ('iljI.,:;!|\'`'.includes(ch)) return 0.28;
  if ('ftr()[]{}'.includes(ch)) return 0.38;
  if ('mwMW'.includes(ch)) return 0.86;
  if ('ABCDEFGHJKLMNOPQRSTUVWXYZ'.includes(ch)) return 0.68;
  if (/[0-9]/.test(ch)) return 0.56;
  return 0.52;
}

function textWidth(text: string, size: number): number {
  let width = 0;
  for (const ch of text) {
    width += charWidth(ch);
  }
  return width * size;
}

function wrapText(text: string, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';

  for (let word of words) {
    // Palabras más anchas que la línea (URLs): se parten.
    while (word && textWidth(word, size) > maxWidth) {
      let cut = Math.max(1, Math.floor((word.length * maxWidth) / textWidth(word, size)));
      const head = word.slice(0, cut);
      if (line) {
        lines.push(line);
        line = '';
      }
      lines.push(head);
      word = word.slice(cut);
    }
    if (!word) {
      continue;
    }
    const candidate = line ? `${line} ${word}` : word;
    if (textWidth(candidate, size) <= maxWidth) {
      line = candidate;
    } else {
      if (line) {
        lines.push(line);
      }
      line = word;
    }
  }
  if (line) {
    lines.push(line);
  }
  return lines.length ? lines : [''];
}

function plainInline(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 ($2)')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}

const MONTHS_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function dateLabel(iso: string, language: 'es' | 'en'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const months = language === 'es' ? MONTHS_ES : MONTHS_EN;
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = months[date.getUTCMonth()] ?? '';
  const year = date.getUTCFullYear();
  return language === 'es' ? `${day} de ${month} de ${year}` : `${day} ${month} ${year}`;
}

interface TextOptions {
  font?: string;
  size?: number;
  color?: string;
  x?: number;
  width?: number;
  leading?: number;
}

class Layout {
  pages: string[][] = [[]];
  y = TOP;

  private get current(): string[] {
    return this.pages[this.pages.length - 1];
  }

  newPage(): void {
    this.pages.push([]);
    this.y = TOP;
  }

  private ensure(height: number): void {
    if (this.y - height < BOTTOM) {
      this.newPage();
    }
  }

  text(value: string, options: TextOptions = {}): void {
    const font = options.font ?? FONT_REGULAR;
    const size = options.size ?? 10.5;
    const color = options.color ?? '0 0 0';
    const x = options.x ?? MARGIN;
    const width = options.width ?? CONTENT_WIDTH - (x - MARGIN);
    const leading = options.leading ?? size * 1.42;
    for (const line of wrapText(plainInline(value), size, width)) {
      this.ensure(leading);
      this.current.push(
        `${color} rg BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${this.y.toFixed(
          2,
        )} Tm (${pdfEscape(line)}) Tj ET`,
      );
      this.y -= leading;
    }
  }

  space(height: number): void {
    this.y -= height;
    if (this.y < BOTTOM) {
      this.newPage();
    }
  }

  rule(): void {
    this.ensure(10);
    this.current.push(
      `0.7 w 0.82 0.79 0.73 RG ${MARGIN} ${this.y.toFixed(2)} m ${(
        PAGE_WIDTH - MARGIN
      ).toFixed(2)} ${this.y.toFixed(2)} l S`,
    );
    this.y -= 12;
  }
}

function cover(layout: Layout, document: ExportDocument): void {
  const language = document.language;
  const isReport = document.mode === 'report';
  const kicker = isReport
    ? language === 'es'
      ? 'ATALAYA · INFORME DE INVESTIGACIÓN'
      : 'ATALAYA · RESEARCH REPORT'
    : language === 'es'
      ? 'ATALAYA · INVESTIGACIÓN'
      : 'ATALAYA · RESEARCH';
  const date = dateLabel(document.createdAt, language);

  if (isReport) {
    layout.space(170);
  }
  layout.text(kicker, { font: FONT_BOLD, size: 8, color: '0.37 0.35 0.32' });
  layout.space(6);
  layout.text(document.title, {
    font: FONT_BOLD,
    size: isReport ? 26 : 20,
    color: '0.48 0.35 0.13',
    leading: isReport ? 33 : 26,
  });
  layout.space(8);
  layout.text(document.question, {
    font: FONT_ITALIC,
    size: isReport ? 12 : 11,
    color: '0.37 0.35 0.32',
    leading: 17,
  });
  layout.space(10);
  const meta = [
    date,
    isReport
      ? `${reportHeadings(document.markdown).length} ${
          language === 'es' ? 'secciones' : 'sections'
        }`
      : '',
    `${document.sources.length} ${language === 'es' ? 'fuentes' : 'sources'}`,
  ]
    .filter(Boolean)
    .join(' · ');
  layout.text(meta, { size: 8.5, color: '0.37 0.35 0.32' });

  if (!isReport) {
    layout.space(10);
    layout.rule();
    layout.text(language === 'es' ? 'PREGUNTA' : 'QUESTION', {
      font: FONT_BOLD,
      size: 8,
      color: '0.37 0.35 0.32',
    });
    layout.space(2);
    layout.text(document.question, { font: FONT_ITALIC, size: 11, leading: 16 });
  }

  layout.newPage();
}

function tableOfContents(layout: Layout, document: ExportDocument): void {
  const headings = reportHeadings(document.markdown);
  if (document.mode !== 'report' || headings.length === 0) {
    return;
  }
  const language = document.language;
  layout.text(language === 'es' ? 'ÍNDICE' : 'CONTENTS', {
    font: FONT_BOLD,
    size: 8,
    color: '0.37 0.35 0.32',
  });
  layout.space(10);
  headings.forEach((title, index) => {
    layout.text(`${index + 1}.  ${title}`, { size: 11, leading: 20 });
  });
  layout.text(language === 'es' ? 'Bibliografía' : 'Bibliography', {
    size: 11,
    leading: 20,
  });
  layout.newPage();
}

function body(layout: Layout, markdown: string): void {
  for (const block of parseBlocks(markdown)) {
    switch (block.kind) {
      case 'heading': {
        const size = block.level === 1 ? 17 : block.level === 2 ? 13.5 : 11.5;
        layout.space(block.level === 1 ? 12 : 9);
        layout.text(block.text, {
          font: FONT_BOLD,
          size,
          color: '0.48 0.35 0.13',
          leading: size * 1.5,
        });
        layout.space(3);
        break;
      }
      case 'paragraph':
        layout.text(block.text, { size: 10.5, leading: 15 });
        layout.space(6);
        break;
      case 'bullets':
        for (const item of block.items) {
          layout.text(`•  ${item}`, {
            size: 10.5,
            x: MARGIN + 12,
            width: CONTENT_WIDTH - 12,
            leading: 15,
          });
        }
        layout.space(4);
        break;
      case 'ordered':
        block.items.forEach((item, index) => {
          layout.text(`${index + 1}.  ${item}`, {
            size: 10.5,
            x: MARGIN + 12,
            width: CONTENT_WIDTH - 12,
            leading: 15,
          });
        });
        layout.space(4);
        break;
      case 'quote':
        layout.text(block.text, {
          font: FONT_ITALIC,
          size: 10.5,
          color: '0.37 0.35 0.32',
          leading: 15,
        });
        layout.space(4);
        break;
      case 'rule':
        layout.rule();
        break;
    }
  }
}

function tail(layout: Layout, document: ExportDocument): void {
  const language = document.language;

  if (document.limitations.length > 0) {
    layout.space(8);
    layout.text(language === 'es' ? 'LIMITACIONES' : 'LIMITATIONS', {
      font: FONT_BOLD,
      size: 8,
      color: '0.37 0.35 0.32',
    });
    layout.space(3);
    for (const item of document.limitations) {
      layout.text(`•  ${item}`, {
        size: 9.5,
        x: MARGIN + 12,
        width: CONTENT_WIDTH - 12,
        leading: 14,
        color: '0.37 0.35 0.32',
      });
    }
  }

  if (document.sources.length > 0) {
    layout.space(12);
    layout.text(
      document.mode === 'report'
        ? language === 'es'
          ? 'BIBLIOGRAFÍA'
          : 'BIBLIOGRAPHY'
        : language === 'es'
          ? 'FUENTES'
          : 'SOURCES',
      { font: FONT_BOLD, size: 8, color: '0.37 0.35 0.32' },
    );
    layout.space(4);
    const sources = document.sources.slice().sort((a, b) => a.n - b.n);
    for (const source of sources) {
      const label = source.doc_index
        ? `[D${source.doc_index} pág. ${source.page ?? '—'}]`
        : `[${source.n}]`;
      const detail = source.doc_index
        ? source.title
        : `${source.title} — ${source.url}`;
      layout.text(`${label} ${detail}`, { size: 9, leading: 13 });
    }
  }

  layout.space(12);
  layout.text(
    `${language === 'es' ? 'Generado con Atalaya' : 'Generated with Atalaya'}${
      dateLabel(document.createdAt, language)
        ? ` · ${dateLabel(document.createdAt, language)}`
        : ''
    }`,
    { size: 8, color: '0.37 0.35 0.32' },
  );
}

function pageNumbers(layout: Layout): void {
  layout.pages.forEach((ops, index) => {
    if (index === 0) {
      return;
    }
    ops.push(
      `0.37 0.35 0.32 rg BT /F1 8 Tf 1 0 0 1 ${(PAGE_WIDTH / 2 - 3).toFixed(
        2,
      )} 26 Tm (${index + 1}) Tj ET`,
    );
  });
}

/** CMap que permite copiar y buscar los acentos (no solo verlos). */
function toUnicodeCMap(): string {
  const specials: [number, string][] = [
    [0x80, '20AC'],
    [0x82, '201A'],
    [0x83, '0192'],
    [0x84, '201E'],
    [0x85, '2026'],
    [0x86, '2020'],
    [0x87, '2021'],
    [0x88, '02C6'],
    [0x89, '2030'],
    [0x8a, '0160'],
    [0x8b, '2039'],
    [0x8c, '0152'],
    [0x8e, '017D'],
    [0x91, '2018'],
    [0x92, '2019'],
    [0x93, '201C'],
    [0x94, '201D'],
    [0x95, '2022'],
    [0x96, '2013'],
    [0x97, '2014'],
    [0x98, '02DC'],
    [0x99, '2122'],
    [0x9a, '0161'],
    [0x9b, '203A'],
    [0x9c, '0153'],
    [0x9e, '017E'],
    [0x9f, '0178'],
  ];
  const hex = (value: number) => value.toString(16).toUpperCase().padStart(2, '0');
  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CMapName /WinAnsi-UTF16 def
/CMapType 2 def
1 begincodespacerange
<00> <FF>
endcodespacerange
2 beginbfrange
<20> <7E> <0020>
<A0> <FF> <00A0>
endbfrange
${specials.length} beginbfchar
${specials.map(([code, unicode]) => `<${hex(code)}> <${unicode}>`).join('\n')}
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
}

/** Serializa las páginas a un PDF 1.4 válido (WinAnsi, Helvetica). */
function serialize(pages: string[][]): Uint8Array {
  const count = pages.length;
  const pageObjStart = 3;
  const contentObjStart = pageObjStart + count;
  const font1 = contentObjStart + count;
  const font2 = font1 + 1;
  const font3 = font2 + 1;
  const toUnicode = font3 + 1;

  const objects: string[] = [];
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  const kids = Array.from({ length: count }, (_, index) => `${pageObjStart + index} 0 R`).join(
    ' ',
  );
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${count} >>`);

  pages.forEach((ops, index) => {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH.toFixed(
        2,
      )} ${PAGE_HEIGHT.toFixed(
        2,
      )}] /Resources << /Font << /F1 ${font1} 0 R /F2 ${font2} 0 R /F3 ${font3} 0 R >> >> /Contents ${
        contentObjStart + index
      } 0 R >>`,
    );
  });

  pages.forEach((ops) => {
    const stream = ops.join('\n');
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });

  objects.push(
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding /ToUnicode ${toUnicode} 0 R >>`,
  );
  objects.push(
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding /ToUnicode ${toUnicode} 0 R >>`,
  );
  objects.push(
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding /ToUnicode ${toUnicode} 0 R >>`,
  );
  const cmap = toUnicodeCMap();
  objects.push(`<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream`);

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let index = 0; index < pdf.length; index += 1) {
    bytes[index] = pdf.charCodeAt(index) & 0xff;
  }
  return bytes;
}

export function buildPdfBytes(document: ExportDocument): Uint8Array {
  const layout = new Layout();
  cover(layout, document);
  tableOfContents(layout, document);

  const markdown =
    document.mode === 'report' ? stripLeadingH1(document.markdown) : document.markdown;
  body(layout, markdown);
  tail(layout, document);
  pageNumbers(layout);

  return serialize(layout.pages);
}
