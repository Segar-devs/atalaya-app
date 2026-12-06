# Compila el APK en una ruta corta para evitar el límite de 260 caracteres de Windows.
# Uso: .\scripts\build_apk.ps1
# Requiere Ninja 1.12+ en el SDK de Android.

param(
    [string]$Destination = "C:\atalaya\mobile",
    [string]$Abi = "arm64-v8a"
)

$ErrorActionPreference = "Continue"
$source = (Resolve-Path "$PSScriptRoot\..").Path
$destinationRoot = Split-Path $Destination -Parent

Write-Host "Origen:      $source" -ForegroundColor Cyan
Write-Host "Destino:     $Destination" -ForegroundColor Cyan
Write-Host "Arquitectura: $Abi" -ForegroundColor Cyan

$ninja = "$env:LOCALAPPDATA\Android\Sdk\cmake\3.22.1\bin\ninja.exe"
if (Test-Path $ninja) {
    $version = (& $ninja --version).Trim()
    Write-Host "Ninja:       $version"
    if ([version]$version -lt [version]"1.11.0") {
        throw "Ninja $version no soporta rutas largas. Instala Ninja 1.12.1 en $ninja (ver BUILD_ANDROID.md)."
    }
}

New-Item -ItemType Directory $destinationRoot -Force | Out-Null
robocopy $source $Destination /E /XD node_modules android dist .expo .git /XF *.log | Out-Null
if ($LASTEXITCODE -ge 8) {
    throw "robocopy fallo con codigo $LASTEXITCODE"
}
Copy-Item (Join-Path $source ".env") (Join-Path $Destination ".env") -Force -ErrorAction SilentlyContinue

Push-Location $Destination
try {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw "npm ci fallo" }

    npx expo prebuild --platform android --clean
    if ($LASTEXITCODE -ne 0) { throw "expo prebuild fallo" }

    $gradleProperties = Join-Path $Destination "android\gradle.properties"
    $settings = [ordered]@{
        "org.gradle.jvmargs"          = "-Xmx2304m -XX:MaxMetaspaceSize=1024m"
        "kotlin.daemon.jvmargs"       = "-Xmx512m"
        "org.gradle.parallel"         = "false"
        "org.gradle.workers.max"      = "2"
        "expo.android.cmakeObjectPathMax" = "200"
        "kotlin.compiler.execution.strategy" = "in-process"
    }
    $text = [System.IO.File]::ReadAllText($gradleProperties)
    foreach ($key in $settings.Keys) {
        $line = "$key=$($settings[$key])"
        $pattern = "(?m)^" + [regex]::Escape($key) + "=.*$"
        if ([regex]::IsMatch($text, $pattern)) {
            $text = [regex]::Replace($text, $pattern, $line)
        } else {
            $text += "`n$line`n"
        }
    }
    [System.IO.File]::WriteAllText($gradleProperties, $text, (New-Object System.Text.UTF8Encoding($false)))

    Push-Location (Join-Path $Destination "android")
    try {
        .\gradlew.bat assembleRelease "-PreactNativeArchitectures=$Abi" --max-workers=2 --console=plain
        if ($LASTEXITCODE -ne 0) { throw "Gradle fallo" }
    } finally {
        Pop-Location
    }

    $apk = Join-Path $Destination "android\app\build\outputs\apk\release\app-release.apk"
    if (-not (Test-Path $apk)) { throw "No se genero el APK" }

    $appConfig = Get-Content (Join-Path $Destination "app.json") -Raw | ConvertFrom-Json
    $version = $appConfig.expo.version

    $builds = Join-Path $source "builds"
    New-Item -ItemType Directory $builds -Force | Out-Null
    # Nombre estable: arm64-v8a -> arm64 (como el resto de builds)
    $abiShort = $Abi -replace "-v8a$", ""
    $target = Join-Path $builds ("atalaya-" + $version + "-" + $abiShort + ".apk")
    Copy-Item $apk $target -Force

    Write-Host ""
    Write-Host "APK listo: $target" -ForegroundColor Green
    Write-Host "Instalar:  adb install -r `"$target`"" -ForegroundColor Green
} finally {
    Pop-Location
}
