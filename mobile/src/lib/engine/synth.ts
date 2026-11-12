import type { Answer, ApiSource, Citation, Confidence, Language } from '@/lib/types';

import type { ChatMessage, DeepSeekClient } from './deepseek';
import type { Policy } from './policies';
import { repairUser, synthSystem, synthUser } from './prompts';
import type { EngineSource } from './types';

export function buildMessages(
  question: string,
  sources: EngineSource[],
  policy: Policy,
  history: string,
  language: Language,
): ChatMessage[] {
  return [
    { role: 'system', content: synthSystem(language, policy.maxAnswerWords) },
    {
      role: 'user',
      content: synthUser(question, sources, policy.maxAnswerWords, history, language),
    },
  ];
}

export function buildRepairMessages(
  question: string,
  sources: EngineSource[],
  policy: Policy,
  draft: string,
  unsupported: string[],
  history: string,
  language: Language,
): ChatMessage[] {
  return [
    ...buildMessages(question, sources, policy, history, language),
    { role: 'assistant', content: draft },
    { role: 'user', content: repairUser(unsupported) },
  ];
}

export interface DraftResult {
  text: string;
  finish: string;
  reasoningChars: number;
}

export async function streamDraft(
  client: DeepSeekClient,
  messages: ChatMessage[],
  policy: Policy,
  signal: AbortSignal,
  onDelta: (text: string) => void,
  onThinking: (chars: number) => void,
): Promise<DraftResult> {
  let text = '';
  let finish = '';
  let reasoningChars = 0;

  const handle = client.streamChat(
    messages,
    {
      model: policy.model,
      thinking: policy.thinking,
      effort: policy.effort,
      maxTokens: policy.maxOutputTokens,
      temperature: policy.temperature,
    },
    {
      onText: (chunk) => {
        text += chunk;
        onDelta(chunk);
      },
      onReasoning: (chunk) => {
        const before = reasoningChars;
        reasoningChars += chunk.length;
        if (Math.floor(reasoningChars / 1200) > Math.floor(before / 1200)) {
          onThinking(reasoningChars);
        }
      },
      onFinish: (reason) => {
        finish = reason;
      },
    },
  );

  const onAbort = () => handle.abort();
  signal.addEventListener('abort', onAbort);
  try {
    await handle.promise;
  } finally {
    signal.removeEventListener('abort', onAbort);
  }

  return { text, finish, reasoningChars };
}

export function sanitizeCitations(
  markdown: string,
  sources: ApiSource[],
): { markdown: string; citations: Citation[] } {
  const valid = new Map(sources.map((source) => [source.n, source]));
  const used = new Set<number>();
  const cleaned = markdown
    .replace(/\[(\d{1,2})\]/g, (match, value: string) => {
      const number = Number(value);
      if (valid.has(number)) {
        used.add(number);
        return match;
      }
      return '';
    })
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([.,;:])/g, '$1')
    .trim();

  const citations: Citation[] = [...used]
    .sort((a, b) => a - b)
    .map((number) => {
      const source = valid.get(number)!;
      return {
        n: source.n,
        title: source.title,
        url: source.url,
        domain: source.domain,
      };
    });

  return { markdown: cleaned, citations };
}

export function abstainAnswer(
  question: string,
  reason: string,
  sources: ApiSource[],
  language: Language,
): Answer {
  const found = sources.slice(0, 4);
  const lines =
    language === 'es'
      ? [
          '## No hay evidencia suficiente',
          '',
          `No pude verificar **${question.trim()}** con fuentes suficientes. Motivo: ${reason}`,
          '',
          ...(found.length
            ? [
                'Esto es lo que sí encontré, sin afirmar nada que no esté respaldado:',
                '',
                ...found.map((source) => `- [${source.n}] ${source.title} — ${source.url}`),
                '',
              ]
            : []),
          'Prefiero no responder a inventar. Prueba reformulando la pregunta, ampliando el modo de búsqueda o quitando filtros.',
        ]
      : [
          '## Not enough evidence',
          '',
          `I could not verify **${question.trim()}** with sufficient sources. Reason: ${reason}`,
        ];

  return {
    markdown: lines.join('\n'),
    citations: sources.map((source) => ({
      n: source.n,
      title: source.title,
      url: source.url,
      domain: source.domain,
    })),
    confidence: 'baja' as Confidence,
    limitations: [reason],
    followups: [],
  };
}
