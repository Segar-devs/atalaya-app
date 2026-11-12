import type { Language, Mode, Plan } from '@/lib/types';

import type { DeepSeekClient } from './deepseek';
import { parseJsonObject } from './json';
import type { Policy } from './policies';
import { languageName, MODE_HINTS, PLAN_SCHEMA, PLANNER_SYSTEM, today } from './prompts';

function decorate(query: string, policy: Policy): string {
  const base = query.replace(/\s+/g, ' ').trim();
  let suffix = policy.querySuffix;
  if (policy.recencyDays) {
    const cutoff = new Date(Date.now() - policy.recencyDays * 86_400_000)
      .toISOString()
      .slice(0, 10);
    suffix += ` after:${cutoff}`;
  }
  if (!suffix) {
    return base.slice(0, 128);
  }
  if (suffix.length > 116) {
    suffix = suffix.slice(0, 116);
  }
  const room = Math.max(10, 128 - suffix.length - 1);
  return `${base.slice(0, room)}${suffix}`.slice(0, 128);
}

function singlePlan(question: string, policy: Policy, language: Language, simplified: boolean, reason = ''): Plan {
  const caveats: string[] = [];
  if (simplified) {
    caveats.push('plan simplificado: una sola búsqueda directa');
    if (reason) {
      caveats.push(`motivo: ${reason.slice(0, 120)}`);
    }
  }
  return {
    intent: question,
    language,
    queries: [
      {
        q: decorate(question, policy),
        kind: 'primary',
        rationale: 'consulta directa',
      },
    ],
    caveats,
    simplified,
  };
}

export async function buildPlan(
  client: DeepSeekClient,
  question: string,
  mode: Mode,
  language: Language,
  policy: Policy,
  history = '',
): Promise<Plan> {
  if (!policy.planWithLlm) {
    return singlePlan(question, policy, language, false);
  }

  const messages = [
    { role: 'system' as const, content: PLANNER_SYSTEM },
    {
      role: 'user' as const,
      content: `Fecha de hoy: ${today()}
Modo: ${mode}
Idioma de la respuesta: ${languageName(language)}
Pregunta del usuario: ${question}
${history ? `Contexto: ${history}` : ''}
Instrucción del modo: ${MODE_HINTS[mode]}
Máximo de consultas: ${policy.maxQueries}. Cada consulta debe tener 120 caracteres o menos, sin comillas ni URLs.

${PLAN_SCHEMA}`,
    },
  ];

  try {
    const raw = await client.complete(messages, {
      model: 'deepseek-flash',
      thinking: false,
      json: true,
      maxTokens: 700,
      temperature: 0,
    });
    const data = parseJsonObject(raw);
    const rawQueries = Array.isArray(data.queries) ? data.queries : [];
    const seen = new Set<string>();
    const queries: Plan['queries'] = [];

    for (const item of rawQueries) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const candidate = item as Record<string, unknown>;
      const text = String(candidate.q ?? '').trim();
      if (!text) {
        continue;
      }
      const query = decorate(text, policy);
      const key = query.toLowerCase();
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const kind = candidate.kind;
      queries.push({
        q: query,
        kind:
          kind === 'secondary' || kind === 'verification' ? kind : 'primary',
        rationale: String(candidate.rationale ?? '').slice(0, 180),
      });
      if (queries.length >= policy.maxQueries) {
        break;
      }
    }

    if (queries.length === 0) {
      return singlePlan(question, policy, language, true, 'el planificador no devolvió consultas');
    }

    return {
      intent: String(data.intent ?? question).slice(0, 300),
      language,
      queries,
      caveats: Array.isArray(data.caveats)
        ? data.caveats.map((caveat) => String(caveat).slice(0, 160)).slice(0, 3)
        : [],
      simplified: false,
    };
  } catch (error) {
    return singlePlan(
      question,
      policy,
      language,
      true,
      error instanceof Error ? error.message : 'error de planificación',
    );
  }
}
