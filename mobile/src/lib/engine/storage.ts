import type { Language, Mode, SavedResearch } from '@/lib/types';

export interface StoredSource {
  id: string;
  title: string;
  url: string;
  content: string;
}

export interface EngineStorage {
  findCached: (
    question: string,
    mode: Mode,
    language: Language,
    maxAgeHours: number,
  ) => Promise<SavedResearch | null>;
  saveContent: (source: StoredSource) => Promise<void>;
  getSpentToday: () => Promise<number>;
  addSpend: (usd: number) => Promise<void>;
}
