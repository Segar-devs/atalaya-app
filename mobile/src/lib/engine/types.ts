import type { ApiSource } from '@/lib/types';

export interface EngineSource extends ApiSource {
  content: string;
}

export type EngineEvent = { type: string; [key: string]: unknown };
