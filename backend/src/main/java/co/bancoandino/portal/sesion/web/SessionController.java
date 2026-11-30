package co.bancoandino.portal.sesion.web;

import co.bancoandino.portal.sesion.application.SessionService;
import co.bancoandino.portal.shared.application.PortalFailure;
import co.bancoandino.portal.shared.web.FailureResponse;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.time.Duration;

@RestController
class SessionController {
    private final SessionService sessions;

    SessionController(SessionService sessions) { this.sessions = sessions; }

    @GetMapping("/ingreso")
    ResponseEntity<Void> ingress(@CookieValue(value = "rt", required = false) String refresh,
                                 @RequestParam(value = "accion", required = false) String action,
                                 @RequestHeader(value = "Sec-Fetch-Site", required = false) String requestSite) {
        // Este acceso sintético se inicia en el portal, no por enlaces de terceros.
        if ("cross-site".equals(requestSite))
            return ResponseEntity.status(403).cacheControl(CacheControl.noStore()).build();
        final ResponseCookie cookie;
        if ("salir".equals(action)) {
            sessions.close(refresh);
            cookie = refreshCookie("", true);
        } else {
            cookie = refreshCookie(sessions.open(refresh), false);
        }
        return ResponseEntity.status(302).location(URI.create("/movimientos"))
                .cacheControl(CacheControl.noStore()).header(HttpHeaders.SET_COOKIE, cookie.toString()).build();
    }

    @PostMapping("/api/v1/sesion/renovacion")
    ResponseEntity<?> renew(@CookieValue(value = "rt", required = false) String refresh) {
        try {
            var result = sessions.renew(refresh);
            var cookie = refreshCookie(result.refresh(), false);
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                    .header(HttpHeaders.SET_COOKIE, cookie.toString())
                    .body(new RenewalBody(result.tokenAcceso(), SessionService.ACCESS_SECONDS));
        } catch (PortalFailure failure) {
            return FailureResponse.headers(failure)
                    .header(HttpHeaders.SET_COOKIE, refreshCookie("", true).toString())
                    .body(FailureResponse.body(failure));
        }
    }

    private ResponseCookie refreshCookie(String value, boolean clear) {
        var builder = ResponseCookie.from("rt", value).httpOnly(true).secure(true).sameSite("Strict").path("/");
        if (clear) builder.maxAge(Duration.ZERO);
        // La inactividad se mide en el servidor (último uso válido), no desde Set-Cookie.
        return builder.build();
    }

    private record RenewalBody(String tokenAcceso, int expiraEn) {}
}
