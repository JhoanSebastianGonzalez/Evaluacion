package co.bancoandino.portal.shared.web;

import co.bancoandino.portal.shared.application.PortalFailure;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;

import java.util.HashMap;
import java.util.Map;

public final class FailureResponse {
    private FailureResponse() {}

    public static ResponseEntity.BodyBuilder headers(PortalFailure failure) {
        int status = switch (failure.code()) {
            case SESION_EXPIRADA, REUTILIZACION_DETECTADA, TOKEN_EXPIRADO -> 401;
            case LIMITE_SIMULTANEIDAD -> 429;
            case CUENTA_NO_AUTORIZADA -> 403;
            case RANGO_INVALIDO, TEXTO_CORTO -> 400;
            case CORE_NO_DISPONIBLE -> 503;
            case DATOS_INVALIDOS, CLAVE_DINAMICA_INVALIDA -> 422;
            case CUENTA_YA_INSCRITA -> 409;
            case INSCRIPCION_BLOQUEADA -> 423;
        };
        var headers = ResponseEntity.status(status).cacheControl(CacheControl.noStore());
        if (status == 429) headers.header("Retry-After", "1");
        return headers;
    }

    public static Map<String, Object> body(PortalFailure failure) {
        var body = new HashMap<String, Object>(failure.details());
        body.put("codigo", failure.code().name());
        body.put("mensaje", failure.getMessage());
        return Map.copyOf(body);
    }
}
