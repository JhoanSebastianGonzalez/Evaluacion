package co.bancoandino.portal.movimientos.application;

import co.bancoandino.portal.movimientos.domain.MovementLedger;
import co.bancoandino.portal.shared.application.PortalFailure;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicInteger;

import static co.bancoandino.portal.shared.application.PortalFailure.Code.*;

@Service
public class MovementQuery {
    private final int overrideMillis;
    private final OffsetDateTime scenario;
    private final boolean unavailable;
    private final AtomicInteger samples = new AtomicInteger();

    public MovementQuery(@Value("${simulador.latencia-ms}") int overrideMillis,
                         @Value("${simulador.fecha-hora}") String scenario,
                         @Value("${simulador.core-no-disponible}") boolean unavailable) {
        this.overrideMillis = overrideMillis;
        this.scenario = OffsetDateTime.parse(scenario);
        this.unavailable = unavailable;
    }

    public MovementLedger.Page find(String accountId, String since, String until, String filter, int page, int limit)
            throws InterruptedException {
        var account = MovementLedger.Account.named(accountId);
        if (account == null) {
            throw new PortalFailure(CUENTA_NO_AUTORIZADA, "La sesión no tiene permiso para consultar esta cuenta.");
        }
        LocalDate from, to;
        try {
            if (!since.matches("\\d{4}-\\d{2}-\\d{2}") || !until.matches("\\d{4}-\\d{2}-\\d{2}")) throw badRange();
            from = LocalDate.parse(since);
            to = LocalDate.parse(until);
        } catch (DateTimeParseException ignored) {
            throw badRange();
        }
        long span = ChronoUnit.DAYS.between(from, to);
        if (span < 0 || span > 30 || page < 1 || limit < 1 || limit > 500) throw badRange();
        var text = filter == null ? "" : filter.strip().toLowerCase(Locale.ROOT);
        if (filter != null && text.length() < 3) {
            throw new PortalFailure(TEXTO_CORTO, "Escribe al menos tres caracteres para buscar.");
        }
        Thread.sleep(latency());
        if (unavailable) {
            throw new PortalFailure(CORE_NO_DISPONIBLE, "No se pudo conectar al core. Intenta de nuevo.");
        }
        return MovementLedger.page(account, from, to, text, page, limit, scenario);
    }

    private int latency() {
        if (overrideMillis >= 0) return overrideMillis;
        int index = Math.floorMod(samples.getAndIncrement(), 20);
        // Primer acceso 600ms; 20 muestras: 16 × 600, 2 × 1000 y 2 × 1400.
        return index < 16 ? 600 : index < 18 ? 1000 : 1400;
    }

    private PortalFailure badRange() {
        return new PortalFailure(RANGO_INVALIDO, "El rango admite hasta 31 días; revisa fechas, página y límite.");
    }
}
