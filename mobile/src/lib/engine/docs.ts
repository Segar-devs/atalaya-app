/**
 * Adaptador del motor de documentos al teléfono: conecta el núcleo puro con
 * SQLite y el almacenamiento local.
 */
import { firstChunks, listDocuments, searchChunks } from '@/lib/db';

import { runDocsResearchCore, type DocsRequest } from './docs-core';
import type { DeepSeekClient } from './deepseek';
import type { EngineStorage } from './storage';
import type { EngineEvent } from './types';

export { MAX_DOCUMENTS } from './docs-core';
export type { DocChunkHit, DocRecord } from './docs-core';

export interface DocsEngineOptions {
  client: DeepSeekClient;
  dailyBudgetUsd: number;
  storage: EngineStorage;
}

export async function runDocsResearch(
  request: DocsRequest,
  options: DocsEngineOptions,
  emit: (event: EngineEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  return runDocsResearchCore(
    request,
    {
      dailyBudgetUsd: options.dailyBudgetUsd,
      deps: {
        client: options.client,
        listDocs: () => listDocuments(),
        retrieve: (query, limit, documentId) =>
          searchChunks(query, limit, documentId),
        sample: (documentId, limit) => firstChunks(documentId, limit),
        getSpentToday: () => options.storage.getSpentToday(),
        addSpend: (usd) => options.storage.addSpend(usd),
        saveContent: (source) => options.storage.saveContent(source),
      },
    },
    emit,
    signal,
  );
}
