/**
 * Evaluación real del motor de documentos contra DeepSeek, sin teléfono.
 *
 * Usa documentos y fragmentos de mentira pero pasa por el mismo núcleo que la
 * app: planificación por temas, recuperación, redacción, citas `[D1 pág. N]`,
 * verificación y abstención por tema sin evidencia.
 *
 * Uso: npx tsx scripts/eval-docs.ts
 * Gasta ~0,01 $ de saldo real.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { docSearchTerms, ftsQuery } from '../src/lib/doc-search';
import { DeepSeekClient } from '../src/lib/engine/deepseek';
import {
  runDocsResearchCore,
  type DocChunkHit,
  type DocRecord,
  type DocsDeps,
} from '../src/lib/engine/docs-core';
import type { ResearchResult } from '../src/lib/types';

interface FakeDoc extends DocRecord {
  chunks: { page: number; chunkIndex: number; text: string }[];
}

const DOCS: FakeDoc[] = [
  {
    id: 'doc-admin',
    name: 'apuntes-administracion.pdf',
    pages: 2,
    chunks: [
      {
        page: 1,
        chunkIndex: 0,
        text: 'La administración pública es el conjunto de organismos del Estado que gestionan los intereses generales y ejecutan las políticas aprobadas por el gobierno. Actúa con sometimiento pleno a la ley y al derecho.',
      },
      {
        page: 2,
        chunkIndex: 1,
        text: 'Los orígenes históricos de la administración pública moderna se sitúan en el siglo XVIII, con la aparición de los ministerios y de un cuerpo profesional de funcionarios. La cameralística alemana fue su primera disciplina.',
      },
    ],
  },
  {
    id: 'doc-ramas',
    name: 'ramas-administracion.pdf',
    pages: 1,
    chunks: [
      {
        page: 1,
        chunkIndex: 0,
        text: 'La administración se organiza en tres niveles. La administración central es competente en todo el territorio. La administración autonómica gestiona las competencias de cada comunidad autónoma. La administración local actúa en municipios y provincias.',
      },
    ],
  },
  {
    id: 'doc-presupuesto',
    name: 'manual-presupuestos.pdf',
    pages: 1,
    chunks: [
      {
        page: 1,
        chunkIndex: 0,
        text: 'El presupuesto público es el documento financiero que prevé los ingresos y autoriza los gastos del sector público para un ejercicio. Se estructura en estados de ingresos y de gastos y se aprueba por ley.',
      },
    ],
  },
];

function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function envKey(): string {
  if (process.env.DEEPSEEK_API_KEY) {
    return process.env.DEEPSEEK_API_KEY;
  }
  try {
    const env = readFileSync('../backend/.env', 'utf8');
    const match = env.match(/^DEEPSEEK_API_KEY=(.+)$/m);
    return match ? match[1].trim() : '';
  } catch {
    return '';
  }
}

/**
 * Recuperación de mentira para Node: puntúa cada fragmento por términos
 * presentes. La app usa FTS5 con BM25; aquí lo importante es comprobar el flujo
 * y las citas, no el motor SQL.
 */
