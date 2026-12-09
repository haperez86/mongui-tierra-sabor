package co.mongui.gestion.cashier.application;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.reports.application.ReportPeriod;
import co.mongui.gestion.shared.api.PageResponse;
import co.mongui.gestion.shared.error.BusinessException;

/**
 * The cashier's own activity. The cashier id always comes from the authenticated user (the controller reads it from the
 * token); no method accepts a client-supplied identity. With no dates the period is today in the business zone; with
 * dates it follows the reports' semantics (inclusive business days, {@code America/Bogota}).
 */
@Service
public class CashierActivityService {

    public static final Set<Integer> PAGE_SIZES = Set.of(10, 20, 50);

    private final CashierActivityQueries queries;
    private final Clock clock;
    private final ZoneId businessZone;

    public CashierActivityService(CashierActivityQueries queries, Clock clock, ZoneId businessZone) {
        this.queries = queries;
        this.clock = clock;
        this.businessZone = businessZone;
    }

    @Transactional(readOnly = true)
    public CashierActivityView.Summary summary(long cashierId, LocalDate from, LocalDate to) {
        ReportPeriod period = period(from, to);
        var totals = queries.totals(cashierId, period.start(), period.end());
        long average = totals.payments() == 0 ? 0 : Math.round((double) totals.amount() / totals.payments());
        List<CashierActivityView.MethodSummary> methods = queries.methodTotals(cashierId, period.start(), period.end())
                .stream().map(m -> new CashierActivityView.MethodSummary(m.code(), m.name(), m.payments(), m.amount()))
                .toList();
        return new CashierActivityView.Summary(period.from(), period.to(), totals.payments(), totals.amount(), average,
                methods);
    }

    @Transactional(readOnly = true)
    public PageResponse<CashierActivityView.PaymentItem> payments(long cashierId, LocalDate from, LocalDate to, int page,
            int size) {
        if (!PAGE_SIZES.contains(size)) {
            throw bad("El tamaño de página debe ser 10, 20 o 50.");
        }
        if (page < 0) {
            throw bad("La página debe ser 0 o mayor.");
        }
        ReportPeriod period = period(from, to);
        long total = queries.countPayments(cashierId, period.start(), period.end());
        int totalPages = (int) ((total + size - 1) / size);
        var rows = total == 0 ? List.<CashierActivityQueries.PaymentRow>of()
                : queries.page(cashierId, period.start(), period.end(), size, (long) page * size);
        Map<Long, List<CashierActivityView.Line>> lines = rows.isEmpty() ? Map.of()
                : queries.lines(rows.stream().map(CashierActivityQueries.PaymentRow::paymentId).toList()).stream()
                        .collect(Collectors.groupingBy(CashierActivityQueries.LineRow::paymentId,
                                Collectors.mapping(CashierActivityService::line, Collectors.toList())));
        var content = rows.stream().map(r -> new CashierActivityView.PaymentItem(r.paymentId(), r.paidAt(), r.accountId(),
                r.ticketNumber(), r.tableNumber(), r.total(), lines.getOrDefault(r.paymentId(), List.of()))).toList();
        return new PageResponse<>(content, page, size, total, totalPages);
    }

    /** Change is derived (received minus applied) and never an income; absent when the received cash was not stored. */
    private static CashierActivityView.Line line(CashierActivityQueries.LineRow l) {
        Long change = l.cashReceivedAmount() == null ? null : l.cashReceivedAmount() - l.amount();
        return new CashierActivityView.Line(l.method(), l.methodName(), l.amount(), l.reference(),
                l.cashReceivedAmount(), change);
    }

    private ReportPeriod period(LocalDate from, LocalDate to) {
        LocalDate today = LocalDate.ofInstant(clock.instant(), businessZone);
        if (from == null && to == null) {
            return ReportPeriod.of(null, today, today, today, businessZone);
        }
        return ReportPeriod.of(null, from, to, today, businessZone);
    }

    private static BusinessException bad(String message) {
        return new BusinessException(HttpStatus.BAD_REQUEST, message);
    }
}
