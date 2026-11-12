import * as SQLite from 'expo-sqlite';

import { ftsQuery } from './doc-search';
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

/**
 * Súbela cuando cambie el comportamiento del motor (verificación, confianza,
 * etc.). Los resultados guardados con otra versión dejan de reutilizarse como
 * caché, pero siguen en el historial. Así una mejora no queda tapada por un
 * resultado viejo durante las 6 h de caché.
 */
export const ENGINE_VERSION = 2;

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
          abstained INTEGER NOT NULL DEFAULT 0,
          engine_version INTEGER NOT NULL DEFAULT 0,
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
        CREATE TABLE IF NOT EXISTS documents (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          pages INTEGER NOT NULL DEFAULT 0,
          chars INTEGER NOT NULL DEFAULT 0,
          chunk_count INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS doc_chunks (
          id TEXT PRIMARY KEY NOT NULL,
          document_id TEXT NOT NULL,
          page INTEGER NOT NULL,
          chunk_index INTEGER NOT NULL,
          text TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_chunks_document
          ON doc_chunks (document_id, chunk_index);
        CREATE VIRTUAL TABLE IF NOT EXISTS doc_chunks_fts USING fts5(
          text,
          content='doc_chunks',
          content_rowid='rowid'
        );
        CREATE TRIGGER IF NOT EXISTS doc_chunks_ai AFTER INSERT ON doc_chunks BEGIN
          INSERT INTO doc_chunks_fts (rowid, text) VALUES (new.rowid, new.text);
        END;
        CREATE TRIGGER IF NOT EXISTS doc_chunks_ad AFTER DELETE ON doc_chunks BEGIN
          INSERT INTO doc_chunks_fts (doc_chunks_fts, rowid, text)
          VALUES ('delete', old.rowid, old.text);
        END;
        CREATE TABLE IF NOT EXISTS reports (
          id TEXT PRIMARY KEY NOT NULL,
          thread_id TEXT NOT NULL,
          question TEXT NOT NULL,
          pages INTEGER NOT NULL,
          status TEXT NOT NULL,
          outline TEXT NOT NULL,
          sources TEXT NOT NULL,
          usage TEXT NOT NULL,
          input_chars INTEGER NOT NULL DEFAULT 0,
          output_chars INTEGER NOT NULL DEFAULT 0,
          empty_sections INTEGER NOT NULL DEFAULT 0,
          unverified INTEGER NOT NULL DEFAULT 0,
          repaired INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS report_sections (
          id TEXT PRIMARY KEY NOT NULL,
          report_id TEXT NOT NULL,
          section_index INTEGER NOT NULL,
          title TEXT NOT NULL,
          text TEXT NOT NULL,
          words INTEGER NOT NULL DEFAULT 0,
          empty INTEGER NOT NULL DEFAULT 0,
          done_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_report_sections_report
          ON report_sections (report_id, section_index);
      `);
      // Bases creadas antes de 0.8.0 no tienen la columna: se añade sin perder
      // el historial. Sirve para no reutilizar nunca una abstención como caché.
      const columns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(researches)',
      );
      if (!columns.some((column) => column.name === 'abstained')) {
        await db.execAsync(
          'ALTER TABLE researches ADD COLUMN abstained INTEGER NOT NULL DEFAULT 0',
        );
      }
      // Versión del motor por fila: permite invalidar la caché sin borrar el
      // historial cuando cambia el comportamiento del motor.
      if (!columns.some((column) => column.name === 'engine_version')) {
        await db.execAsync(
          'ALTER TABLE researches ADD COLUMN engine_version INTEGER NOT NULL DEFAULT 0',
        );
      }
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
  abstained: number;
  engine_version: number;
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
  const abstained = result.audit?.verdict === 'abstain' ? 1 : 0;

  await db.runAsync(
    `INSERT OR REPLACE INTO researches
      (id, thread_id, question, mode, language, markdown, sources, citations,
       confidence, limitations, followups, cached, abstained, engine_version,
       created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    abstained,
    ENGINE_VERSION,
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
  const saved = rows.map(toSaved);
  // DIAGNÓSTICO TEMPORAL: deja en logcat la última investigación guardada.
  if (saved[0]) {
    console.warn(
      '[diag:last]',
      JSON.stringify({
        q: saved[0].question,
        confidence: saved[0].confidence,
        limitations: saved[0].limitations,
        md: saved[0].markdown.slice(0, 700),
      }),
    );
  }
  return saved;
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
       AND abstained = 0 AND engine_version = ?
     ORDER BY created_at DESC LIMIT 1`,
    question,
    mode,
    language,
    cutoff,
    ENGINE_VERSION,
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

// --- Documentos propios -----------------------------------------------------

export interface StoredDocument {
  id: string;
  name: string;
  pages: number;
  chars: number;
  chunks: number;
  createdAt: string;
}

export interface DocHit {
  documentId: string;
  documentName: string;
  page: number;
  chunkIndex: number;
  text: string;
  score: number;
}

interface DocumentRow {
  id: string;
  name: string;
  pages: number;
  chars: number;
  chunk_count: number;
  created_at: string;
}

export async function saveDocument(input: {
  id: string;
  name: string;
  pages: number;
  chars: number;
  chunks: { index: number; page: number; text: string }[];
}): Promise<void> {
  const db = await database();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT OR REPLACE INTO documents (id, name, pages, chars, chunk_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      input.id,
      input.name,
      input.pages,
      input.chars,
      input.chunks.length,
      new Date().toISOString(),
    );
    for (const chunk of input.chunks) {
      await db.runAsync(
        `INSERT OR REPLACE INTO doc_chunks (id, document_id, page, chunk_index, text)
         VALUES (?, ?, ?, ?, ?)`,
        `${input.id}:${chunk.index}`,
        input.id,
        chunk.page,
        chunk.index,
        chunk.text,
      );
    }
  });
}

export async function listDocuments(): Promise<StoredDocument[]> {
  const db = await database();
  const rows = await db.getAllAsync<DocumentRow>(
    `SELECT * FROM documents ORDER BY created_at DESC`,
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    pages: row.pages,
    chars: row.chars,
    chunks: row.chunk_count,
    createdAt: row.created_at,
  }));
}

export async function deleteDocument(id: string): Promise<void> {
  const db = await database();
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM doc_chunks WHERE document_id = ?`, id);
    await db.runAsync(`DELETE FROM documents WHERE id = ?`, id);
    // Los fragmentos guardados para poder abrir una cita dejan de tener sentido
    // con el documento borrado.
    await db.runAsync(`DELETE FROM source_content WHERE id LIKE ?`, `doc:${id}:%`);
  });
}

/** Comprueba que la base abrió y que FTS5 está disponible en este APK. */
export async function docsIndexAvailable(): Promise<boolean> {
  try {
    const db = await database();
    const row = await db.getFirstAsync<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'doc_chunks_fts'`,
    );
    return Boolean(row?.name);
  } catch {
    return false;
  }
}

/**
 * Primeros fragmentos de un documento (o de todos, si no se indica ninguno).
 * Es la red de seguridad para peticiones globales del tipo «resume esto»,
 * donde no hay términos que buscar en el texto.
 */
export async function firstChunks(
  documentId: string | undefined,
  limit = 5,
): Promise<DocHit[]> {
  const db = await database();
  try {
    const rows = documentId
      ? await db.getAllAsync<{
          document_id: string;
          page: number;
          chunk_index: number;
          text: string;
          name: string;
        }>(
          `SELECT c.document_id, c.page, c.chunk_index, c.text, d.name
           FROM doc_chunks c
           JOIN documents d ON d.id = c.document_id
           WHERE c.document_id = ?
           ORDER BY c.chunk_index
           LIMIT ?`,
          documentId,
          limit,
        )
      : await db.getAllAsync<{
          document_id: string;
          page: number;
          chunk_index: number;
          text: string;
          name: string;
        }>(
          `SELECT c.document_id, c.page, c.chunk_index, c.text, d.name
           FROM doc_chunks c
           JOIN documents d ON d.id = c.document_id
           ORDER BY d.created_at DESC, c.chunk_index
           LIMIT ?`,
          limit,
        );
    return rows.map((row) => ({
      documentId: row.document_id,
      documentName: row.name,
      page: row.page,
      chunkIndex: row.chunk_index,
      text: row.text,
      score: 0,
    }));
  } catch {
    return [];
  }
}

/**
 * Fragmentos que mejor responden a la pregunta. Si no hay coincidencias
 * léxicas, devuelve vacío: es la señal para que el motor se abstenga en vez de
 * inventar. `documentId` limita la búsqueda a un solo archivo (una sección por
 * documento cuando la pregunta es global).
 */
export async function searchChunks(
  question: string,
  limit = 8,
  documentId?: string,
): Promise<DocHit[]> {
  const query = ftsQuery(question);
  if (!query) {
    return [];
  }
  const db = await database();
  try {
    const rows = documentId
      ? await db.getAllAsync<{
          document_id: string;
          page: number;
          chunk_index: number;
          text: string;
          name: string;
          score: number;
        }>(
          `SELECT c.document_id, c.page, c.chunk_index, c.text, d.name,
                  bm25(doc_chunks_fts) AS score
           FROM doc_chunks_fts
           JOIN doc_chunks c ON c.rowid = doc_chunks_fts.rowid
           JOIN documents d ON d.id = c.document_id
           WHERE doc_chunks_fts MATCH ? AND c.document_id = ?
           ORDER BY score
           LIMIT ?`,
          query,
          documentId,
          limit,
        )
      : await db.getAllAsync<{
          document_id: string;
          page: number;
          chunk_index: number;
          text: string;
          name: string;
          score: number;
        }>(
          `SELECT c.document_id, c.page, c.chunk_index, c.text, d.name,
                  bm25(doc_chunks_fts) AS score
           FROM doc_chunks_fts
           JOIN doc_chunks c ON c.rowid = doc_chunks_fts.rowid
           JOIN documents d ON d.id = c.document_id
           WHERE doc_chunks_fts MATCH ?
           ORDER BY score
           LIMIT ?`,
          query,
          limit,
        );
    return rows.map((row) => ({
      documentId: row.document_id,
      documentName: row.name,
      page: row.page,
      chunkIndex: row.chunk_index,
      text: row.text,
      score: row.score,
    }));
  } catch {
    return [];
  }
}

// --- Informes largos: checkpoint y reanudación -----------------------------

export type ReportStatus = 'running' | 'done' | 'failed';

export interface ReportCheckpointRow {
  id: string;
  threadId: string;
  question: string;
  pages: number;
  status: ReportStatus;
  outline: unknown;
  sources: unknown;
  usage: unknown;
  inputChars: number;
  outputChars: number;
  emptySections: number;
  unverified: number;
  repaired: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReportSectionRow {
  index: number;
  title: string;
  text: string;
  words: number;
  empty: boolean;
}

export async function saveReportCheckpoint(input: {
  id: string;
  threadId: string;
  question: string;
  pages: number;
  status: ReportStatus;
  outline: unknown;
  sources: unknown;
  usage: unknown;
  inputChars: number;
  outputChars: number;
  emptySections: number;
  unverified: number;
  repaired: number;
}): Promise<void> {
  const db = await database();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT OR REPLACE INTO reports
       (id, thread_id, question, pages, status, outline, sources, usage,
        input_chars, output_chars, empty_sections, unverified, repaired,
        created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.id,
    input.threadId,
    input.question,
    input.pages,
    input.status,
    JSON.stringify(input.outline),
    JSON.stringify(input.sources),
    JSON.stringify(input.usage),
    input.inputChars,
    input.outputChars,
    input.emptySections,
    input.unverified,
    input.repaired,
    now,
    now,
  );
}

export async function saveReportSection(
  reportId: string,
  index: number,
  section: { title: string; text: string; words: number; empty: boolean },
): Promise<void> {
  const db = await database();
  await db.runAsync(
    `INSERT OR REPLACE INTO report_sections
       (id, report_id, section_index, title, text, words, empty, done_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    `${reportId}:${index}`,
    reportId,
    index,
    section.title,
    section.text,
    section.words,
    section.empty ? 1 : 0,
    new Date().toISOString(),
  );
  await db.runAsync(
    `UPDATE reports SET updated_at = ? WHERE id = ?`,
    new Date().toISOString(),
    reportId,
  );
}

export async function loadReport(
  id: string,
): Promise<{ checkpoint: ReportCheckpointRow; sections: ReportSectionRow[] } | null> {
  const db = await database();
  const row = await db.getFirstAsync<{
    id: string;
    thread_id: string;
    question: string;
    pages: number;
    status: string;
    outline: string;
    sources: string;
    usage: string;
    input_chars: number;
    output_chars: number;
    empty_sections: number;
    unverified: number;
    repaired: number;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM reports WHERE id = ?', id);
  if (!row) {
    return null;
  }
  const sections = await db.getAllAsync<{
    section_index: number;
    title: string;
    text: string;
    words: number;
    empty: number;
  }>(
    `SELECT section_index, title, text, words, empty
     FROM report_sections WHERE report_id = ? ORDER BY section_index`,
    id,
  );
  return {
    checkpoint: {
      id: row.id,
      threadId: row.thread_id,
      question: row.question,
      pages: row.pages,
      status: row.status as ReportStatus,
      outline: safeParse(row.outline, null),
      sources: safeParse(row.sources, []),
      usage: safeParse(row.usage, {}),
      inputChars: row.input_chars,
      outputChars: row.output_chars,
      emptySections: row.empty_sections,
      unverified: row.unverified,
      repaired: row.repaired,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
    sections: sections.map((section) => ({
      index: section.section_index,
      title: section.title,
      text: section.text,
      words: section.words,
      empty: section.empty === 1,
    })),
  };
}

export async function listUnfinishedReports(): Promise<
  { id: string; question: string; pages: number; updatedAt: string }[]
> {
  const db = await database();
  const rows = await db.getAllAsync<{
    id: string;
    question: string;
    pages: number;
    updated_at: string;
  }>(
    `SELECT id, question, pages, updated_at FROM reports
     WHERE status != 'done'
     ORDER BY updated_at DESC LIMIT 5`,
  );
  return rows.map((row) => ({
    id: row.id,
    question: row.question,
    pages: row.pages,
    updatedAt: row.updated_at,
  }));
}

export async function markReportStatus(id: string, status: ReportStatus): Promise<void> {
  const db = await database();
  await db.runAsync(
    `UPDATE reports SET status = ?, updated_at = ? WHERE id = ?`,
    status,
    new Date().toISOString(),
    id,
  );
}

export async function deleteReport(id: string): Promise<void> {
  const db = await database();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM report_sections WHERE report_id = ?', id);
    await db.runAsync('DELETE FROM reports WHERE id = ?', id);
  });
}
