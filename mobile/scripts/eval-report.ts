/**
 * Evaluación real del generador de informes largos.
 *
 * Genera un informe de 10 páginas contra DeepSeek y comprueba el índice, las
 * secciones, las citas, la auditoría y la portada/índice del PDF.
 *
 * Uso: npx tsx scripts/eval-report.ts
 * Gasta ~0,04 $ y tarda 2–4 minutos.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { DeepSeekClient } from '../src/lib/engine/deepseek';
import { runLongReport, type ReportPages } from '../src/lib/engine/report';
import type { EngineStorage } from '../src/lib/engine/storage';
import { documentFromResult, documentHtml } from '../src/lib/export-document';
import type { ResearchResult } from '../src/lib/types';

function envKey(): string {
  if (process.env.DEEPSEEK_API_KEY) {
    return process.env.DEEPSEEK_API_KEY;
  }
  try {
    const env = readFileSync('../backend/.env', 'utf8');
    return env.match(/^DEEPSEEK_API_KEY=(.+)$/m)?.[1]?.trim() ?? '';
  } catch {
    return '';
  }
}

let spent = 0;
const storage: EngineStorage = {
  findCached: async () => null,
  saveContent: async () => undefined,
  getSpentToday: async () => spent,
  addSpend: async (usd) => {
    spent += usd;
  },
};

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
    '¿Cómo funciona QUIC y por qué HTTP/3 lo usa en lugar de TCP?';
  const pagesArg = process.argv.find((arg) => arg.startsWith('--pages='));
  const pagesValue = pagesArg ? Number(pagesArg.split('=')[1]) : 10;
  const pages: ReportPages =
    pagesValue === 30 ? 30 : pagesValue === 60 ? 60 : 10;
  console.log(`\nPregunta: ${question}\nPáginas objetivo: ${pages}\n`);

  let result: ResearchResult | null = null;
  const stages: string[] = [];

  await runLongReport(
    { question, language: 'es', pages },
    {
      client: new DeepSeekClient(key),
      dailyBudgetUsd: 5,
      storage,
    },
    (event) => {
      if (event.type === 'stage') {
        const line = `${event.stage}${event.detail ? ` — ${event.detail}` : ''}`;
        if (stages[stages.length - 1] !== line) {
          stages.push(line);
          console.log(`  · ${line}`);
        }
      } else if (event.type === 'section') {
        console.log(
          `  · sección cerrada: ${event.title} (${event.words} palabras)`,
        );
      } else if (event.type === 'done') {
        result = event.result as ResearchResult;
      } else if (event.type === 'error') {
        console.error('  · error:', event.message);
      }
    },
    new AbortController().signal,
  );

  const final = result as ResearchResult | null;
  if (!final) {
    throw new Error('El informe terminó sin emitir «done».');
  }

  const markdown = final.answer.markdown;
  const headings = [...markdown.matchAll(/^##\s+(.+)$/gm)].map((match) => match[1]);
  const words = markdown.split(/\s+/).filter(Boolean).length;
  const validSources = new Set(final.sources.map((source) => source.n));
  const citations = [...markdown.matchAll(/\[(\d{1,2})\]/g)];
  const invalid = citations.filter((match) => !validSources.has(Number(match[1])));
  const html = documentHtml(documentFromResult(final, 'es'));

  const checks: Check[] = [
    { name: 'modo informe', ok: final.mode === 'report', detail: final.mode },
    {
      name: 'tiene al menos 3 secciones',
      ok: headings.length >= 3,
      detail: `${headings.length}`,
    },
    {
      name: `extensión razonable para ${pages} páginas`,
      ok: words >= pages * 650,
      detail: `${words} palabras`,
    },
    {
      name: 'reunió fuentes',
      ok: final.sources.length >= 4,
      detail: `${final.sources.length}`,
    },
    {
      name: 'usa citas',
      ok: citations.length >= 5,
      detail: `${citations.length}`,
    },
    {
      name: 'todas las citas resuelven',
      ok: invalid.length === 0,
      detail: invalid.map((match) => match[0]).join(', ') || 'sin inválidas',
    },
    {
      name: 'la auditoría no se abstiene',
      ok: final.audit?.verdict !== 'abstain',
      detail: final.audit?.verdict ?? 'sin auditoría',
    },
    {
      name: 'el PDF lleva portada e índice',
      ok: html.includes('class="cover"') && html.includes('class="toc"'),
      detail: 'cover + toc',
    },
    {
      name: 'el PDF llama Bibliografía a las fuentes',
      ok: html.includes('Bibliografía'),
      detail: 'Bibliografía',
    },
    {
      name: 'coste dentro de lo previsto',
      ok: final.usage.estimated_cost_usd < 1,
      detail: `${final.usage.estimated_cost_usd.toFixed(4)} $`,
    },
  ];

  console.log(`\n${'='.repeat(60)}\n${markdown.slice(0, 1200)}\n…\n${'='.repeat(60)}\n`);
  console.log(
    `${headings.length} secciones · ${words} palabras · ${final.sources.length} fuentes · ` +
      `${final.usage.estimated_cost_usd.toFixed(4)} $ · ${Math.round(
        final.elapsed_ms / 1000,
      )} s\n`,
  );
  console.log('ÍNDICE:');
  headings.forEach((heading, index) => console.log(`  ${index + 1}. ${heading}`));

  let failed = 0;
  for (const check of checks) {
    console.log(`${check.ok ? '  ok  ' : ' FAIL '} ${check.name} (${check.detail ?? ''})`);
    if (!check.ok) {
      failed += 1;
    }
  }

  mkdirSync('../evals', { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  writeFileSync(`../evals/report-${pages}p-${stamp}.md`, markdown, 'utf8');
  writeFileSync(`../evals/report-${pages}p-${stamp}.html`, html, 'utf8');
  console.log(`\nInforme: evals/report-${pages}p-${stamp}.md · ${stamp}.html`);

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
