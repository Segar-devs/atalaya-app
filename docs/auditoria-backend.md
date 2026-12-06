# Auditoría del backend · 2 de noviembre de 2026

> **Histórico.** El backend se retiró de la app en 0.11.0. Este documento sirve
> como referencia de lo que había que arreglar y de lo que se reutilizó en el
> motor del teléfono.

Alcance: `backend/` (FastAPI + pipeline). La app ya no lo usa: investiga en
directo con DeepSeek. Esta auditoría responde a dos preguntas: qué había que
arreglar si se conserva y qué merece la pena reutilizar sin cargar la app.

## Estado

- `uv run pytest -q`: **73 pasan**.
- `uv run ruff check .`: **limpio**.
- Token en tiempo constante, límite de concurrencia/frecuencia, presupuesto,
  caché con historial y SSE con ping: bien resueltos.
- La clave vive en `backend/.env`, ignorado por Git; no está versionada.

## Hallazgos por severidad

| Severidad | Hallazgo | Dónde | Recomendación |
|---|---|---|---|
| **Decisión** | El backend es un **motor duplicado y desactualizado** respecto a la app: 4 modos (sin Documentos ni Informe), 8 fuentes frente a 14/26, filtros `site:` en académico, 5 consultas frente a 7, y exportación de 100.000 caracteres/30 fuentes frente a informes de ~260.000/40. | `app/policies.py`, `app/contracts.py`, `app/exporters/models.py` | Elegir: **retirarlo** (app directa) o **sincronizarlo** con `mobile/src/lib/engine`. Mantener los dos motores garantiza que uno mienta. |
| **Alta** | El token es opcional: sin `ATALAYA_TOKEN` el backend queda abierto y cualquiera en la red puede gastar saldo. | `config.py:39`, `security.py:33-35` | Fallar cerrado salvo `ATALAYA_ALLOW_OPEN=1` explícito, o escuchar solo en `127.0.0.1`. |
| **Alta** | Las abstenciones se guardan en el hilo, contra el invariante I6 («solo respuestas verificadas»). | `pipeline/orchestrator.py:474-481`, `contracts.py:24` | No hacer `threads.append` en `_abstain`, o guardar un turno marcado como abstención y excluirlo del contexto. |
| **Alta** | El cuerpo de error de DeepSeek se copia en `DeepSeekError` y puede acabar en la respuesta para estados no mapeados. | `services/deepseek.py:83,89`, `errors.py:107` | Registrar el cuerpo en el servidor y devolver un mensaje genérico + `request_id`. |
| **Media** | Hilos, gasto y feedback viven en JSON con locks de proceso. Con más de un worker se pisan; el README solo advierte del limitador. | `threads.py`, `spend.py`, `feedback.py` | SQLite (stdlib) con transacciones e índices; una sola base `data/atalaya.db`. |
| **Media** | `/api/export` no admite los informes largos: 100.000 caracteres y 30 fuentes. | `exporters/models.py:37-38` | Subir a ~400.000 y 64 fuentes, o retirar el endpoint porque la app genera DOCX en el teléfono. |
| **Media** | `research_sync` devuelve `502` con `detail`, fuera del contrato de error. | `api/research.py:179` | Usar `AppError(ErrorCode.PIPELINE_ERROR, …)`. |
| **Media** | CORS por defecto `*`. | `config.py:39`, `main.py:52-58` | Lista blanca de orígenes; en móvil no se necesita CORS. |
| **Baja** | Sin cabeceras de seguridad (`nosniff`, `X-Frame-Options`, `Referrer-Policy`). | `main.py` | Middleware de 6 líneas. |
| **Baja** | `X-Request-ID` se genera pero no aparece en los logs. | `main.py:123-128` | Añadirlo al `LogRecord` y a los errores. |
| **Baja** | `FeedbackStore` carga todo el JSONL en memoria y no tiene tope. | `feedback.py:36-45` | Leer por streaming o SQLite con índice por fecha. |
| **Baja** | `ThreadStore.get` lee el diccionario sin lock mientras otro hilo escribe. | `threads.py:79-82` | Usar el `RLock` también en lectura. |
| **Baja** | El README dice 46 tests; hay 73. | `README.md:116` | Actualizar la cifra. |

## Arreglos rápidos (1–2 horas)

1. Fallar cerrado si no hay token, con excepción explícita para desarrollo.
2. Middleware de cabeceras de seguridad y `request_id` en logs.
3. No guardar abstenciones en el hilo.
4. `research_sync` con el error estándar.
5. Subir los límites de exportación o marcarla como obsoleta.
6. Actualizar README (73 tests).

## Innovaciones ligeras que sí aportan

Ninguna necesita Redis, Postgres, OCR ni modelos locales. La app es personal y
un teléfono; el coste de infraestructura debe ser cero.

1. **Checkpoint de informes en SQLite (app).** Guardar cada sección cerrada en
   `reports`/`report_sections` mientras se escribe. Si Android mata la app a los
   20 minutos de un informe de 60 páginas, se reanuda desde la última sección en
   vez de perderlo todo. Es la mejora de mayor valor y no añade dependencias.
2. **Memoria de reputación de dominios (SQLite).** Guardar por dominio cuántas
   veces sus fuentes se citan y si el auditor las acepta. Se usa para ordenar
   resultados, sin listas estáticas. Ligero y mejora la calidad de las fuentes.
3. **Backend como laboratorio, no como producto.** Si se conserva, SQLite para
   hilos/gasto/feedback y un `httpx.AsyncClient` reutilizado por proceso reducen
   latencia y carreras. No hace falta exponerlo a la app.
4. **Exportar feedback a JSONL para evals.** Un endpoint de solo lectura que
   saque las valoraciones y las preguntas; cierra el ciclo de mejora sin tocar
   el motor.

## Lo que no recomiendo

- OCR local o embeddings en el teléfono: pesados y con mala relación calidad/
  tamaño para este uso.
- Redis/Postgres para un usuario: más infraestructura que valor.
- Generar PDFs en el backend con Chromium: duplica el trabajo de `expo-print` y
  añade cientos de MB.
- Mantener dos motores sin sincronizar: el backend ya está una generación por
  detrás.
