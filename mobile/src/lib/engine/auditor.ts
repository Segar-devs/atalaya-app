import type { AuditState, Language } from '@/lib/types';

import type { DeepSeekClient } from './deepseek';
import { parseJsonObject } from './json';
import { AUDITOR_SYSTEM, FOLLOWUPS_SYSTEM, languageName, sourcesBlock } from './prompts';
import type { EngineSource } from './types';

function cleanClaims(raw: unknown): AuditState['unsupported'] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const claims: AuditState['unsupported'] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const record = item as Record<string, unknown>;
    const claim = String(record.claim ?? '').trim();
    if (claim.length < 3) {
      continue;
    }
    const severity = record.severity;
    claims.push({
      claim: claim.slice(0, 400),
      severity:
        severity === 'weak' || severity === 'unsupported' || severity === 'ok'
          ? severity
          : 'unsupported',
    });
  }
  return claims.slice(0, 20);
}

export async function auditAnswer(
  client: DeepSeekClient,
  question: string,
  markdown: string,
  sources: EngineSource[],
): Promise<AuditState | null> {
  const messages = [
    { role: 'system' as const, content: AUDITOR_SYSTEM },
    {
      role: 'user' as const,
      content: `PREGUNTA DEL USUARIO:\n${question}\n\nBORRADOR A VERIFICAR:\n${markdown}\n\nFUENTES PERMITIDAS (${sources.length}):\n\n${sourcesBlock(
        sources,
        4200,
      )}\nDevuelve el JSON del veredicto.`,
    },
  ];

  try {
    const raw = await client.complete(messages, {
      model: 'deepseek-flash',
      thinking: false,
      json: true,
      maxTokens: 1200,
      temperature: 0,
    });
    const data = parseJsonObject(raw);
    const claims = cleanClaims(data.unsupported);
    const bad = claims.filter((claim) => claim.severity !== 'ok');
    const rawVerdict = data.verdict;
    let verdict: AuditState['verdict'] =
      rawVerdict === 'pass' || rawVerdict === 'repair' || rawVerdict === 'abstain'
        ? rawVerdict
        : claims.length
          ? 'repair'
          : 'pass';
    if (verdict === 'pass' && bad.length >= 2) {
      verdict = 'repair';
    } else if (verdict === 'repair' && bad.length === 0) {
      verdict = 'pass';
    }
    return {
      verdict,
      unsupported: claims,
      notes: String(data.notes ?? '').slice(0, 600),
    };
  } catch {
    return null;
  }
}

export async function makeFollowups(
  client: DeepSeekClient,
  question: string,
  markdown: string,
  language: Language,
): Promise<string[]> {
  try {
    const raw = await client.complete(
      [
        { role: 'system', content: FOLLOWUPS_SYSTEM },
        {
          role: 'user',
          content: `IDIOMA: ${languageName(language)}\nPREGUNTA:\n${question}\n\nRESPUESTA:\n${markdown.slice(
            0,
            3000,
          )}`,
        },
      ],
      { model: 'deepseek-flash', thinking: false, json: true, maxTokens: 300 },
    );
    const data = parseJsonObject(raw);
    const list = Array.isArray(data.questions)
      ? data.questions
      : Array.isArray(data.followups)
        ? data.followups
        : [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of list) {
      const text = String(item).replace(/\s+/g, ' ').trim().slice(0, 120);
      if (text.length < 8 || seen.has(text.toLowerCase())) {
        continue;
      }
      seen.add(text.toLowerCase());
      result.push(text);
      if (result.length >= 3) {
        break;
      }
    }
    return result;
  } catch {
    return [];
  }
}
