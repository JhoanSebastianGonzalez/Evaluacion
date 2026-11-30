package co.bancoandino.portal.sesion.application;

import co.bancoandino.portal.shared.application.PortalFailure;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

import static co.bancoandino.portal.shared.application.PortalFailure.Code.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SessionServiceTest {
    @Test
    void elAccesoVenceAlCumplirLos300SegundosPeroLaSesionSigueHastaLaInactividad() {
        var clock = new MutableClock();
        var sessions = new SessionService(clock);
        var session = sessions.renew(sessions.open(null));
        clock.advance(299);
        try (var ignored = sessions.admit("Bearer " + session.tokenAcceso())) {
            clock.advance(1);
        }
        assertThatThrownBy(() -> sessions.admit("Bearer " + session.tokenAcceso()))
                .isInstanceOfSatisfying(PortalFailure.class, e -> assertThat(e.code()).isEqualTo(TOKEN_EXPIRADO));
        // 899 segundos desde el último acceso, no desde el comienzo de la sesión.
        clock.advance(898);
        var renewed = sessions.renew(session.refresh());
        clock.advance(900);
        assertThatThrownBy(() -> sessions.renew(renewed.refresh()))
                .isInstanceOfSatisfying(PortalFailure.class, e -> assertThat(e.code()).isEqualTo(SESION_EXPIRADA));
    }

    private static final class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-11-30T19:00:00Z");
        void advance(long seconds) { now = now.plusSeconds(seconds); }
        @Override public Instant instant() { return now; }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(now, zone); }
    }
}
