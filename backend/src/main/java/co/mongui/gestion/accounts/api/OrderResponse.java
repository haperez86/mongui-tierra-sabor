package co.mongui.gestion.accounts.api;

import java.time.Instant;
import java.util.List;

import co.mongui.gestion.accounts.application.OrderQueryService;

/** Comanda de la supervisión del administrador: dónde, quién, cuándo y qué platos, con su estado. */
public record OrderResponse(Long commandId, int sequence, Instant sentAt, Long accountId, long ticketNumber,
        String accountStatus, int tableNumber, String waiterName, List<Item> items) {

    public record Item(Long id, String product, int quantity, long unitPrice, String note, String status) {
    }

    static OrderResponse from(OrderQueryService.OrderView o) {
        return new OrderResponse(o.command().getId(), o.command().getSequence(), o.command().getSentAt(),
                o.account().getId(), o.account().getTicketNumber(), o.account().getStatus().name(), o.tableNumber(),
                o.waiterName(), o.items().stream().map(i -> new Item(i.getId(), i.getProductName(), i.getQuantity(),
                        i.getUnitPrice(), i.getNote(), i.getStatus().name())).toList());
    }

    /** Respuesta de la consulta: las comandas y si el tope de resultados dejó algunas fuera. */
    public record Page(List<OrderResponse> orders, boolean truncated) {
    }
}
