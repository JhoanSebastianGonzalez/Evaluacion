package co.bancoandino.portal;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "simulador.latencia-ms=200")
class PortalApiContractTest {
    private static final Instant TEST_NOW = Instant.parse("2026-11-30T19:01:20Z");
    @LocalServerPort int port;
    @Autowired ObjectMapper json;
    final HttpClient client = HttpClient.newHttpClient();

    @Test
    void paginaLosMovimientosConFormulaYEstadosDelContrato() throws Exception {
        var session = session();
        var response = movements(session.token(), "4471", dates() + "&limite=3");
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.headers().firstValue("Cache-Control")).contains("no-store");
        var page = json.readTree(response.body());
        assertThat(page.path("totalElementos").intValue()).isEqualTo(50000);
        assertThat(page.path("elementos").size()).isEqualTo(3);
        assertThat(page.at("/elementos/0/tipo").textValue()).isEqualTo("DEBITO");
        assertThat(page.at("/elementos/0/fechaOperacion").textValue()).isEqualTo("2026-10-31T18:45:00-05:00");
        assertThat(page.at("/elementos/0/monto").textValue())
                .isEqualTo((15000L + (50000L * 7919L) % 2485000L) + ".00");
        assertThat(page.at("/elementos/1/fechaOperacion").textValue()).isEqualTo("2026-10-31T18:44:08-05:00");
        assertThat(page.at("/elementos/1/monto").textValue()).isEqualTo("842081.00");
        assertThat(page.at("/elementos/2/fechaOperacion").textValue()).isEqualTo("2026-10-31T18:43:17-05:00");
        assertThat(page.at("/elementos/2/monto").textValue()).isEqualTo("834162.00");
        assertThat(json.readTree(movements(session.token(), "9003", dates()).body())
                .path("totalElementos").intValue()).isZero();
        assertThat(json.readTree(movements(session.token(), "2208", dates()).body())
                .path("totalElementos").intValue()).isEqualTo(1240);
        assertThat(json.readTree(movements(session.token(), "4471", dates() + "&texto=rec-0049999").body())
                .at("/elementos/0/id").textValue()).isEqualTo("mov-0049999");
        assertThat(movements(session.token(), "4471", dates() + "&texto=ab").statusCode()).isEqualTo(400);
        assertThat(json.readTree(movements(session.token(), "4471",
                "fechaDesde=2026-09-30&fechaHasta=2026-10-31").body()).path("codigo").textValue())
                .isEqualTo("RANGO_INVALIDO");
        assertThat(movements(session.token(), "otro", dates()).statusCode()).isEqualTo(403);
    }

    @Test
    void rotacionConcurrenteRevocaLaFamiliaYNoDevuelveOtraCredencialUtil() throws Exception {
        String initialCookie = ingress();
        var a = client.sendAsync(refresh(initialCookie), HttpResponse.BodyHandlers.ofString());
        var b = client.sendAsync(refresh(initialCookie), HttpResponse.BodyHandlers.ofString());
        var responses = java.util.List.of(a.get(5, TimeUnit.SECONDS), b.get(5, TimeUnit.SECONDS));
        assertThat(responses).extracting(HttpResponse::statusCode).containsExactlyInAnyOrder(200, 401);
        var successful = responses.stream().filter(r -> r.statusCode() == 200).findFirst().orElseThrow();
        var rejected = responses.stream().filter(r -> r.statusCode() == 401).findFirst().orElseThrow();
        assertThat(json.readTree(rejected.body()).path("codigo").textValue()).isEqualTo("REUTILIZACION_DETECTADA");
        assertThat(movements(json.readTree(successful.body()).path("tokenAcceso").textValue(), "4471", dates())
                .statusCode()).isEqualTo(401);
        assertThat(json.readTree(send(refresh(cookie(successful))).body()).path("codigo").textValue())
                .isEqualTo("SESION_EXPIRADA");
    }

    @Test
    void elTokenConservaElIdentificadorDeBorradorDespuesDeRotar() throws Exception {
        var session = session();
        var next = send(refresh(session.cookie()));
        assertThat(next.statusCode()).isEqualTo(200);
        var claims = claims(session.token());
        var updated = claims(json.readTree(next.body()).path("tokenAcceso").textValue());
        assertThat(updated.path("sid").textValue()).isEqualTo(claims.path("sid").textValue());
        assertThat(updated.path("draftKey").textValue()).isEqualTo(claims.path("draftKey").textValue());
        assertThat(java.util.Base64.getUrlDecoder().decode(updated.path("draftKey").textValue())).hasSize(32);
        assertThat(movements(session.token() + "x", "4471", dates()).statusCode()).isEqualTo(401);
    }

    @Test
    void salirRevocaLosTokensYExpiraLaCookie() throws Exception {
        var session = session();
        var exit = send(request("/ingreso?accion=salir").header("Cookie", session.cookie()).GET().build());
        assertThat(exit.statusCode()).isEqualTo(302);
        assertThat(exit.headers().firstValue("Set-Cookie").orElseThrow()).contains("Max-Age=0");
        assertThat(movements(session.token(), "4471", dates()).statusCode()).isEqualTo(401);
        assertThat(send(refresh(session.cookie())).statusCode()).isEqualTo(401);
    }

    @Test
    void limitaSolicitudesSimultaneasYExponeRetryAfter() throws Exception {
        var session = session();
        var futures = IntStream.range(0, 8).mapToObj(i -> client.sendAsync(
            query(session.token(), "4471", dates() + "&pagina=" + (i + 1)),
            HttpResponse.BodyHandlers.ofString())).toList();
        CompletableFuture.allOf(futures.toArray(CompletableFuture[]::new)).get(5, TimeUnit.SECONDS);
        var responses = futures.stream().map(CompletableFuture::join).toList();
        assertThat(responses).anySatisfy(r -> {
            assertThat(r.statusCode()).isEqualTo(429);
            assertThat(r.headers().firstValue("Retry-After")).contains("1");
        });
        assertThat(responses).anySatisfy(r -> assertThat(r.statusCode()).isEqualTo(200));
    }

    @Test
    void unDuplicadoConcurrenteConLaMismaClaveDevuelveLaInscripcionOriginal() throws Exception {
        var session = session();
        var key = UUID.randomUUID().toString();
        var number = String.valueOf(Instant.now().toEpochMilli());
        var body = destination(number, otp());
        var a = client.sendAsync(register(session.token(), key, body), HttpResponse.BodyHandlers.ofString());
        var b = client.sendAsync(register(session.token(), key, body), HttpResponse.BodyHandlers.ofString());
        var first = a.get(5, TimeUnit.SECONDS);
        var second = b.get(5, TimeUnit.SECONDS);
        assertThat(first.statusCode()).isEqualTo(201);
        assertThat(second.statusCode()).isEqualTo(201);
        assertThat(json.readTree(first.body())).isEqualTo(json.readTree(second.body()));
        var duplicate = send(register(session.token(), UUID.randomUUID().toString(), body));
        assertThat(duplicate.statusCode()).isEqualTo(409);
        assertThat(json.readTree(duplicate.body()).path("codigo").textValue()).isEqualTo("CUENTA_YA_INSCRITA");
    }

    @Test
    void informaElCampoDelNitInvalidoYAgotaIntentosDeClave() throws Exception {
        var session = session();
        var number = String.valueOf(Instant.now().toEpochMilli());
        String badNit = destination(number, otp()).replace("\"CC\"", "\"NIT\"")
                .replace("\"12345678\"", "\"900123456-0\"");
        var invalid = send(register(session.token(), UUID.randomUUID().toString(), badNit));
        assertThat(invalid.statusCode()).isEqualTo(422);
        assertThat(json.readTree(invalid.body()).at("/campos/0/campo").textValue()).isEqualTo("numeroDocumento");
        for (var remaining : new int[]{2, 1, 0}) {
            var rejected = send(register(session.token(), UUID.randomUUID().toString(), destination(number, "000000")));
            assertThat(rejected.statusCode()).isEqualTo(422);
            assertThat(json.readTree(rejected.body()).path("intentosRestantes").intValue()).isEqualTo(remaining);
        }
        assertThat(send(register(session.token(), UUID.randomUUID().toString(), destination(number, otp())))
                .statusCode()).isEqualTo(423);
    }

    private Session session() throws Exception {
        var response = send(refresh(ingress()));
        assertThat(response.statusCode()).isEqualTo(200);
        var body = json.readTree(response.body());
        assertThat(body.path("expiraEn").intValue()).isEqualTo(300);
        return new Session(body.path("tokenAcceso").textValue(), cookie(response));
    }

    private String ingress() throws Exception {
        var r = send(request("/ingreso").GET().build());
        assertThat(r.statusCode()).isEqualTo(302);
        assertThat(r.headers().firstValue("Location")).contains("/movimientos");
        assertThat(r.headers().firstValue("Set-Cookie").orElseThrow())
                .contains("HttpOnly", "Secure", "SameSite=Strict");
        return cookie(r);
    }

    private HttpRequest refresh(String cookie) {
        return request("/api/v1/sesion/renovacion").header("Cookie", cookie)
                .POST(HttpRequest.BodyPublishers.noBody()).build();
    }

    private HttpResponse<String> movements(String token, String account, String query) throws Exception {
        return send(query(token, account, query));
    }

    private HttpRequest query(String token, String account, String query) {
        return request("/api/v1/cuentas/" + account + "/movimientos?" + query)
                .header("Authorization", "Bearer " + token).GET().build();
    }

    private HttpRequest register(String token, String key, String body) {
        return request("/api/v1/cuentas-destino")
                .header("Authorization", "Bearer " + token).header("Idempotency-Key", key)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body)).build();
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create("http://localhost:" + port + path));
    }

    private HttpResponse<String> send(HttpRequest request) throws Exception {
        return client.send(request, HttpResponse.BodyHandlers.ofString());
    }

    private String dates() { return "fechaDesde=2026-10-01&fechaHasta=2026-10-31"; }

    private String cookie(HttpResponse<String> r) {
        return r.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0];
    }

    private JsonNode claims(String token) throws Exception {
        return json.readTree(java.util.Base64.getUrlDecoder().decode(token.split("\\.")[1]));
    }

    private String otp() {
        return "%06d".formatted(TEST_NOW.getEpochSecond() / 60 % 1_000_000);
    }

    private String destination(String number, String otp) {
        return """
                {"entidadCodigo":"0101","tipoCuenta":"AHORROS","numeroCuenta":"%s",
                 "tipoDocumento":"CC","numeroDocumento":"12345678","nombreTitular":"Rosa Pérez",
                 "alias":"Pago","claveDinamica":"%s"}
                """.formatted(number, otp);
    }

    private record Session(String token, String cookie) {}

    @TestConfiguration
    static class FixedClock {
        @Bean @Primary Clock testClock() { return Clock.fixed(TEST_NOW, ZoneOffset.UTC); }
    }
}
