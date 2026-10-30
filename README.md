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
| Calidad y control | ✅ Caché 6 h, feedback 👍/👎, lector de fuentes, exportación DOCX |
| App móvil (Expo/Android) | ✅ Fase 2: exportación PDF/DOCX, compartir, icono y splash propios |
| APK Android | ✅ Compilado arm64 con firma de debug; falta instalarlo en el teléfono |

## Estructura

```
atalaya/
├── backend/           FastAPI + pipeline + contratos + tests
│   ├── app/
│   │   ├── contracts.py      los contratos (Pydantic)
│   │   ├── policies.py       modos: quick / deep / academic / news
│   │   ├── services/         cliente DeepSeek y cliente simulado
│   │   ├── pipeline/         planner, retriever, synthesizer, auditor, orchestrator
│   │   ├── exporters/        informe DOCX
│   │   └── api/              endpoints SSE, hilos, export, stats
│   └── tests/
├── mobile/            app Android (Expo SDK 58, TypeScript)
│   └── src/
│       ├── app/              rutas (tabs, investigación, fuente, guardado)
│       ├── components/       sistema visual y Markdown propio
│       ├── hooks/            streaming e investigación
│       ├── lib/              API, SSE, SQLite, ajustes, tipos
│       └── theme/            tokens y proveedor
└── docs/
    ├── arquitectura.md       la doctrina, contrato por contrato
    ├── api.md                contrato de API para la app móvil
    └── diseno.md             sistema visual
```

## Arrancar

**1. Backend**

```powershell
cd backend
uv sync
Copy-Item .env.example .env        # completa DEEPSEEK_API_KEY y ATALAYA_TOKEN
uv run uvicorn app.main:app --host 0.0.0.0 --port 8000
```

**2. App Android**

```powershell
cd mobile
npm install
npx expo start
```

Escanea el QR con **Expo Go** y, en Ajustes, pega el `ATALAYA_TOKEN` de
`backend/.env`. Instrucciones completas en [`mobile/README.md`](mobile/README.md).

- `GET  /api/health` → modo actual (`mock` o `live`)
- `GET  /api/config` → modos y límites para la UI
- `POST /api/research` → investigación con streaming SSE
- `POST /api/research/sync` → misma investigación, respuesta completa
- `GET  /api/threads/{id}` → hilo con turnos verificados

Con `ATALAYA_TOKEN` definido, toda petición debe llevar `X-Atalaya-Token`. La clave de
DeepSeek nunca vive en la app móvil: el teléfono solo habla con este backend.

## Roadmap

1. **App móvil Expo** — ✅ Fase 1: Home, investigación con streaming, fuentes, biblioteca y ajustes.
2. **Fase 2** — ✅ Exportar a PDF/Word/texto, icono y splash, compartir.
3. **Instalación en Android** — ✅ APK arm64 compilado; instalar por USB.
4. **Evals** — 15 preguntas con respuesta conocida y las 3 métricas de fidelidad.
5. **Extras** — voz, PDF adjunto, sincronización opcional.
