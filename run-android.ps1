# Script para Executar Dirole no Emulador Android
# Uso: .\run-android.ps1 [-AvdName Pixel_9]
param(
    [string]$AvdName = "Pixel_9"
)

Write-Host "Iniciando Dirole no Emulador Android..." -ForegroundColor Green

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

# Build da aplicação
Write-Host "`nFazendo build da aplicacao..." -ForegroundColor Yellow
npm run build
if ($LASTEXITCODE -ne 0) {
    Write-Host "Erro no build!" -ForegroundColor Red
    exit 1
}

# Sincronizar com Android
Write-Host "`nSincronizando com Android..." -ForegroundColor Yellow
npx cap sync android
if ($LASTEXITCODE -ne 0) {
    Write-Host "Erro na sincronizacao!" -ForegroundColor Red
    exit 1
}

# Executar no emulador
Write-Host "`nExecutando app no emulador..." -ForegroundColor Yellow
npx cap run android
if ($LASTEXITCODE -ne 0) {
    Write-Host "Erro ao executar no emulador!" -ForegroundColor Red
    exit 1
}

Write-Host "`nDirole esta rodando no emulador!" -ForegroundColor Green
