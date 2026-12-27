package co.mongui.gestion.reports.application;

import java.time.Instant;
import java.util.List;

/** Aggregate queries behind the sales report. All ranges are {@code [start, end)}. */
public interface ReportQueries {

    /** Accounts closed in the period with payments, and what was collected on those accounts (at any date). */
    Totals closedAccounts(Instant start, Instant end);

    /** Active payments registered in the period, partial ones of accounts still open included. */
    long collected(Instant start, Instant end);

    /** Partially paid accounts closed with a balance left uncollected, and that balance. Neither sales nor cash. */
    Totals writtenOff(Instant start, Instant end);

    /** Every payment method in presentation order (zero when unused); inactive ones only if they were used. */
    List<MethodTotal> methodTotals(Instant start, Instant end);

    /** Most sold products among the dishes of accounts closed in the period, those with a balance written off included (cancelled dishes excluded). */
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
