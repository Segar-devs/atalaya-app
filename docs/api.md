# Contrato de API — Atalaya

Todo lo que la app necesita saber. Si algo de aquí cambia, es una ruptura de contrato.

- Base: `http://<IP-de-tu-PC>:8000`
- Formato: JSON UTF-8
- Autenticación: cabecera `X-Atalaya-Token: <token>` o `Authorization: Bearer <token>`
- Público (sin token): `GET /api/health`, `GET /api/config`

## Endpoints

| Método | Ruta | Token | Devuelve |
|---|---|---|---|
| GET | `/api/health` | no | estado y modo (`mock`/`live`) |
| GET | `/api/config` | no | modos, límites, formatos |
| POST | `/api/research` | sí | **SSE** con la investigación |
| POST | `/api/research/sync` | sí | resultado completo (sin streaming) |
| GET | `/api/threads` | sí | últimos hilos (resumen) |
| GET | `/api/threads/{id}` | sí | hilo completo con turnos |
| DELETE | `/api/threads/{id}` | sí | borra un hilo |

## POST /api/research

```json
{
  "question": "¿Qué cambió en DeepSeek V4.1?",
  "mode": "deep",
  "language": "es",
  "thread_id": null,
  "domains_allow": [],
  "domains_deny": [],
  "after": null
}
```

- `question`: 3–500 caracteres.
- `mode`: `quick` | `deep` | `academic` | `news`.
- `language`: `es` | `en`. Por defecto `es`. La respuesta y las preguntas de
  seguimiento se generan en ese idioma.
- `thread_id`: para continuar una conversación. Si no existe, se crea uno nuevo.
- `domains_allow` / `domains_deny`: mutuamente excluyentes, máx. 20.
- `after`: `YYYY`, `YYYY-MM` o `YYYY-MM-DD`.

### Respuesta: `text/event-stream`

Cada evento es una línea `data: {json}`. Hay comentarios `: ping` cada 15 s que el
cliente **debe ignorar** (mantienen viva la conexión).

| `type` | Cuándo | Campos |
|---|---|---|
| `stage` | cada cambio de fase | `stage`, `detail` |
| `plan` | tras planificar | `intent`, `queries`, `simplified`, `caveats` |
| `sources` | antes de redactar | `sources[]` (ver abajo) |
| `delta` | tokens de la respuesta | `text` |
| `thinking` | progreso del razonamiento | `chars` (sin CoT) |
| `reset` | hay que **vaciar** el texto acumulado | — |
| `cached` | el resultado venía de caché | `age_seconds` |
| `audit` | tras verificar | `verdict`, `unsupported[]`, `notes` |
| `done` | fin correcto | `result` (contrato 6) |
| `error` | fallo | `code`, `message`, `retryable` |

`stage` puede ser: `planning`, `searching`, `reading`, `writing`, `verifying`,
`repairing`, `abstaining`.

#### Secuencia típica

```
stage(planning) → plan → stage(searching) → stage(reading) → sources
→ stage(writing) → delta × N → stage(verifying) → audit → done
```

Si la auditoría repara: `audit(repair)` → `stage(repairing)` → `reset` → `delta × N`
→ `audit(pass|repair)` → `done`.

Si viene de caché: `cached` → `plan` → `sources` → `delta` → `done` (sin etapas ni
coste). El campo `result.cached` es `true` y `result.cache_age_seconds` indica la edad.

Si se abstiene: `stage(abstaining)` → `reset` → `delta × N` → `done` con
`answer.confidence = "baja"`.

#### Fuente (`sources[]`)

```json
{
  "n": 1,
  "url": "https://...",
  "title": "Título",
  "domain": "ejemplo.com",
  "published": "2026-10-17T00:00:00+00:00",
  "authority": 3,
  "rerank": 2.4,
  "excerpt": "Resumen de 600-800 caracteres…",
  "fetched": true
}
```

`authority`: 0–4 (`-1` desconocido; ≥3 muy autoritativa). `n` es el número que
aparece en las citas `[n]`.

#### Resultado (`done.result`)

