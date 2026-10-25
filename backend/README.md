# Atalaya · backend

Motor de investigación web con **contratos por etapa** y **verificación de evidencia**.
Planifica, busca, lee, redacta, verifica y —si no hay respaldo— se abstiene.

```
Planificar → Buscar → Leer → Redactar → Verificar → (Reparar) → Entregar
```

## Arranque rápido (modo simulado, sin API key)

```powershell
cd backend
uv sync
Copy-Item .env.example .env
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- Salud: http://localhost:8000/api/health
- Docs: http://localhost:8000/docs
- Prueba: `curl -X POST http://localhost:8000/api/research/sync -H "Content-Type: application/json" -d '{\"question\":\"¿Cómo funciona Perplexity?\",\"mode\":\"deep\"}'`

## Modo real

1. Crea la clave en https://platform.deepseek.com/api_keys y recarga saldo.
2. Pega la clave en `backend/.env` → `DEEPSEEK_API_KEY=...`
3. Reinicia el servidor. `/api/health` debe responder `"mode": "live"`.

La clave **nunca** va en la app móvil. El teléfono habla solo con este backend.

## Contratos

| # | Contrato | Garantía |
|---|---|---|
| 1 | `ResearchRequest` | Entrada limpia; no allowlist + denylist a la vez |
| 2 | `ResearchPlan` | 1–5 consultas únicas, ≤128 caracteres (límite real de la API) |
| 3 | `SourceSet` | URLs http(s) únicas, numeración única, toda fuente con texto |
| 4 | `ResearchAnswer` | Ninguna cita `[n]` sin fuente entregada |
| 5 | `AuditResult` | `pass` / `repair` / `abstain` coherente con las afirmaciones |
| 6 | `ResearchResult` | Entrega solo lo verificado, con confianza y limitaciones |

Invariantes del orquestador: sin evidencia mínima → abstención; veredicto `abstain` →
se descarta el borrador; en el hilo solo se guardan respuestas verificadas.

## Modos (orquestación por dominio)

| Modo | Consultas | Fuentes | Modelo | Verificación | Latencia típica |
|---|---|---|---|---|---|
| `quick` | 1 directa | 4 | flash | no | 7–10 s |
| `deep` | 2–4 | 8 | flash + thinking | sí + reparación | 30–50 s |
| `academic` | 2–3 + filtros `site:` | 8 | v4-pro | sí, estricta | 45–60 s |
| `news` | 1–2 + `after:` 7 días | 6 | flash | sí | 10–20 s |

## SSE

`POST /api/research` devuelve `text/event-stream`. Cada línea es `data: {json}`:

| Evento | Contenido |
|---|---|
| `stage` | `planning`, `searching`, `reading`, `writing`, `verifying`, `repairing`, `abstaining` |
| `plan` | intención y consultas usadas |
| `sources` | fuentes numeradas (sin contenido completo) |
| `delta` | fragmento de respuesta |
| `thinking` | progreso del razonamiento (solo caracteres, sin CoT) |
| `reset` | el cliente debe limpiar el texto acumulado (reparación o abstención) |
| `audit` | veredicto y afirmaciones no respaldadas |
| `done` | `ResearchResult` completo |
| `error` | mensaje |

## Tests

```powershell
uv run pytest -q
```

Cubren contratos, abstención, hilos, SEO y el pipeline completo en modo simulado.
