package co.mongui.gestion.payments.api;

import java.time.Instant;
import java.util.List;

import co.mongui.gestion.payments.application.PaymentQueries;

/** Total, paid and balance of an account with every abono, voided ones marked by {@code status}. */
public record StatementResponse(Long accountId, String status, long total, long paid, long balance, long version,
        boolean partialEnabled, List<Abono> payments) {

    public record Abono(Long id, Instant at, String cashier, long amount, Long balanceAfter, String status,
            List<PaymentReceiptResponse.Line> lines) {
    }

    static StatementResponse from(PaymentQueries.Statement s) {
        var account = s.account();
        return new StatementResponse(account.getId(), account.getStatus().name(), s.total(), s.paid(), s.balance(),
                account.getVersion(), s.partialEnabled(), s.payments().stream().map(a -> {
                    var p = a.payment();
                    return new Abono(p.getId(), p.getPaidAt(), a.cashier(), p.getTotal(), p.getBalanceAfter(),
                            p.isVoided() ? "VOIDED" : "ACTIVE", PaymentReceiptResponse.lines(p, s.methodNames()));
                }).toList());
    }
}
