package co.mongui.gestion.cashier.application;

import java.time.Instant;
import java.util.List;

/** Read-only queries over one cashier's own payments. Every method takes the cashier id: there is no unscoped query. */
public interface CashierActivityQueries {

    Totals totals(long cashierId, Instant start, Instant end);

    List<MethodTotal> methodTotals(long cashierId, Instant start, Instant end);

    long countPayments(long cashierId, Instant start, Instant end);

    List<PaymentRow> page(long cashierId, Instant start, Instant end, int limit, long offset);

    /** Lines of the given payments, ordered by line id (one query for the whole page). */
    List<LineRow> lines(List<Long> paymentIds);

    record Totals(long payments, long amount) {
    }

    record MethodTotal(String code, String name, long payments, long amount) {
    }

    record PaymentRow(long paymentId, Instant paidAt, long total, long accountId, long ticketNumber, int tableNumber) {
    }

    record LineRow(long paymentId, String method, String methodName, long amount, String reference,
            Long cashReceivedAmount) {
    }
}
