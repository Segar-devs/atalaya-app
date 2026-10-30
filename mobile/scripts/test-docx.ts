import { writeFileSync } from 'node:fs';

import { buildDocxBytes } from '../src/lib/docx';
import type { ExportDocument } from '../src/lib/export';

const document: ExportDocument = {
  title: 'Qué es QUIC y por qué usa UDP',
  question: '¿Qué es QUIC y por qué usa UDP en lugar de TCP?',
  markdown: `## QUIC en una frase

QUIC es un protocolo de transporte multiplexado sobre UDP [1].

### Por qué UDP

- Evita el bloqueo de cabeza de línea de TCP [2]
- Permite cifrado y multiplexación nativos

> Es la base de HTTP/3.

**Negrita**, *cursiva* y \`código\`.
`,
  sources: [
    {
      n: 1,
      id: 'abc',
      url: 'https://www.rfc-editor.org/rfc/rfc9000.html',
      title: 'RFC 9000 — QUIC',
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
      id: 'def',
      url: 'https://example.org/quic-tcp',
      title: 'QUIC frente a TCP',
      domain: 'example.org',
      published: null,
      authority: 3,
      rerank: 2.0,
      excerpt: '',
      fetched: true,
      is_pdf: false,
    },
  ],
  confidence: 'alta',
  limitations: ['Solo se revisaron dos fuentes.'],
  mode: 'deep',
  language: 'es',
  createdAt: '2026-10-30T12:00:00.000Z',
};

writeFileSync('test.docx', buildDocxBytes(document));
console.log('test.docx generado:', buildDocxBytes(document).length, 'bytes');
