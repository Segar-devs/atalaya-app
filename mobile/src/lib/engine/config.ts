import type { AppConfig } from '@/lib/types';

export const LOCAL_CONFIG: AppConfig = {
  version: '0.10.1',
  mode: 'live',
  auth_required: false,
  limits: {
    max_question_chars: 500,
    max_concurrent: 1,
    rate_limit_per_minute: 0,
  },
  citation_pattern: '\\[(\\d{1,2})\\]',
  default_language: 'es',
  languages: [
    { code: 'es', label: 'EspaÃ±ol' },
    { code: 'en', label: 'English' },
  ],
  modes: [
    {
      id: 'quick',
      label: 'RÃ¡pido',
      summary: 'Una bÃºsqueda directa. Sin verificaciÃ³n: para datos simples.',
      audited: false,
      typical_seconds: [7, 10],
      min_sources: 1,
    },
    {
      id: 'deep',
      label: 'Profundo',
      summary: 'Varias bÃºsquedas, lectura de fuentes y verificaciÃ³n de cada afirmaciÃ³n.',
      audited: true,
      typical_seconds: [30, 50],
      min_sources: 2,
    },
    {
      id: 'academic',
      label: 'AcadÃ©mico',
      summary: 'Solo literatura cientÃ­fica y editoriales (arXiv, Nature, PubMedâ€¦).',
      audited: true,
      typical_seconds: [45, 60],
      min_sources: 2,
    },
    {
      id: 'news',
      label: 'Noticias',
      summary: 'Ãšltimos 7 dÃ­as, centrado en hechos recientes.',
      audited: true,
      typical_seconds: [10, 20],
      min_sources: 2,
    },
  ],
  cache: { enabled: true, ttl_seconds: 21_600 },
  features: {
    feedback: true,
    source_reader: true,
    cache: true,
    budget_guard: true,
  },
};


