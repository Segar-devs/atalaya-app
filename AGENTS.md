# AGENTS.md — Atalaya

App personal de investigación web (estilo Perplexity) con DeepSeek como motor.
Backend en FastAPI; app móvil en React Native + Expo. **Uso personal, sin Play Store.**
Plataforma objetivo: **Android** (teléfono personal). iOS no es requisito.

## Estructura

```
backend/    FastAPI: pipeline, contratos, caché, gasto, feedback, lector de fuentes
mobile/     app Android: Expo SDK 58, TypeScript, Expo Router, SQLite
docs/       arquitectura.md, api.md, diseno.md
```

## Comandos

```powershell
# Backend
cd backend
uv sync
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
uv run pytest -q
uv run ruff check .

# App
cd mobile
npm run typecheck
npx eslint src
npx expo start
.\scripts\build_apk.ps1        # genera builds/atalaya-0.2.0-arm64.apk
```

## Reglas duras

1. **La clave de DeepSeek vive solo en `backend/.env`.** Nunca en la app, nunca en Git.
2. La app envía `X-Atalaya-Token` (guardado en `expo-secure-store`).
3. No cambiar el contrato de `docs/api.md` sin actualizar el documento y los tests.
4. Los tests del backend deben seguir en verde; añadir uno por cada cambio de comportamiento.
5. Modo simulado (`MOCK_MODE=1`) para desarrollar la UI sin gastar saldo.
6. No romper los invariantes: sin evidencia no hay respuesta; las citas siempre resuelven.

## Diseño (obligatorio al tocar UI)

Cargar estas skills **antes** de diseñar o modificar pantallas:

| Skill | Para qué |
|---|---|
| `mm-material-3-design` | Base del sistema: tokens M3, tipografía, color, forma, estados |
| `ui-ux-pro` | Dirección de arte, jerarquía, accesibilidad, revisión final |
| `react-native-expo` | Implementación (navegación, componentes, APIs nativas) |

Sistema visual y tokens: [`docs/diseno.md`](docs/diseno.md).

No negociables de UI:

- Una acción primaria por pantalla.
- Espaciado en rejilla de 4/8; nunca valores arbitrarios.
- Objetivos táctiles ≥ 48dp.
- Contraste ≥ 4.5:1 en texto, ≥ 3:1 en UI.
- Toda vista maneja 5 estados: vacío, cargando, error, éxito, ideal.
- Movimiento 150–300 ms, solo `transform`/`opacity`, respetar "reducir movimiento".
- Un solo acento (latón); superficies neutras.
- Tipografía: serif para titulares, sans para cuerpo; cuerpo mínimo 16.

## Contrato de API (resumen)

`POST /api/research` → SSE con eventos:
`stage`, `plan`, `sources`, `delta`, `thinking`, `reset`, `cached`, `audit`, `done`, `error`.

- `reset` → vaciar el texto acumulado.
- `cached` → resultado guardado; mostrar "guardado hace X".
- Nunca asumir que `done` llega: puede terminar en `error`.
- Citas en Markdown `[n]`; regex `\[(\d{1,2})\]`.

Detalle completo: [`docs/api.md`](docs/api.md).
