package co.mongui.gestion.cashier.application;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

/** Response shapes of the cashier's own activity ("Mi actividad"). Amounts are applied amounts, never cash handed over. */
public final class CashierActivityView {

    private CashierActivityView() {
    }

    /** {@code average} is the rounded applied total divided by the number of payments (0 when there are none). */
    public record Summary(LocalDate from, LocalDate to, long payments, long total, long average,
            List<MethodSummary> methods) {
    }

    /** {@code payments} counts the payments that include the method; {@code amount} is what was applied through it. */
    public record MethodSummary(String method, String methodName, long payments, long amount) {
    }

    public record PaymentItem(long paymentId, Instant paidAt, long accountId, long ticketNumber, int tableNumber,
            long total, List<Line> lines) {
    }

    /** Cash received and change are omitted when not stored (digital methods and historical payments). */
    public record Line(String method, String methodName, long amount,
            @JsonInclude(JsonInclude.Include.NON_NULL) String reference,
            @JsonInclude(JsonInclude.Include.NON_NULL) Long cashReceivedAmount,
            @JsonInclude(JsonInclude.Include.NON_NULL) Long cashChange) {
    }
}
