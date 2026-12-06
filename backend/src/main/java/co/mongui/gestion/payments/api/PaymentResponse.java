package co.mongui.gestion.payments.api;

import java.time.Instant;
import java.util.List;

import co.mongui.gestion.payments.application.PaymentService;

/**
 * Pago registrado. {@code table.status} es {@code FREE}: al cerrarse la cuenta la mesa queda libre (la ocupación se
 * calcula con las cuentas no cerradas). Sin comprobante (E7-6).
 */
public record PaymentResponse(Long paymentId, AccountRef account, TableRef table, long total, List<LineRef> lines,
        Instant paidAt) {

    public record AccountRef(Long id, String status) {
    }

    public record TableRef(Long id, String status) {
    }

    public record LineRef(String method, long amount) {
    }

    static PaymentResponse from(PaymentService.Receipt receipt) {
        var payment = receipt.payment();
        var account = receipt.account();
        return new PaymentResponse(payment.getId(), new AccountRef(account.getId(), account.getStatus().name()),
                new TableRef(account.getTableId(), "FREE"), payment.getTotal(),
                payment.getLines().stream().map(l -> new LineRef(l.getMethodCode(), l.getAmount())).toList(),
                payment.getPaidAt());
    }
}
