import * as SQLite from 'expo-sqlite';

import type {
  ApiSource,
  Citation,
  Confidence,
  Language,
  Mode,
  ResearchResult,
  SavedResearch,
  Stats,
} from './types';

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

function database(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync('atalaya.db').then(async (db) => {
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS researches (
          id TEXT PRIMARY KEY NOT NULL,
          thread_id TEXT NOT NULL,
          question TEXT NOT NULL,
          mode TEXT NOT NULL,
          language TEXT NOT NULL,
          markdown TEXT NOT NULL,
          sources TEXT NOT NULL,
          citations TEXT NOT NULL,
          confidence TEXT NOT NULL,
          limitations TEXT NOT NULL,
          followups TEXT NOT NULL,
          cached INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_researches_created
          ON researches (created_at DESC);
        CREATE TABLE IF NOT EXISTS source_content (
          id TEXT PRIMARY KEY NOT NULL,
          title TEXT NOT NULL,
          url TEXT NOT NULL,
          content TEXT NOT NULL,
          stored_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS spend (
          day TEXT PRIMARY KEY NOT NULL,
          usd REAL NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS feedback (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          question TEXT NOT NULL,
          rating TEXT NOT NULL,
          mode TEXT,
          confidence TEXT,
          created_at TEXT NOT NULL
        );
      `);
      return db;
    });
  }
  return databasePromise;
}

interface Row {
  id: string;
  thread_id: string;
  question: string;
  mode: string;
  language: string;
  markdown: string;
  sources: string;
  citations: string;
  confidence: string;
  limitations: string;
  followups: string;
  cached: number;
  created_at: string;
}

function safeParse<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function toSaved(row: Row): SavedResearch {
  return {
    id: row.id,
    threadId: row.thread_id,
    question: row.question,
    mode: row.mode as Mode,
    language: row.language as Language,
    markdown: row.markdown,
    sources: safeParse<ApiSource[]>(row.sources, []),
    citations: safeParse<Citation[]>(row.citations, []),
    confidence: row.confidence as Confidence,
    limitations: safeParse<string[]>(row.limitations, []),
    followups: safeParse<string[]>(row.followups, []),
    cached: row.cached === 1,
    createdAt: row.created_at,
  };
}

export async function saveResearch(
  result: ResearchResult,
  language: Language,
): Promise<string> {
  const db = await database();
  const created = result.created_at || new Date().toISOString();
  const id = `${result.thread_id}-${created}`;

  await db.runAsync(
    `INSERT OR REPLACE INTO researches
      (id, thread_id, question, mode, language, markdown, sources, citations,
       confidence, limitations, followups, cached, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    result.thread_id,
    result.question,
    result.mode,
    language,
    result.answer.markdown,
    JSON.stringify(result.sources),
    JSON.stringify(result.answer.citations),
    result.answer.confidence,
    JSON.stringify(result.answer.limitations),
    JSON.stringify(result.answer.followups),
    result.cached ? 1 : 0,
    created,
  );
  return id;
}

export async function listResearches(
  query = '',
  limit = 60,
): Promise<SavedResearch[]> {
  const db = await database();
  const term = query.trim();
  const rows = term
    ? await db.getAllAsync<Row>(
        `SELECT * FROM researches
         WHERE question LIKE ? OR markdown LIKE ?
         ORDER BY created_at DESC LIMIT ?`,
        `%${term}%`,
        `%${term}%`,
        limit,
      )
    : await db.getAllAsync<Row>(
        `SELECT * FROM researches ORDER BY created_at DESC LIMIT ?`,
        limit,
      );
  return rows.map(toSaved);
}

export async function getResearch(id: string): Promise<SavedResearch | null> {
  const db = await database();
  const row = await db.getFirstAsync<Row>(
    'SELECT * FROM researches WHERE id = ?',
    id,
  );
  return row ? toSaved(row) : null;
}

export async function deleteResearch(id: string): Promise<void> {
  const db = await database();
  await db.runAsync('DELETE FROM researches WHERE id = ?', id);
}

export async function clearResearches(): Promise<void> {
  const db = await database();
  await db.runAsync('DELETE FROM researches');
}

export async function countResearches(): Promise<number> {
  const db = await database();
  const row = await db.getFirstAsync<{ total: number }>(
    'SELECT COUNT(*) AS total FROM researches',
  );
  return row?.total ?? 0;
}

// --------------------------------------------------------------------------
// Caché, contenido de fuentes, gasto y feedback (motor local)
// --------------------------------------------------------------------------
export async function findCachedResearch(
  question: string,
  mode: Mode,
  language: Language,
  maxAgeHours = 6,
): Promise<SavedResearch | null> {
  const db = await database();
  const cutoff = new Date(Date.now() - maxAgeHours * 3_600_000).toISOString();
  const row = await db.getFirstAsync<Row>(
    `SELECT * FROM researches
     WHERE question = ? AND mode = ? AND language = ? AND created_at >= ?
     ORDER BY created_at DESC LIMIT 1`,
    question,
    mode,
    language,
    cutoff,
  );
  return row ? toSaved(row) : null;
}

export async function saveSourceContent(
  source: { id: string; title: string; url: string; content: string },
): Promise<void> {
  if (!source.id || !source.content.trim()) {
    return;
  }
  const db = await database();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT OR REPLACE INTO source_content (id, title, url, content, stored_at)
     VALUES (?, ?, ?, ?, ?)`,
    source.id,
    source.title,
    source.url,
    source.content.slice(0, 40_000),
    now,
  );
  const cutoff = new Date(Date.now() - 48 * 3_600_000).toISOString();
  await db.runAsync('DELETE FROM source_content WHERE stored_at < ?', cutoff);
}

export async function getSourceContent(
  id: string,
  maxAgeHours = 24,
): Promise<{ id: string; title: string; url: string; content: string; age_seconds: number } | null> {
  const db = await database();
  const cutoff = new Date(Date.now() - maxAgeHours * 3_600_000).toISOString();
  const row = await db.getFirstAsync<{
    id: string;
    title: string;
    url: string;
    content: string;
    stored_at: string;
  }>(
    'SELECT * FROM source_content WHERE id = ? AND stored_at >= ?',
    id,
    cutoff,
  );
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    title: row.title,
    url: row.url,
    content: row.content,
    age_seconds: Math.max(
      0,
      Math.floor((Date.now() - new Date(row.stored_at).getTime()) / 1000),
    ),
  };
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getSpentToday(): Promise<number> {
  const db = await database();
  const row = await db.getFirstAsync<{ usd: number }>(
    'SELECT usd FROM spend WHERE day = ?',
    todayKey(),
  );
  return row?.usd ?? 0;
}

export async function addSpend(usd: number): Promise<void> {
  if (usd <= 0) {
    return;
  }
  const db = await database();
  await db.runAsync(
    `INSERT INTO spend (day, usd) VALUES (?, ?)
     ON CONFLICT(day) DO UPDATE SET usd = usd + excluded.usd`,
    todayKey(),
    usd,
  );
}

export async function saveLocalFeedback(payload: {
  question: string;
  rating: 'up' | 'down';
  mode?: Mode;
  confidence?: string;
}): Promise<void> {
  const db = await database();
  await db.runAsync(
    'INSERT INTO feedback (question, rating, mode, confidence, created_at) VALUES (?, ?, ?, ?, ?)',
    payload.question,
    payload.rating,
    payload.mode ?? null,
    payload.confidence ?? null,
    new Date().toISOString(),
  );
}

export async function getLocalStats(dailyLimitUsd: number): Promise<Stats> {
  const db = await database();
  const spent = await getSpentToday();
  const feedbackRows = await db.getAllAsync<{ rating: string }>(
    'SELECT rating FROM feedback',
  );
  const up = feedbackRows.filter((row) => row.rating === 'up').length;
  const down = feedbackRows.filter((row) => row.rating === 'down').length;
  const total = feedbackRows.length;
  const contentRow = await db.getFirstAsync<{ total: number }>(
    'SELECT COUNT(*) AS total FROM source_content',
  );
  const threadsRow = await db.getFirstAsync<{ total: number }>(
    'SELECT COUNT(*) AS total FROM researches',
  );

  return {
    spend: {
      daily_limit_usd: dailyLimitUsd,
      spent_today_usd: Number(spent.toFixed(6)),
      remaining_today_usd: Math.max(0, Number((dailyLimitUsd - spent).toFixed(6))),
      budget_enabled: dailyLimitUsd > 0,
    },
    cache: { entries: 0, hits: 0, misses: 0, hit_rate: 0 },
    content: { entries: contentRow?.total ?? 0 },
    feedback: {
      total,
      up,
      down,
      positive_rate: total ? Number((up / total).toFixed(3)) : 0,
    },
    threads: threadsRow?.total ?? 0,
  };
}
