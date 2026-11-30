package co.bancoandino.portal.shared.application;

import java.util.HashMap;
import java.util.Map;

public final class PortalFailure extends RuntimeException {
    public enum Code {
        SESION_EXPIRADA, REUTILIZACION_DETECTADA, TOKEN_EXPIRADO,
        LIMITE_SIMULTANEIDAD, CUENTA_NO_AUTORIZADA, RANGO_INVALIDO, TEXTO_CORTO,
        CORE_NO_DISPONIBLE, DATOS_INVALIDOS, CUENTA_YA_INSCRITA,
        INSCRIPCION_BLOQUEADA, CLAVE_DINAMICA_INVALIDA
    }

    private final Code code;
    private final Map<String, Object> details;

    public PortalFailure(Code code, String message) {
        this(code, message, Map.of());
    }

    public PortalFailure(Code code, String message, Map<String, Object> details) {
        super(message);
        this.code = code;
        this.details = Map.copyOf(details);
    }

    public Code code() { return code; }
    public Map<String, Object> details() { return details; }
}
