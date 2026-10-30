# Atalaya · backend

Motor de investigación web con **contratos por etapa** y **verificación de evidencia**.
Planifica, busca, lee, redacta, verifica y —si no hay respaldo— se abstiene.

```
Planificar → Buscar → Leer → Redactar → Verificar → (Reparar) → Entregar
```

## Arranque rápido

```powershell
cd backend
uv sync
Copy-Item .env.example .env
# edita .env: DEEPSEEK_API_KEY y ATALAYA_TOKEN
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- Salud: http://localhost:8000/api/health
- Config para la app: http://localhost:8000/api/config
- Docs interactivas: http://localhost:8000/docs
- Contrato completo para el frontend: [`../docs/api.md`](../docs/api.md)

Sin `DEEPSEEK_API_KEY` arranca en **modo simulado** (respuestas de ejemplo, coste cero).
Sin `ATALAYA_TOKEN` queda **abierto** y avisa en el log: úsalo solo en desarrollo.

## Seguridad

| Medida | Detalle |
|---|---|
| Token compartido | `X-Atalaya-Token` o `Authorization: Bearer`. Comparación en tiempo constante |
| Límite de concurrencia | 2 investigaciones a la vez (`MAX_CONCURRENT_RESEARCH`) |
| Límite por minuto | 8 investigaciones/min (`RATE_LIMIT_PER_MINUTE`) → HTTP 429 |
| Tope de gasto | $2/día (`DAILY_BUDGET_USD`); al alcanzarlo → HTTP 429 `budget_exceeded` |
| Errores sin fugas | Códigos estables; nunca se devuelve el cuerpo crudo del proveedor |
| Logs | Se registra el hash de la pregunta, no su texto |

⚠️ El limitador vive **en el proceso**. No ejecutes `--workers > 1` sin moverlo a Redis
o a un proxy delante.

## Endpoints

| Método | Ruta | Token | Devuelve |
|---|---|---|---|
| GET | `/api/health` | no | estado, modo, token requerido |
| GET | `/api/config` | no | modos, límites, formato de citas |
| POST | `/api/research` | sí | SSE con la investigación |
| POST | `/api/research/sync` | sí | resultado completo |
| GET | `/api/threads` | sí | resumen de hilos |
| GET | `/api/threads/{id}` | sí | hilo completo |
| DELETE | `/api/threads/{id}` | sí | borra el hilo |
| POST | `/api/feedback` | sí | 👍/👎 sobre una respuesta |
| GET | `/api/feedback/summary` | sí | resumen de valoraciones |
| GET | `/api/sources/{id}` | sí | texto extraído de una fuente |
| GET | `/api/stats` | sí | gasto, caché y uso |
| POST | `/api/export` | sí | informe `.docx` |

Formato de error único:

```json
{"error": {"code": "rate_limited", "message": "…", "retryable": true}}
```

## Contratos

| # | Contrato | Garantía |
|---|---|---|
| 1 | `ResearchRequest` | Entrada limpia; no allowlist + denylist a la vez |
| 2 | `ResearchPlan` | 1–5 consultas únicas, ≤128 caracteres (límite real de la API) |
| 3 | `SourceSet` | URLs http(s) únicas, numeración única, toda fuente con texto |
| 4 | `ResearchAnswer` | Ninguna cita `[n]` sin fuente entregada |
| 5 | `AuditResult` | `pass` / `repair` / `abstain` coherente con las afirmaciones |
| 6 | `ResearchResult` | Entrega solo lo verificado, con confianza y limitaciones |

Invariantes: sin evidencia mínima → abstención; veredicto `abstain` → se descarta el
borrador; en el hilo solo se guardan respuestas verificadas.

## Modos

| Modo | Consultas | Fuentes | Modelo | Verificación | Latencia real |
|---|---|---|---|---|---|
| `quick` | 1 directa | 4 | flash | no | 7–10 s |
| `deep` | 2–4 | 8 | flash + thinking | sí + reparación | 30–50 s |
| `academic` | 2–3 + filtros `site:` | 8 | v4-pro | sí, estricta | 45–60 s |
| `news` | 1–2 + `after:` 7 días | 6 | flash | sí | 10–20 s |

## Caché e idioma

- **Caché**: 6 h por defecto (`CACHE_TTL_SECONDS`), 100 entradas, desalojo LRU. La
  clave incluye pregunta, modo, idioma, filtros **e historial del hilo**, así que la
  misma pregunta en otro contexto no reutiliza la respuesta. Las abstenciones no se
  cachean. Un acierto cuesta $0 y responde en milisegundos (`cached: true`).
- **Idioma**: solo `es` y `en`, por defecto `es`. La app lo envía en cada petición y
  el usuario lo cambia en Ajustes. Afecta a la respuesta y a las preguntas de
  seguimiento.
- **Gasto**: se acumula por día en `data/spend.json`; por encima de `DAILY_BUDGET_USD`
  se rechaza la siguiente investigación (`429 budget_exceeded`).
- **Feedback**: `POST /api/feedback` con 👍/👎. Es la señal para las evals.
- **Lector de fuentes**: el texto extraído queda 24 h en memoria y se pide por
  `GET /api/sources/{id}`.
- **PDFs**: DeepSeek no extrae texto de PDFs (404). La fuente se marca con
  `is_pdf: true` y se ofrece descargar el original; no se intenta leer.
- **Exportación**: `POST /api/export` genera un `.docx` real con el informe. El PDF
  se genera en la app con `expo-print`.

## SSE

Eventos: `stage`, `plan`, `sources`, `delta`, `thinking`, `reset`, `audit`, `done`,
`error`. Hay comentarios `: ping` cada 15 s que el cliente debe ignorar.
Detalle completo en [`../docs/api.md`](../docs/api.md).

## Tests

```powershell
uv run pytest -q          # 46 tests
uv run ruff check .
```

Cubren contratos, abstención, hilos, autenticación, límites, formato de errores y el
cliente de DeepSeek contra un transporte HTTP simulado (incluidos reintentos, 401/402/429
y streaming).
