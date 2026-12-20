package co.mongui.gestion.corrections.application;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class AuditRangeTest {

    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");

    @Test
    @DisplayName("el rango de fechas usa los límites del día en Colombia, no en UTC")
    void dayBoundariesAreInBusinessZone() {
        assertThat(CorrectionQueries.rangeStart(LocalDate.parse("2026-12-20"), BOGOTA)).isEqualTo(Instant.parse("2026-12-20T05:00:00Z"));
        // «hasta» es inclusivo: el límite exclusivo es el inicio del día siguiente.
        assertThat(CorrectionQueries.rangeEnd(LocalDate.parse("2026-12-20"), BOGOTA)).isEqualTo(Instant.parse("2026-12-21T05:00:00Z"));
    }

    @Test
    @DisplayName("una entrada a las 03:30Z del 20/12 cae el 19/12 en Colombia: queda fuera de «desde 20/12»")
    void lateNightUtcBelongsToThePreviousBusinessDay() {
        Instant entry = Instant.parse("2026-12-20T03:30:00Z");
        assertThat(entry).isBefore(CorrectionQueries.rangeStart(LocalDate.parse("2026-12-20"), BOGOTA));
        assertThat(entry).isBetween(CorrectionQueries.rangeStart(LocalDate.parse("2026-12-19"), BOGOTA),
                CorrectionQueries.rangeEnd(LocalDate.parse("2026-12-19"), BOGOTA));
    }

    @Test
    @DisplayName("sin fechas no hay límites")
    void noDatesNoBounds() {
        assertThat(CorrectionQueries.rangeStart(null, BOGOTA)).isNull();
        assertThat(CorrectionQueries.rangeEnd(null, BOGOTA)).isNull();
    }
}
