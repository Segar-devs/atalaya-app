# AGENTS.md — Atalaya

App personal de investigación web (estilo Perplexity) con DeepSeek como motor.
Plataforma objetivo: **Android** (teléfono personal). iOS no es requisito.

Dos modos:

- **Directo (predeterminado):** el motor corre en el teléfono y llama a DeepSeek.
  La clave vive en `expo-secure-store`. No necesita PC.
- **PC (opcional):** la app llama al backend FastAPI, que guarda la clave.

## Estructura

```
backend/    FastAPI (modo PC): pipeline, contratos, caché, gasto, feedback
mobile/     app Android: motor directo en TypeScript + UI
docs/       arquitectura.md, api.md, motor-local.md, diseno.md
```

## Comandos

```powershell
# App
cd mobile
npm run typecheck
npx eslint src
npx expo start
.\scripts\build_apk.ps1        # genera builds/atalaya-<version>-<abi>.apk

# Pruebas de la app
npm run test:local             # parser, exportación y .docx: sin red y sin saldo
npm run eval:engine            # 3 preguntas reales en DeepSeek (gasta ~$0.03)

# Motor directo (consume saldo real)
npx tsx scripts/test-deepseek.ts
npx tsx scripts/test-engine.ts
npx tsx scripts/test-docx.ts

# Backend (opcional)
cd backend
uv sync
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
uv run pytest -q
uv run ruff check .
```

## Reglas duras

1. **La clave de DeepSeek del modo directo vive solo en `expo-secure-store`.** Nunca
   en el código, en `.env` del repo ni en Git. La del backend vive en
   `backend/.env` y tampoco se versiona.
2. En modo PC, la app envía `X-Atalaya-Token` (SecureStore).
3. No cambiar el contrato del backend (`docs/api.md`) sin actualizar documento y tests.
4. Los tests del backend deben seguir en verde; añadir uno por cambio de comportamiento.
5. El motor directo debe conservar los invariantes: sin evidencia no hay respuesta,
   las citas siempre resuelven, y las abstenciones no se cachean.
6. Modo simulado del backend (`MOCK_MODE=1`) para probar la UI sin gastar saldo.

## Pruebas

Tres capas, de gratis a caro. Se ejecutan en este orden:

1. **`npm run test:local`** — sin red y sin saldo. Parser de Markdown, división
   del streaming, HTML del PDF, `.docx` (ZIP OOXML válido), formato y políticas
   del motor. **Debe pasar antes de cualquier entrega.** Deja `evals/muestra.docx`
   y `evals/muestra.html` para abrirlos a mano.
2. **`npm run eval:engine`** — preguntas reales contra DeepSeek (~$0.01 por
   pregunta en profundo). Mide citas sin resolver (debe ser 0), abstención en
   preguntas sin evidencia, latencia p50 y coste. Informe en `evals/`.
   `--limit`, `--mode` y `--only` controlan el gasto.
3. **En el teléfono** — instalar el APK, investigar y exportar. Pegar la clave y
   pulsar los botones de exportar no se puede automatizar por USB (HyperOS
   bloquea la inyección de eventos): lo hace el usuario y los archivos se
   validan con `adb pull`.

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
