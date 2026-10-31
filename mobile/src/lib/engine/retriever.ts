import type { ApiSource, Plan } from '@/lib/types';

import type { DeepSeekClient, SearchResult } from './deepseek';
import { DENY_DOMAINS, type Policy } from './policies';
import type { EngineSource } from './types';

const CONTENT_LIMIT = 24_000;

export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(Math.max(1, limit), items.length) }, () => run()),
  );
  return results;
}

export function hashUrl(url: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < url.length; i += 1) {
    const code = url.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export function isPdfUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('.pdf') ||
    lower.includes('/pdf/') ||
    lower.includes('format=pdf') ||
    lower.includes('filetype=pdf')
  );
}

function splitUrl(url: string): { host: string; path: string; query: string } | null {
  const match = /^https?:\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?/i.exec(url.trim());
  if (!match) {
    return null;
  }
  return {
    host: match[1].toLowerCase().replace(/^www\./, ''),
    path: match[2] || '/',
    query: match[3] || '',
  };
}

function canonicalUrl(url: string): string {
  const parts = splitUrl(url);
  if (!parts) {
    return url.trim();
  }
  const query = parts.query
    .split('&')
    .filter((pair) => {
      const key = pair.split('=')[0]?.toLowerCase() ?? '';
      return key && !key.startsWith('utm_') && !['fbclid', 'gclid', 'ref'].includes(key);
    })
    .join('&');
  const path = parts.path.replace(/\/+$/, '');
  return `${parts.host}${path}${query ? `?${query}` : ''}`;
}

function domainOf(url: string): string {
  return splitUrl(url)?.host ?? '';
}

function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Dominios que suelen sostener una afirmación mejor que la media. */
const PREFERRED_DOMAINS =
  /(\.edu$|\.gov$|\.ac\.[a-z]{2}$|arxiv\.org$|acm\.org$|nature\.com$|science\.org$|ncbi\.nlm\.nih\.gov$|rfc-editor\.org$|w3\.org$|developer\.mozilla\.org$|docs\.microsoft\.com$|developer\.android\.com$|who\.int$|europa\.eu$)/i;

function scoreResult(result: SearchResult, now: number): number {
  let score = Number(result.rerank_score ?? 0);
  const host = typeof result.url === 'string' ? domainOf(result.url) : '';
  if (host && PREFERRED_DOMAINS.test(`.${host}`)) {
    score += 0.25;
  }
  if (typeof result.authority === 'number' && result.authority >= 0) {
    score += 0.12 * result.authority;
  }
  const published = parseDate(result.date);
  if (published) {
    const days = Math.max(0, (now - published.getTime()) / 86_400_000);
    if (days <= 30) {
      score += 0.35;
    } else if (days <= 365) {
      score += 0.12;
    }
  }
  return score;
}

function allowedDomain(domain: string): boolean {
  if (!domain) {
    return false;
  }
  return ![...DENY_DOMAINS].some(
    (denied) => domain === denied || domain.endsWith(`.${denied}`),
  );
}

export interface SearchBundle {
  results: SearchResult[];
  searches: number;
}

export async function searchAll(
  client: DeepSeekClient,
  plan: Plan,
  policy: Policy,
  question: string,
): Promise<SearchBundle> {
  const batches = await mapLimit(plan.queries, 4, async (query) => {
    try {
      return await client.search(query.q, policy.resultsPerQuery, question);
    } catch {
      return [];
    }
  });
  return {
    results: batches.flat(),
    searches: plan.queries.length,
  };
}

