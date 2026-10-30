const BASE_URL = 'https://api.deepseek.com';

export class DeepSeekError extends Error {
  status: number;
  retryable: boolean;

  constructor(message: string, status = 0, retryable = false) {
    super(message);
    this.name = 'DeepSeekError';
    this.status = status;
    this.retryable = retryable;
  }
}

export interface SearchResult {
  title?: string;
  url?: string;
  snippet?: string;
  summary?: string;
  content?: string;
  date?: string | null;
  authority?: number;
  rerank_score?: number;
  site_name?: string | null;
  site_icon?: string | null;
}

export interface ChatOptions {
  model?: 'deepseek-flash' | 'deepseek-v4-pro';
  thinking?: boolean;
  effort?: 'low' | 'high' | 'max';
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
  purpose?: string;
}

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

export interface StreamHandlers {
  onText: (text: string) => void;
  onReasoning?: (text: string) => void;
  onFinish?: (reason: string) => void;
}

export interface StreamHandle {
  promise: Promise<void>;
  abort: () => void;
}

function authHeaders(apiKey: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey.trim()}`,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function ensureKey(apiKey: string): void {
  if (!apiKey.trim()) {
    throw new DeepSeekError(
      'Falta la clave de DeepSeek. Añádela en Ajustes → Motor de investigación.',
      401,
      false,
    );
  }
}

function statusError(status: number, body: string): DeepSeekError {
  if (status === 401) {
    return new DeepSeekError(
      'La clave de DeepSeek no es válida. Revísala en Ajustes.',
      401,
      false,
    );
  }
  if (status === 402) {
    return new DeepSeekError(
      'Saldo insuficiente en DeepSeek. Recarga la cuenta para investigar.',
      402,
      false,
    );
  }
  if (status === 429) {
    return new DeepSeekError(
      'DeepSeek está limitando las peticiones. Espera unos segundos.',
      429,
      true,
    );
  }
  if (status === 408) {
    return new DeepSeekError('DeepSeek tardó demasiado en responder.', 408, true);
  }
  if (status >= 500) {
    return new DeepSeekError('DeepSeek no está disponible ahora mismo.', status, true);
  }
  return new DeepSeekError(`DeepSeek respondió ${status}: ${body.slice(0, 200)}`, status, false);
}

export class DeepSeekClient {
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  private async post<T>(
    path: string,
    payload: Record<string, unknown>,
    timeoutMs = 180_000,
  ): Promise<T> {
    ensureKey(this.apiKey);
    let lastError: DeepSeekError | null = null;

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(`${BASE_URL}${path}`, {
          method: 'POST',
          headers: authHeaders(this.apiKey),
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        if (!response.ok) {
          const body = await response.text();
          const error = statusError(response.status, body);
          if (!error.retryable || attempt === 3) {
            throw error;
          }
          lastError = error;
        } else {
          return (await response.json()) as T;
        }
      } catch (error) {
        if (error instanceof DeepSeekError) {
          if (!error.retryable || attempt === 3) {
            throw error;
          }
          lastError = error;
        } else if ((error as Error)?.name === 'AbortError') {
          throw new DeepSeekError('DeepSeek no respondió a tiempo.', 408, true);
        } else {
          if (attempt === 3) {
            throw new DeepSeekError(
              'No se pudo conectar con DeepSeek. Comprueba tu conexión a internet.',
              0,
              true,
            );
          }
        }
      } finally {
        clearTimeout(timer);
      }
      await sleep(600 * 2 ** attempt);
    }

    throw lastError ?? new DeepSeekError('DeepSeek no respondió.', 0, true);
  }

  async complete(messages: ChatMessage[], options: ChatOptions = {}): Promise<string> {
    const thinking = options.thinking ?? false;
    const payload: Record<string, unknown> = {
      model: options.model ?? 'deepseek-flash',
      messages,
      stream: false,
      max_tokens: options.maxTokens ?? 4096,
      thinking: { type: thinking ? 'enabled' : 'disabled' },
    };
    if (thinking) {
      payload.reasoning_effort = options.effort ?? 'high';
    } else {
      payload.temperature = options.temperature ?? 0.2;
    }
    if (options.json) {
      payload.response_format = { type: 'json_object' };
    }
    const data = await this.post<{
      choices?: { message?: { content?: string } }[];
    }>('/chat/completions', payload);
    return data.choices?.[0]?.message?.content ?? '';
  }

  async search(query: string, count = 8, oriQuestion?: string): Promise<SearchResult[]> {
    const data = await this.post<{ results?: SearchResult[] }>('/v1/tools/search', {
      query: query.slice(0, 128),
      count: Math.max(1, Math.min(50, count)),
      need_content: true,
      ...(oriQuestion ? { ori_question: oriQuestion.slice(0, 128) } : {}),
    });
    return Array.isArray(data.results) ? data.results : [];
  }

  async fetchPage(url: string): Promise<{ title: string; content: string }> {
    const data = await this.post<{ title?: string; content?: string }>('/v1/tools/fetch', {
      url,
    });
    return { title: data.title ?? '', content: data.content ?? '' };
  }

  async balance(): Promise<{ currency: string; total: string } | null> {
    ensureKey(this.apiKey);
    try {
      const response = await fetch(`${BASE_URL}/user/balance`, {
        headers: authHeaders(this.apiKey),
      });
      if (!response.ok) {
        return null;
      }
      const data = (await response.json()) as {
        balance_infos?: { currency?: string; total_balance?: string }[];
      };
      const info = data.balance_infos?.[0];
      if (!info) {
        return null;
      }
      return { currency: info.currency ?? 'USD', total: info.total_balance ?? '0' };
    } catch {
      return null;
    }
  }

  async checkKey(): Promise<boolean> {
    ensureKey(this.apiKey);
    try {
      const response = await fetch(`${BASE_URL}/models`, {
        headers: authHeaders(this.apiKey),
      });
      if (response.status === 401) {
        throw new DeepSeekError('La clave de DeepSeek no es válida.', 401, false);
      }
      return response.ok;
    } catch (error) {
      if (error instanceof DeepSeekError) {
        throw error;
      }
      throw new DeepSeekError(
        'No se pudo conectar con DeepSeek. Comprueba tu conexión a internet.',
        0,
        true,
      );
    }
  }

  streamChat(
    messages: ChatMessage[],
    options: ChatOptions,
    handlers: StreamHandlers,
  ): StreamHandle {
    if (typeof XMLHttpRequest === 'undefined') {
      return this.streamChatFetch(messages, options, handlers);
    }

    const xhr = new XMLHttpRequest();
    let readIndex = 0;
    let buffer = '';
    let settled = false;
    let aborted = false;

    const promise = new Promise<void>((resolve, reject) => {
      const finish = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const fail = (error: Error) => {
        if (!settled) {
          settled = true;
          reject(error);
        }
      };

      try {
        ensureKey(this.apiKey);
      } catch (error) {
        fail(error as Error);
        return;
      }

      const thinking = options.thinking ?? false;
      const body: Record<string, unknown> = {
        model: options.model ?? 'deepseek-flash',
        messages,
        stream: true,
        max_tokens: options.maxTokens ?? 16000,
        thinking: { type: thinking ? 'enabled' : 'disabled' },
      };
      if (thinking) {
        body.reasoning_effort = options.effort ?? 'high';
      } else {
        body.temperature = options.temperature ?? 0.2;
      }

      xhr.open('POST', `${BASE_URL}/chat/completions`);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.setRequestHeader('Authorization', `Bearer ${this.apiKey.trim()}`);
      xhr.timeout = 300_000;

      const parseChunk = (chunk: string) => {
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data:')) {
            continue;
          }
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') {
            continue;
          }
          try {
            const parsed = JSON.parse(payload) as {
              error?: { message?: string };
              choices?: {
                delta?: { content?: string; reasoning_content?: string };
                finish_reason?: string | null;
              }[];
            };
            if (parsed.error) {
              throw new DeepSeekError(
                parsed.error.message ?? 'Error en el stream de DeepSeek.',
                0,
                false,
              );
            }
            const choice = parsed.choices?.[0];
            if (!choice) {
              continue;
            }
            if (choice.delta?.content) {
              handlers.onText(choice.delta.content);
            }
            if (choice.delta?.reasoning_content) {
              handlers.onReasoning?.(choice.delta.reasoning_content);
            }
            if (choice.finish_reason) {
              handlers.onFinish?.(choice.finish_reason);
            }
          } catch (error) {
            if (error instanceof DeepSeekError) {
              fail(error);
            }
          }
        }
      };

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
          new DeepSeekError(
            'Se perdió la conexión con DeepSeek durante la investigación.',
            0,
            true,
          ),
        );
      };

      xhr.ontimeout = () => {
        fail(new DeepSeekError('DeepSeek tardó demasiado en responder.', 408, true));
      };

      xhr.onload = () => {
        if (aborted) {
          finish();
          return;
        }
        if (xhr.status >= 400) {
          fail(statusError(xhr.status, xhr.responseText));
          return;
        }
        finish();
      };

      xhr.send(JSON.stringify(body));
    });

    return {
      promise,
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

  /** Fallback para Node (tests) donde no existe XMLHttpRequest. */
  private streamChatFetch(
    messages: ChatMessage[],
    options: ChatOptions,
    handlers: StreamHandlers,
  ): StreamHandle {
    const controller = new AbortController();
    const promise = (async () => {
      ensureKey(this.apiKey);
      const thinking = options.thinking ?? false;
      const body: Record<string, unknown> = {
        model: options.model ?? 'deepseek-flash',
        messages,
        stream: true,
        max_tokens: options.maxTokens ?? 16000,
        thinking: { type: thinking ? 'enabled' : 'disabled' },
      };
      if (thinking) {
        body.reasoning_effort = options.effort ?? 'high';
      } else {
        body.temperature = options.temperature ?? 0.2;
      }

      const response = await fetch(`${BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: authHeaders(this.apiKey),
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw statusError(response.status, await response.text());
      }
      const reader = response.body?.getReader();
      if (!reader) {
        throw new DeepSeekError('DeepSeek no devolvió un stream.', 0, true);
      }

      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        let separator = buffer.indexOf('\n\n');
        while (separator !== -1) {
          const chunk = buffer.slice(0, separator);
          buffer = buffer.slice(separator + 2);
          for (const line of chunk.split('\n')) {
            if (!line.startsWith('data:')) {
              continue;
            }
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') {
              continue;
            }
            try {
              const parsed = JSON.parse(payload) as {
                error?: { message?: string };
                choices?: {
                  delta?: { content?: string; reasoning_content?: string };
                  finish_reason?: string | null;
                }[];
              };
              if (parsed.error) {
                throw new DeepSeekError(
                  parsed.error.message ?? 'Error en el stream de DeepSeek.',
                  0,
                  false,
                );
              }
              const choice = parsed.choices?.[0];
              if (!choice) {
                continue;
              }
              if (choice.delta?.content) {
                handlers.onText(choice.delta.content);
              }
              if (choice.delta?.reasoning_content) {
                handlers.onReasoning?.(choice.delta.reasoning_content);
              }
              if (choice.finish_reason) {
                handlers.onFinish?.(choice.finish_reason);
              }
            } catch (error) {
              if (error instanceof DeepSeekError) {
                throw error;
              }
            }
          }
          separator = buffer.indexOf('\n\n');
        }
      }
    })();

    return {
      promise,
      abort: () => controller.abort(),
    };
  }
}
