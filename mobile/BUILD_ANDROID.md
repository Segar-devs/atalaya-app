# Compilar el APK de Android

Windows tiene un límite de 260 caracteres por ruta. El proyecto original vive en una
ruta larga (`C:\Users\Direccion Ejecutiva\dev\atalaya\...`) y CMake/Ninja fallan al
compilar el codegen de `react-native-gesture-handler` y `react-native-worklets`.

La receta que funciona:

1. Compilar en una ruta corta (`C:\atalaya\mobile`).
2. Usar **Ninja 1.12+** (el 1.10.2 del SDK no soporta rutas largas).
3. Compilar solo `arm64-v8a`.
4. Limitar la memoria de Gradle (el equipo tiene ~8 GB).

## Requisitos

- JDK 17 o superior.
- Android SDK con build-tools 36 y NDK 27.
- Ninja 1.12.1 en
  `%LOCALAPPDATA%\Android\Sdk\cmake\3.22.1\bin\ninja.exe`.
  Comprobar: `ninja --version`. Si es 1.10.2, sustituirlo por el binario de
  [Ninja 1.12.1](https://github.com/ninja-build/ninja/releases/tag/v1.12.1)
  (guardando una copia del original).
- Teléfono **arm64** (casi todos los Android modernos).

## Script automático

```powershell
cd "C:\Users\Direccion Ejecutiva\dev\atalaya\mobile"
.\scripts\build_apk.ps1
```

El script copia el código a `C:\atalaya\mobile`, instala dependencias, regenera
`android/`, ajusta Gradle y compila. Tarda 15–25 minutos la primera vez.

## Pasos manuales

```powershell
$src = "C:\Users\Direccion Ejecutiva\dev\atalaya\mobile"
$dst = "C:\atalaya\mobile"

robocopy $src $dst /E /XD node_modules android dist .expo .git /XF *.log
Copy-Item "$src\.env" "$dst\.env" -Force

cd $dst
npm ci
npx expo prebuild --platform android --clean
```

Añadir a `C:\atalaya\mobile\android\gradle.properties`:

```properties
org.gradle.jvmargs=-Xmx2304m -XX:MaxMetaspaceSize=1024m
kotlin.daemon.jvmargs=-Xmx512m
org.gradle.parallel=false
org.gradle.workers.max=2
expo.android.cmakeObjectPathMax=200
kotlin.compiler.execution.strategy=in-process
```

Compilar:

```powershell
cd C:\atalaya\mobile\android
.\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a --max-workers=2
```

Salida:

```
android\app\build\outputs\apk\release\app-release.apk
```

## Instalar por USB

1. En el teléfono: activar *Opciones de desarrollador* y *Depuración USB*.
2. Conectar el cable y aceptar el aviso de depuración.
3. Comprobar:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" devices
```

4. Instalar:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r `
  "C:\Users\Direccion Ejecutiva\dev\atalaya\mobile\builds\atalaya-0.3.0-arm64.apk"
```

Actualizar sin perder datos: mismo comando con `-r`.
Cambiar de firma: desinstalar antes (`adb uninstall com.atalaya.research`).

## Notas

- **Firma de debug:** el APK está firmado con la clave de depuración. Es válida para
  uso personal; para Play Store haría falta un keystore propio o EAS.
- **Solo arm64:** si `adb install` dice `INSTALL_FAILED_NO_MATCHING_ABIS`, recompilar
  con `-PreactNativeArchitectures=armeabi-v7a`.
- **URL del backend:** el APK lleva horneada `EXPO_PUBLIC_API_URL` del archivo
  `.env`. Si cambia la IP del PC, se corrige en **Ajustes** dentro de la app.
- **HTTP local:** `usesCleartextTraffic` está activo en el APK. Para usar la app fuera
  de casa, la vía correcta es Tailscale o un túnel HTTPS.
- **Copia de compilación:** `C:\atalaya\mobile` es un espacio de build. El código
  fuente canónico sigue en `C:\Users\Direccion Ejecutiva\dev\atalaya\mobile`; el
  script lo sincroniza antes de compilar.
