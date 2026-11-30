package co.bancoandino.portal.movimientos.web;

import co.bancoandino.portal.movimientos.application.MovementQuery;
import co.bancoandino.portal.movimientos.domain.MovementLedger;
import co.bancoandino.portal.sesion.application.SessionService;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class MovementController {
    private final SessionService sessions;
    private final MovementQuery movements;

    MovementController(SessionService sessions, MovementQuery movements) {
        this.sessions = sessions;
        this.movements = movements;
    }

    @GetMapping("/api/v1/cuentas/{idCuenta}/movimientos")
    ResponseEntity<MovementLedger.Page> movements(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String bearer,
            @PathVariable String idCuenta,
            @RequestParam String fechaDesde, @RequestParam String fechaHasta,
            @RequestParam(required = false) String texto,
            @RequestParam(defaultValue = "1") int pagina, @RequestParam(defaultValue = "100") int limite)
            throws InterruptedException {
        try (var permit = sessions.admit(bearer)) {
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                    .body(movements.find(idCuenta, fechaDesde, fechaHasta, texto, pagina, limite));
        }
    }
}
