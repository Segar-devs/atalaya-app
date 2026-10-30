# Atalaya

App personal de investigación web que responde como Perplexity: busca, lee, redacta y **verifica** con citas. Construida sobre las APIs de DeepSeek (`/chat/completions`, `/v1/tools/search`, `/v1/tools/fetch`).

> Si no está en las fuentes, no se afirma.

## Estado

| Componente | Estado |
|---|---|
| Backend (FastAPI) | ✅ Completo, con 73 tests (modo PC opcional) |
| Motor de investigación | ✅ Contratos, verificación, caché y abstención |
| App móvil (Expo/Android) | ✅ **Autónoma**: motor directo contra DeepSeek, sin PC |
| Exportación | ✅ PDF y Word generados en el teléfono |
| APK | ✅ **0.3.0** arm64 con motor directo; instalar por USB |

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
    ├── api.md                contrato del backend (modo PC)
    ├── motor-local.md        motor autónomo en el teléfono
    └── diseno.md             sistema visual
```

## Arrancar

**Modo directo (recomendado, sin PC)**

1. Instala el APK (ver [`mobile/README.md`](mobile/README.md)).
2. Abre **Ajustes → Motor de investigación → Directo**.
3. Pega tu clave de DeepSeek y pulsa **Probar conexión**.

La app investiga por sí sola. No hace falta encender la PC.

**Modo PC (opcional)**

```powershell
cd backend
uv sync
Copy-Item .env.example .env        # completa DEEPSEEK_API_KEY y ATALAYA_TOKEN
uv run uvicorn app.main:app --host 0.0.0.0 --port 8000
```

En la app: **Ajustes → Motor → PC**, URL `http://IP-del-PC:8000` y el
`ATALAYA_TOKEN`. Útil si prefieres que la clave no viva en el teléfono.

## Roadmap

1. **App autónoma** — ✅ Motor directo contra DeepSeek, sin PC.
2. **Exportación** — ✅ PDF y Word en el teléfono.
3. **APK** — ✅ 0.3.0 arm64; instalación por USB.
4. **Evals** — 15 preguntas con respuesta conocida y las 3 métricas de fidelidad.
5. **Extras** — voz, PDF adjunto, sincronización opcional.
