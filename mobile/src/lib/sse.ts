import { ApiError, researchBody, type StreamOptions } from './api';

export interface SseEvent {
  type: string;
  [key: string]: unknown;
}

export interface StreamHandle {
  abort: () => void;
}

interface Handlers {
  onEvent: (event: SseEvent) => void;
  onError: (error: ApiError) => void;
  onClose?: () => void;
}

/**
 * SSE sobre XMLHttpRequest.
 *
 * React Native no expone el cuerpo de `fetch` como stream, pero XHR sí permite
 * leer `responseText` de forma incremental con `onprogress`. Es el patrón que
 * usan las librerías de EventSource en RN.
 */
export function streamResearch(
  options: StreamOptions,
  handlers: Handlers,
): StreamHandle {
  const xhr = new XMLHttpRequest();
  let readIndex = 0;
  let buffer = '';
  let finished = false;
  let aborted = false;

  const fail = (error: ApiError) => {
    if (finished || aborted) {
      return;
    }
    finished = true;
    handlers.onError(error);
  };

  const parseChunk = (chunk: string) => {
    const lines = chunk.split('\n');
    for (const line of lines) {
      if (!line.startsWith('data:')) {
        continue;
      }
      const payload = line.slice(5).trim();
      if (!payload) {
        continue;
      }
      try {
        handlers.onEvent(JSON.parse(payload) as SseEvent);
      } catch {
        // Fragmento incompleto o comentario: se ignora.
      }
    }
  };

  xhr.open('POST', `${options.settings.apiUrl}/api/research`);
  xhr.setRequestHeader('Content-Type', 'application/json');
  xhr.setRequestHeader('Accept', 'text/event-stream');
  if (options.settings.token) {
    xhr.setRequestHeader('X-Atalaya-Token', options.settings.token);
  }
  xhr.timeout = 240_000;

  xhr.onprogress = () => {
    if (aborted) {
      return;
    }
    const incoming = xhr.responseText.slice(readIndex);
    readIndex = xhr.responseText.length;
    buffer += incoming.replace(/\r\n/g, '\n');
    let separator = buffer.indexOf('\n\n');
    while (separator !== -1) {
      const chunk = buffer.slice(0, separator);
      buffer = buffer.slice(separator + 2);
      parseChunk(chunk);
      separator = buffer.indexOf('\n\n');
    }
  };

  xhr.onerror = () => {
    fail(
      new ApiError(
        'network_error',
        'Se perdió la conexión con el backend durante la investigación.',
        0,
        true,
      ),
    );
  };

  xhr.ontimeout = () => {
    fail(
      new ApiError(
        'timeout',
        'La investigación tardó demasiado. Puedes reintentarla.',
        0,
        true,
      ),
    );
  };

  xhr.onload = () => {
    if (aborted) {
      return;
    }
    if (xhr.status >= 400) {
      let code = 'http_error';
      let message = `El servidor respondió ${xhr.status}.`;
      let retryable = false;
      try {
        const parsed = JSON.parse(xhr.responseText) as {
          error?: { code?: string; message?: string; retryable?: boolean };
          detail?: string;
        };
        code = parsed.error?.code ?? code;
        message = parsed.error?.message ?? parsed.detail ?? message;
        retryable = Boolean(parsed.error?.retryable);
      } catch {
        // sin JSON
      }
      fail(new ApiError(code, message, xhr.status, retryable));
      return;
    }
    if (!finished) {
      finished = true;
      handlers.onClose?.();
    }
  };

  xhr.send(JSON.stringify(researchBody(options)));

  return {
    abort: () => {
      aborted = true;
      try {
        xhr.abort();
      } catch {
        // ya cerrado
      }
    },
  };
}
