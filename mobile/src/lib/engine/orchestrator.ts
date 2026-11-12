import type {
  Answer,
  AuditState,
  Confidence,
  Language,
  Mode,
  Plan,
  ResearchResult,
  SavedResearch,
  Usage,
} from '@/lib/types';

import { auditAnswer, makeFollowups } from './auditor';
import { estimateCost } from './cost';
import type { DeepSeekClient } from './deepseek';
import { POLICIES } from './policies';
import { buildPlan } from './planner';
import { publicSources, readMissing, searchAll, selectSources } from './retriever';
import {
  abstainAnswer,
  buildMessages,
  buildRepairMessages,
  sanitizeCitations,
  streamDraft,
} from './synth';
import {
  collectUnsupported,
  numeralLimitations,
  verifyNumerals,
} from './verify';
import type { EngineEvent, EngineSource } from './types';
import type { EngineStorage } from './storage';

export interface EngineRequest {
  question: string;
  mode: Mode;
  language: Language;
  history?: string;
}

export interface EngineOptions {
  client: DeepSeekClient;
  dailyBudgetUsd: number;
  storage: EngineStorage;
}

type Emit = (event: EngineEvent) => void;

const EMPTY_USAGE: Usage = {
  llm_calls: 0,
  searches: 0,
  fetches: 0,
  estimated_cost_usd: 0,
};

function emptyUsage(): Usage {
  return { ...EMPTY_USAGE };
}