| Campo | Tipo | Nota |
|---|---|---|
| `thread_id` | str | hilo al que pertenece |
| `plan` | object | intención, consultas, `simplified` |
| `answer` | object | `markdown`, `citations[]`, `confidence`, `limitations[]`, `followups[]` |
| `sources` | array | fuentes usadas (sin texto completo) |
| `audit` | object\|null | veredicto final (`null` en modo rápido) |
| `usage` | object | llamadas, búsquedas, lecturas y coste estimado |
| `elapsed_ms` | int | duración real |
| `cached` | bool | `true` si vino de caché |
| `cache_age_seconds` | int\|null | antigüedad del resultado cacheado |

#### Citas

Formato: `[1]`, `[2]`, `[12]`. Regex: `\[(\d{1,2})\]`.
Siempre resuelven a una fuente entregada en `sources`; el backend elimina las
huérfanas antes de responder. La app puede convertirlas en chips clicables.

### Errores

```json
{"error": {"code": "rate_limited", "message": "…", "retryable": true}}
```

| `code` | HTTP | Significado | ¿Reintentar? |
|---|---|---|---|
| `unauthorized` | 401 | falta token o es incorrecto | no |
| `rate_limited` | 429 | demasiadas investigaciones o concurrencia | sí, con espera |
| `invalid_request` | 422 | payload inválido | no |
| `not_found` | 404 | hilo inexistente | no |
| `invalid_api_key` | 502 | clave de DeepSeek inválida | no |
| `insufficient_balance` | 502 | saldo agotado en DeepSeek | no |
| `upstream_timeout` | 502 | DeepSeek tardó demasiado | sí |
| `upstream_unavailable` | 502 | DeepSeek caído | sí |
| `pipeline_error` | 502 | fallo interno del pipeline | según `retryable` |
| `internal_error` | 500 | error inesperado | no |

En SSE el mismo objeto llega como `{"type":"error", ...}` y **no habrá `done`**.

### Caché

El backend guarda el resultado **ya verificado** de cada investigación durante 6 horas
(configurable). La clave incluye pregunta, modo, idioma, filtros e historial del hilo:
la misma pregunta en otro contexto no reutiliza la respuesta.

Cuando hay acierto: evento `cached`, sin llamadas al modelo, coste 0 y
`result.cached = true`. Las abstenciones **no** se cachean.

### Límites

- Máximo 2 investigaciones simultáneas (configurable).
- 8 por minuto (configurable).
- Si se supera: HTTP 429 **antes** de abrir el stream.

## GET /api/config

Devuelve los modos con etiqueta, descripción, si verifican y su latencia típica en
segundos. La app debe construir el selector de modos desde aquí, no con valores fijos.

## Recomendaciones para la app

1. **Timeout del stream**: 120 s mínimo; `deep` y `academic` pueden tardar 60 s.
2. **Reconexión**: si se corta a mitad, reintentar la investigación completa; no
   hay reanudación (el servidor cancela el trabajo al desconectarse).
3. **Token**: guardarlo en `expo-secure-store`, nunca en el código fuente.
4. **`reset`**: limpiar el texto y los chips de cita antes de aplicar los siguientes
   `delta`.
5. **`thinking`**: mostrar "analizando…" con el número de caracteres, no el texto.
6. **Borrador no verificado**: mientras falte `audit`, mostrar un indicador discreto
   de "verificando…"; la confianza final solo llega en `done`.
7. **Historial**: guardar localmente con SQLite; `/api/threads` sirve para
   respaldo/sincronización, no para pintar la lista en cada arranque.

## Red local (Android)

1. El backend debe escuchar en todas las interfaces: `--host 0.0.0.0`.
2. El teléfono y el PC deben estar en la misma Wi-Fi.
3. Windows Firewall pedirá permiso la primera vez; hay que **permitir** el puerto 8000
   en redes privadas.
4. La app debe apuntar a `http://<IP-LAN-del-PC>:8000` (no `localhost`: en el teléfono
   `localhost` es el propio teléfono).
5. **HTTP en claro**: Expo Go lo permite en desarrollo, pero un APK de producción en
   Android 9+ lo bloquea por defecto. Para uso fuera de casa, la vía correcta es un
   túnel HTTPS (Tailscale, Cloudflare Tunnel) o `usesCleartextTraffic` solo en builds
   internos.

