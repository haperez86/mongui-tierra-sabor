package co.mongui.gestion.payments.api;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.annotation.JsonInclude;

import co.mongui.gestion.options.application.OptionViews.ItemOptionView;
import co.mongui.gestion.payments.application.PaymentReceiptService;
import co.mongui.gestion.payments.domain.Payment;

/**
 * Comprobante de un pago ya registrado, armado solo con lo guardado: número de cuenta (ticket), mesa, fecha, y por
 * línea el medio, el valor aplicado y su referencia; en efectivo, también lo recibido y el cambio cuando se guardaron. No lleva datos del establecimiento ni fiscales: el sistema no los guarda.
 */
public record PaymentReceiptResponse(Long paymentId, long ticketNumber, int tableNumber, long total, Instant paidAt,
        List<Line> lines, List<Item> items, @JsonInclude(JsonInclude.Include.NON_NULL) Long balanceAfter,
        @JsonInclude(JsonInclude.Include.NON_NULL) List<Part> payments,
        @JsonInclude(JsonInclude.Include.NON_NULL) Long accountTotal,
        @JsonInclude(JsonInclude.Include.NON_NULL) Long paidBefore) {

    /** Un abono dentro del comprobante final. */
    public record Part(Long paymentId, Instant paidAt, long total, Long balanceAfter, List<Line> lines) {
    }

    /** Plato cobrado: {@code unitPrice} ya incluye los recargos de {@code options}. */
    public record Item(String product, int quantity, long unitPrice, long subtotal, List<ItemOptionView> options) {
    }

    /** {@code reference} se omite cuando la línea no tiene (efectivo, tarjeta sin referencia, pagos históricos). */
    public record Line(String method, String methodName, long amount,
            @JsonInclude(JsonInclude.Include.NON_NULL) String reference,
            @JsonInclude(JsonInclude.Include.NON_NULL) Long cashReceivedAmount,
            @JsonInclude(JsonInclude.Include.NON_NULL) Long cashChange) {
    }

    static PaymentReceiptResponse from(PaymentReceiptService.StoredReceipt r) {
        List<Line> lines = r.payments().stream().flatMap(p -> lines(p, r.methodNames()).stream()).toList();
        List<Item> items = r.items().stream().map(i -> new Item(i.product(), i.quantity(), i.unitPrice(), i.subtotal(),
                i.options())).toList();
        Payment last = r.payment();
        long total = r.payments().stream().mapToLong(Payment::getTotal).sum();
        // Con un solo pago la respuesta es la de siempre; la lista de abonos solo aparece cuando hubo varios.
        List<Part> parts = r.payments().size() < 2 ? null : r.payments().stream().map(p -> new Part(p.getId(),
                p.getPaidAt(), p.getTotal(), p.getBalanceAfter(), lines(p, r.methodNames()))).toList();
        return new PaymentReceiptResponse(last.getId(), r.ticketNumber(), r.tableNumber(), total, last.getPaidAt(),
                lines, items, null, parts, parts == null ? null : total, parts == null ? null : total - last.getTotal());
    }

    /** Comprobante de un abono: su valor, sus líneas y el saldo que quedó. */
    static PaymentReceiptResponse ofAbono(PaymentReceiptService.StoredReceipt r) {
        var response = from(r);
        // Un pago que cubrió él solo toda la cuenta no es un abono: su comprobante no habla de saldo.
        Long after = r.payment().getBalanceAfter();
        boolean abono = after != null && r.paidBefore() != null && (after > 0 || r.paidBefore() > 0);
        return new PaymentReceiptResponse(response.paymentId(), response.ticketNumber(), response.tableNumber(),
                response.total(), response.paidAt(), response.lines(), response.items(), abono ? after : null, null,
                abono ? r.paidBefore() + response.total() + after : null, abono ? r.paidBefore() : null);
    }

    static List<Line> lines(Payment payment, Map<String, String> names) {
        return payment.getLines().stream().map(l -> new Line(l.getMethodCode(),
                names.getOrDefault(l.getMethodCode(), l.getMethodCode()), l.getAmount(), l.getReference(),
                l.getCashReceivedAmount(), l.getCashChange())).toList();
    }
}
