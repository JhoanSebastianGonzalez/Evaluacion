[CmdletBinding()]
param(
    [switch] $NoBrowser,
    [switch] $SkipBrowserInstall
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$root = Split-Path -Parent $PSScriptRoot
$project = "portal-test-$([Guid]::NewGuid().ToString('N').Substring(0, 10))"
$envNames = @(
    'CI', 'PORTAL_PORT', 'PORTAL_BASE_URL', 'PORTAL_BROWSER_CHANNELS',
    'PLAYWRIGHT_SKIP_BROWSER_GC', 'SIMULADOR_LATENCIA_MS',
    'SIMULADOR_FECHA_HORA', 'SIMULADOR_CORE_NO_DISPONIBLE'
)
$saved = @{}
foreach ($name in $envNames) {
    $saved[$name] = [Environment]::GetEnvironmentVariable($name)
}

function Invoke-Checked([string] $Detail, [scriptblock] $Command) {
    & $Command
    if ($LASTEXITCODE -ne 0) {
        throw "$Detail falló (código $LASTEXITCODE)."
    }
}

function Get-FreeLoopbackPort {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    try {
        $listener.Start()
        return $listener.LocalEndpoint.Port
    } finally {
        $listener.Stop()
    }
}

Push-Location $root
try {
    $env:CI = 'true'
    $env:PORTAL_PORT = [string](Get-FreeLoopbackPort)
    $env:PORTAL_BASE_URL = "https://localhost:$($env:PORTAL_PORT)"
    $env:SIMULADOR_LATENCIA_MS = '-1'
    $env:SIMULADOR_FECHA_HORA = '2026-10-31T18:45:00-05:00'
    $env:SIMULADOR_CORE_NO_DISPONIBLE = 'false'
    $env:PLAYWRIGHT_SKIP_BROWSER_GC = '1'

    Invoke-Checked 'Pruebas Spring Boot' { docker compose -p $project run --rm --build --no-deps backend-tests }
    Invoke-Checked 'Pruebas Angular' { docker compose -p $project run --rm --build --no-deps frontend-tests }

    if (!$NoBrowser) {
        Invoke-Checked 'Arranque de verificación' { docker compose -p $project up --build -d --wait --wait-timeout 90 }
        & (Join-Path $PSScriptRoot 'Smoke.ps1') -BaseUrl $env:PORTAL_BASE_URL
        Push-Location (Join-Path $root 'verification')
        try {
            if (!(Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 24 es necesario para las pruebas de navegador.' }
            $corepack = if ($IsWindows) { 'corepack.cmd' } else { 'corepack' }
            if (!(Get-Command $corepack -ErrorAction SilentlyContinue)) { throw 'Corepack es necesario para ejecutar la versión fijada de pnpm.' }
            Invoke-Checked 'Instalación de herramientas de verificación' { & $corepack pnpm install --frozen-lockfile --ignore-scripts }
            if (!$env:PORTAL_BROWSER_CHANNELS -and $IsWindows) {
                $channels = @()
                if (Test-Path "${env:ProgramFiles}/Google/Chrome/Application/chrome.exe") { $channels += 'chrome' }
                if (Test-Path "${env:ProgramFiles(x86)}/Microsoft/Edge/Application/msedge.exe") { $channels += 'msedge' }
                $env:PORTAL_BROWSER_CHANNELS = $channels -join ','
            }
            if (!$SkipBrowserInstall) {
                if (($env:PORTAL_BROWSER_CHANNELS -split ',') -contains 'chrome') {
                    Invoke-Checked 'Instalación de Firefox de Playwright' { & $corepack pnpm exec playwright install firefox }
                } else {
                    Invoke-Checked 'Instalación de Chromium y Firefox de Playwright' { & $corepack pnpm exec playwright install chromium firefox }
                }
            }
            Invoke-Checked 'Verificación de navegador, accesibilidad y rendimiento' { & $corepack pnpm test }
        } finally {
            Pop-Location
        }
    }
} finally {
    docker compose -p $project down --remove-orphans
    foreach ($name in $envNames) {
        [Environment]::SetEnvironmentVariable($name, $saved[$name])
    }
    Pop-Location
}
