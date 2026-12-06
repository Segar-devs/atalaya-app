# AGENTS.md — Atalaya

App personal de investigación web (estilo Perplexity) con DeepSeek como motor.
Plataforma objetivo: **Android** (teléfono personal). iOS no es requisito.

**Un solo modo:** el motor corre en el teléfono y llama a DeepSeek directamente.
La clave vive en `expo-secure-store`. No hay backend en el camino de la app.

## Estructura

```
mobile/     app Android: motor en TypeScript + UI
docs/       arquitectura.md, api.md (legado), motor-local.md, diseno.md
backend/    FastAPI (legado): se conserva como referencia y para sus tests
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
```

## Reglas duras

1. **La clave de DeepSeek vive solo en `expo-secure-store`.** Nunca en el código,
   en `.env` del repo ni en Git.
2. No hay backend en la app: ninguna pantalla debe depender de un servidor.
3. El motor debe conservar los invariantes: sin evidencia no hay respuesta, las
   citas siempre resuelven y las abstenciones no se cachean.
4. Los informes largos deben poder reanudarse: cada sección cerrada se guarda en
   SQLite antes de continuar.
5. No se cambia el comportamiento de un modo sin actualizar
   [`docs/motor-local.md`](docs/motor-local.md) y sus pruebas.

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

## Eventos del motor

El motor emite eventos tipados (`EngineEvent`) hacia la UI:

`stage`, `plan`, `sources`, `delta`, `thinking`, `reset`, `cached`, `audit`,
`done`, `error`.

- `reset` → vaciar el texto acumulado.
- `cached` → resultado guardado; mostrar "guardado hace X".
- Nunca asumir que `done` llega: puede terminar en `error`.
- Citas en Markdown `[n]`; regex `\[(\d{1,2})\]`.

Detalle: [`docs/motor-local.md`](docs/motor-local.md).
El contrato HTTP antiguo queda en [`docs/api.md`](docs/api.md) como referencia.
