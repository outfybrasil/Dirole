# Script para Executar Dirole no Emulador com Live Reload
# Uso: .\run-android-dev.ps1 [-AvdName Pixel_9]
param(
    [string]$AvdName = "Pixel_9"
)

Write-Host "Iniciando Dirole no Emulador com Live Reload..." -ForegroundColor Green

# Configurar variáveis de ambiente usando ANDROID_HOME ou LOCALAPPDATA
$sdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA "Android\Sdk" }
if (-not (Test-Path $sdkRoot)) {
    Write-Host "Erro: Android SDK nao encontrado em $sdkRoot. Defina ANDROID_HOME." -ForegroundColor Red
    exit 1
}

$env:ANDROID_HOME = $sdkRoot
$env:Path += ";$sdkRoot\platform-tools;$sdkRoot\emulator;$sdkRoot\cmdline-tools\latest\bin"

# Verificar se o emulador está rodando
Write-Host "`nVerificando emuladores..." -ForegroundColor Yellow
$devices = adb devices
if ($devices -match "emulator-") {
    Write-Host "Emulador ja esta rodando!" -ForegroundColor Green
} else {
    Write-Host "Nenhum emulador detectado. Iniciando $AvdName..." -ForegroundColor Yellow
    Start-Process -FilePath (Join-Path $sdkRoot "emulator\emulator.exe") -ArgumentList "-avd", $AvdName
    Write-Host "Aguardando emulador inicializar..." -ForegroundColor Yellow
    adb wait-for-device
}

# Garantir cleartext habilitado no capacitor.config.ts em modo dev
$env:NODE_ENV = "development"

# Sincronizar com Android
Write-Host "`nSincronizando com Android..." -ForegroundColor Yellow
if (-not (Test-Path "android")) {
    npx cap add android
}
npx cap sync android
if ($LASTEXITCODE -ne 0) {
    Write-Host "Erro na sincronizacao!" -ForegroundColor Red
    exit 1
}

# Executar com live reload
Write-Host "`nExecutando app com LIVE RELOAD..." -ForegroundColor Yellow
npx cap run android -l --external
if ($LASTEXITCODE -ne 0) {
    Write-Host "Erro ao executar com Live Reload!" -ForegroundColor Red
    exit 1
}

Write-Host "`nDirole esta rodando com Live Reload!" -ForegroundColor Green
