# Atalaya

App personal de investigación web que responde como Perplexity: busca, lee, redacta y **verifica** con citas. Construida sobre las APIs de DeepSeek (`/chat/completions`, `/v1/tools/search`, `/v1/tools/fetch`).

> Si no está en las fuentes, no se afirma.

## Estado

| Componente | Estado |
|---|---|
| Backend (FastAPI) | ✅ Completo, endurecido y con 46 tests |
| Motor de investigación | ✅ Planificar → Buscar → Leer → Redactar → Verificar → Entregar |
| Contratos y verificación | ✅ 6 contratos + abstención |
| Seguridad y límites | ✅ Token, concurrencia, frecuencia, presupuesto diario, errores tipados |
| Calidad y control | ✅ Caché 6 h, feedback 👍/👎, lector de fuentes, estadísticas de gasto |
| App móvil (Expo/Android) | ⏳ Siguiente fase |

## Estructura

```
atalaya/
├── backend/           FastAPI + pipeline + contratos + tests
│   ├── app/
│   │   ├── contracts.py      los 6 contratos (Pydantic)
│   │   ├── policies.py       modos: quick / deep / academic / news
│   │   ├── services/         cliente DeepSeek y cliente simulado
│   │   ├── pipeline/         planner, retriever, synthesizer, auditor, orchestrator
│   │   └── api/              endpoints SSE, sync, hilos
│   └── tests/
└── docs/
    ├── arquitectura.md       la doctrina, contrato por contrato
    └── api.md                contrato de API para la app móvil
```

## Arrancar

```powershell
cd backend
uv sync
Copy-Item .env.example .env        # completa DEEPSEEK_API_KEY y ATALAYA_TOKEN
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- `GET  /api/health` → modo actual (`mock` o `live`)
- `GET  /api/config` → modos y límites para la UI
- `POST /api/research` → investigación con streaming SSE
- `POST /api/research/sync` → misma investigación, respuesta completa
- `GET  /api/threads/{id}` → hilo con turnos verificados

Con `ATALAYA_TOKEN` definido, toda petición debe llevar `X-Atalaya-Token`. La clave de
DeepSeek nunca vive en la app móvil: el teléfono solo habla con este backend.

## Roadmap

1. **App móvil Expo** — Home, investigación con streaming, fuentes, biblioteca local.
2. **Instalación en Android** — APK con EAS Build.
3. **Modos y pulido** — exportar a Markdown, compartir respuestas.
4. **Evals** — 15 preguntas con respuesta conocida y las 3 métricas de fidelidad.
5. **Extras** — voz, PDF adjunto, sincronización opcional.
