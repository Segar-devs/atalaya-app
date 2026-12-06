import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/lib/api-error';
import { saveResearch } from '@/lib/db';
import { DeepSeekClient } from '@/lib/engine';
import { runDocsResearch } from '@/lib/engine/docs';
import type { EngineEvent } from '@/lib/engine/types';
import { localEngineStorage } from '@/lib/local-storage';
import type { AppSettings } from '@/lib/settings';
import type {
  ApiSource,
  AuditState,
  Language,
  Plan,
  ResearchResult,
  Stage,
} from '@/lib/types';

import { mapEngineError } from './use-research';

export type DocsStatus = 'idle' | 'streaming' | 'done' | 'error' | 'aborted';

export interface DocsResearchState {
  status: DocsStatus;
  question: string;
  stage: Stage | null;
  plan: Plan | null;
  sources: ApiSource[];
  text: string;
  thinkingChars: number;
  audit: AuditState | null;
  result: ResearchResult | null;
  error: ApiError | null;
  savedId: string | null;
}

const INITIAL: DocsResearchState = {
  status: 'idle',
  question: '',
  stage: null,
  plan: null,
  sources: [],
  text: '',
  thinkingChars: 0,
  audit: null,
  result: null,
  error: null,
  savedId: null,
};

/** Cada cuánto se vuelca el texto recibido a la pantalla. */
const FLUSH_MS = 90;

interface Params {
  settings: AppSettings;
  language: Language;
}

/**
 * Motor de documentos para la pestaña Documentos. Sigue el mismo contrato de
 * eventos que el motor web, pero se lanza a mano (`start`) porque la pestaña
 * puede estar abierta sin que el usuario haya preguntado nada.
 */
export function useDocsResearch({ settings, language }: Params) {
  const [state, setState] = useState<DocsResearchState>(INITIAL);
  const [run, setRun] = useState<{ question: string; id: number } | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const pendingRef = useRef('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const chunk = pendingRef.current;
    if (!chunk) {
      return;
    }
    pendingRef.current = '';
    setState((current) => ({ ...current, text: current.text + chunk }));
  }, []);

  const scheduleFlush = useCallback(() => {
    if (timerRef.current !== null) {
      return;
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      const chunk = pendingRef.current;
      if (!chunk) {
        return;
      }
      pendingRef.current = '';
      setState((current) => ({ ...current, text: current.text + chunk }));
    }, FLUSH_MS);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const applyEvent = useCallback(
    (event: EngineEvent) => {
      if (event.type !== 'delta') {
        flush();
      }
      if (event.type === 'delta') {
        const chunk = String(event.text ?? '');
        if (chunk) {
          pendingRef.current += chunk;
          scheduleFlush();
        }
        return;
      }
      if (event.type === 'reset') {
        pendingRef.current = '';
      }
      setState((current) => {
        switch (event.type) {
          case 'stage':
            return { ...current, stage: (event.stage as Stage) ?? current.stage };
          case 'plan': {
            const rawQueries = Array.isArray(event.queries) ? event.queries : [];
            return {
              ...current,
              plan: {
                intent: String(event.intent ?? ''),
                language,
                queries: rawQueries.map((item) => {
                  const text =
                    typeof item === 'string'
                      ? item
                      : String((item as { q?: string }).q ?? '');
                  return { q: text, kind: 'primary' as const, rationale: '' };
                }),
                caveats: (event.caveats as string[]) ?? [],
                simplified: Boolean(event.simplified),
              },
            };
          }
          case 'sources':
            return {
              ...current,
              sources: (event.sources as ApiSource[]) ?? current.sources,
            };
          case 'thinking':
            return { ...current, thinkingChars: Number(event.chars ?? 0) };
          case 'reset':
            return { ...current, text: '', audit: null };
          case 'audit':
            return {
              ...current,
              audit: {
                verdict:
                  (event.verdict as AuditState['verdict']) ?? 'unavailable',
                unsupported:
                  (event.unsupported as AuditState['unsupported']) ?? [],
                notes: String(event.notes ?? ''),
              },
            };
          case 'done': {
            const result = event.result as ResearchResult;
            return {
              ...current,
              status: 'done',
              stage: null,
              result,
              text: result.answer.markdown,
              sources: result.sources ?? current.sources,
              audit: result.audit ?? current.audit,
            };
          }
          case 'error':
            return {
              ...current,
              status: 'error',
              error: new ApiError(
                String(event.code ?? 'pipeline_error'),
                String(event.message ?? 'La consulta falló.'),
                0,
                Boolean(event.retryable),
              ),
            };
          default:
            return current;
        }
      });
    },
    [language, flush, scheduleFlush],
  );

  useEffect(() => {
    if (!run) {
      return;
    }

    let finished = false;
    const controller = new AbortController();
    controllerRef.current = controller;

    const handleEvent = (event: EngineEvent) => {
      if (!mountedRef.current) {
        return;
      }
      applyEvent(event);
      if (event.type === 'done') {
        finished = true;
        const result = event.result as ResearchResult;
        saveResearch(result, language)
          .then((id) => {
            if (mountedRef.current) {
              setState((current) => ({ ...current, savedId: id }));
            }
          })
          .catch(() => undefined);
      }
    };

    const client = new DeepSeekClient(settings.deepseekKey);
    runDocsResearch(
      { question: run.question, language },
      {
        client,
        dailyBudgetUsd: settings.dailyBudgetUsd,
        storage: localEngineStorage,
      },
      handleEvent,
      controller.signal,
    )
      .then(() => {
        if (!mountedRef.current || controller.signal.aborted || finished) {
          return;
        }
        setState((current) =>
          current.status === 'streaming'
            ? {
                ...current,
                status: 'error',
                error: new ApiError(
                  'stream_closed',
                  'La consulta se cortó antes de terminar. Puedes reintentarla.',
                  0,
                  true,
                ),
              }
            : current,
        );
      })
      .catch((error) => {
        if (!mountedRef.current || controller.signal.aborted) {
          return;
        }
        setState((current) => ({
          ...current,
          status: 'error',
          error: mapEngineError(error),
        }));
      });

    return () => {
      controller.abort();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [run, settings, language, applyEvent]);

  const start = useCallback((question: string) => {
    const text = question.trim();
    if (!text) {
      return;
    }
    pendingRef.current = '';
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setState({ ...INITIAL, status: 'streaming', question: text });
    setRun({ question: text, id: Date.now() });
  }, []);

  const retry = useCallback(() => {
    if (state.question) {
      start(state.question);
    }
  }, [state.question, start]);

  const cancel = useCallback(() => {
    controllerRef.current?.abort();
    setState((current) => ({ ...current, status: 'aborted' }));
  }, []);

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    setRun(null);
    setState(INITIAL);
  }, []);

  return { ...state, start, retry, cancel, reset };
}
