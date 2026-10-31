import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/lib/api';
import { saveResearch } from '@/lib/db';
import {
  DeepSeekClient,
  DeepSeekError,
  runLocalResearch,
} from '@/lib/engine';
import { localEngineStorage } from '@/lib/local-storage';
import type { AppSettings } from '@/lib/settings';
import { streamResearch, type SseEvent, type StreamHandle } from '@/lib/sse';
import type {
  ApiSource,
  AuditState,
  Language,
  Mode,
  Plan,
  ResearchResult,
  Stage,
} from '@/lib/types';

export type ResearchStatus = 'streaming' | 'done' | 'error' | 'aborted';

export interface ResearchState {
  status: ResearchStatus;
  stage: Stage | null;
  plan: Plan | null;
  sources: ApiSource[];
  text: string;
  thinkingChars: number;
  cachedAge: number | null;
  audit: AuditState | null;
  result: ResearchResult | null;
  error: ApiError | null;
  savedId: string | null;
}

const initialState: ResearchState = {
  status: 'streaming',
  stage: null,
  plan: null,
  sources: [],
  text: '',
  thinkingChars: 0,
  cachedAge: null,
  audit: null,
  result: null,
  error: null,
  savedId: null,
};

/** Cada cuánto se vuelca el texto recibido a la pantalla. */
const FLUSH_MS = 90;

interface Params {
  settings: AppSettings;
  question: string;
  mode: Mode;
  language: Language;
  enabled?: boolean;
}

export function mapEngineError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }
  if (error instanceof DeepSeekError) {
    if (error.status === 401) {
      return new ApiError('invalid_api_key', error.message, 401, false);
    }
    if (error.status === 402) {
      return new ApiError('insufficient_balance', error.message, 402, false);
    }
    if (error.status === 429) {
      return new ApiError('rate_limited', error.message, 429, true);
    }
    if (error.status === 408) {
      return new ApiError('upstream_timeout', error.message, 408, true);
    }
    if (error.status >= 500) {
      return new ApiError('upstream_unavailable', error.message, error.status, true);
    }
    return new ApiError('pipeline_error', error.message, 0, error.retryable);
  }
  return new ApiError(
    'pipeline_error',
    (error as Error)?.message ?? 'La investigación falló.',
    0,
    false,
  );
}

export function useResearchStream({
  settings,
  question,
  mode,
  language,
  enabled = true,
}: Params) {
  const [state, setState] = useState<ResearchState>(initialState);
  const [runId, setRunId] = useState(0);
  const handleRef = useRef<StreamHandle | null>(null);
  const mountedRef = useRef(true);

  /**
   * El motor emite un delta por token. Volcar cada uno a estado re-parsea el
   * Markdown completo decenas de veces por segundo y el coste crece con el
   * texto: se acumula aquí y se pinta como mucho cada FLUSH_MS.
   */
  const pendingTextRef = useRef('');
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushText = useCallback(() => {
    if (flushTimerRef.current !== null) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    const chunk = pendingTextRef.current;
    if (!chunk) {
      return;
    }
    pendingTextRef.current = '';
    setState((current) => ({ ...current, text: current.text + chunk }));
  }, []);

  const scheduleFlush = useCallback(() => {
    if (flushTimerRef.current !== null) {
      return;
    }
    flushTimerRef.current = setTimeout(() => {
      flushTimerRef.current = null;
      const chunk = pendingTextRef.current;
      if (!chunk) {
        return;
      }
      pendingTextRef.current = '';
      setState((current) => ({ ...current, text: current.text + chunk }));
    }, FLUSH_MS);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (flushTimerRef.current !== null) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
    };
  }, []);
  const applyEvent = useCallback(
    (event: SseEvent) => {
      if (event.type !== 'delta') {
        flushText();
      }
      if (event.type === 'delta') {
        const chunk = String(event.text ?? '');
        if (chunk) {
          pendingTextRef.current += chunk;
          scheduleFlush();
        }
        return;
      }
      if (event.type === 'reset') {
        pendingTextRef.current = '';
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
                queries: rawQueries.map((item) =>
                  typeof item === 'string'
                    ? { q: item, kind: 'primary' as const, rationale: '' }
                    : {
                        q: String((item as { q?: string }).q ?? ''),
                        kind: 'primary' as const,
                        rationale: '',
                      },
                ),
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
          case 'cached':
            return { ...current, cachedAge: Number(event.age_seconds ?? 0) };
          case 'audit':
            return {
              ...current,
              audit: {
                verdict: (event.verdict as AuditState['verdict']) ?? 'unavailable',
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
              cachedAge: result.cache_age_seconds ?? current.cachedAge,
            };
          }
          case 'error':
            return {
              ...current,
              status: 'error',
              error: new ApiError(
                String(event.code ?? 'pipeline_error'),
                String(event.message ?? 'La investigación falló.'),
                0,
                Boolean(event.retryable),
              ),
            };
          default:
            return current;
        }
      });
    },
    [language, flushText, scheduleFlush],
  );

  useEffect(() => {
    if (!enabled || !question.trim()) {
      return;
    }

    let finished = false;

    const handleEvent = (event: SseEvent) => {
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

    if (settings.provider === 'direct') {
      const controller = new AbortController();
      const client = new DeepSeekClient(settings.deepseekKey);
      runLocalResearch(
        { question, mode, language },
        { client, dailyBudgetUsd: settings.dailyBudgetUsd, storage: localEngineStorage },
        (event) => handleEvent(event as SseEvent),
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
                    'La investigación se cortó antes de terminar. Puedes reintentarla.',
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

      handleRef.current = { abort: () => controller.abort() };
      return () => {
        controller.abort();
        handleRef.current = null;
      };
    }

    const handle = streamResearch(
      { settings, question, mode, language },
      {
        onEvent: handleEvent,
        onError: (error) => {
          if (mountedRef.current) {
            setState((current) => ({ ...current, status: 'error', error }));
          }
        },
        onClose: () => {
          if (!mountedRef.current || finished) {
            return;
          }
          setState((current) =>
            current.status === 'streaming'
              ? {
                  ...current,
                  status: 'error',
                  error: new ApiError(
                    'stream_closed',
                    'La investigación se cortó antes de terminar. Puedes reintentarla.',
                    0,
                    true,
                  ),
                }
              : current,
          );
        },
      },
    );

    handleRef.current = handle;

    return () => {
      handle.abort();
      handleRef.current = null;
    };
  }, [
    runId,
    enabled,
    question,
    mode,
    language,
    settings,
    applyEvent,
  ]);

  const retry = useCallback(() => {
    pendingTextRef.current = '';
    if (flushTimerRef.current !== null) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    setState(initialState);
    setRunId((value) => value + 1);
  }, []);

  const cancel = useCallback(() => {
    handleRef.current?.abort();
    setState((current) => ({ ...current, status: 'aborted' }));
  }, []);

  return { ...state, retry, cancel };
}
