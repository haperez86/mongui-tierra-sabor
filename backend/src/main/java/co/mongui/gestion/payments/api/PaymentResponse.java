package co.mongui.gestion.payments.api;

import java.time.Instant;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

import co.mongui.gestion.payments.application.PaymentService;

/**
 * Pago registrado. {@code table.status} es {@code FREE}: al cerrarse la cuenta la mesa queda libre (la ocupación se
 * calcula con las cuentas no cerradas). El comprobante se consulta con {@code GET /accounts/{id}/payment}.
 */
public record PaymentResponse(Long paymentId, AccountRef account, TableRef table, long total, List<LineRef> lines,
        Instant paidAt) {

    public record AccountRef(Long id, String status) {
    }

    public record TableRef(Long id, String status) {
    }

    /**
     * {@code reference} se omite cuando la línea no tiene (efectivo, tarjeta sin referencia, pagos históricos). En el
     * efectivo, {@code cashReceivedAmount} es lo que entregó el cliente y {@code cashChange} el cambio devuelto; se omiten
     * en los medios digitales y en los pagos históricos, donde no se guardó el dato.
     */
    public record LineRef(String method, long amount, @JsonInclude(JsonInclude.Include.NON_NULL) String reference,
            @JsonInclude(JsonInclude.Include.NON_NULL) Long cashReceivedAmount,
            @JsonInclude(JsonInclude.Include.NON_NULL) Long cashChange) {
    }

    static PaymentResponse from(PaymentService.Receipt receipt) {
        var payment = receipt.payment();
        var account = receipt.account();
        return new PaymentResponse(payment.getId(), new AccountRef(account.getId(), account.getStatus().name()),
                new TableRef(account.getTableId(), "FREE"), payment.getTotal(),
                payment.getLines().stream().map(l -> new LineRef(l.getMethodCode(), l.getAmount(), l.getReference(), l.getCashReceivedAmount(), l.getCashChange())).toList(),
                payment.getPaidAt());
    }
}
