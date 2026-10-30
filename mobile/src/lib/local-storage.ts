import {
  addSpend,
  findCachedResearch,
  getSpentToday,
  saveSourceContent,
} from './db';
import type { EngineStorage } from './engine/storage';

/** Adaptador del motor local al SQLite del teléfono. */
export const localEngineStorage: EngineStorage = {
  findCached: (question, mode, language, maxAgeHours) =>
    findCachedResearch(question, mode, language, maxAgeHours),
  saveContent: (source) => saveSourceContent(source),
  getSpentToday: () => getSpentToday(),
  addSpend: (usd) => addSpend(usd),
};
