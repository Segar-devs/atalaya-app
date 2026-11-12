/**
 * Pruebas locales sin red y sin dispositivo.
 *
 * Cubre lo que rompe en silencio: el parser de Markdown, la división del
 * streaming, el documento exportable (HTML del PDF) y el .docx generado en el
 * teléfono, que debe ser un ZIP OOXML válido.
 *
 * Uso: npx tsx scripts/test-local.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';

import { buildDocxBytes } from '../src/lib/docx';
import { sanitizeDocCitations } from '../src/lib/doc-citations';
import { docSearchTerms, ftsQuery } from '../src/lib/doc-search';
import {
  documentFromResult,
  documentHtml,
  fileBase,
  reportHeadings,
  type ExportDocument,
} from '../src/lib/export-document';
import { cacheAge, confidenceShort, formatUsd, trimText } from '../src/lib/format';
import {
  citationNumbers,
  parseBlocks,
  parseInline,
  splitStreamText,
} from '../src/lib/markdown';
import { POLICIES } from '../src/lib/engine/policies';
import { verifyNumerals } from '../src/lib/engine/verify';
import type { EngineSource } from '../src/lib/engine/types';
import { buildPdfBytes } from '../src/lib/pdf-export';
import type { ApiSource, ResearchResult } from '../src/lib/types';

let passed = 0;
const failures: string[] = [];

function check(name: string, run: () => void): void {
  try {
    run();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (error) {
    failures.push(`${name} → ${(error as Error).message}`);
    console.log(`  FAIL ${name}`);
    console.log(`       ${(error as Error).message}`);
  }
}

function eq<T>(actual: T, expected: T, label = ''): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error(`${label} esperado ${e}, recibido ${a}`);
  }
}

function ok(value: unknown, label: string): void {
  if (!value) {
    throw new Error(label);
  }
}

const MARKDOWN = `## QUIC en una frase

QUIC es un transporte **multiplexado** sobre UDP [1], definido en el RFC 9000 [2].
Ver también [la guía](https://example.org/guia).

### Por qué UDP

- Evita el bloqueo de cabeza de línea de TCP [1]
- Permite cifrado nativo
- Usa \`connection IDs\` [12]

1. Menos latencia
2. Mejor movilidad

> Es la base de HTTP/3.

---

Cierre con *cursiva* y [3].
`;

const SOURCES: ApiSource[] = [
  {
    n: 1,
    id: 'a',
    url: 'https://www.rfc-editor.org/rfc/rfc9000.html',
    title: 'RFC 9000 — QUIC: A UDP-Based Multiplexed Transport',
    domain: 'rfc-editor.org',
    published: null,
    authority: 4,
    rerank: 2.4,
    excerpt: '',
    fetched: true,
    is_pdf: false,
  },
  {
    n: 2,
    id: 'b',
    url: 'https://example.org/quic.pdf',
    title: 'QUIC frente a TCP <análisis> & datos',
    domain: 'example.org',
    published: null,
    authority: 3,
    rerank: 2.0,
    excerpt: '',
    fetched: true,
    is_pdf: true,
  },
  {
    n: 12,
    id: 'c',
    url: 'https://example.net/ids',
    title: 'Connection IDs',
    domain: 'example.net',
    published: null,
    authority: 2,
    rerank: 1.8,
    excerpt: '',
    fetched: false,
    is_pdf: false,
  },
  {
    n: 3,
    id: 'd',
    url: 'https://example.com/http3',
    title: 'HTTP/3 sobre QUIC',
    domain: 'example.com',
    published: null,
    authority: 3,
    rerank: 2.1,
    excerpt: '',
    fetched: true,
    is_pdf: false,
  },
];

const DOCUMENT: ExportDocument = {
  title: 'Qué es QUIC & por qué usa UDP <script>alert(1)</script>',
  question: '¿Qué es QUIC y por qué usa UDP en lugar de TCP?',
  markdown: MARKDOWN,
  sources: SOURCES,
  confidence: 'alta',
  limitations: ['Solo se revisaron tres fuentes.'],
  mode: 'deep',
  language: 'es',
  createdAt: '2026-10-30T12:00:00.000Z',
};

console.log('\nParser de Markdown');

check('detecta títulos, párrafos, listas, cita y regla', () => {
  const blocks = parseBlocks(MARKDOWN);
  eq(
    blocks.map((block) => block.kind),
    [
      'heading',
      'paragraph',
      'heading',
      'bullets',
      'ordered',
      'quote',
      'rule',
      'paragraph',
    ],
  );
});

check('respeta el nivel de los títulos', () => {
  const headings = parseBlocks(MARKDOWN).filter((block) => block.kind === 'heading');
  eq(headings.map((block) => (block.kind === 'heading' ? block.level : 0)), [2, 3]);
});

check('une líneas consecutivas en un solo párrafo', () => {
  const first = parseBlocks('Una línea\ny otra línea del mismo párrafo.');
  eq(first.length, 1);
  ok(
    first[0].kind === 'paragraph' && first[0].text.includes('otra línea'),
    'las dos líneas deben quedar en el mismo párrafo',
  );
});

check('separa las viñetas de una lista numerada', () => {
  const blocks = parseBlocks(MARKDOWN);
  const bullets = blocks.find((block) => block.kind === 'bullets');
  const ordered = blocks.find((block) => block.kind === 'ordered');
  ok(bullets?.kind === 'bullets' && bullets.items.length === 3, 'esperaba 3 viñetas');
  ok(ordered?.kind === 'ordered' && ordered.items.length === 2, 'esperaba 2 pasos');
});

check('los acentos y símbolos sobreviven al parseo', () => {
  const [block] = parseBlocks('### Por qué UDP\n');
  ok(block.kind === 'heading' && block.text === 'Por qué UDP', 'el título debe conservar «é»');
});

check('reconoce negrita, cursiva, código, enlace y cita', () => {
  const tokens = parseInline(
    '**fuerte** *suave* `code` [texto](https://example.org) y [12]',
  );
  eq(
    tokens.map((token) => token.kind),
    ['bold', 'text', 'italic', 'text', 'code', 'text', 'link', 'text', 'citation'],
  );
});

check('una cita de dos cifras no se parte', () => {
  const tokens = parseInline('ver [12] al final');
  const citation = tokens.find((token) => token.kind === 'citation');
  ok(citation?.kind === 'citation' && citation.n === 12, 'la cita debe ser 12');
});

check('reconoce una cita de documento con su página', () => {
  const tokens = parseInline('La norma lo exige [D1 pág. 12].');
  eq(
    tokens.map((token) => token.kind),
    ['text', 'docCitation', 'text'],
  );
  const citation = tokens[1];
  ok(
    citation.kind === 'docCitation' &&
      citation.doc === 1 &&
      citation.page === 12,
    'esperaba D1 pág. 12',
  );
});

check('una cita de documento sin página no se confunde con la numérica', () => {
  const tokens = parseInline('Ver [D2] y [3].');
  eq(
    tokens.map((token) => token.kind),
    ['text', 'docCitation', 'text', 'citation', 'text'],
  );
});

check('sanitiza citas de documentos y descarta páginas inventadas', () => {
  const result = sanitizeDocCitations(
    'A [D1 pág. 2], B [D1 p. 9], C [D2 pág. 4], D [D7 pág. 1].',
    [
      { doc: 1, page: 2 },
      { doc: 1, page: 3 },
      { doc: 2, page: 4 },
    ],
  );
  eq(result.markdown, 'A [D1 pág. 2], B, C [D2 pág. 4], D.');
  eq(result.used, [
    { doc: 1, page: 2 },
    { doc: 2, page: 4 },
  ]);
  eq(result.removed, 2);
});

check('una cita sin página se resuelve a la primera del documento', () => {
  const result = sanitizeDocCitations('Según [D1].', [
    { doc: 1, page: 5 },
    { doc: 1, page: 8 },
  ]);
  eq(result.markdown, 'Según [D1 pág. 5].');
});

check('las palabras vacías no ensucian la búsqueda en documentos', () => {
  eq(docSearchTerms('¿Qué es la administración pública y cuáles son sus ramas?'), [
    'administración',
    'pública',
    'ramas',
  ]);
  eq(ftsQuery('¿Qué es la administración pública?'), '"administración" OR "pública"');
});

check('extrae las citas usadas sin repetir y ordenadas', () => {
  eq(citationNumbers(MARKDOWN), [1, 2, 3, 12]);
});

check('las citas del texto existen entre las fuentes', () => {
  const used = citationNumbers(MARKDOWN);
  const available = new Set(SOURCES.map((source) => source.n));
  const missing = used.filter((n) => !available.has(n));
  eq(missing, []);
});

console.log('\nDivisión del streaming');

check('separa el último párrafo del bloque cerrado', () => {
  const [head, tail] = splitStreamText('Párrafo uno.\n\nPárrafo dos a medias');
  eq(head, 'Párrafo uno.');
  ok(tail.includes('Párrafo dos'), 'la cola debe llevar el último párrafo');
});

check('un texto de un solo párrafo va entero a la cola', () => {
  const [head, tail] = splitStreamText('Solo una línea');
  eq(head, '');
  eq(tail, 'Solo una línea');
});

check('partir el texto no pierde bloques', () => {
  const [head, tail] = splitStreamText(MARKDOWN);
  const whole = parseBlocks(MARKDOWN).length;
  const parts = parseBlocks(head).length + parseBlocks(tail).length;
  ok(
    parts >= whole - 1 && parts <= whole + 1,
    `bloques: entero ${whole}, partido ${parts}`,
  );
});

check('cada prefijo del streaming se parsea sin lanzar', () => {
  for (let index = 0; index <= MARKDOWN.length; index += 1) {
    const partial = MARKDOWN.slice(0, index);
    const [head, tail] = splitStreamText(partial);
    parseBlocks(head);
    parseBlocks(tail);
  }
});

console.log('\nDocumento exportable');

check('el título sale del primer titular', () => {
  const result = {
    question: 'Pregunta de reserva',
    answer: { markdown: '# Título real\n\nCuerpo', confidence: 'alta', limitations: [] },
    sources: SOURCES,
    mode: 'deep',
    created_at: '2026-10-30T12:00:00.000Z',
  } as unknown as ResearchResult;
  eq(documentFromResult(result, 'es').title, 'Título real');
});

check('el título cae en la pregunta si no hay titular', () => {
  const result = {
    question: '¿Pregunta de reserva?',
    answer: { markdown: 'Cuerpo sin titular', confidence: 'alta', limitations: [] },
    sources: SOURCES,
    mode: 'deep',
    created_at: '2026-10-30T12:00:00.000Z',
  } as unknown as ResearchResult;
  eq(documentFromResult(result, 'es').title, '¿Pregunta de reserva?');
});

check('el nombre del archivo quita acentos y símbolos', () => {
  const base = fileBase(DOCUMENT);
  ok(/^atalaya-[a-z0-9-]+-20261030$/.test(base), `nombre inesperado: ${base}`);
  ok(!/[^a-z0-9-]/.test(base), `caracteres peligrosos en el nombre: ${base}`);
  ok(base.length <= 90, `nombre demasiado largo: ${base.length}`);
});

check('una fecha inválida no rompe el nombre del archivo', () => {
  const base = fileBase({ ...DOCUMENT, createdAt: 'no-es-una-fecha' });
  ok(/^atalaya-[a-z0-9-]+-\d{8}$/.test(base), `nombre inesperado: ${base}`);
});

check('el HTML del PDF escapa el contenido peligroso', () => {
  const html = documentHtml(DOCUMENT);
  ok(!html.includes('<script>alert(1)</script>'), 'etiqueta sin escapar');
  ok(html.includes('&lt;script&gt;'), 'esperaba la etiqueta escapada');
  ok(!/&(?!amp;|lt;|gt;|quot;|apos;|#)/.test(html), 'hay un & sin escapar');
});

check('el HTML lleva título, pregunta, fuentes y limitaciones', () => {
  const html = documentHtml(DOCUMENT);
  ok(html.includes('QUIC en una frase'), 'falta el Markdown convertido');
  ok(html.includes('¿Qué es QUIC'), 'falta la pregunta');
  ok(html.includes('RFC 9000'), 'falta la fuente 1');
  ok(html.includes('class="pdf"'), 'las fuentes PDF deben marcarse');
  ok(html.includes('Solo se revisaron tres fuentes.'), 'faltan las limitaciones');
  ok(html.includes('lang="es"'), 'falta el idioma');
});

check('las citas se convierten en marcas del PDF', () => {
  const html = documentHtml(DOCUMENT);
  const marks = html.match(/class="cite"/g) ?? [];
  ok(marks.length >= 4, `esperaba al menos 4 citas, hay ${marks.length}`);
});

check('el PDF conserva las citas de documentos y su página', () => {
  const doc: ExportDocument = {
    ...DOCUMENT,
    markdown: '## Definición\n\nLa administración es pública [D1 pág. 2].',
    sources: [
      {
        ...SOURCES[0],
        n: 1,
        url: 'doc://abc#pagina=2',
        title: 'Apuntes.pdf',
        doc_index: 1,
        page: 2,
      },
    ],
  };
  const html = documentHtml(doc);
  ok(html.includes('[D1 pág. 2]'), 'la cita debe aparecer en el PDF');
  ok(html.includes('Apuntes.pdf'), 'falta el documento en la bibliografía');
  ok(!html.includes('doc://abc'), 'no debe enlazar un esquema interno');
});

check('el índice del informe quita la numeración duplicada', () => {
  eq(reportHeadings('## 1. Uno\n## 2. Dos'), ['Uno', 'Dos']);
});

check('el PDF del informe lleva portada, índice y bibliografía', () => {
  const doc: ExportDocument = {
    ...DOCUMENT,
    mode: 'report',
    title: 'Informe de prueba',
    markdown: '# Informe de prueba\n\n## 1. Uno\n\nTexto con cita [1].\n\n## 2. Dos\n\nMás texto [1].',
    sources: [SOURCES[0]],
  };
  const html = documentHtml(doc);
  ok(html.includes('class="cover"'), 'falta la portada');
  ok(html.includes('class="toc"'), 'falta el índice');
  ok(html.includes('Bibliografía'), 'falta la bibliografía');
  ok(!html.includes('<h2>1. 1.'), 'el índice no debe duplicar el número');
  ok(!html.includes('# Informe de prueba'), 'no debe quedar el H1 del Markdown');
  ok(!documentHtml(DOCUMENT).includes('class="cover"'), 'un informe normal no lleva portada');
});

check('el HTML no deja Markdown sin convertir', () => {
  const html = documentHtml(DOCUMENT);
  ok(!html.includes('## '), 'quedan almohadillas de título');
  ok(!html.includes('**'), 'queda negrita sin convertir');
  ok(!/\]\(https?:/.test(html), 'queda un enlace en Markdown');
});

check('Word y PDF comparten título y fecha', () => {
  const html = documentHtml(DOCUMENT);
  ok(html.includes('30 de octubre de 2026'), 'falta la fecha en español');
  ok(html.includes('Confianza: alta'), 'falta la confianza');
});

check('el Word del informe lleva portada, índice y salto de página', () => {
  const bytes = buildDocxBytes({
    ...DOCUMENT,
    mode: 'report',
    title: 'Informe de prueba',
    markdown: '# Informe de prueba\n\n## 1. Uno\n\nTexto [1].\n\n## 2. Dos\n\nMás texto [1].',
    sources: [SOURCES[0]],
  });
  const xml = strFromU8(unzipSync(bytes)['word/document.xml']);
  ok(xml.includes('w:br w:type="page"'), 'faltan los saltos de página');
  ok(xml.includes('Índice'), 'falta el índice');
  ok(xml.includes('Bibliografía'), 'falta la bibliografía');
  ok(xml.includes('Informe de prueba'), 'falta el título');
});

console.log('\nDOCX en el dispositivo');

const bytes = buildDocxBytes(DOCUMENT);

check('empieza con la firma de un ZIP', () => {
  eq([...bytes.slice(0, 2)], [0x50, 0x4b]);
});

check('contiene las partes obligatorias de OOXML', () => {
  const files = unzipSync(bytes);
  for (const part of [
    '[Content_Types].xml',
    '_rels/.rels',
    'word/document.xml',
    'word/_rels/document.xml.rels',
    'word/styles.xml',
    'docProps/core.xml',
  ]) {
    ok(files[part], `falta ${part}`);
  }
});

check('document.xml está bien formado y equilibrado', () => {
  const files = unzipSync(bytes);
  const xml = strFromU8(files['word/document.xml']);
  ok(xml.startsWith('<?xml'), 'falta la declaración XML');
  ok(xml.includes('<w:document'), 'falta el elemento raíz');
  ok(xml.trimEnd().endsWith('</w:document>'), 'no cierra el documento');

  const stack: string[] = [];
  for (const match of xml.matchAll(/<(\/?)([A-Za-z0-9:._-]+)[^>]*?(\/?)>/g)) {
    const [, closing, name, selfClosing] = match;
    if (selfClosing || name.startsWith('?')) {
      continue;
    }
    if (closing) {
      const last = stack.pop();
      if (last !== name) {
        throw new Error(`cierre inesperado </${name}>, esperaba </${last}>`);
      }
    } else {
      stack.push(name);
    }
  }
  eq(stack, [], 'quedan etiquetas sin cerrar');
});

check('el texto del documento está escapado', () => {
  const files = unzipSync(bytes);
  const xml = strFromU8(files['word/document.xml']);
  ok(!xml.includes('<script>'), 'etiqueta sin escapar');
  ok(xml.includes('&lt;script&gt;'), 'esperaba la etiqueta escapada');
  ok(!/&(?!amp;|lt;|gt;|quot;|apos;|#)/.test(xml), 'hay un & sin escapar');
});

check('conserva el contenido y las fuentes', () => {
  const files = unzipSync(bytes);
  const xml = strFromU8(files['word/document.xml']);
  for (const needle of ['QUIC en una frase', 'Por qué UDP', 'RFC 9000', '[12]']) {
    ok(xml.includes(needle) || xml.includes(needle.replace(/&/g, '&amp;')), `falta ${needle}`);
  }
});

check('cada párrafo es un w:p', () => {
  const files = unzipSync(bytes);
  const xml = strFromU8(files['word/document.xml']);
  const paragraphs = xml.match(/<w:p>/g) ?? [];
  ok(paragraphs.length >= 8, `esperaba varios párrafos, hay ${paragraphs.length}`);
});

console.log('\nFormato');

check('los importes usan coma decimal en español', () => {
  const es = formatUsd(0.011, 'es');
  ok(es.includes('0,011') || es.includes('0,01'), `recibido ${es}`);
});

check('el gasto pequeño conserva precisión', () => {
  ok(formatUsd(0.0042, 'es').includes('0,0042'), 'debería mostrar 4 decimales');
});

check('los importes grandes se redondean a dos decimales', () => {
  ok(formatUsd(12.3456, 'en').includes('12.35'), 'debería mostrar 12.35');
});

check('un valor inválido no rompe la interfaz', () => {
  eq(formatUsd(Number.NaN, 'es'), '—');
});

check('la confianza se puede leer sin color', () => {
  eq(confidenceShort('alta', 'es'), 'Alta');
  eq(confidenceShort('baja', 'en'), 'Low');
});

check('el texto largo se recorta con elipsis', () => {
  const out = trimText('a'.repeat(300), 40);
  eq(out.length, 40);
  ok(out.endsWith('…'), 'debe terminar en elipsis');
});

check('la antigüedad de la caché se lee en lenguaje natural', () => {
  ok(cacheAge(30, 'es').includes('segundos'), cacheAge(30, 'es'));
  ok(cacheAge(300, 'es').includes('5 min'), cacheAge(300, 'es'));
  ok(cacheAge(7200, 'es').includes('2 h'), cacheAge(7200, 'es'));
});

console.log('\nPDF propio (sin WebView)');

function pdfText(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('latin1');
}

check('el PDF empieza con la firma y termina en EOF', () => {
  const bytes = buildPdfBytes(DOCUMENT);
  const text = pdfText(bytes);
  ok(text.startsWith('%PDF-1.4'), 'falta la firma PDF');
  ok(text.trimEnd().endsWith('%%EOF'), 'falta %%EOF');
});

check('la tabla xref apunta a la sección real', () => {
  const text = pdfText(buildPdfBytes(DOCUMENT));
  const match = /startxref\s+(\d+)/.exec(text);
  ok(match, 'falta startxref');
  ok(text.slice(Number(match![1]), Number(match![1]) + 4) === 'xref', 'xref mal posicionada');
});

check('el PDF tiene catálogo, páginas y fuentes WinAnsi', () => {
  const text = pdfText(buildPdfBytes(DOCUMENT));
  ok(text.includes('/Type /Catalog'), 'falta catálogo');
  ok(text.includes('/Type /Pages'), 'faltan páginas');
  ok(text.includes('/BaseFont /Helvetica'), 'falta Helvetica');
  ok(text.includes('/WinAnsiEncoding'), 'falta WinAnsi');
});

check('el PDF conserva acentos y el contenido', () => {
  const text = pdfText(
    buildPdfBytes({
      ...DOCUMENT,
      markdown: '## Administración pública\n\nEl **Estado** y la [1] educación.',
    }),
  );
  ok(text.includes('Administración pública'), 'falta el título con acentos');
  ok(text.includes('Estado'), 'falta el contenido');
});

check('el PDF del informe lleva portada, índice y bibliografía', () => {
  const text = pdfText(
    buildPdfBytes({
      ...DOCUMENT,
      mode: 'report',
      title: 'Informe de prueba',
      markdown:
        '# Informe de prueba\n\n## 1. Uno\n\nTexto [1].\n\n## 2. Dos\n\nMás [1].',
      sources: [SOURCES[0]],
    }),
  );
  ok(text.includes('ÍNDICE'), 'falta el índice');
  ok(text.includes('BIBLIOGRAFÍA'), 'falta la bibliografía');
  ok(text.includes('Informe de prueba'), 'falta el título');
});

console.log('\nVerificación determinista (antihallucinación)');

function engineSource(n: number, content: string): EngineSource {
  return {
    n,
    id: `s${n}`,
    url: `https://example.org/${n}`,
    title: `Fuente ${n}`,
    domain: 'example.org',
    published: null,
    authority: 3,
    rerank: 2.0,
    excerpt: content.slice(0, 400),
    fetched: true,
    is_pdf: false,
    content,
  };
}

check('una cifra presente en una fuente no se marca sin respaldo', () => {
  const report = verifyNumerals('Se publicó en 2021 [1].', [
    engineSource(1, 'La especificación se publicó en 2021.'),
  ]);
  eq(report.unsupported, []);
  eq(report.numerals.map((numeral) => numeral.raw), ['2021']);
});

check('una cifra ausente en todas las fuentes se marca sin respaldo', () => {
  const report = verifyNumerals('Se estandarizó en 1995.', [
    engineSource(1, 'La especificación se publicó en 2021.'),
  ]);
  eq(report.unsupported.map((numeral) => numeral.raw), ['1995']);
  eq(report.unsupported[0].sourceCount, 0);
});

check('los separadores de miles no confunden (1,234 vs 1.234)', () => {
  const report = verifyNumerals('El coste fue 1,234 dólares.', [
    engineSource(1, 'El coste fue 1.234 dólares.'),
  ]);
  eq(report.unsupported, []);
});

check('un porcentaje se verifica aunque la fuente lo escriba con palabra', () => {
  const report = verifyNumerals('Un 54% de los casos.', [
    engineSource(1, 'En 54 por ciento de los casos.'),
  ]);
  eq(report.unsupported, []);
});

check('una cifra de una sola fuente se marca como no corroborada', () => {
  const report = verifyNumerals('Creció un 7% anual [1].', [
    engineSource(1, 'El valor creció un 7% anual.'),
    engineSource(2, 'El valor se mantuvo estable durante todo el periodo.'),
  ]);
  eq(report.unsupported, []);
  eq(report.singleSource.map((numeral) => numeral.raw), ['7%']);
});

check('las citas y los números de título no se auditan como cifras', () => {
  const report = verifyNumerals('## 1. Introducción\n\nTexto con cita [1].', [
    engineSource(1, 'Una fuente con contenido suficiente para respaldar la afirmación principal.'),
  ]);
  eq(report.unsupported, []);
});

check('marca las citas a fuentes con contenido parcial', () => {
  const report = verifyNumerals('Afirmación [1] y otra [2].', [
    engineSource(1, 'contenido corto'),
    engineSource(2, 'contenido '.repeat(200)),
  ]);
  eq(report.weakCitations, [1]);
});

check('las citas de documento no generan cifras falsas', () => {
  const report = verifyNumerals('La norma lo exige [D1 pág. 12].', [
    engineSource(1, 'La norma lo exige en su artículo doce.'),
  ]);
  eq(report.unsupported, []);
});

check('una cifra que viene en la pregunta no se marca como inventada', () => {
  const report = verifyNumerals(
    'En 2025 consumió 415 TWh.',
    [engineSource(1, 'El consumo fue de 415 teravatios hora.')],
    { context: '¿Cuánto consumió un centro de datos en 2025?' },
  );
  eq(report.unsupported, []);
  eq(report.numerals.map((numeral) => numeral.raw), ['415']);
});

check('una cifra que solo está en el excerpt también cuenta como respaldada', () => {
  const source: EngineSource = {
    ...engineSource(1, ''),
    excerpt: 'La cifra oficial fue de 415 teravatios hora en el informe.',
  };
  const report = verifyNumerals('Consumió 415 TWh [1].', [source]);
  eq(report.unsupported, []);
});

console.log('\nPolíticas del motor');

check('el modo rápido no audita y el profundo sí', () => {
  eq(POLICIES.quick.audit, false);
  eq(POLICIES.deep.audit, true);
  eq(POLICIES.deep.reaudit, true);
});

check('académico exige autoridad y usa el modelo grande', () => {
  ok(POLICIES.academic.minAuthority >= 2, 'debe exigir autoridad');
  eq(POLICIES.academic.model, 'deepseek-v4-pro');
  ok(
    POLICIES.academic.querySuffix === '',
    'académico no debe restringir la búsqueda con site: (deja el tema sin fuentes)',
  );
});

check('noticias limita por fecha y rápido es el más barato', () => {
  eq(POLICIES.news.recencyDays, 7);
  ok(
    POLICIES.quick.maxOutputTokens < POLICIES.deep.maxOutputTokens,
    'rápido debe pedir menos tokens',
  );
});

check('cada modo puede responder con al menos una fuente', () => {
  for (const [mode, policy] of Object.entries(POLICIES)) {
    ok(policy.minSources >= 1, `${mode} sin fuentes mínimas`);
    ok(policy.sourceBudget >= policy.minSources, `${mode} presupuesto insuficiente`);
  }
});

// Deja los artefactos para revisarlos a mano (abrir el .docx en Word).
mkdirSync('evals', { recursive: true });
writeFileSync('evals/muestra.docx', bytes);
writeFileSync('evals/muestra.pdf', buildPdfBytes(DOCUMENT));
writeFileSync('evals/muestra.html', documentHtml(DOCUMENT), 'utf8');
console.log('\nArtefactos: evals/muestra.docx, evals/muestra.pdf, evals/muestra.html');

console.log(`\n${passed} pruebas correctas, ${failures.length} fallos`);
if (failures.length > 0) {
  for (const failure of failures) {
    console.log(`  - ${failure}`);
  }
  process.exit(1);
}