export function selectSources(results: SearchResult[], policy: Policy): EngineSource[] {
  const now = Date.now();
  const best = new Map<string, { score: number; result: SearchResult }>();

  for (const result of results) {
    const url = typeof result.url === 'string' ? result.url : '';
    const title = typeof result.title === 'string' ? result.title.trim() : '';
    if (!url.startsWith('http') || !title) {
      continue;
    }
    const domain = domainOf(url);
    if (!allowedDomain(domain)) {
      continue;
    }
    // En noticias la fecha es un corte, no una suma de puntos: un artículo de
    // hace dos años con buena relevancia no es una noticia.
    if (policy.recencyDays !== null) {
      const published = parseDate(result.date);
      if (published) {
        const days = (now - published.getTime()) / 86_400_000;
        if (days > policy.recencyDays) {
          continue;
        }
      }
    }
    if (typeof result.rerank_score === 'number' && result.rerank_score < policy.minRerank) {
      continue;
    }
    if (
      policy.minAuthority >= 0 &&
      typeof result.authority === 'number' &&
      result.authority >= 0 &&
      result.authority < policy.minAuthority
    ) {
      continue;
    }
    const body = String(result.summary || result.content || result.snippet || '');
    if (body.trim().length < 80) {
      continue;
    }

    const key = canonicalUrl(url);
    const score = scoreResult(result, now);
    const current = best.get(key);
    if (!current || score > current.score) {
      best.set(key, { score, result });
    }
  }

  const ranked = [...best.values()].sort((a, b) => b.score - a.score);
  const selected: { score: number; result: SearchResult }[] = [];
  const perDomain = new Map<string, number>();
  const stories: string[][] = [];

  // Misma noticia en cinco medios: el cable se republica y acabas citando una
  // sola fuente cinco veces. Se queda la versión mejor puntuada (autoridad y
  // fecha ya están en el score) y se descartan los titulares casi iguales.
  const stopWords = new Set([
    'para', 'como', 'este', 'esta', 'esto', 'sobre', 'entre', 'desde', 'hasta',
    'cuando', 'donde', 'porque', 'aunque', 'tras', 'ante', 'sino', 'solo',
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'has',
  ]);
  const storyWords = (title: string): string[] =>
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 3 && !stopWords.has(word));
  const sameStory = (a: string[], b: string[]): boolean => {
    if (a.length < 3 || b.length < 3) {
      return false;
    }
    const setB = new Set(b);
    const shared = a.filter((word) => setB.has(word)).length;
    return shared / Math.min(a.length, b.length) >= 0.6;
  };

  for (const item of ranked) {
    const domain = domainOf(String(item.result.url));
    if ((perDomain.get(domain) ?? 0) >= policy.domainCap) {
      continue;
    }
    const words = storyWords(String(item.result.title ?? ''));
    if (stories.some((kept) => sameStory(kept, words))) {
      continue;
    }
    stories.push(words);
    perDomain.set(domain, (perDomain.get(domain) ?? 0) + 1);
    selected.push(item);
    if (selected.length >= policy.sourceBudget) {
      break;
    }
  }

  return selected.map((item, index) => {
    const result = item.result;
    const url = String(result.url);
    const content = String(result.content ?? '');
    const excerpt = String(result.summary || result.snippet || content.slice(0, 1000));
    return {
      n: index + 1,
      id: hashUrl(url),
      url,
      title: String(result.title).slice(0, 300),
      domain: domainOf(url),
      published: typeof result.date === 'string' ? result.date : null,
      authority: typeof result.authority === 'number' ? result.authority : -1,
      rerank: Number(result.rerank_score ?? 0),
      excerpt: excerpt.slice(0, 4000),
      fetched: false,
      is_pdf: isPdfUrl(url),
      content: content.slice(0, CONTENT_LIMIT),
    };
  });
}

export async function readMissing(
  client: DeepSeekClient,
  sources: EngineSource[],
  policy: Policy,
): Promise<{ sources: EngineSource[]; fetches: number }> {
  const candidates = sources
    .filter((source) => source.content.length < 400 && !source.is_pdf)
    .slice(0, policy.fetchTop);

  if (candidates.length === 0) {
    return { sources, fetches: 0 };
  }

  const updated = await mapLimit(candidates, 3, async (source) => {
    try {
      const page = await client.fetchPage(source.url);
      if (!page.content || page.content.length < 200) {
        return source;
      }
      return {
        ...source,
        content: page.content.slice(0, CONTENT_LIMIT),
        fetched: true,
        title: source.title || page.title || source.url,
      };
    } catch {
      return source;
    }
  });

  const byUrl = new Map(updated.map((source) => [source.url, source]));
  return {
    sources: sources.map((source) => byUrl.get(source.url) ?? source),
    fetches: candidates.length,
  };
}

export function publicSources(sources: EngineSource[]): ApiSource[] {
  return sources.map(({ content: _content, ...rest }) => rest);
}
