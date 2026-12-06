package co.mongui.gestion.reports.application;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.reports.application.ReportQueries.KitchenTimes;
import co.mongui.gestion.reports.application.ReportQueries.Totals;

/**
 * Sales report (E9-1), ported from La Cava's monthly report: month or free range (max 366 days), figures from
 * aggregate queries over payments, so they always match what was collected.
 */
@Service
public class SalesReportService {

    public static final int TOP_LIMIT = 10;

    private final ReportQueries queries;
    private final Clock clock;
    private final ZoneId businessZone;

    public SalesReportService(ReportQueries queries, Clock clock, ZoneId businessZone) {
        this.queries = queries;
        this.clock = clock;
        this.businessZone = businessZone;
    }

    @Transactional(readOnly = true)
    public SalesReportView report(String month, LocalDate from, LocalDate to) {
        ReportPeriod period = ReportPeriod.of(month, from, to, LocalDate.ofInstant(clock.instant(), businessZone),
                businessZone);
        Totals totals = queries.paidTotals(period.start(), period.end());
        long average = totals.count() == 0 ? 0 : Math.round((double) totals.amount() / totals.count());
        List<SalesReportView.MethodSummary> methods = queries.methodTotals(period.start(), period.end()).stream()
                .map(m -> new SalesReportView.MethodSummary(m.code(), m.name(), m.payments(), m.amount())).toList();
        List<SalesReportView.TopProduct> top = queries.topProducts(period.start(), period.end(), TOP_LIMIT).stream()
                .map(p -> new SalesReportView.TopProduct(p.productId(), p.name(), p.units(), p.value())).toList();
        KitchenTimes kitchen = queries.kitchenTimes(period.start(), period.end());
        return new SalesReportView(new SalesReportView.Period(period.month(), period.from(), period.to()),
                totals.count(), totals.amount(), average, methods, top,
                new SalesReportView.Kitchen(kitchen.dishes(), round1(kitchen.averageMinutes()),
                        round1(kitchen.maxMinutes())));
    }

    private static double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }
}
