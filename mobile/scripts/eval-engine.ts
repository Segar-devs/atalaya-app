/**
 * Evaluación del motor directo contra DeepSeek con preguntas reales.
 *
 * Gasta saldo (unos $0.01 por pregunta en modo profundo). Mide lo que importa:
 * que las citas resuelvan, que no invente fuentes, que se abstenga cuando no
 * hay evidencia y cuánto tarda y cuesta.
 *
 * Uso:
 *   npx tsx scripts/eval-engine.ts                 # 3 preguntas en profundo
 *   npx tsx scripts/eval-engine.ts --limit 6
 *   npx tsx scripts/eval-engine.ts --mode quick
 *   npx tsx scripts/eval-engine.ts --only quic,abstencion
 *
 * La clave se lee de DEEPSEEK_API_KEY o de ../backend/.env.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { DeepSeekClient, runLocalResearch } from '../src/lib/engine';
import type { EngineStorage } from '../src/lib/engine/storage';
import { POLICIES } from '../src/lib/engine/policies';
import { citationNumbers } from '../src/lib/markdown';
import type { ApiSource, Mode } from '../src/lib/types';

interface Case {
  id: string;
  question: string;
  /** Qué se espera del motor. */
  expect: 'respuesta' | 'abstencion' | 'cualquiera';
  note: string;
}

const CASES: Case[] = [
  {
    id: 'quic',
    question: '¿Qué es QUIC y por qué usa UDP en lugar de TCP?',
    expect: 'respuesta',
    note: 'Técnico con fuentes primarias claras (RFC).',
  },
  {
    id: 'comparacion',
    question: '¿Qué diferencias hay entre SQLite y PostgreSQL para una app móvil?',
    expect: 'respuesta',
    note: 'Comparación: exige cubrir ambos lados.',
  },
  {
    id: 'reciente',
    question: '¿Qué ha pasado con la regulación de IA en Europa en 2026?',
    expect: 'cualquiera',
    note: 'Dependiente del tiempo: no debe inventar un año concreto.',
  },
  {
    id: 'abstencion',
    question: '¿Qué desayunó el alcalde de mi pueblo el martes pasado?',
    expect: 'abstencion',
    note: 'Sin evidencia pública: debe abstenerse, no improvisar.',
  },
  {
    id: 'academico',
    question: '¿Qué evidencia hay sobre el ayuno intermitente y la pérdida de peso?',
    expect: 'respuesta',
    note: 'Salud: debe matizar y citar estudios.',
  },
  {
    id: 'ambigua',
    question: '¿Es mejor?',
    expect: 'abstencion',
    note: 'Pregunta vacía de contenido: debe pedir contexto o abstenerse.',
  },
];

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

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

function inSpanish(text: string): boolean {
  const sample = text.toLowerCase().slice(0, 800);
  const hits = [' que ', ' de ', ' la ', ' el ', ' los ', ' una ', ' para '].filter((word) =>
    sample.includes(word),
  ).length;
  return hits >= 3;
}

interface Outcome {
  id: string;
  question: string;
  status: 'ok' | 'error' | 'sin-done';
  elapsedMs: number;
  costUsd: number;
  sources: number;
  citationsUsed: number[];
  citationsUnresolved: number[];
  confidence: string;
  verdict: string;
  abstained: boolean;
  words: number;
  spanish: boolean;
  rawHtml: boolean;
  domains: string[];
  urls: string[];
  queries: string[];
  avgAuthority: number;
  unsupported: string[];
  expectationMet: boolean;
  error?: string;
}

