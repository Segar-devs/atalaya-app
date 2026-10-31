import type { Language } from './types';

export const MODE_LABELS: Record<Language, Record<string, string>> = {
  es: {
    quick: 'Rápido',
    deep: 'Profundo',
    academic: 'Académico',
    news: 'Noticias',
    docs: 'Documentos',
    report: 'Informe',
  },
  en: {
    quick: 'Quick',
    deep: 'Deep',
    academic: 'Academic',
    news: 'News',
    docs: 'Documents',
    report: 'Report',
  },
};

const CONFIDENCE_LABELS: Record<Language, Record<string, string>> = {
  es: { alta: 'Confianza alta', media: 'Confianza media', baja: 'Confianza baja' },
  en: { alta: 'High confidence', media: 'Medium confidence', baja: 'Low confidence' },
};

const AUDIT_LABELS: Record<Language, Record<string, string>> = {
  es: {
    pass: 'Verificado',
    repair: 'Reparado tras verificación',
    abstain: 'Sin evidencia suficiente',
    unavailable: 'Verificación no disponible',
  },
  en: {
    pass: 'Verified',
    repair: 'Repaired after verification',
    abstain: 'Not enough evidence',
    unavailable: 'Verification unavailable',
  },
};

const CONFIDENCE_SHORT: Record<Language, Record<string, string>> = {
  es: { alta: 'Alta', media: 'Media', baja: 'Baja' },
  en: { alta: 'High', media: 'Medium', baja: 'Low' },
};

export function modeLabel(mode: string, language: Language): string {
  return MODE_LABELS[language][mode] ?? mode;
}

export function confidenceLabel(confidence: string, language: Language): string {
  return CONFIDENCE_LABELS[language][confidence] ?? confidence;
}

export function confidenceShort(confidence: string, language: Language): string {
  return CONFIDENCE_SHORT[language][confidence] ?? confidence;
}

/** Dinero en un solo formato para toda la app (coma decimal en español). */
export function formatUsd(value: number, language: Language): string {
  if (!Number.isFinite(value)) {
    return '—';
  }
  const decimals = value > 0 && value < 0.01 ? 4 : value < 10 ? 3 : 2;
  try {
    return new Intl.NumberFormat(language === 'es' ? 'es-ES' : 'en-GB', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: decimals,
    }).format(value);
  } catch {
    return `$${value.toFixed(decimals)}`;
  }
}

export function auditLabel(verdict: string, language: Language): string {
  return AUDIT_LABELS[language][verdict] ?? verdict;
}

export function formatDate(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function relativeTime(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat(language === 'es' ? 'es' : 'en', {
    numeric: 'auto',
  });
  const absolute = Math.abs(seconds);
  if (absolute < 60) {
    return formatter.format(seconds, 'second');
  }
  if (absolute < 3600) {
    return formatter.format(Math.round(seconds / 60), 'minute');
  }
  if (absolute < 86_400) {
    return formatter.format(Math.round(seconds / 3600), 'hour');
  }
  return formatter.format(Math.round(seconds / 86_400), 'day');
}

export function cacheAge(seconds: number, language: Language): string {
  if (seconds < 60) {
    return language === 'es' ? 'hace unos segundos' : 'moments ago';
  }
  if (seconds < 3600) {
    const minutes = Math.round(seconds / 60);
    return language === 'es' ? `hace ${minutes} min` : `${minutes} min ago`;
  }
  const hours = Math.round(seconds / 3600);
  return language === 'es' ? `hace ${hours} h` : `${hours} h ago`;
}

export function isProbablyPdf(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('.pdf') ||
    lower.includes('/pdf/') ||
    lower.includes('format=pdf') ||
    lower.includes('filetype=pdf')
  );
}

export function trimText(text: string, max = 140): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}
