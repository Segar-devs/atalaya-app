import type { Mode } from '@/lib/types';

export interface Policy {
  maxQueries: number;
  resultsPerQuery: number;
  sourceBudget: number;
  minSources: number;
  minRerank: number;
  minAuthority: number;
  fetchTop: number;
  model: 'deepseek-flash' | 'deepseek-v4-pro';
  thinking: boolean;
  effort: 'low' | 'high' | 'max';
  audit: boolean;
  reaudit: boolean;
  planWithLlm: boolean;
  maxAnswerWords: number;
  domainCap: number;
  querySuffix: string;
  recencyDays: number | null;
  maxRepairs: number;
  maxOutputTokens: number;
  /** Redacción y verificación a temperatura 0: respuestas más literales a las fuentes. */
  temperature: number;
}

export const POLICIES: Record<Mode, Policy> = {
  quick: {
    maxQueries: 3,
    resultsPerQuery: 8,
    sourceBudget: 8,
    minSources: 1,
    minRerank: 1.0,
    minAuthority: -1,
    fetchTop: 6,
    model: 'deepseek-flash',
    thinking: false,
    effort: 'low',
    audit: false,
    reaudit: false,
    planWithLlm: false,
    maxAnswerWords: 350,
    domainCap: 2,
    querySuffix: '',
    recencyDays: null,
    maxRepairs: 0,
    maxOutputTokens: 3500,
    temperature: 0,
  },
  deep: {
    maxQueries: 5,
    resultsPerQuery: 10,
    sourceBudget: 18,
    minSources: 2,
    minRerank: 1.5,
    minAuthority: -1,
    fetchTop: 14,
    model: 'deepseek-flash',
    thinking: true,
    effort: 'high',
    audit: true,
    reaudit: true,
    planWithLlm: true,
    maxAnswerWords: 1200,
    domainCap: 3,
    querySuffix: '',
    recencyDays: null,
    maxRepairs: 1,
    maxOutputTokens: 16000,
    temperature: 0,
  },
  academic: {
    maxQueries: 7,
    resultsPerQuery: 10,
    sourceBudget: 30,
    minSources: 2,
    minRerank: 1.5,
    minAuthority: 3,
    fetchTop: 26,
    model: 'deepseek-v4-pro',
    thinking: true,
    effort: 'high',
    audit: true,
    reaudit: true,
    planWithLlm: true,
    maxAnswerWords: 1400,
    domainCap: 3,
    querySuffix: '',
    recencyDays: null,
    maxRepairs: 1,
    maxOutputTokens: 16000,
    temperature: 0,
  },
  news: {
    maxQueries: 3,
    resultsPerQuery: 8,
    sourceBudget: 10,
    minSources: 2,
    minRerank: 1.2,
    minAuthority: -1,
    fetchTop: 8,
    model: 'deepseek-flash',
    thinking: false,
    effort: 'low',
    audit: true,
    reaudit: false,
    planWithLlm: true,
    maxAnswerWords: 700,
    domainCap: 2,
    querySuffix: '',
    recencyDays: 7,
    maxRepairs: 1,
    maxOutputTokens: 8000,
    temperature: 0,
  },
  docs: {
    // No hay búsqueda web: estas cifras solo gobiernan la redacción, la
    // auditoría y el presupuesto de tokens del módulo Documentos.
    maxQueries: 4,
    resultsPerQuery: 0,
    sourceBudget: 24,
    minSources: 1,
    minRerank: 0,
    minAuthority: -1,
    fetchTop: 0,
    model: 'deepseek-flash',
    thinking: true,
    effort: 'high',
    audit: true,
    reaudit: true,
    planWithLlm: true,
    maxAnswerWords: 1200,
    domainCap: 100,
    querySuffix: '',
    recencyDays: null,
    maxRepairs: 1,
    maxOutputTokens: 12000,
    temperature: 0,
  },
  report: {
    // Informe largo: muchas consultas y fuentes, escritura por secciones y
    // auditoría por bloque. El presupuesto de palabras se calcula por sección.
    maxQueries: 28,
    resultsPerQuery: 10,
    sourceBudget: 40,
    minSources: 2,
    minRerank: 1.0,
    minAuthority: -1,
    fetchTop: 30,
    model: 'deepseek-flash',
    thinking: true,
    effort: 'high',
    audit: true,
    reaudit: true,
    planWithLlm: true,
    maxAnswerWords: 1500,
    domainCap: 4,
    querySuffix: '',
    recencyDays: null,
    maxRepairs: 1,
    maxOutputTokens: 6000,
    temperature: 0,
  },
};

export const DENY_DOMAINS = new Set([
  'pinterest.com',
  'quora.com',
  'facebook.com',
  'instagram.com',
  'tiktok.com',
  'x.com',
  'twitter.com',
]);
