import * as SQLite from 'expo-sqlite';

import type {
  ApiSource,
  Citation,
  Confidence,
  Language,
  Mode,
  ResearchResult,
  SavedResearch,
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
