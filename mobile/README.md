# Atalaya · app Android

App de investigación con streaming, fuentes citadas y biblioteca local.
React Native + Expo (SDK 58) · TypeScript · Material 3.

## Requisitos

- Node 24+
- El backend de Atalaya encendido y accesible desde el teléfono
- **Expo Go** instalado en el Android
- Teléfono y PC en la misma Wi-Fi

## Arrancar en 5 pasos

```powershell
# 1. Backend (en otra terminal)
cd ..\backend
uv run uvicorn app.main:app --host 0.0.0.0 --port 8000

# 2. App
cd ..\mobile
npm install
npx expo start
```

3. Escanea el QR con **Expo Go** (Android).
4. En Atalaya, abre **Ajustes**:
   - La URL se detecta sola desde Expo (`http://IP-del-PC:8000`). Si no, escríbela.
   - Pega el **token** que está en `backend/.env` como `ATALAYA_TOKEN`.
   - Pulsa **Guardar cambios** y luego **Probar conexión**.
5. Vuelve a **Investigar** y haz una pregunta.

> Si no conecta: comprueba que el backend escucha en `0.0.0.0`, que Windows
> Firewall permite el puerto 8000 en redes privadas y que el teléfono está en la
> misma red. En el emulador Android usa `http://10.0.2.2:8000`.

## Comandos

```powershell
npm run typecheck              # TypeScript
npx eslint src                 # lint
npx expo export --platform android   # verifica que Metro empaqueta
npx expo-doctor                # salud de dependencias y configuración
```

## APK Android

El APK está en `builds/atalaya-0.2.0-arm64.apk`. Para volver a compilarlo, sigue
[`BUILD_ANDROID.md`](BUILD_ANDROID.md) o ejecuta:

```powershell
.\scripts\build_apk.ps1
```

Instalación por USB:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r `
  "builds\atalaya-0.2.0-arm64.apk"
```

## Qué incluye esta fase

- **Inicio**: buscador, modos desde `/api/config`, sugerencias, recientes y
  estado de conexión.
- **Investigación**: streaming SSE, línea de etapas, consultas planificadas,
  fuentes en carrusel, respuesta en Markdown con citas pulsables, banner de
  verificación, auditoría, limitaciones, preguntas de seguimiento y feedback.
- **Exportar**: PDF generado en el teléfono con `expo-print`, Word `.docx` desde
  el backend y compartir como texto. Se abre desde el icono de compartir cuando
  la investigación termina.
- **Fuente**: lector del texto extraído (24 h en el backend) y descarga del PDF
  original cuando la fuente es un PDF.
- **Biblioteca**: historial local en SQLite, búsqueda y borrado.
- **Ajustes**: URL, token (SecureStore), idioma (es/en), modo por defecto, prueba
  de conexión, gasto del día, caché y borrado del historial.
- **Identidad**: icono, icono adaptativo (incluido el monochrome) y splash propios,
  generados por código en `scripts/make_icon.py`.

## Pendiente

- APK instalable con EAS Build.
- Tema claro (los tokens existen, pero la app está fijada en oscuro).
- Compartir respuestas con imagen/captura y abrir enlaces internos con más contexto.

## Limitaciones conocidas

- Si bloqueas el teléfono o sales de la app durante una investigación larga, el
  streaming puede congelarse. Mantén la pantalla activa en modo profundo.
- El backend guarda el texto de las fuentes 24 h; después la app abre la URL.
- El lector interno no procesa PDFs: se descargan desde el origen.
