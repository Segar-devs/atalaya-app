import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';

import { ApiError } from '@/lib/api-error';
import {
  startForegroundReport,
  stopForegroundReport,
  updateForegroundReport,
} from '@/lib/background-service';
import {
  deleteReport,
  listUnfinishedReports,
  loadReport,
  markReportStatus,
  saveReportCheckpoint,
  saveReportSection,
  saveResearch,
  type ReportSectionRow,
} from '@/lib/db';
import { DeepSeekClient } from '@/lib/engine';
import {
  runLongReport,
  type CompletedSection,
  type ReportOutline,
  type ReportPages,
  type ReportResume,
  type SectionSnapshot,
} from '@/lib/engine/report';
import type { EngineEvent, EngineSource } from '@/lib/engine/types';
import { localEngineStorage } from '@/lib/local-storage';
import { useSettings } from '@/lib/settings';
import type { ApiSource, Language, ResearchResult, Stage, Usage } from '@/lib/types';

import { mapEngineError } from './use-research';

export type ReportStatus = 'idle' | 'streaming' | 'done' | 'error' | 'aborted';

export interface ReportSectionProgress {
  title: string;
  words: number;
  empty: boolean;
}

export interface UnfinishedReport {
  id: string;
  question: string;
  pages: number;
}

export interface ReportState {
  status: ReportStatus;
  question: string;
  pages: ReportPages;
  reportId: string | null;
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
  unfinished: UnfinishedReport[];
}

const INITIAL: ReportState = {
  status: 'idle',
  question: '',
  pages: 10,
  reportId: null,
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
  unfinished: [],
};

interface ReportContextValue extends ReportState {
  start: (question: string, pages: ReportPages, language: Language) => void;
  resume: (id: string, language: Language) => void;
  retry: (language: Language) => void;
  cancel: () => void;
  discard: (id?: string) => void;
  reset: () => void;
}

const ReportContext = createContext<ReportContextValue | null>(null);

