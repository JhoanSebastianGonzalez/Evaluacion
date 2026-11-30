package co.bancoandino.portal.sesion.application;

import co.bancoandino.portal.shared.application.PortalFailure;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Semaphore;

import static co.bancoandino.portal.shared.application.PortalFailure.Code.*;

@Service
public class SessionService {
    public static final int ACCESS_SECONDS = 300;
    public static final int IDLE_SECONDS = 900;
    private static final int MAX_IN_FLIGHT = 4;
    private static final Base64.Encoder BASE64URL = Base64.getUrlEncoder().withoutPadding();

    private final Clock clock;
    private final SecureRandom random = new SecureRandom();
    private final Map<String, Family> refreshIndex = new HashMap<>();
    private final Map<String, Access> credentials = new HashMap<>();

    public SessionService(Clock clock) { this.clock = clock; }

    public synchronized String open(String previousRefresh) {
        close(previousRefresh);
        var now = clock.instant();
        prune(now);
        var family = new Family(randomKey(18), randomKey(32), now);
        return issueRefresh(family);
    }

    public synchronized void close(String refresh) {
        var family = refreshIndex.get(refresh);
        if (family != null) revoke(family);
    }

    public synchronized Renewal renew(String suppliedRefresh) {
        var family = refreshIndex.get(suppliedRefresh);
        var now = clock.instant();
        if (family == null || !active(family, now)) {
            if (family != null) revoke(family);
            throw new PortalFailure(SESION_EXPIRADA, "Vuelve al portal de ingreso para iniciar sesión.");
        }
        if (!suppliedRefresh.equals(family.currentRefresh)) {
            revoke(family);
            throw new PortalFailure(REUTILIZACION_DETECTADA, "La sesión se revocó. Vuelve a ingresar.");
        }

        var expiresAt = now.plusSeconds(ACCESS_SECONDS);
        var header = encode("{\"typ\":\"DEMO\"}");
        var claims = encode(("{\"sid\":\"%s\",\"draftKey\":\"%s\",\"exp\":%d}")
                .formatted(family.sid, family.draftKey, expiresAt.getEpochSecond()));
        // Token simulado con segmento legible para el borrador; la API no confía en
        // el payload: busca el token completo y su parte aleatoria en memoria.
        var fullToken = header + "." + claims + "." + randomKey(32);
        credentials.entrySet().removeIf(entry -> {
            if (now.isBefore(entry.getValue().expiresAt)) return false;
            entry.getValue().family.accessTokens.remove(entry.getKey());
            return true;
        });
        credentials.put(fullToken, new Access(family, expiresAt));
        family.accessTokens.add(fullToken);
        family.lastActivity = now;
        return new Renewal(fullToken, issueRefresh(family));
    }

    public synchronized RequestLease admit(String authorization) {
        if (authorization == null || !authorization.startsWith("Bearer ")) throw expiredAccess();
        String key = authorization.substring("Bearer ".length());
        var access = credentials.get(key);
        var now = clock.instant();
        if (access == null || !now.isBefore(access.expiresAt) || !active(access.family, now)) {
            if (access != null && !active(access.family, now)) revoke(access.family);
            throw expiredAccess();
        }
        if (!access.family.slots.tryAcquire()) {
            throw new PortalFailure(LIMITE_SIMULTANEIDAD,
                    "Se superó el número de solicitudes simultáneas de la sesión.");
        }
        access.family.lastActivity = now;
        return new RequestLease(access.family);
    }

    private boolean active(Family family, Instant now) {
        return now.isBefore(family.lastActivity.plusSeconds(IDLE_SECONDS));
    }

    private void prune(Instant now) {
        // Copia la colección de familias antes de retirar todos sus índices.
        new HashSet<>(refreshIndex.values()).stream().filter(f -> !active(f, now)).forEach(this::revoke);
    }

    private void revoke(Family family) {
        family.refreshTokens.forEach(refreshIndex::remove);
        family.accessTokens.forEach(credentials::remove);
        family.refreshTokens.clear();
        family.accessTokens.clear();
    }

    private String issueRefresh(Family family) {
        family.currentRefresh = randomKey(32);
        family.refreshTokens.add(family.currentRefresh);
        refreshIndex.put(family.currentRefresh, family);
        return family.currentRefresh;
    }

    private String randomKey(int length) {
        byte[] bytes = new byte[length];
        random.nextBytes(bytes);
        return BASE64URL.encodeToString(bytes);
    }

    private String encode(String value) {
        return BASE64URL.encodeToString(value.getBytes(StandardCharsets.UTF_8));
    }

    private PortalFailure expiredAccess() {
        return new PortalFailure(TOKEN_EXPIRADO, "Renueva la sesión para continuar.");
    }

    public record Renewal(String tokenAcceso, String refresh) {}

    public static final class RequestLease implements AutoCloseable {
        private final Family family;
        private boolean released;

        private RequestLease(Family family) { this.family = family; }
        public String sessionId() { return family.sid; }

        @Override public void close() {
            if (!released) {
                released = true;
                family.slots.release();
            }
        }
    }

    private static final class Family {
        final String sid;
        final String draftKey;
        final Semaphore slots = new Semaphore(MAX_IN_FLIGHT);
        final Set<String> refreshTokens = new HashSet<>();
        final Set<String> accessTokens = new HashSet<>();
        Instant lastActivity;
        String currentRefresh;

        Family(String sid, String draftKey, Instant lastActivity) {
            this.sid = sid;
            this.draftKey = draftKey;
            this.lastActivity = lastActivity;
        }
    }

    private record Access(Family family, Instant expiresAt) {}
}
