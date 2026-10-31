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
}

export const POLICIES: Record<Mode, Policy> = {
  quick: {
    maxQueries: 1,
    resultsPerQuery: 6,
    sourceBudget: 5,
    minSources: 1,
    minRerank: 1.0,
    minAuthority: -1,
    fetchTop: 3,
    model: 'deepseek-flash',
    thinking: false,
    effort: 'low',
    audit: false,
    reaudit: false,
    planWithLlm: false,
    maxAnswerWords: 300,
    domainCap: 2,
    querySuffix: '',
    recencyDays: null,
    maxRepairs: 0,
    maxOutputTokens: 3500,
  },
  deep: {
    maxQueries: 5,
    resultsPerQuery: 8,
    sourceBudget: 10,
    minSources: 2,
    minRerank: 1.5,
    minAuthority: -1,
    fetchTop: 7,
    model: 'deepseek-flash',
    thinking: true,
    effort: 'high',
    audit: true,
    reaudit: true,
    planWithLlm: true,
    maxAnswerWords: 950,
    domainCap: 2,
    querySuffix: '',
    recencyDays: null,
    maxRepairs: 1,
    maxOutputTokens: 16000,
  },
  academic: {
    maxQueries: 3,
    resultsPerQuery: 8,
    sourceBudget: 10,
    minSources: 2,
    minRerank: 1.5,
    minAuthority: 2,
    fetchTop: 8,
    model: 'deepseek-v4-pro',
    thinking: true,
    effort: 'high',
    audit: true,
    reaudit: true,
    planWithLlm: true,
    maxAnswerWords: 1000,
    domainCap: 2,
    querySuffix:
      ' site:arxiv.org OR site:nature.com OR site:science.org OR site:pubmed.ncbi.nlm.nih.gov OR site:acm.org',
    recencyDays: null,
    maxRepairs: 1,
    maxOutputTokens: 16000,
  },
  news: {
    maxQueries: 2,
    resultsPerQuery: 8,
    sourceBudget: 7,
    minSources: 2,
    minRerank: 1.2,
    minAuthority: -1,
    fetchTop: 5,
    model: 'deepseek-flash',
    thinking: false,
    effort: 'low',
    audit: true,
    reaudit: false,
    planWithLlm: true,
    maxAnswerWords: 600,
    domainCap: 2,
    querySuffix: '',
    recencyDays: 7,
    maxRepairs: 1,
    maxOutputTokens: 8000,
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