async function retrieve(
  query: string,
  limit: number,
  documentId?: string,
): Promise<DocChunkHit[]> {
  const terms = docSearchTerms(query).map((term) =>
    stripAccents(term.toLowerCase()),
  );
  console.log(`     retrieve: ${ftsQuery(query)}`);

  const hits: DocChunkHit[] = [];
  for (const doc of DOCS) {
    if (documentId && doc.id !== documentId) {
      continue;
    }
    for (const chunk of doc.chunks) {
      const text = stripAccents(chunk.text.toLowerCase());
      const score = terms.reduce(
        (sum, term) => sum + (text.includes(term.slice(0, 5)) ? 1 : 0),
        0,
      );
      if (score === 0) {
        continue;
      }
      hits.push({
        documentId: doc.id,
        documentName: doc.name,
        page: chunk.page,
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        score,
      });
    }
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

interface Check {
  name: string;
  ok: boolean;
  detail?: string;
}

async function main(): Promise<void> {
  const key = envKey();
  if (!key) {
    throw new Error(
      'Falta DEEPSEEK_API_KEY (variable de entorno o ../backend/.env).',
    );
  }

  const question =
    'Responde por separado: (1) qué es la administración pública; (2) sus orígenes históricos; (3) la cría de delfines en cautividad.';

  let spent = 0;
  const deps: DocsDeps = {
    client: new DeepSeekClient(key),
    listDocs: async () =>
      DOCS.map((doc) => ({ id: doc.id, name: doc.name, pages: doc.pages })),
    retrieve,
    sample: async (documentId, limit) =>
      DOCS.filter((doc) => !documentId || doc.id === documentId)
        .flatMap((doc) =>
          doc.chunks.slice(0, limit).map((chunk) => ({
            documentId: doc.id,
            documentName: doc.name,
            page: chunk.page,
            chunkIndex: chunk.chunkIndex,
            text: chunk.text,
            score: 0,
          })),
        )
        .slice(0, limit),
    getSpentToday: async () => spent,
    addSpend: async (usd) => {
      spent += usd;
    },
    saveContent: async () => undefined,
  };

  console.log(`\nPregunta: ${question}\n`);

  let result: ResearchResult | null = null;
  await runDocsResearchCore(
    { question, language: 'es' },
    { dailyBudgetUsd: 5, deps },
    (event) => {
      if (event.type === 'stage') {
        console.log(`  · ${event.stage}${event.detail ? ` — ${event.detail}` : ''}`);
      } else if (event.type === 'plan') {
        console.log(`  · temas: ${(event.queries as string[]).join(' | ')}`);
      } else if (event.type === 'sources') {
        console.log(`  · fragmentos: ${(event.sources as unknown[]).length}`);
      } else if (event.type === 'audit') {
        console.log(`  · auditoría: ${event.verdict}`);
      } else if (event.type === 'done') {
        result = event.result as ResearchResult;
      }
    },
    new AbortController().signal,
  );

  const final = result as ResearchResult | null;
  if (!final) {
    throw new Error('El motor terminó sin emitir «done».');
  }

  const md = final.answer.markdown;
  const validPairs = new Set(
    final.sources
      .filter((source) => source.doc_index && source.page)
      .map((source) => `${source.doc_index}:${source.page}`),
  );
  const citations = [...md.matchAll(/\[D(\d{1,2}) pág\. (\d{1,4})\]/g)];
  const invalid = citations.filter(
    (match) => !validPairs.has(`${match[1]}:${match[2]}`),
  );

  const checks: Check[] = [
    {
      name: 'el modo es «docs»',
      ok: final.mode === 'docs',
      detail: final.mode,
    },
    {
      name: 'la pregunta se dividió en varios temas',
      ok: final.plan.queries.length >= 2,
      detail: `${final.plan.queries.length}`,
    },
    {
      name: 'recuperó fragmentos de los documentos',
      ok: final.sources.length > 0,
      detail: `${final.sources.length}`,
    },
    {
      name: 'cada fuente lleva documento y página',
      ok: final.sources.every((source) => source.doc_index && source.page),
      detail: final.sources
        .map((source) => `D${source.doc_index} p.${source.page}`)
        .join(', '),
    },
    {
      name: 'la respuesta tiene al menos dos secciones',
      ok: (md.match(/^## /gm) ?? []).length >= 2,
      detail: `${(md.match(/^## /gm) ?? []).length}`,
    },
    {
      name: 'usa citas de documento',
      ok: citations.length > 0,
      detail: `${citations.length}`,
    },
    {
      name: 'todas las citas resuelven a un fragmento real',
      ok: invalid.length === 0,
      detail: invalid.map((match) => match[0]).join(', ') || 'sin inválidas',
    },
    {
      name: 'marca el tema sin evidencia como no encontrado',
      ok:
        md.includes('No encontrado en los documentos adjuntos') ||
        final.answer.limitations.some((item) =>
          item.toLowerCase().includes('sin evidencia'),
        ),
      detail: final.answer.limitations.join(' | '),
    },
    {
      name: 'no inventa una página que no existe',
      ok: !/\[D0/.test(md),
      detail: 'sin D0',
    },
  ];

  console.log(`\n${'='.repeat(60)}\n${md}\n${'='.repeat(60)}\n`);
  console.log(
    `coste estimado: ${final.usage.estimated_cost_usd.toFixed(4)} $ · ` +
      `${final.usage.llm_calls} llamadas · ${final.elapsed_ms} ms\n`,
  );

  let failed = 0;
  for (const check of checks) {
    console.log(`${check.ok ? '  ok  ' : ' FAIL '} ${check.name} (${check.detail ?? ''})`);
    if (!check.ok) {
      failed += 1;
    }
  }

  mkdirSync('../evals', { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const report = [
    `# Evaluación de documentos · ${stamp}`,
    '',
    `Pregunta: ${question}`,
    '',
    `Coste: ${final.usage.estimated_cost_usd.toFixed(4)} $ · ${final.elapsed_ms} ms`,
    '',
    '## Respuesta',
    '',
    md,
    '',
    '## Fuentes',
    '',
    ...final.sources.map(
      (source) =>
        `- [D${source.doc_index} pág. ${source.page}] ${source.title}`,
    ),
    '',
    '## Comprobaciones',
    '',
    ...checks.map((check) => `- ${check.ok ? 'OK' : 'FALLO'} · ${check.name} (${check.detail ?? ''})`),
    '',
  ].join('\n');
  writeFileSync(`../evals/docs-${stamp}.md`, report, 'utf8');
  console.log(`\nInforme: evals/docs-${stamp}.md`);

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
