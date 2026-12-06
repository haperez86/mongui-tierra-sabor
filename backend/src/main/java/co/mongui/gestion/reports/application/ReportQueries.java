package co.mongui.gestion.reports.application;

import java.time.Instant;
import java.util.List;

/** Aggregate queries behind the sales report. All ranges are {@code [start, end)}. */
public interface ReportQueries {

    /** Paid accounts and the total collected. */
    Totals paidTotals(Instant start, Instant end);

    /** Every payment method in presentation order (zero when unused); inactive ones only if they were used. */
    List<MethodTotal> methodTotals(Instant start, Instant end);

    /** Most sold products among the dishes of accounts paid in the period (cancelled dishes excluded). */
    List<ProductTotal> topProducts(Instant start, Instant end, int limit);

    /** Average and maximum minutes from sending a kitchen dish to marking it ready, for dishes ready in the period. */
    KitchenTimes kitchenTimes(Instant start, Instant end);

    record Totals(long count, long amount) {
    }

    record MethodTotal(String code, String name, long payments, long amount) {
    }

    record ProductTotal(long productId, String name, long units, long value) {
    }

    /** {@code dishes == 0} means no data; the minutes are then 0. */
    record KitchenTimes(long dishes, double averageMinutes, double maxMinutes) {
    }
}