function newThreadId(): string {
  return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function cachedResult(cached: SavedResearch, ageSeconds: number): ResearchResult {
  return {
    thread_id: cached.threadId,
    question: cached.question,
    mode: cached.mode,
    plan: {
      intent: cached.question,
      language: cached.language,
      queries: [],
      caveats: [],
      simplified: true,
    },
    answer: {
      markdown: cached.markdown,
      citations: cached.citations,
      confidence: cached.confidence,
      limitations: cached.limitations,
      followups: cached.followups,
    },
    sources: cached.sources,
    audit: null,
    usage: emptyUsage(),
    elapsed_ms: 0,
    cached: true,
    cache_age_seconds: ageSeconds,
    created_at: cached.createdAt,
  };
}

export async function runLocalResearch(
  request: EngineRequest,
  options: EngineOptions,
  emit: Emit,
  signal: AbortSignal,
): Promise<void> {
  const started = Date.now();
  const { client } = options;
  const { question, mode, language } = request;
  const history = request.history ?? '';
  const policy = POLICIES[mode];
  const usage = emptyUsage();
  let inputChars = 0;
  let outputChars = 0;
  const threadId = newThreadId();

  const stage = (name: string, detail = '') =>
    emit({ type: 'stage', stage: name, detail });

  if (options.dailyBudgetUsd > 0) {
    const spent = await options.storage.getSpentToday();
    if (spent >= options.dailyBudgetUsd) {
      emit({
        type: 'error',
        code: 'budget_exceeded',
        message: `Límite diario de $${options.dailyBudgetUsd.toFixed(
          2,
        )} alcanzado. Puedes subirlo en Ajustes o esperar a mañana.`,
        retryable: false,
      });
      return;
    }
  }

  // Noticias caduca pronto: una noticia de hace seis horas puede haber cambiado.
  const cacheHours = mode === 'news' ? 1.5 : 6;
  const cached = await options.storage.findCached(question, mode, language, cacheHours);
  if (cached) {
    const age = Math.max(
      0,
      Math.floor((Date.now() - new Date(cached.createdAt).getTime()) / 1000),
    );
    const result = cachedResult(cached, age);
    emit({ type: 'cached', age_seconds: age });
    emit({
      type: 'plan',
      intent: result.plan.intent,
      queries: [],
      simplified: true,
      caveats: result.plan.caveats,
    });
    emit({ type: 'sources', sources: result.sources });
    emit({ type: 'delta', text: result.answer.markdown });
    emit({ type: 'done', result });
    return;
  }

  stage('planning', 'interpretando la pregunta');
  const plan: Plan = await buildPlan(client, question, mode, language, policy, history);
  if (policy.planWithLlm) {
    usage.llm_calls += 1;
    inputChars += question.length + 900;
    outputChars += 220;
  }
  if (signal.aborted) {
    return;
  }
  emit({
    type: 'plan',
    intent: plan.intent,
    queries: plan.queries.map((query) => query.q),
    simplified: plan.simplified,
    caveats: plan.caveats,
  });

  stage('searching', `${plan.queries.length} consultas en paralelo`);
  const bundle = await searchAll(client, plan, policy, question);
  usage.searches += bundle.searches;
  if (signal.aborted) {
    return;
  }

  let sources: EngineSource[] = selectSources(bundle.results, policy);
  if (sources.length > 0) {
    stage('reading', `leyendo ${Math.min(sources.length, policy.fetchTop)} fuentes`);
    const read = await readMissing(client, sources, policy);
    sources = read.sources;
    usage.fetches += read.fetches;
  }
  if (signal.aborted) {
    return;
  }

  if (sources.length < policy.minSources) {
    const reason =
      sources.length === 0
        ? 'no encontré resultados utilizables'
        : `solo encontré ${sources.length} fuente(s) y el modo ${mode} exige al menos ${policy.minSources}`;
    await finishAbstention({
      question,
      mode,
      language,
      plan,
      sources,
      reason,
      threadId,
      usage,
      inputChars,
      outputChars,
      started,
      emit,
      stage,
      storage: options.storage,
    });
    return;
  }

  const publicList = publicSources(sources);
  await Promise.all(sources.map((source) => options.storage.saveContent(source)));
  emit({ type: 'sources', sources: publicList });

  stage('writing', `redactando con ${sources.length} fuentes`);
  const messages = buildMessages(question, sources, policy, history, language);
  const draft = await streamDraft(
    client,
    messages,
    policy,
    signal,
    (text) => emit({ type: 'delta', text }),
    (chars) => emit({ type: 'thinking', chars }),
  );
  if (signal.aborted) {
    return;
  }
  usage.llm_calls += 1;
  inputChars += question.length + sources.reduce((sum, source) => sum + source.content.length, 0);
  outputChars += draft.text.length;

  let sanitized = sanitizeCitations(draft.text, publicList);
  if (!sanitized.markdown.trim()) {
    const reason =
      `el modelo no generó texto (finish=${draft.finish || 'desconocido'}, ` +
      `razonamiento=${draft.reasoningChars} caracteres). Prueba una pregunta más concreta o el modo rápido`;
    await finishAbstention({
      question,
      mode,
      language,
      plan,
      sources,
      reason,
      threadId,
      usage,
      inputChars,
      outputChars,
      started,
      emit,
      stage,
      storage: options.storage,
    });
    return;
  }

  let answer: Answer = {
    markdown: sanitized.markdown,
    citations: sanitized.citations,
    confidence: 'media',
    limitations: plan.caveats.slice(0, 2),
    followups: [],
  };

  // Verificación determinista de cifras y citas (sin IA): se ejecuta siempre,
  // también en modos sin auditoría, porque no gasta saldo.
  let verify = verifyNumerals(sanitized.markdown, sources, { context: question });

  let audit: AuditState | null = null;
  if (policy.audit) {
    stage('verifying', 'comprobando que cada afirmación esté respaldada');
    audit = await auditAnswer(client, question, answer.markdown, sources);
    usage.llm_calls += 1;
    inputChars += answer.markdown.length + 3000;
    outputChars += 300;
    emit({
      type: 'audit',
      verdict: audit?.verdict ?? 'unavailable',
      unsupported: (audit?.unsupported ?? []).filter((claim) => claim.severity !== 'ok'),
      notes: audit?.notes ?? 'la verificación no se pudo ejecutar',
    });
    if (signal.aborted) {
      return;
    }

    let repairs = 0;
    // Se repara mientras el auditor lo pida O queden cifras sin respaldo.
    while (
      (audit?.verdict === 'repair' || verify.unsupported.length > 0) &&
      repairs < policy.maxRepairs
    ) {
      repairs += 1;
      const unsupported = collectUnsupported(audit, verify);
      stage('repairing', `corrigiendo ${unsupported.length} afirmación(es)`);
      emit({ type: 'reset' });

      const repairMessages = buildRepairMessages(
        question,
        sources,
        policy,
        answer.markdown,
        unsupported,
        history,
        language,
      );
      const repair = await streamDraft(
        client,
        repairMessages,
        policy,
        signal,
        (text) => emit({ type: 'delta', text }),
        (chars) => emit({ type: 'thinking', chars }),
      );
      if (signal.aborted) {
        return;
      }
      usage.llm_calls += 1;
      outputChars += repair.text.length;

      if (!repair.text.trim()) {
        answer.limitations = [
          ...answer.limitations,
          'La corrección automática no produjo texto; se mantiene el borrador original.',
        ].slice(0, 5);
        break;
      }

      sanitized = sanitizeCitations(repair.text, publicList);
      answer = {
        ...answer,
        markdown: sanitized.markdown,
        citations: sanitized.citations,
      };
      verify = verifyNumerals(sanitized.markdown, sources, { context: question });

      if (policy.reaudit) {
        stage('verifying', 're-verificando la corrección');
        audit = await auditAnswer(client, question, answer.markdown, sources);
        usage.llm_calls += 1;
        emit({
          type: 'audit',
          verdict: audit?.verdict ?? 'unavailable',
          unsupported: (audit?.unsupported ?? []).filter(
            (claim) => claim.severity !== 'ok',
          ),
          notes: audit?.notes ?? 'la verificación no se pudo ejecutar',
        });
      } else {
        audit = { verdict: 'pass', unsupported: [], notes: 'reparado sin re-auditoría' };
      }
    }

    if (audit?.verdict === 'abstain') {
      await finishAbstention({
        question,
        mode,
        language,
        plan,
        sources,
        reason: audit.notes || 'la evidencia no sostiene el núcleo de la respuesta',
        threadId,
        usage,
        inputChars,
        outputChars,
        started,
        emit,
        stage,
        storage: options.storage,
      });
      return;
    }
  }

  const pending = (audit?.unsupported ?? []).filter((claim) => claim.severity !== 'ok');
  const hasUnsupportedNumbers = verify.unsupported.length > 0;
  let confidence: Confidence = 'media';
  if (hasUnsupportedNumbers) {
    // Una cifra inventada es grave: baja siempre.
    confidence = 'baja';
  } else if (audit) {
    if (
      audit.verdict === 'pass' &&
      pending.length === 0 &&
      verify.weakCitations.length === 0
    ) {
      confidence = 'alta';
    } else if (pending.length >= 3) {
      // Muchas afirmaciones sin respaldo: la respuesta no es fiable.
      confidence = 'baja';
    }
    // 1–2 detalles menores sin verificar se quedan en «media» y se listan.
  }

  const limitations = [...answer.limitations];
  limitations.push(...numeralLimitations(verify));
  if (!audit) {
    limitations.push('No se pudo ejecutar la verificación automática de esta respuesta.');
  }
  if (pending.length > 0) {
    limitations.push(
      ...pending.slice(0, 2).map((claim) => `Sin verificar: ${claim.claim.slice(0, 140)}`),
    );
  }

  const followups = await makeFollowups(client, question, answer.markdown, language);
  if (followups.length > 0) {
    usage.llm_calls += 1;
  }

  const cost = estimateCost(
    policy.model,
    inputChars,
    outputChars,
    usage.searches,
    usage.fetches,
  );
  usage.estimated_cost_usd = cost;
  await options.storage.addSpend(cost);

  const result: ResearchResult = {
    thread_id: threadId,
    question,
    mode,
    plan,
    answer: {
      ...answer,
      confidence,
      limitations: limitations.slice(0, 5),
      followups,
    },
    sources: publicList,
    audit,
    usage,
    elapsed_ms: Date.now() - started,
    cached: false,
    cache_age_seconds: null,
    created_at: new Date().toISOString(),
  };
  emit({ type: 'done', result });
}

interface AbstentionArgs {
  question: string;
  mode: Mode;
  language: Language;
  plan: Plan;
  sources: EngineSource[];
  reason: string;
  threadId: string;
  usage: Usage;
  inputChars: number;
  outputChars: number;
  started: number;
  emit: Emit;
  stage: (name: string, detail?: string) => void;
  storage: EngineStorage;
}

async function finishAbstention(args: AbstentionArgs): Promise<void> {
  const {
    question,
    mode,
    language,
    plan,
    sources,
    reason,
    threadId,
    usage,
    inputChars,
    outputChars,
    started,
    emit,
    stage,
    storage,
  } = args;
  stage('abstaining', 'no hay evidencia suficiente');
  const publicList = publicSources(sources);
  if (publicList.length > 0) {
    emit({ type: 'sources', sources: publicList });
  }
  const answer = abstainAnswer(question, reason, publicList, language);
  emit({ type: 'reset' });
  for (let i = 0; i < answer.markdown.length; i += 120) {
    emit({ type: 'delta', text: answer.markdown.slice(i, i + 120) });
  }

  const cost = estimateCost(
    POLICIES[mode].model,
    inputChars,
    outputChars,
    usage.searches,
    usage.fetches,
  );
  usage.estimated_cost_usd = cost;
  await storage.addSpend(cost);

  const result: ResearchResult = {
    thread_id: threadId,
    question,
    mode,
    plan,
    answer,
    sources: publicList,
    audit: { verdict: 'abstain', unsupported: [], notes: reason },
    usage,
    elapsed_ms: Date.now() - started,
    cached: false,
    cache_age_seconds: null,
    created_at: new Date().toISOString(),
  };
  emit({ type: 'done', result });
}
