package co.mongui.gestion.reports.application;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;

import org.springframework.http.HttpStatus;

import co.mongui.gestion.shared.error.BusinessException;

/**
 * Report period (ported from La Cava): inclusive business days in the business zone. {@code [start, end)} are the
 * boundary instants. {@code from}/{@code to} replace {@code month}; with no parameters it is the current month.
 * {@code month} is {@code YYYY-MM} for a whole month and null for a free range.
 */
public record ReportPeriod(LocalDate from, LocalDate to, String month, Instant start, Instant end) {

    public static final int MAX_DAYS = 366;

    public static ReportPeriod of(String rawMonth, LocalDate rawFrom, LocalDate rawTo, LocalDate today, ZoneId zone) {
        if (rawFrom != null || rawTo != null) {
            if (rawFrom == null || rawTo == null) {
                throw bad("Indica la fecha inicial y la final del rango.");
            }
            if (rawFrom.isAfter(rawTo)) {
                throw bad("La fecha inicial no puede ser posterior a la final.");
            }
            if (ChronoUnit.DAYS.between(rawFrom, rawTo) + 1 > MAX_DAYS) {
                throw bad("El rango admite máximo " + MAX_DAYS + " días.");
            }
            return build(rawFrom, rawTo, null, zone);
        }
        YearMonth month;
        try {
            month = rawMonth == null || rawMonth.isBlank() ? YearMonth.from(today) : YearMonth.parse(rawMonth);
        } catch (DateTimeParseException e) {
            throw bad("El mes debe tener el formato AAAA-MM.");
        }
        return build(month.atDay(1), month.atEndOfMonth(), month.toString(), zone);
    }

    private static ReportPeriod build(LocalDate from, LocalDate to, String month, ZoneId zone) {
        return new ReportPeriod(from, to, month, from.atStartOfDay(zone).toInstant(),
                to.plusDays(1).atStartOfDay(zone).toInstant());
    }

    private static BusinessException bad(String message) {
        return new BusinessException(HttpStatus.BAD_REQUEST, message);
    }
}
