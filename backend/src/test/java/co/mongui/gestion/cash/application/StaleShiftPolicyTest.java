package co.mongui.gestion.cash.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.http.HttpStatus;

import co.mongui.gestion.cash.domain.CashSession;
import co.mongui.gestion.shared.error.BusinessException;

/** RN-18: la jornada cambia en la hora de corte de Bogotá, no a medianoche ni en UTC. */
class StaleShiftPolicyTest {

    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");

    private static Instant bogota(String localDateTime) {
        return LocalDateTime.parse(localDateTime).atZone(BOGOTA).toInstant();
    }

    private static StaleShiftPolicy at(String now, String cutoff) {
        return new StaleShiftPolicy(Clock.fixed(bogota(now), ZoneOffset.UTC), BOGOTA, cutoff);
    }

    private static CashSession openedAt(String localDateTime) {
        return CashSession.open(0, 1L, bogota(localDateTime));
    }

    @ParameterizedTest(name = "corte {0}: abierta {1}, ahora {2} -> {3}")
    @CsvSource({
            "04:00, 2026-12-22T10:00, 2026-12-22T18:59, false",
            "04:00, 2026-12-22T10:00, 2026-12-22T19:00, false",
            "04:00, 2026-12-22T10:00, 2026-12-22T23:59, false",
            "04:00, 2026-12-22T10:00, 2026-12-23T00:30, false",
            "04:00, 2026-12-22T10:00, 2026-12-23T03:59:59, false",
            "04:00, 2026-12-22T10:00, 2026-12-23T04:00, true",
            "04:00, 2026-12-22T10:00, 2026-12-26T01:00, true",
            "04:00, 2026-12-23T01:30, 2026-12-23T03:59, false",
            "04:00, 2026-12-23T01:30, 2026-12-23T04:00, true",
            "04:00, 2026-12-23T03:59, 2026-12-23T04:00, true",
            "04:00, 2026-12-23T04:00, 2026-12-23T04:00, false",
            "04:00, 2026-12-31T20:00, 2027-01-01T03:00, false",
            "04:00, 2026-12-31T20:00, 2027-01-01T04:00, true",
            "06:30, 2026-12-22T10:00, 2026-12-23T06:29, false",
            "06:30, 2026-12-22T10:00, 2026-12-23T06:30, true",
            "00:00, 2026-12-22T10:00, 2026-12-22T23:59, false",
            "00:00, 2026-12-22T10:00, 2026-12-23T00:00, true",
    })
    void comparesBusinessDays(String cutoff, String opened, String now, boolean expected) {
        assertThat(at(now, cutoff).closeRequired(openedAt(opened))).isEqualTo(expected);
    }

    @Test
    @DisplayName("el rechazo es 409 CASH_CLOSE_REQUIRED con la fecha de apertura en Bogotá")
    void theRejectionNamesTheOpeningDate() {
        // A las 20:00 de Bogotá en UTC ya es el 23.
        assertThatThrownBy(() -> at("2026-12-23T08:00", "04:00").requirePayable(openedAt("2026-12-22T20:00")))
                .isInstanceOfSatisfying(BusinessException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e.getProperties()).containsEntry("code", "CASH_CLOSE_REQUIRED");
                    assertThat(e).hasMessage("La caja del 22/12/2026 no se ha cerrado. El administrador debe cerrarla y "
                            + "abrir un nuevo turno para seguir cobrando.");
                });
        assertThatCode(() -> at("2026-12-23T03:00", "04:00").requirePayable(openedAt("2026-12-22T20:00")))
                .doesNotThrowAnyException();
    }

    @Test
    @DisplayName("un turno cerrado o anulado nunca exige cierre")
    void onlyOpenShiftsRequireClosing() {
        StaleShiftPolicy policy = at("2026-12-23T08:00", "04:00");
        CashSession closed = openedAt("2026-12-20T10:00");
        closed.close(1L, bogota("2026-12-20T22:00"), 0, 0);
        CashSession voided = openedAt("2026-12-20T10:00");
        voided.voidSession(1L, bogota("2026-12-20T22:00"));
        assertThat(policy.closeRequired(closed)).isFalse();
        assertThat(policy.closeRequired(voided)).isFalse();
    }

    // ---- configuración: application.yml real y la variable CASH_BUSINESS_DAY_CUTOFF

    private static ApplicationContextRunner context(String now) {
        return new ApplicationContextRunner().withInitializer(new ConfigDataApplicationContextInitializer())
                .withBean(Clock.class, () -> Clock.fixed(bogota(now), ZoneOffset.UTC))
                .withBean(ZoneId.class, () -> BOGOTA).withBean(StaleShiftPolicy.class);
    }

    @Test
    @DisplayName("sin la variable el corte es 04:00; con ella, el configurado")
    void theCutoffComesFromTheEnvironment() {
        CashSession session = openedAt("2026-12-22T10:00");
        context("2026-12-23T04:00").run(c -> assertThat(c.getBean(StaleShiftPolicy.class).closeRequired(session)).isTrue());
        context("2026-12-23T03:59").run(c -> assertThat(c.getBean(StaleShiftPolicy.class).closeRequired(session)).isFalse());
        context("2026-12-23T04:00").withSystemProperties("CASH_BUSINESS_DAY_CUTOFF=05:00")
                .run(c -> assertThat(c.getBean(StaleShiftPolicy.class).closeRequired(session)).isFalse());
    }

    @ParameterizedTest
    @ValueSource(strings = { "4", "4:00", "24:00", "25:00", "04:60", "04:00:00", "4am" })
    @DisplayName("un corte inválido impide arrancar y nombra la variable")
    void anInvalidCutoffFailsTheStartup(String value) {
        context("2026-12-23T04:00").withSystemProperties("CASH_BUSINESS_DAY_CUTOFF=" + value)
                .run(c -> assertThat(c.getStartupFailure()).hasStackTraceContaining("CASH_BUSINESS_DAY_CUTOFF")
                        .hasStackTraceContaining("'" + value + "'"));
    }

    @Test
    @DisplayName("un corte vacío también es inválido: no cae en el valor por defecto")
    void anEmptyCutoffIsInvalid() {
        assertThatThrownBy(() -> at("2026-12-23T04:00", "")).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("CASH_BUSINESS_DAY_CUTOFF");
    }
}
