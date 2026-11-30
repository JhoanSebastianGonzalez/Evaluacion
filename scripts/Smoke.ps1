[CmdletBinding()]
param(
    [uri] $BaseUrl = 'https://localhost:8443',
    [ValidateSet('Normal', 'Cierre', 'CoreNoDisponible')] [string] $Escenario = 'Normal'
)

$ErrorActionPreference = 'Stop'
if ($BaseUrl.Scheme -ne 'https' -or !$BaseUrl.IsLoopback) {
    throw 'Esta prueba permite omitir la verificación del certificado solo en HTTPS de loopback.'
}

$root = $BaseUrl.GetLeftPart([UriPartial]::Authority)
$transport = @{ SkipCertificateCheck = $true; TimeoutSec = 10 }
[void](Invoke-WebRequest "$root/ingreso" -SessionVariable demo @transport)
$session = Invoke-RestMethod "$root/api/v1/sesion/renovacion" -Method POST -WebSession $demo @transport
if (!$session.tokenAcceso -or $session.expiraEn -ne 300) {
    throw 'La respuesta de renovación no respeta el contrato.'
}
$http = @{
    Headers = @{ Authorization = "Bearer $($session.tokenAcceso)" }
    SkipCertificateCheck = $true
    SkipHttpErrorCheck = $true
    TimeoutSec = 10
}
$month = 'fechaDesde=2026-10-01&fechaHasta=2026-10-31&pagina=1&limite=3'
switch ($Escenario) {
    Normal {
        $first = Invoke-WebRequest "$root/api/v1/cuentas/4471/movimientos?$month" @http
        $report = $first.Content | ConvertFrom-Json
        if ($first.StatusCode -ne 200 -or $report.totalElementos -ne 50000 -or
            $report.elementos.Count -ne 3 -or $report.elementos[0].referencia -ne 'COM-0050000') {
            throw 'La primera página no coincide con los datos semilla.'
        }
        $empty = Invoke-WebRequest "$root/api/v1/cuentas/9003/movimientos?$month" @http
        $emptyBody = $empty.Content | ConvertFrom-Json
        if ($empty.StatusCode -ne 200 -or $emptyBody.elementos.Count -ne 0 -or
            $emptyBody.totalElementos -ne 0) {
            throw 'La cuenta corriente no respondió con la página vacía esperada.'
        }
        $denied = Invoke-WebRequest "$root/api/v1/cuentas/9999/movimientos?$month" @http
        if ($denied.StatusCode -ne 403 -or ($denied.Content | ConvertFrom-Json).codigo -ne 'CUENTA_NO_AUTORIZADA') {
            throw 'La API no rechazó la cuenta fuera del contrato.'
        }
        'API HTTPS: renovación válida, primera página, cuenta vacía y 403 verificados.'
    }
    Cierre {
        $response = Invoke-WebRequest "$root/api/v1/cuentas/2208/movimientos?fechaDesde=2026-10-31&fechaHasta=2026-10-31&pagina=1&limite=100" @http
        $report = $response.Content | ConvertFrom-Json
        if ($response.StatusCode -ne 200 -or $report.elementos.Count -ne 0 -or
            $report.corte.estado -ne 'EN_CIERRE' -or [datetimeoffset]$report.corte.hasta -ne [datetimeoffset]'2026-10-30T23:59:59-05:00' -or
            [datetimeoffset]$report.corte.disponibleDesde -ne [datetimeoffset]'2026-11-01T00:30:00-05:00') {
            throw 'El cierre no coincidió con el escenario de las 23:40.'
        }
        'API HTTPS: cierre de las 23:40, corte del día anterior y disponibilidad a las 00:30 verificados.'
    }
    CoreNoDisponible {
        $response = Invoke-WebRequest "$root/api/v1/cuentas/4471/movimientos?$month" @http
        if ($response.StatusCode -ne 503 -or ($response.Content | ConvertFrom-Json).codigo -ne 'CORE_NO_DISPONIBLE') {
            throw 'La API no reprodujo la indisponibilidad prevista.'
        }
        'API HTTPS: error 503 CORE_NO_DISPONIBLE verificado.'
    }
}
