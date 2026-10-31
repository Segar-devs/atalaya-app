import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/lib/api';
import { saveResearch } from '@/lib/db';
import { DeepSeekClient } from '@/lib/engine';
import { runLongReport, type ReportOutline, type ReportPages } from '@/lib/engine/report';
import type { EngineEvent } from '@/lib/engine/types';
import { localEngineStorage } from '@/lib/local-storage';
import type { AppSettings } from '@/lib/settings';
import type { ApiSource, Language, ResearchResult, Stage } from '@/lib/types';

import { mapEngineError } from './use-research';

export type ReportStatus = 'idle' | 'streaming' | 'done' | 'error' | 'aborted';

export interface ReportSectionProgress {
  title: string;
  words: number;
  empty: boolean;
}

export interface ReportState {
  status: ReportStatus;
  question: string;
  pages: ReportPages;
  stage: Stage | null;
  detail: string;
  outline: ReportOutline | null;
  current: number;
  total: number;
  currentLabel: string;
  completed: ReportSectionProgress[];
  sources: ApiSource[];
  thinkingChars: number;
  result: ResearchResult | null;
  error: ApiError | null;
  savedId: string | null;
}

const INITIAL: ReportState = {
  status: 'idle',
  question: '',
  pages: 10,
  stage: null,
  detail: '',
  outline: null,
  current: 0,
  total: 0,
  currentLabel: '',
  completed: [],
  sources: [],
  thinkingChars: 0,
  result: null,
  error: null,
  savedId: null,
};

interface Params {
  settings: AppSettings;
  language: Language;
}

/**
 * Informe largo: el motor no transmite el texto sección a sección a la
 * pantalla (serían decenas de miles de palabras); informa del índice, de la
 * sección en curso y de las que ya están cerradas. El texto completo llega en
 * `done`.
 */
export function useLongReport({ settings, language }: Params) {
  const [state, setState] = useState<ReportState>(INITIAL);
  const [run, setRun] = useState<{
    question: string;
    pages: ReportPages;
    id: number;
  } | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const applyEvent = useCallback(
    (event: EngineEvent) => {
      setState((current) => {
        switch (event.type) {
          case 'stage':
            return {
              ...current,
              stage: (event.stage as Stage) ?? current.stage,
              detail: String(event.detail ?? current.detail),
            };
          case 'plan': {
            const outline = event.outline as ReportOutline | undefined;
            return {
              ...current,
              outline: outline ?? current.outline,
              total: outline?.sections.length ?? current.total,
            };
          }
          case 'progress':
            return {
              ...current,
              current: Number(event.current ?? current.current),
              total: Number(event.total ?? current.total),
              currentLabel: String(event.label ?? current.currentLabel),
            };
          case 'section': {
            const next = {
              title: String(event.title ?? ''),
              words: Number(event.words ?? 0),
              empty: Boolean(event.empty),
            };
            return {
              ...current,
              completed: [...current.completed, next],
            };
          }
          case 'sources':
            return {
              ...current,
              sources: (event.sources as ApiSource[]) ?? current.sources,
            };
          case 'thinking':
            return { ...current, thinkingChars: Number(event.chars ?? 0) };
          case 'done': {
            const result = event.result as ResearchResult;
            return {
              ...current,
              status: 'done',
              stage: null,
              detail: '',
              result,
              sources: result.sources ?? current.sources,
            };
          }
          case 'error':
            return {
              ...current,
              status: 'error',
              error: new ApiError(
                String(event.code ?? 'pipeline_error'),
                String(event.message ?? 'El informe falló.'),
                0,
                Boolean(event.retryable),
              ),
            };
          default:
            return current;
        }
      });
    },
    [],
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
    runLongReport(
      { question: run.question, language, pages: run.pages },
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
                  'El informe se cortó antes de terminar. Puedes reintentarlo.',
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

  const start = useCallback((question: string, pages: ReportPages) => {
    const text = question.trim();
    if (!text) {
      return;
    }
    setState({ ...INITIAL, status: 'streaming', question: text, pages });
    setRun({ question: text, pages, id: Date.now() });
  }, []);

  const retry = useCallback(() => {
    if (state.question) {
      start(state.question, state.pages);
    }
  }, [state.question, state.pages, start]);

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
