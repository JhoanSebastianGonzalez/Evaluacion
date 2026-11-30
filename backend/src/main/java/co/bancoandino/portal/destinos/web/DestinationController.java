package co.bancoandino.portal.destinos.web;

import co.bancoandino.portal.destinos.application.DestinationService;
import co.bancoandino.portal.destinos.domain.DestinationForm;
import co.bancoandino.portal.sesion.application.SessionService;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

@RestController
class DestinationController {
    private final SessionService sessions;
    private final DestinationService destinations;

    DestinationController(SessionService sessions, DestinationService destinations) {
        this.sessions = sessions;
        this.destinations = destinations;
    }

    @PostMapping("/api/v1/cuentas-destino")
    ResponseEntity<DestinationService.Receipt> enroll(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String bearer,
            @RequestHeader(value = "Idempotency-Key", required = false) String key,
            @RequestBody DestinationForm form) {
        try (var permit = sessions.admit(bearer)) {
            return ResponseEntity.status(201).cacheControl(CacheControl.noStore())
                    .body(destinations.enroll(permit.sessionId(), key, form));
        }
    }
}
