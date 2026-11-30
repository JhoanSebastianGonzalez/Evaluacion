package co.bancoandino.portal.shared.web;

import co.bancoandino.portal.shared.application.PortalFailure;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.Map;

import static co.bancoandino.portal.shared.application.PortalFailure.Code.*;

@RestControllerAdvice
class ApiErrorHandler {
    @ExceptionHandler(PortalFailure.class)
    ResponseEntity<Map<String, Object>> expected(PortalFailure failure) {
        return FailureResponse.headers(failure).body(FailureResponse.body(failure));
    }

    @ExceptionHandler({MissingServletRequestParameterException.class, MethodArgumentTypeMismatchException.class})
    ResponseEntity<Map<String, Object>> invalidQuery() {
        return expected(new PortalFailure(RANGO_INVALIDO, "Revisa las fechas, la página y el límite."));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<Map<String, Object>> invalidBody() {
        return expected(new PortalFailure(DATOS_INVALIDOS, "El formulario no tiene un formato válido."));
    }
}
