# Atalaya · app Android

App de investigación **autónoma**: el teléfono habla directamente con DeepSeek.
No necesita PC salvo que quieras usar el modo backend.
React Native + Expo (SDK 58) · TypeScript · Material 3.

## Cómo funciona

| Modo | Qué hace | Cuándo usarlo |
|---|---|---|
| **Directo** (predeterminado) | El motor corre en el teléfono y llama a DeepSeek | Siempre; no depende de tu PC |
| **PC (backend)** | La app llama al FastAPI de tu PC | Si prefieres que la clave no esté en el teléfono |

En ambos modos el pipeline es el mismo: planificar → buscar → leer → redactar →
verificar → abstenerse si no hay evidencia.

## Requisitos

- Android 8 o superior (arm64).
- Una **clave de DeepSeek** ([platform.deepseek.com](https://platform.deepseek.com/api_keys)).
- Para desarrollo: Node 24 y Expo Go.

## Instalar el APK

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r `
  "builds\atalaya-0.4.0-arm64.apk"
```

Abre Atalaya → **Ajustes → Motor de investigación → Directo**, pega la clave,
guarda y pulsa **Probar conexión**. Verás el saldo de DeepSeek si todo va bien.

## Desarrollo

```powershell
npm install
npx expo start          # escanea el QR con Expo Go
npm run typecheck
npx eslint src
npx expo export --platform android
```

## Pruebas del motor (consumen saldo real)

```powershell
$env:DEEPSEEK_API_KEY = "sk-..."   # o léela de backend/.env
npx tsx scripts/test-deepseek.ts   # chat, búsqueda, fetch y saldo
npx tsx scripts/test-engine.ts     # pipeline completo (~$0.01)
npx tsx scripts/test-docx.ts       # genera y valida un .docx local
```

## Qué incluye

- **Inicio**: buscador, modos, sugerencias, recientes y estado del motor.
- **Investigación**: streaming SSE directo de DeepSeek, etapas, consultas,
  fuentes, citas pulsables, verificación, limitaciones y seguimiento.
- **Fuente**: lector del texto extraído (24 h) y descarga del PDF original.
- **Biblioteca**: historial local, búsqueda y borrado.
- **Exportar**: PDF con `expo-print`, Word generado en el teléfono (OOXML) y
  compartir como texto.
- **Ajustes**: modo directo/PC, clave, límite diario, idioma, modo por defecto,
  saldo, gasto local e historial.
- **Interfaz**: entradas escalonadas, feedback táctil, pulso de etapa, transición
  entre pestañas y barra de navegación oculta (se revela deslizando desde abajo).

## APK

Guía de compilación: [`BUILD_ANDROID.md`](BUILD_ANDROID.md).

```powershell
.\scripts\build_apk.ps1
```

La compilación se hace en `C:\atalaya\mobile` (ruta corta) porque Windows limita
las rutas a 260 caracteres y falla al compilar el codegen nativo.

## Pendiente

- Evals con 15 preguntas y métricas de fidelidad.
- Tema claro (tokens listos, app fijada en oscuro).
- Sincronización opcional entre dispositivos.
