package co.bancoandino.portal.destinos.application;

import co.bancoandino.portal.destinos.domain.DestinationForm;
import co.bancoandino.portal.shared.application.PortalFailure;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static co.bancoandino.portal.shared.application.PortalFailure.Code.*;

@Service
public class DestinationService {
    private static final String HMAC = "HmacSHA256";
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ssXXX",
            Locale.ROOT);
    private static final int MAX_ATTEMPTS = 3;
    private final Clock clock;
    private final OffsetDateTime scenario;
    private final byte[] enrollmentKey = new byte[32];
    private final Set<String> accounts = new HashSet<>();
    private final Map<String, SessionAttempts> attempts = new HashMap<>();

    public DestinationService(Clock clock, @Value("${simulador.fecha-hora}") String scenario) {
        this.clock = clock;
        this.scenario = OffsetDateTime.parse(scenario).withOffsetSameInstant(ZoneOffset.ofHours(-5));
        new SecureRandom().nextBytes(enrollmentKey);
    }

    public synchronized Receipt enroll(String sessionId, String idempotencyKey, DestinationForm form) {
        Instant now = clock.instant();
        UUID key = parseKey(idempotencyKey);
        attempts.entrySet().removeIf(e -> e.getValue().retireAt != null && now.isAfter(e.getValue().retireAt));
        var state = attempts.computeIfAbsent(sessionId, ignored -> new SessionAttempts());
        state.retireAt = now.plusSeconds(3600);

        // Una aceptación anterior es recuperable incluso si su OTP ya venció.
        if (key != null && state.receipts.containsKey(key)) return state.receipts.get(key);
        if (state.failures >= MAX_ATTEMPTS) {
            throw new PortalFailure(INSCRIPCION_BLOQUEADA, "No quedan intentos. Vuelve al portal de ingreso.");
        }
        var errors = form.validationErrors();
        if (!errors.isEmpty()) {
            throw new PortalFailure(DATOS_INVALIDOS, "Corrige los campos indicados antes de continuar.",
                    Map.of("campos", errors));
        }

        // Sólo una huella keyed (no número/documento/titular/OTP) queda en memoria.
        String account = fingerprint(form.entidadCodigo() + ":" + form.tipoCuenta() + ":" + form.numeroCuenta());
        if (accounts.contains(account)) {
            throw new PortalFailure(CUENTA_YA_INSCRITA, "Esta cuenta destino ya está inscrita.");
        }

        long minute = now.getEpochSecond() / 60;
        String otp = String.format(Locale.ROOT, "%06d", Math.floorMod(minute, 1_000_000L));
        if (state.usedMinute == minute || !otp.equals(form.claveDinamica())) {
            int remaining = MAX_ATTEMPTS - ++state.failures;
            throw new PortalFailure(CLAVE_DINAMICA_INVALIDA, "Escribe una clave dinámica nueva y vigente.",
                    Map.of("intentosRestantes", remaining));
        }

        state.usedMinute = minute;
        state.failures = 0;
        boolean immediate = "0101".equals(form.entidadCodigo());
        var receipt = new Receipt(UUID.randomUUID().toString(), immediate ? "INSCRITA" : "EN_VALIDACION",
                STAMP.format(immediate ? scenario : scenario.plusMinutes(30)));
        accounts.add(account);
        if (key != null) state.receipts.put(key, receipt);
        return receipt;
    }

    private UUID parseKey(String value) {
        if (value == null) return null;
        try {
            var uuid = UUID.fromString(value);
            if (uuid.toString().equalsIgnoreCase(value)) return uuid;
        } catch (IllegalArgumentException ignored) {
            // El mensaje no incluye el contenido del encabezado.
        }
        throw new PortalFailure(DATOS_INVALIDOS, "La clave de idempotencia debe ser un UUID.");
    }

    private String fingerprint(String value) {
        try {
            var mac = Mac.getInstance(HMAC);
            mac.init(new SecretKeySpec(enrollmentKey, HMAC));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("No se pudo calcular la huella de la cuenta.", e);
        }
    }

    public record Receipt(String id, String estado, String activaDesde) {}

    private static final class SessionAttempts {
        int failures;
        long usedMinute = Long.MIN_VALUE;
        Instant retireAt;
        final Map<UUID, Receipt> receipts = new HashMap<>();
    }
}
