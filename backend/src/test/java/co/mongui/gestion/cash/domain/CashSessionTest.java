package co.mongui.gestion.cash.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Transiciones del turno de caja sin base de datos. */
class CashSessionTest {

    private static final Instant NOW = Instant.parse("2026-12-06T15:00:00Z");

    @Test
    @DisplayName("un turno nuevo está OPEN, con la base y sin datos de cierre ni de conteo")
    void newSession() {
        CashSession s = CashSession.open(50_000, 3L, NOW);
        assertThat(s.getStatus()).isEqualTo(CashSessionStatus.OPEN);
        assertThat(s.getOpeningAmount()).isEqualTo(50_000);
        assertThat(s.getClosedAt()).isNull();
        assertThat(s.getExpectedCash()).isNull();
        assertThat(s.getCountSavedAt()).isNull();
    }

    @Test
    @DisplayName("cerrar fija quién, cuándo, esperado, contado y diferencia = contado - esperado")
    void close() {
        CashSession s = CashSession.open(50_000, 3L, NOW);
        s.recordCount("ok", NOW.plusSeconds(10), 70_000);
        s.close(4L, NOW.plusSeconds(20), 70_000, 65_000);
        assertThat(s.getStatus()).isEqualTo(CashSessionStatus.CLOSED);
        assertThat(s.getClosedBy()).isEqualTo(4L);
        assertThat(s.getClosedAt()).isEqualTo(NOW.plusSeconds(20));
        assertThat(s.getExpectedCash()).isEqualTo(70_000);
        assertThat(s.getCountedCash()).isEqualTo(65_000);
        assertThat(s.getDifference()).isEqualTo(-5_000);
    }

    @Test
    @DisplayName("un turno cerrado no se vuelve a cerrar ni admite un conteo")
    void closedIsFinal() {
        CashSession s = CashSession.open(0, 3L, NOW);
        s.close(3L, NOW, 0, 0);
        assertThatThrownBy(() -> s.close(3L, NOW, 0, 0)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> s.recordCount(null, NOW, 0)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("el resultado sale del signo de la diferencia")
    void result() {
        assertThat(CashResult.of(0)).isEqualTo(CashResult.EXACT);
        assertThat(CashResult.of(1)).isEqualTo(CashResult.SURPLUS);
        assertThat(CashResult.of(-1)).isEqualTo(CashResult.SHORTAGE);
    }
}
