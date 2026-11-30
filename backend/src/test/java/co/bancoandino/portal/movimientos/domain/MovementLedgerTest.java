package co.bancoandino.portal.movimientos.domain;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.OffsetDateTime;

import static org.assertj.core.api.Assertions.assertThat;

class MovementLedgerTest {
    @Test
    void mantieneElCorteDeLaMismaVentanaAlCruzarMedianoche() {
        var day = LocalDate.parse("2026-10-31");
        for (var time : new String[] { "2026-10-31T23:40:00-05:00", "2026-11-01T00:29:59-05:00" }) {
            var result = MovementLedger.page(MovementLedger.Account.NOMINA, day, day, "", 1, 100,
                    OffsetDateTime.parse(time));
            assertThat(result.elementos()).isEmpty();
            assertThat(result.totalElementos()).isZero();
            assertThat(result.corte().estado()).isEqualTo("EN_CIERRE");
            assertThat(result.corte().hasta()).isEqualTo("2026-10-30T23:59:59-05:00");
            assertThat(result.corte().disponibleDesde()).isEqualTo("2026-11-01T00:30:00-05:00");
        }
        var complete = MovementLedger.page(MovementLedger.Account.NOMINA, day, day, "", 1, 100,
                OffsetDateTime.parse("2026-11-01T00:30:00-05:00"));
        assertThat(complete.totalElementos()).isPositive();
        assertThat(complete.corte().estado()).isEqualTo("COMPLETA");
    }

    @Test
    void puedeRecorrerLaUltimaPaginaSinMaterializarTodaLaCuenta() {
        var result = MovementLedger.page(MovementLedger.Account.RECAUDADORA, LocalDate.parse("2026-10-01"),
                LocalDate.parse("2026-10-31"), "", 500, 100,
                OffsetDateTime.parse("2026-10-31T18:45:00-05:00"));
        assertThat(result.elementos()).hasSize(100);
        assertThat(result.elementos().getLast().id()).isEqualTo("mov-0000001");
        assertThat(result.elementos().getLast().fechaOperacion()).isEqualTo("2026-10-02T00:00:00-05:00");
    }
}
