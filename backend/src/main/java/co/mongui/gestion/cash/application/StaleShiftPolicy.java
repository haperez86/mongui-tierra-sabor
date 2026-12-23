package co.mongui.gestion.cash.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import co.mongui.gestion.cash.domain.CashSession;
import co.mongui.gestion.cash.domain.CashSessionStatus;
import co.mongui.gestion.shared.error.BusinessException;

/**
 * Única implementación del cierre obligatorio (RN-18): un turno abierto en una jornada anterior a la actual no admite
 * cobros hasta que el administrador lo cierre y abra otro. La usan el cobro y la vista de caja.
 *
 * <p>La jornada va de la hora de corte ({@code app.cash.business-day-cutoff}, 04:00 por defecto) a la misma hora del
 * día siguiente, en la zona del negocio. No es el día calendario: a medianoche puede haber mesas por cobrar, y un turno
 * abierto antes del corte pertenece a la jornada que empezó el día anterior.
 */
@Component
public class StaleShiftPolicy {

    public static final String CLOSE_REQUIRED = "La caja del %s no se ha cerrado. El administrador debe cerrarla y "
            + "abrir un nuevo turno para seguir cobrando.";

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter CUTOFF = DateTimeFormatter.ofPattern("HH:mm")
            .withResolverStyle(ResolverStyle.STRICT);

    private final Clock clock;
    private final ZoneId businessZone;
    private final LocalTime cutoff;

    public StaleShiftPolicy(Clock clock, ZoneId businessZone, @Value("${app.cash.business-day-cutoff}") String cutoff) {
        this.clock = clock;
        this.businessZone = businessZone;
        this.cutoff = parse(cutoff);
    }

    /** El turno está abierto y es de una jornada anterior a la actual. */
    public boolean closeRequired(CashSession session) {
        return session.getStatus() == CashSessionStatus.OPEN
                && businessDay(session.getOpenedAt()).isBefore(businessDay(clock.instant()));
    }

    /** 409 {@code CASH_CLOSE_REQUIRED} si hay que cerrar el turno antes de cobrar. El mensaje lleva la fecha de apertura. */
    public void requirePayable(CashSession session) {
        if (closeRequired(session)) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "CASH_CLOSE_REQUIRED",
                    CLOSE_REQUIRED.formatted(DAY.format(session.getOpenedAt().atZone(businessZone))));
        }
    }

    /** Jornada de un instante: el día en que empezó, según el corte. */
    private LocalDate businessDay(Instant instant) {
        var local = instant.atZone(businessZone).toLocalDateTime();
        return local.toLocalTime().isBefore(cutoff) ? local.toLocalDate().minusDays(1) : local.toLocalDate();
    }

    private static LocalTime parse(String value) {
        try {
            return LocalTime.parse(value, CUTOFF);
        } catch (DateTimeParseException e) {
            throw new IllegalStateException("CASH_BUSINESS_DAY_CUTOFF (app.cash.business-day-cutoff) debe ser una hora "
                    + "HH:mm entre 00:00 y 23:59 (valor: '" + value + "').", e);
        }
    }
}
