package co.mongui.gestion.inventory.api;

import co.mongui.gestion.inventory.application.AvailabilityService;

/**
 * Disponibilidad de un producto publicado para el administrador, con las porciones (nulas si no se controla) y el
 * artículo que limita.
 */
public record AvailabilityResponse(Long productId, String productName, String stockMode, Long portions,
        boolean available, String reason, LimitingItem limitingItem) {

    public record LimitingItem(Long itemId, String name) {
    }

    public static AvailabilityResponse from(AvailabilityService.ProductAvailability view) {
        var p = view.product();
        var r = view.result();
        return new AvailabilityResponse(p.getId(), p.getName(), p.getStockMode().name(), r.portions(), r.available(),
                r.reason(), r.limiting() == null ? null
                        : new LimitingItem(r.limiting().itemId(), r.limiting().itemName()));
    }
}
