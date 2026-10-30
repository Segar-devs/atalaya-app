import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/lib/api';
import { saveResearch } from '@/lib/db';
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

interface Params {
  settings: AppSettings;
  question: string;
  mode: Mode;
  language: Language;
  enabled?: boolean;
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

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const applyEvent = useCallback(
    (event: SseEvent) => {
      setState((current) => {
        switch (event.type) {
          case 'stage':
            return { ...current, stage: (event.stage as Stage) ?? current.stage };
          case 'plan':
            return {
              ...current,
              plan: {
                intent: String(event.intent ?? ''),
                language,
                queries: [],
                caveats: (event.caveats as string[]) ?? [],
                simplified: Boolean(event.simplified),
              },
            };
          case 'sources':
            return {
              ...current,
              sources: (event.sources as ApiSource[]) ?? current.sources,
            };
          case 'delta':
            return {
              ...current,
              text: current.text + String(event.text ?? ''),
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
    [language],
  );

  useEffect(() => {
    if (!enabled || !question.trim()) {
      return;
    }

    const handle = streamResearch(
      { settings, question, mode, language },
      {
        onEvent: (event) => {
          if (!mountedRef.current) {
            return;
          }
          applyEvent(event);
          if (event.type === 'done') {
            const result = event.result as ResearchResult;
            saveResearch(result, language)
              .then((id) => {
                if (mountedRef.current) {
                  setState((current) => ({ ...current, savedId: id }));
                }
              })
              .catch(() => undefined);
          }
        },
        onError: (error) => {
          if (mountedRef.current) {
            setState((current) => ({ ...current, status: 'error', error }));
          }
        },
        onClose: () => {
          if (!mountedRef.current) {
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
    setState(initialState);
    setRunId((value) => value + 1);
  }, []);

  const cancel = useCallback(() => {
    handleRef.current?.abort();
    setState((current) => ({ ...current, status: 'aborted' }));
  }, []);

  return { ...state, retry, cancel };
}