function newReportId(): string {
  return `rep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function ReportProvider({ children }: PropsWithChildren) {
  const { settings } = useSettings();
  const [state, setState] = useState<ReportState>(INITIAL);
  const controllerRef = useRef<AbortController | null>(null);

  const reloadUnfinished = useCallback(async () => {
    try {
      const rows = await listUnfinishedReports();
      setState((current) => ({ ...current, unfinished: rows }));
    } catch {
      // sin base de informes: no hay nada que reanudar
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga asíncrona de la base
    void reloadUnfinished();
  }, [reloadUnfinished]);

  const persistStarted = useCallback(
    (state: {
      reportId: string;
      question: string;
      pages: ReportPages;
      threadId: string;
      outline: ReportOutline;
      sources: EngineSource[];
    }) => {
      void saveReportCheckpoint({
        id: state.reportId,
        threadId: state.threadId,
        question: state.question,
        pages: state.pages,
        status: 'running',
        outline: state.outline,
        sources: state.sources,
        usage: { llm_calls: 0, searches: 0, fetches: 0, estimated_cost_usd: 0 },
        inputChars: 0,
        outputChars: 0,
        emptySections: 0,
        unverified: 0,
        repaired: 0,
      });
    },
    [],
  );

  const startedRef = useRef<{
    threadId: string;
    outline: ReportOutline;
    sources: EngineSource[];
  } | null>(null);

  const run = useCallback(
    (
      question: string,
      pages: ReportPages,
      language: Language,
      resume: ReportResume | null,
      reportId: string,
    ) => {
      const controller = new AbortController();
      controllerRef.current = controller;
      startedRef.current = resume
        ? {
            threadId: resume.threadId,
            outline: resume.outline,
            sources: resume.sources,
          }
        : null;

      void startForegroundReport(1);

      const client = new DeepSeekClient(settings.deepseekKey);
      runLongReport(
        { question, language, pages },
        {
          client,
          dailyBudgetUsd: settings.dailyBudgetUsd,
          storage: localEngineStorage,
          resume: resume ?? undefined,
          onStarted: ({ threadId, outline, sources }) => {
            startedRef.current = { threadId, outline, sources };
            persistStarted({ reportId, question, pages, threadId, outline, sources });
          },
          onSection: (section: CompletedSection, index: number, snapshot: SectionSnapshot) => {
            void saveReportSection(reportId, index, section);
            const base = startedRef.current;
            if (base) {
              void saveReportCheckpoint({
                id: reportId,
                threadId: base.threadId,
                question,
                pages,
                status: 'running',
                outline: base.outline,
                sources: base.sources,
                usage: snapshot.usage,
                inputChars: snapshot.inputChars,
                outputChars: snapshot.outputChars,
                emptySections: snapshot.emptySections,
                unverified: snapshot.unverified,
                repaired: snapshot.repaired,
              });
            }
          },
        },
        (event: EngineEvent) => {
          if (event.type === 'plan') {
            const outline = event.outline as ReportOutline | undefined;
            void updateForegroundReport(0, outline?.sections.length ?? 0, 'Índice listo');
          } else if (event.type === 'progress') {
            const current = Number(event.current ?? 0);
            const total = Number(event.total ?? 0);
            void updateForegroundReport(
              current,
              total,
              `Sección ${current} de ${total} · ${String(event.label ?? '')}`,
            );
          } else if (event.type === 'done') {
            void stopForegroundReport();
            const result = event.result as ResearchResult;
            void markReportStatus(reportId, 'done');
            saveResearch(result, language)
              .then((id) => {
                setState((current) => ({ ...current, savedId: id }));
              })
              .catch(() => undefined);
          } else if (event.type === 'error') {
            void stopForegroundReport();
          }
          setState((current) => applyEvent(current, event));
        },
        controller.signal,
      )
        .then(() => {
          void reloadUnfinished();
          if (controller.signal.aborted) {
            return;
          }
          setState((current) =>
            current.status === 'streaming'
              ? {
                  ...current,
                  status: 'error',
                  error: new ApiError(
                    'stream_closed',
                    'El informe se cortó antes de terminar. Puedes reanudarlo.',
                    0,
                    true,
                  ),
                }
              : current,
          );
        })
        .catch((error) => {
          void reloadUnfinished();
          if (controller.signal.aborted) {
            return;
          }
          setState((current) => ({ ...current, status: 'error', error: mapEngineError(error) }));
        });
    },
    [settings, persistStarted, reloadUnfinished],
  );

  const start = useCallback(
    (question: string, pages: ReportPages, language: Language) => {
      const text = question.trim();
      if (!text || state.status === 'streaming') {
        return;
      }
      const reportId = newReportId();
      setState({
        ...INITIAL,
        status: 'streaming',
        question: text,
        pages,
        reportId,
        unfinished: state.unfinished,
      });
      run(text, pages, language, null, reportId);
    },
    [state.status, state.unfinished, run],
  );

  const resume = useCallback(
    async (id: string, language: Language) => {
      const saved = await loadReport(id);
      if (!saved || saved.checkpoint.status === 'done' || state.status === 'streaming') {
        return;
      }
      const checkpoint = saved.checkpoint;
      const outline = checkpoint.outline as ReportOutline;
      const sources = checkpoint.sources as EngineSource[];
      const completed: CompletedSection[] = saved.sections.map((section: ReportSectionRow) => ({
        title: section.title,
        text: section.text,
        words: section.words,
        empty: section.empty,
      }));
      const usage = checkpoint.usage as Usage;

      setState({
        ...INITIAL,
        status: 'streaming',
        question: checkpoint.question,
        pages: checkpoint.pages as ReportPages,
        reportId: id,
        outline,
        total: outline.sections.length,
        current: completed.length,
        completed: completed.map((section) => ({
          title: section.title,
          words: section.words,
          empty: section.empty,
        })),
        unfinished: state.unfinished,
      });

      run(
        checkpoint.question,
        checkpoint.pages as ReportPages,
        language,
        {
          threadId: checkpoint.threadId,
          outline,
          sources,
          completed,
          usage,
          inputChars: checkpoint.inputChars,
          outputChars: checkpoint.outputChars,
          emptySections: checkpoint.emptySections,
          unverified: checkpoint.unverified,
          repaired: checkpoint.repaired,
        },
        id,
      );
    },
    [state.status, state.unfinished, run],
  );

  const retry = useCallback(
    async (language: Language) => {
      if (state.reportId && state.question) {
        const saved = await loadReport(state.reportId);
        if (saved && saved.checkpoint.status !== 'done') {
          await resume(state.reportId, language);
          return;
        }
      }
      if (state.question) {
        start(state.question, state.pages, language);
      }
    },
    [state.reportId, state.question, state.pages, resume, start],
  );

  const cancel = useCallback(() => {
    controllerRef.current?.abort();
    void stopForegroundReport();
    setState((current) => ({ ...current, status: 'aborted' }));
  }, []);

  const discard = useCallback(
    async (id?: string) => {
      controllerRef.current?.abort();
      void stopForegroundReport();
      const target = id ?? state.reportId;
      if (target) {
        await deleteReport(target);
      }
      setState(INITIAL);
      await reloadUnfinished();
    },
    [state.reportId, reloadUnfinished],
  );

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    void stopForegroundReport();
    setState(INITIAL);
  }, []);

  const value = useMemo<ReportContextValue>(
    () => ({ ...state, start, resume, retry, cancel, discard, reset }),
    [state, start, resume, retry, cancel, discard, reset],
  );

  return <ReportContext.Provider value={value}>{children}</ReportContext.Provider>;
}

function applyEvent(current: ReportState, event: EngineEvent): ReportState {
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
      // Al reanudar, el motor re-emite las secciones ya guardadas para
      // reconstruir las citas: se reemplaza en vez de duplicar.
      const exists = current.completed.some((section) => section.title === next.title);
      return exists
        ? current
        : { ...current, completed: [...current.completed, next] };
    }
    case 'sources':
      return { ...current, sources: (event.sources as ApiSource[]) ?? current.sources };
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
}

export function useLongReport(): ReportContextValue {
  const context = useContext(ReportContext);
  if (!context) {
    throw new Error('useLongReport debe usarse dentro de ReportProvider');
  }
  return context;
}
