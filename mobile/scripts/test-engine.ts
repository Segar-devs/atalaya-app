import { DeepSeekClient, runLocalResearch } from '../src/lib/engine';
import type { EngineStorage } from '../src/lib/engine/storage';

async function main() {
  const key = process.env.DEEPSEEK_API_KEY ?? '';
  if (!key) {
    throw new Error('Falta DEEPSEEK_API_KEY');
  }

  const storage: EngineStorage = {
    findCached: async () => null,
    saveContent: async (source) => {
      console.log('  contenido guardado:', source.id, source.content.length, 'chars');
    },
    getSpentToday: async () => 0,
    addSpend: async (usd) => {
      console.log('  gasto registrado: $' + usd);
    },
  };

  const events: { type: string; [key: string]: unknown }[] = [];
  const started = Date.now();

  await runLocalResearch(
    {
      question: '¿Qué es QUIC y por qué usa UDP en lugar de TCP?',
      mode: 'deep',
      language: 'es',
    },
    {
      client: new DeepSeekClient(key),
      dailyBudgetUsd: 2,
      storage,
    },
    (event) => {
      events.push(event);
      if (event.type === 'stage') {
        console.log('STAGE', event.stage, event.detail ?? '');
      }
      if (event.type === 'sources') {
        console.log('SOURCES', (event.sources as unknown[]).length);
      }
      if (event.type === 'audit') {
        console.log(
          'AUDIT',
          event.verdict,
          (event.unsupported as unknown[])?.length ?? 0,
        );
      }
      if (event.type === 'error') {
        console.log('ERROR', event.code, event.message);
      }
    },
    new AbortController().signal,
  );

  const done = events.find((event) => event.type === 'done');
  if (!done) {
    console.log('SIN DONE');
    return;
  }

  const result = done.result as {
    elapsed_ms: number;
    sources: unknown[];
    answer: {
      markdown: string;
      citations: unknown[];
      confidence: string;
      followups: string[];
    };
    audit: { verdict: string } | null;
    usage: { estimated_cost_usd: number };
  };

  console.log('---');
  console.log('tiempo:', result.elapsed_ms, 'ms');
  console.log(
    'fuentes:',
    result.sources.length,
    '| citas:',
    result.answer.citations.length,
    '| confianza:',
    result.answer.confidence,
    '| auditoría:',
    result.audit?.verdict,
  );
  console.log('coste:', result.usage.estimated_cost_usd);
  console.log('seguimiento:', result.answer.followups);
  console.log('respuesta:\n', result.answer.markdown.slice(0, 900));
  console.log('total real:', Date.now() - started, 'ms');
}

main().catch((error) => {
  console.error('FALLÓ:', error);
  process.exit(1);
});
