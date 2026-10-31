/**
 * Parser de Markdown de Atalaya. Sin dependencias de React Native para poder
 * probarlo en Node con `scripts/test-local.ts`.
 *
 * Cubre solo lo que el motor produce: titulares, párrafos, listas, citas,
 * reglas, negrita, cursiva, código, enlaces y citas `[n]` o `[D1 pág. 2]`.
 */

import { DOC_CITATION_SOURCE } from './doc-citations';

export type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'bullets'; items: string[] }
  | { kind: 'ordered'; items: string[] }
  | { kind: 'quote'; text: string }
  | { kind: 'rule' };

export type Token =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'citation'; text: string; n: number }
  | { kind: 'docCitation'; text: string; doc: number; page: number | null }
  | { kind: 'link'; text: string; url: string };

export const INLINE_RE = new RegExp(
  '(\\*\\*[^*]+\\*\\*|\\*[^*]+\\*|`[^`]+`|' +
    DOC_CITATION_SOURCE +
    '|\\[\\d{1,2}\\]|\\[[^\\]]+\\]\\(https?:\\/\\/[^)\\s]+\\))',
  'g',
);

export const CITATION_RE = /\[(\d{1,2})\]/g;

export function parseInline(text: string): Token[] {
  const parts = text.split(INLINE_RE);
  const tokens: Token[] = [];
  for (const part of parts) {
    if (!part) {
      continue;
    }
    const docCitation = /^\[[Dd](\d{1,2})(?:[,\s]+p(?:[áa]g)?\.?\s*(\d{1,4}))?\]$/.exec(part);
    if (docCitation) {
      tokens.push({
        kind: 'docCitation',
        text: part,
        doc: Number(docCitation[1]),
        page: docCitation[2] ? Number(docCitation[2]) : null,
      });
      continue;
    }
    const citation = /^\[(\d{1,2})\]$/.exec(part);
    if (citation) {
      tokens.push({ kind: 'citation', text: `[${citation[1]}]`, n: Number(citation[1]) });
      continue;
    }
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
    if (link) {
      tokens.push({ kind: 'link', text: link[1], url: link[2] });
      continue;
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      tokens.push({ kind: 'bold', text: part.slice(2, -2) });
      continue;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      tokens.push({ kind: 'code', text: part.slice(1, -1) });
      continue;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      tokens.push({ kind: 'italic', text: part.slice(1, -1) });
      continue;
    }
    tokens.push({ kind: 'text', text: part });
  }
  return tokens;
}

export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let paragraph: string[] = [];
  let bullets: string[] = [];
  let ordered: string[] = [];
  let quote: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
      paragraph = [];
    }
  };
  const flushBullets = () => {
    if (bullets.length) {
      blocks.push({ kind: 'bullets', items: bullets });
      bullets = [];
    }
  };
  const flushOrdered = () => {
    if (ordered.length) {
      blocks.push({ kind: 'ordered', items: ordered });
      ordered = [];
    }
  };
  const flushQuote = () => {
    if (quote.length) {
      blocks.push({ kind: 'quote', text: quote.join(' ') });
      quote = [];
    }
  };
  const flushAll = () => {
    flushParagraph();
    flushBullets();
    flushOrdered();
    flushQuote();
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
      blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] });
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      flushParagraph();
      flushOrdered();
      flushQuote();
      bullets.push(line.replace(/^[-*]\s+/, ''));
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      flushParagraph();
      flushBullets();
      flushQuote();
      ordered.push(line.replace(/^\d+\.\s+/, ''));
      continue;
    }
    if (line.startsWith('>')) {
      flushParagraph();
      flushBullets();
      flushOrdered();
      quote.push(line.replace(/^>\s?/, ''));
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line)) {
      flushAll();
      blocks.push({ kind: 'rule' });
      continue;
    }
    flushBullets();
    flushOrdered();
    flushQuote();
    paragraph.push(line);
  }
  flushAll();
  return blocks;
}

/**
 * Divide el texto en el bloque cerrado (todo menos el último párrafo) y la
 * cola que aún está llegando, para no reparsear la respuesta entera en cada
 * volcado del streaming.
 */
export function splitStreamText(text: string): [string, string] {
  const index = text.lastIndexOf('\n\n');
  if (index <= 0) {
    return ['', text];
  }
  return [text.slice(0, index), text.slice(index)];
}

/** Números de cita presentes en el texto, en orden y sin repetir. */
export function citationNumbers(markdown: string): number[] {
  const found = new Set<number>();
  for (const match of markdown.matchAll(CITATION_RE)) {
    found.add(Number(match[1]));
  }
  return [...found].sort((a, b) => a - b);
}
