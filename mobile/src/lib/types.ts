export type Mode = 'quick' | 'deep' | 'academic' | 'news' | 'docs' | 'report';
export type Language = 'es' | 'en';
export type Confidence = 'alta' | 'media' | 'baja';

export type Stage =
  | 'planning'
  | 'searching'
  | 'reading'
  | 'writing'
  | 'verifying'
  | 'repairing'
  | 'abstaining';

export interface ApiSource {
  n: number;
  id: string;
  url: string;
  title: string;
  domain: string;
  published: string | null;
  authority: number;
  rerank: number;
  excerpt: string;
  fetched: boolean;
  is_pdf: boolean;
  /** Solo en fuentes de documentos propios: número del documento (D1, D2…). */
  doc_index?: number;
  /** Solo en fuentes de documentos propios: página del fragmento. */
  page?: number;
}

export interface Citation {
  n: number;
  title: string;
  url: string;
  domain: string;
}

export interface SearchQuery {
  q: string;
  kind: 'primary' | 'secondary' | 'verification';
  rationale: string;
}

export interface Plan {
  intent: string;
  language: string;
  queries: SearchQuery[];
  caveats: string[];
  simplified: boolean;
}

export interface Answer {
  markdown: string;
  citations: Citation[];
  confidence: Confidence;
  limitations: string[];
  followups: string[];
}

export interface AuditState {
  verdict: 'pass' | 'repair' | 'abstain' | 'unavailable';
  unsupported: { claim: string; severity: string }[];
  notes: string;
}

export interface Usage {
  llm_calls: number;
  searches: number;
  fetches: number;
  estimated_cost_usd: number;
}

export interface ResearchResult {
  thread_id: string;
  question: string;
  mode: Mode;
  plan: Plan;
  answer: Answer;
  sources: ApiSource[];
  audit: AuditState | null;
  usage: Usage;
  elapsed_ms: number;
  cached: boolean;
  cache_age_seconds: number | null;
  created_at: string;
}

export interface ModeInfo {
  id: Mode;
  label: string;
  summary: string;
  audited: boolean;
  typical_seconds: [number, number] | number[];
  min_sources: number;
}

export interface AppConfig {
  version: string;
  mode: 'mock' | 'live';
  auth_required: boolean;
  limits: {
    max_question_chars: number;
    max_concurrent: number;
    rate_limit_per_minute: number;
  };
  citation_pattern: string;
  default_language: Language;
  languages: { code: Language; label: string }[];
  modes: ModeInfo[];
  cache: { enabled: boolean; ttl_seconds: number };
  features: {
    feedback: boolean;
    source_reader: boolean;
    cache: boolean;
    budget_guard: boolean;
  };
}

export interface Health {
  status: string;
  version: string;
  mode: 'mock' | 'live';
  auth_required: boolean;
  active_research: number;
  cache?: { entries?: number; hit_rate?: number };
}

export interface Stats {
  spend: {
    daily_limit_usd: number;
    spent_today_usd: number;
    remaining_today_usd: number | null;
    budget_enabled: boolean;
  };
  cache: { entries: number; hits: number; misses: number; hit_rate: number };
  content: { entries: number };
  feedback: { total: number; up: number; down: number; positive_rate: number };
  threads: number;
}

export interface SavedResearch {
  id: string;
  threadId: string;
  question: string;
  mode: Mode;
  language: Language;
  markdown: string;
  sources: ApiSource[];
  citations: Citation[];
  confidence: Confidence;
  limitations: string[];
  followups: string[];
  cached: boolean;
  createdAt: string;
}
