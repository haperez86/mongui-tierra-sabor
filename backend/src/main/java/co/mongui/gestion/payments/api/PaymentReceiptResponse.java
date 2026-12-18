package co.mongui.gestion.payments.api;

import java.time.Instant;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

import co.mongui.gestion.options.application.OptionViews.ItemOptionView;
import co.mongui.gestion.payments.application.PaymentReceiptService;

/**
 * Comprobante de un pago ya registrado, armado solo con lo guardado: número de cuenta (ticket), mesa, fecha, y por
 * línea el medio, el valor aplicado y su referencia; en efectivo, también lo recibido y el cambio cuando se guardaron. No lleva datos del establecimiento ni fiscales: el sistema no los guarda.
 */
public record PaymentReceiptResponse(Long paymentId, long ticketNumber, int tableNumber, long total, Instant paidAt,
        List<Line> lines, List<Item> items) {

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
        return new PaymentReceiptResponse(r.payment().getId(), r.ticketNumber(), r.tableNumber(),
                r.payment().getTotal(), r.payment().getPaidAt(),
                r.payment().getLines().stream().map(l -> new Line(l.getMethodCode(),
                        r.methodNames().getOrDefault(l.getMethodCode(), l.getMethodCode()), l.getAmount(),
                        l.getReference(), l.getCashReceivedAmount(), l.getCashChange())).toList(),
                r.items().stream().map(i -> new Item(i.product(), i.quantity(), i.unitPrice(), i.subtotal(),
                        i.options())).toList());
    }
}
