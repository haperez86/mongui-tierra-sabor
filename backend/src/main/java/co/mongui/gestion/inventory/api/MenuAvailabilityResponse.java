package co.mongui.gestion.inventory.api;

import co.mongui.gestion.inventory.application.AvailabilityService;

/** Disponibilidad para el personal: solo si se puede pedir y por qué no, sin cantidades ni artículos. */
public record MenuAvailabilityResponse(Long productId, boolean available, String reason) {

    public static MenuAvailabilityResponse from(AvailabilityService.ProductAvailability view) {
        return new MenuAvailabilityResponse(view.product().getId(), view.result().available(),
                view.result().reason());
    }
}