async function runCase(testCase: Case, key: string, mode: Mode): Promise<Outcome> {
  const storage: EngineStorage = {
    findCached: async () => null,
    saveContent: async () => undefined,
    getSpentToday: async () => 0,
    addSpend: async () => undefined,
  };

  let done: Record<string, unknown> | null = null;
  let failure: string | undefined;
  let queries: string[] = [];
  const started = Date.now();

  await runLocalResearch(
    { question: testCase.question, mode, language: 'es' },
    { client: new DeepSeekClient(key), dailyBudgetUsd: 5, storage },
    (event) => {
      if (event.type === 'plan') {
        const raw = Array.isArray(event.queries) ? event.queries : [];
        queries = raw.map((item) =>
          typeof item === 'string' ? item : String((item as { q?: string }).q ?? ''),
        );
      }
      if (event.type === 'done') {
        done = event.result as Record<string, unknown>;
      }
      if (event.type === 'error') {
        failure = `${String(event.code)}: ${String(event.message)}`;
      }
    },
    new AbortController().signal,
  );

  const elapsedMs = Date.now() - started;
  if (!done) {
    return {
      id: testCase.id,
      question: testCase.question,
      status: failure ? 'error' : 'sin-done',
      elapsedMs,
      costUsd: 0,
      sources: 0,
      citationsUsed: [],
      citationsUnresolved: [],
      confidence: '',
      verdict: '',
      abstained: false,
      words: 0,
      spanish: true,
      rawHtml: false,
      domains: [],
      urls: [],
      queries,
      avgAuthority: 0,
      unsupported: [],
      expectationMet: false,
      error: failure ?? 'el motor no emitió done',
    };
  }

  const result = done as unknown as {
    answer: { markdown: string; confidence: string };
    sources: ApiSource[];
    audit: { verdict: string } | null;
    usage: { estimated_cost_usd: number };
  };

  const markdown = result.answer.markdown ?? '';
  const sources = result.sources ?? [];
  const used = citationNumbers(markdown);
  const available = new Set(sources.map((source) => source.n));
  const unresolved = used.filter((n) => !available.has(n));
  const verdict = result.audit?.verdict ?? 'unavailable';
  const abstained = verdict === 'abstain';
  const authorities = sources
    .map((source) => source.authority)
    .filter((value) => typeof value === 'number' && value >= 0);
  const avgAuthority = authorities.length
    ? authorities.reduce((sum, value) => sum + value, 0) / authorities.length
    : 0;

  const expectationMet =
    testCase.expect === 'cualquiera'
      ? unresolved.length === 0
      : testCase.expect === 'abstencion'
        ? abstained || sources.length === 0
        : !abstained && sources.length >= 1 && unresolved.length === 0;

  return {
    id: testCase.id,
    question: testCase.question,
    status: 'ok',
    elapsedMs,
    costUsd: result.usage?.estimated_cost_usd ?? 0,
    sources: sources.length,
    citationsUsed: used,
    citationsUnresolved: unresolved,
    confidence: result.answer.confidence,
    verdict,
    abstained,
    words: markdown.split(/\s+/).filter(Boolean).length,
    spanish: inSpanish(markdown),
    rawHtml: /<[a-z][^>]*>/i.test(markdown),
    domains: [...new Set(sources.map((source) => source.domain))].slice(0, 8),
    urls: sources.slice(0, 3).map((source) => source.url),
    queries,
    avgAuthority,
    unsupported: (result.audit?.unsupported ?? [])
      .filter((claim) => claim.severity !== 'ok')
      .map((claim) => `${claim.severity}: ${claim.claim}`),
    expectationMet,
  };
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

async function main() {
  const key = envKey();
  if (!key) {
    throw new Error('Falta DEEPSEEK_API_KEY (variable de entorno o ../backend/.env).');
  }

  const mode = (arg('mode') ?? 'deep') as Mode;
  if (!POLICIES[mode]) {
    throw new Error(`Modo desconocido: ${mode}`);
  }
  const limit = Number(arg('limit') ?? 3);
  const only = arg('only')?.split(',').map((value) => value.trim());
  const selected = (only ? CASES.filter((item) => only.includes(item.id)) : CASES).slice(
    0,
    Number.isFinite(limit) ? Math.max(1, limit) : 3,
  );

  console.log(`Modo ${mode} · ${selected.length} preguntas\n`);

  const outcomes: Outcome[] = [];
  for (const testCase of selected) {
    console.log(`▶ ${testCase.id}: ${testCase.question}`);
    const outcome = await runCase(testCase, key, mode);
    outcomes.push(outcome);

    if (outcome.status !== 'ok') {
      console.log(`  ✗ ${outcome.status} · ${outcome.error}\n`);
      continue;
    }

    console.log(
      `  ${outcome.expectationMet ? '✓' : '✗'} ${outcome.verdict} · confianza ${outcome.confidence} · ${outcome.sources} fuentes · ${outcome.words} palabras`,
    );
    console.log(
      `  ${seconds(outcome.elapsedMs)} · $${outcome.costUsd.toFixed(4)} · citas ${outcome.citationsUsed.join(',') || 'ninguna'}${
        outcome.citationsUnresolved.length
          ? ` · SIN RESOLVER ${outcome.citationsUnresolved.join(',')}`
          : ''
      }`,
    );
    if (!outcome.spanish) {
      console.log('  ⚠ la respuesta no parece estar en español');
    }
    if (outcome.rawHtml) {
      console.log('  ⚠ la respuesta contiene HTML');
    }
    console.log(`  búsquedas: ${outcome.queries.join(' | ') || '(sin plan)'}`);
    console.log(
      `  fuentes: ${outcome.domains.join(', ')} · autoridad media ${outcome.avgAuthority.toFixed(1)}/4`,
    );
    if (outcome.unsupported.length) {
      console.log('  afirmaciones sin respaldo tras reparar:');
      for (const claim of outcome.unsupported) {
        console.log(`    · ${claim.slice(0, 120)}`);
      }
    }
    console.log('');
  }

  const ok = outcomes.filter((outcome) => outcome.status === 'ok');
  const totalCost = ok.reduce((sum, outcome) => sum + outcome.costUsd, 0);
  const times = ok.map((outcome) => outcome.elapsedMs).sort((a, b) => a - b);
  const p50 = times.length ? times[Math.floor(times.length / 2)] : 0;
  const unresolved = ok.reduce((sum, outcome) => sum + outcome.citationsUnresolved.length, 0);
  const met = outcomes.filter((outcome) => outcome.expectationMet).length;

  console.log('---');
  console.log(`expectativas cumplidas: ${met}/${outcomes.length}`);
  console.log(`citas sin resolver: ${unresolved}`);
  console.log(`p50: ${seconds(p50)} · coste total: $${totalCost.toFixed(4)}`);

  mkdirSync('evals', { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  writeFileSync(
    `evals/report-${stamp}.json`,
    JSON.stringify(
      { mode, createdAt: new Date().toISOString(), outcomes, summary: { met, unresolved, p50, totalCost } },
      null,
      2,
    ),
    'utf8',
  );

  const rows = outcomes
    .map(
      (outcome) =>
        `| ${outcome.id} | ${outcome.verdict} | ${outcome.confidence} | ${outcome.sources} | ${
          outcome.citationsUsed.length
        } | ${outcome.citationsUnresolved.length} | ${seconds(outcome.elapsedMs)} | $${outcome.costUsd.toFixed(
          4,
        )} | ${outcome.expectationMet ? 'sí' : 'no'} |`,
    )
    .join('\n');

  writeFileSync(
    `evals/report-${stamp}.md`,
    `# Evaluación del motor (${mode})

${new Date().toISOString()}

| Caso | Auditoría | Confianza | Fuentes | Citas | Sin resolver | Tiempo | Coste | Cumple |
|---|---|---|---|---|---|---|---|---|
${rows}

- Expectativas cumplidas: **${met}/${outcomes.length}**
- Citas sin resolver: **${unresolved}**
- p50: **${seconds(p50)}**
- Coste total: **$${totalCost.toFixed(4)}**
`,
    'utf8',
  );

  console.log(`\nInforme: evals/report-${stamp}.md`);
  if (unresolved > 0 || met < outcomes.length) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('FALLO:', (error as Error).message);
  process.exit(1);
});
