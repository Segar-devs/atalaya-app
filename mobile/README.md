# Atalaya — app Android

App de investigación **autónoma**: el teléfono habla directamente con DeepSeek.
No necesita PC ni servidor.

React Native + Expo (SDK 58) · TypeScript · Material 3.

## Cómo funciona

Un solo motor: planificar → buscar → leer → redactar → verificar → abstenerse si
no hay evidencia. Todo corre en el teléfono.

| Componente | Dónde vive |
|---|---|
| Motor de investigación | `src/lib/engine/` |
| Historial, caché e informes | SQLite en el teléfono |
| Clave de DeepSeek | `expo-secure-store` |

## Requisitos

- Android 8 o superior (arm64).
- Una **clave de DeepSeek** ([platform.deepseek.com](https://platform.deepseek.com/api_keys)).
- Para desarrollo: Node 24 y Expo Go.

## Instalar el APK

El APK no se versiona. Compílalo con `scripts/build_apk.ps1` y instálalo:

```powershell
.\scripts\build_apk.ps1
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r `
  "builds\atalaya-0.11.0-arm64.apk"
```

Abre Atalaya → **Ajustes**, pega la clave, guarda y pulsa **Probar conexión**.
Verás el saldo de DeepSeek si todo va bien.

## Desarrollo

```powershell
npm install
npx expo start          # escanea el QR con Expo Go
npm run typecheck
npx eslint src
npx expo export --platform android
```

### Vista previa web

```powershell
npx expo start --web
```

`metro.config.js` y `web-shims/` permiten renderizar la UI en el navegador
(shims de SQLite, SecureStore, PDF y background actions). **No afectan Android.**

## Pruebas

```powershell
npm run test:local      # 63 pruebas: parser, PDF, .docx, formato y políticas
npm run eval:engine     # preguntas reales (~$0.03); informe en evals/
```

`test:local` no necesita red ni clave: genera `evals/muestra.docx` y
`evals/muestra.html` para revisarlos a mano. `eval:engine` acepta `--limit`,
`--mode` y `--only` para controlar el gasto.

### Pruebas del motor (consumen saldo real)

```powershell
$env:DEEPSEEK_API_KEY = "sk-..."
npx tsx scripts/test-deepseek.ts   # chat, búsqueda, fetch y saldo
npx tsx scripts/test-engine.ts     # pipeline completo (~$0.01)
npx tsx scripts/test-docx.ts       # genera y valida un .docx local
```

## Qué incluye

- **Inicio**: buscador, selector de modo en hoja inferior, sugerencias, recientes
  y estado real del motor.
- **Investigación**: streaming por lotes de DeepSeek, etapas, consultas, fuentes,
  citas pulsables, verificación, limitaciones, seguimiento y exportar/compartir.
- **Fuente**: lector del texto extraído (24 h) y descarga del PDF original.
- **Biblioteca**: historial local, búsqueda, filtros por confianza y borrado.
- **Documentos**: análisis de documentos y extracción de texto.
- **Exportar**: PDF con `expo-print`, Word generado en el teléfono (OOXML) y
  compartir como texto.
- **Ajustes**: clave, límite diario, idioma, modo por defecto, saldo y gasto.
- **Interfaz**: entradas escalonadas, feedback táctil, pulso de etapa y barra de
  navegación que se revela deslizando desde abajo.

## Capturas

En [`../docs/screenshots/`](../docs/screenshots/).

## APK

Guía de compilación: [`BUILD_ANDROID.md`](BUILD_ANDROID.md).

```powershell
.\scripts\build_apk.ps1
```

La compilación se hace en una ruta corta porque Windows limita las rutas a 260
caracteres y falla al compilar el codegen nativo.

## Pendiente

- Ampliar la evaluación a 15 preguntas y medir fidelidad con más detalle.
- Tema claro (tokens listos, app fijada en oscuro).
- Sincronización opcional entre dispositivos.

## Pruebas y criterios

Ver [`../docs/pruebas.md`](../docs/pruebas.md): tres capas (local, motor y
teléfono), criterios de aceptación y hallazgos abiertos.
