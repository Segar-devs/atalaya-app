import type { AppSettings } from './settings';
import type {
  ApiSource,
  AppConfig,
  Health,
  Language,
  Mode,
  Stats,
} from './types';

export class ApiError extends Error {
  code: string;
  status: number;
  retryable: boolean;

  constructor(code: string, message: string, status = 0, retryable = false) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string; retryable?: boolean };
  detail?: string;
}

async function toApiError(response: Response): Promise<ApiError> {
  let body: ErrorBody = {};
  try {
    body = (await response.json()) as ErrorBody;
  } catch {
    // respuesta sin JSON
  }
  const code = body.error?.code ?? (response.status === 401 ? 'unauthorized' : 'http_error');
  const message =
    body.error?.message ??
    body.detail ??
    (response.status === 401
      ? 'Token ausente o incorrecto. Revísalo en Ajustes.'
      : `El servidor respondió ${response.status}`);
  return new ApiError(code, message, response.status, Boolean(body.error?.retryable));
}

async function request<T>(
  settings: AppSettings,
  path: string,
  init: RequestInit = {},
  timeoutMs = 20_000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${settings.apiUrl}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(settings.token ? { 'X-Atalaya-Token': settings.token } : {}),
        ...(init.headers ?? {}),
      },
    });
    if (!response.ok) {
      throw await toApiError(response);
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    const isAbort = (error as Error)?.name === 'AbortError';
    throw new ApiError(
      isAbort ? 'timeout' : 'network_error',
      isAbort
        ? 'El servidor tardó demasiado en responder.'
        : 'No se pudo conectar con el backend. Comprueba que está encendido y que la IP es correcta.',
      0,
      true,
    );
  } finally {
    clearTimeout(timer);
  }
}

export function getHealth(settings: AppSettings): Promise<Health> {
  return request<Health>(settings, '/api/health', {}, 8_000);
}

export function getConfig(settings: AppSettings): Promise<AppConfig> {
  return request<AppConfig>(settings, '/api/config', {}, 8_000);
}

export function getStats(settings: AppSettings): Promise<Stats> {
  return request<Stats>(settings, '/api/stats', {}, 8_000);
}

export function getSource(
  settings: AppSettings,
  sourceId: string,
): Promise<{ id: string; title: string; url: string; content: string; age_seconds: number }> {
  return request(settings, `/api/sources/${encodeURIComponent(sourceId)}`, {}, 15_000);
}

export function sendFeedback(
  settings: AppSettings,
  payload: {
    question: string;
    rating: 'up' | 'down';
    thread_id?: string | null;
    mode?: Mode;
    confidence?: string;
    comment?: string;
  },
): Promise<{ ok: boolean; id: string }> {
  return request(settings, '/api/feedback', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface StreamOptions {
  settings: AppSettings;
  question: string;
  mode: Mode;
  language: Language;
  threadId?: string | null;
}

export function researchBody(options: StreamOptions) {
  return {
    question: options.question,
    mode: options.mode,
    language: options.language,
    ...(options.threadId ? { thread_id: options.threadId } : {}),
  };
}

export type { ApiSource };
