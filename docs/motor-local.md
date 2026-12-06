# Motor local (modo autónomo)

La app investiga **sin backend ni PC**: el teléfono habla directamente con
DeepSeek. Este documento explica qué corre dónde y qué se guarda.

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
| `report.ts` | informes largos por secciones, con checkpoint |
| `docs.ts` / `docs-core.ts` | preguntas sobre documentos indexados |
| `config.ts` | modos, modelos, presupuestos y tiempos |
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

## Por qué no hay backend

- La app no necesita un servidor para investigar: el pipeline completo corre en
  el teléfono.
- La clave nunca sale del dispositivo y no hay que abrir puertos ni túneles.
- Un backend añadiría un modo de fallo nuevo (PC apagada, IP cambiada, red
  doméstica) sin mejorar la calidad de las respuestas.
- La carpeta `backend/` queda como referencia y para sus tests en Python, pero
  la app no la consulta.

## Informes largos y segundo plano

- Cada sección cerrada se guarda en SQLite (tablas `reports` y
  `report_sections`) antes de continuar.
- Si Android mata la app, al volver a **Informe largo** se ofrece **Reanudar**
  desde la última sección, sin repetir planificación ni búsqueda.
- Un servicio en primer plano (`dataSync`) mantiene el informe escribiéndose con
  la pantalla apagada, con notificación de progreso («Sección 4 de 24»).
## Coste

Mismos precios de DeepSeek. El límite diario se controla localmente
(`Ajustes → Límite de gasto diario`). El saldo real se consulta con
`/user/balance` al probar la conexión.
