package co.bancoandino.portal.movimientos.domain;

import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public final class MovementLedger {
    private static final ZoneOffset BOGOTA = ZoneOffset.ofHours(-5);
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.ROOT);
    private static final OffsetDateTime FIRST = OffsetDateTime.parse("2026-10-02T00:00:00-05:00");
    private static final OffsetDateTime LAST = OffsetDateTime.parse("2026-10-31T18:45:00-05:00");
    private static final long SECONDS = Duration.between(FIRST, LAST).getSeconds();

    private MovementLedger() {}

    public enum Account {
        RECAUDADORA("4471", 50_000), CORRIENTE("9003", 0), NOMINA("2208", 1_240);
        private final String id;
        private final int count;

        Account(String id, int count) { this.id = id; this.count = count; }

        public static Account named(String id) {
            for (Account a : values()) if (a.id.equals(id)) return a;
            return null;
        }
    }

    public record Movement(String id, String fechaOperacion, String tipo, String monto,
                           String referencia, String descripcion) {}

    public record Cutoff(String estado, String hasta, String disponibleDesde) {}

    public record Page(List<Movement> elementos, int pagina, int limite, int totalElementos, Cutoff corte) {
        public Page { elementos = List.copyOf(elementos); }
    }

    public static Page page(Account account, LocalDate start, LocalDate end, String text,
                            int page, int limit, OffsetDateTime scenario) {
        var local = scenario.withOffsetSameInstant(BOGOTA);
        var day = local.toLocalDate();
        var from = start.atStartOfDay().atOffset(BOGOTA).toEpochSecond();
        var to = end.plusDays(1).atStartOfDay().atOffset(BOGOTA).toEpochSecond() - 1;
        var hour = local.getHour();
        var before0030 = hour == 0 && local.getMinute() < 30;
        var closing = hour == 23 || before0030;
        // El corte pertenece al día anterior a la apertura de la ventana, no
        // simplemente al día anterior al reloj si ya se cruzó medianoche.
        var closingDay = before0030 ? day.minusDays(1) : day;
        var cutoff = closing ? closingDay.atStartOfDay().atOffset(BOGOTA).minusSeconds(1) : local;
        var available = closing ? closingDay.plusDays(1).atTime(0, 30).atOffset(BOGOTA) : null;
        var cut = new Cutoff(closing ? "EN_CIERRE" : "COMPLETA", STAMP.format(cutoff),
                available == null ? null : STAMP.format(available));
        var cap = Math.min(to, cutoff.toEpochSecond());
        if (account.count == 0 || from > cap) return new Page(List.of(), page, limit, 0, cut);

        int high = indexAtOrBefore(account, cap);
        int low = indexAtOrBefore(account, from - 1) + 1;
        long skip = (long) (page - 1) * limit;
        var output = new ArrayList<Movement>(limit);
        if (text.isEmpty()) {
            for (long n = high - skip; n >= low && output.size() < limit; n--) {
                output.add(row(account, (int) n));
            }
            return new Page(output, page, limit, Math.max(0, high - low + 1), cut);
        }

        int matched = 0;
        for (int n = high; n >= low; n--) {
            var ref = reference(account, n).toLowerCase(Locale.ROOT);
            var desc = description(account, n).toLowerCase(Locale.ROOT);
            if (!ref.contains(text) && !desc.contains(text)) continue;
            if (matched >= skip && output.size() < limit) output.add(row(account, n));
            matched++;
        }
        return new Page(output, page, limit, matched, cut);
    }

    private static int indexAtOrBefore(Account account, long epochSecond) {
        int low = 1, high = account.count, match = 0;
        while (low <= high) {
            int middle = low + (high - low) / 2;
            if (epochOf(account, middle) <= epochSecond) {
                match = middle;
                low = middle + 1;
            } else {
                high = middle - 1;
            }
        }
        return match;
    }

    private static long epochOf(Account account, int n) {
        // Incluye ambos extremos; los índices se mantienen crecientes sin listas residentes.
        return FIRST.toEpochSecond() + SECONDS * (n - 1) / (account.count - 1);
    }

    private static Movement row(Account account, int n) {
        String id = (account == Account.NOMINA ? "nom-" : "mov-") + digits(n);
        String type = debit(account, n) ? "DEBITO" : "CREDITO";
        long amount = 15_000L + (n * 7_919L) % 2_485_000L;
        var when = OffsetDateTime.ofInstant(java.time.Instant.ofEpochSecond(epochOf(account, n)), BOGOTA);
        return new Movement(id, STAMP.format(when), type, amount + ".00", reference(account, n), description(account, n));
    }

    private static boolean debit(Account account, int n) { return account == Account.NOMINA || n % 40 == 0; }

    private static String reference(Account account, int n) {
        return (account == Account.NOMINA ? "NOM-" : debit(account, n) ? "COM-" : "REC-") + digits(n);
    }

    private static String description(Account account, int n) {
        return account == Account.NOMINA ? "Pago nómina " + n
                : debit(account, n) ? "Comisión recaudo lote" : "Recaudo factura " + (7_700_000L + n) + " PSE";
    }

    private static String digits(int n) {
        String value = Integer.toString(n);
        return "0".repeat(7 - value.length()) + value;
    }
}
