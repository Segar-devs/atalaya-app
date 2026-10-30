# Motor local (modo autónomo)

La app puede investigar **sin backend ni PC**: el teléfono habla directamente con
DeepSeek. Este documento explica qué corre dónde y qué se pierde frente al modo PC.

## Flujo

```
Pregunta
  → planificador (DeepSeek)
  → /v1/tools/search (en paralelo)
  → ranking y deduplicación (en el teléfono)
  → /v1/tools/fetch (lectura de fuentes)
  → redacción en streaming (DeepSeek)
  → auditoría y reparación (DeepSeek)
  → respuesta con citas + fuentes
```

Todo el pipeline vive en `mobile/src/lib/engine/`:

| Archivo | Función |
|---|---|
| `deepseek.ts` | cliente HTTP/SSE de DeepSeek (chat, search, fetch, saldo) |
| `planner.ts` | convierte la pregunta en consultas |
| `retriever.ts` | busca, puntúa, deduplica y lee fuentes |
| `synth.ts` | prompts, streaming y saneamiento de citas |
| `auditor.ts` | verificación de afirmaciones y seguimiento |
| `orchestrator.ts` | pipeline completo, eventos y abstención |
| `storage.ts` | interfaz de almacenamiento (SQLite en la app) |
| `policies.ts` | modos rápido / profundo / académico / noticias |

## Clave de DeepSeek

- Se pide una vez en **Ajustes → Motor de investigación → Directo**.
- Se guarda en `expo-secure-store`, cifrada por Android.
- **No va dentro del APK.** Si compartes la app, cada persona usa su clave.
- Si pierdes el teléfono, revoca la clave en `platform.deepseek.com`.

## Qué se guarda en el teléfono

- Historial de investigaciones (SQLite).
- Texto extraído de fuentes durante 24 h (lector interno).
- Gasto estimado por día (para el límite).
- Feedback 👍/👎 local.
- Ajustes y clave (SecureStore).

## Diferencias con el modo PC

| | Directo | PC |
|---|---|---|
| PC encendida | No | Sí |
| Clave | En el teléfono | En la PC |
| Funciona fuera de casa | Sí, con internet | Solo con Tailscale/túnel |
| Caché compartida entre dispositivos | No | Sí (servidor) |
| Word | Generado en el teléfono | Generado en el backend |
| Actualizar el motor | Recompilar el APK | Cambiar el backend |
| Evals y depuración | En el teléfono | En Python |

## Coste

Mismos precios de DeepSeek. El límite diario se controla localmente
(`Ajustes → Límite de gasto diario`). El saldo real se consulta con
`/user/balance` al probar la conexión.

## Cuándo usar el modo PC

- Si prefieres que la clave nunca esté en el teléfono.
- Si quieres compartir caché entre dispositivos.
- Si quieres actualizar prompts sin recompilar el APK.
