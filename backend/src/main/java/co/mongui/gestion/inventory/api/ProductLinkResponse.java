package co.mongui.gestion.inventory.api;

import co.mongui.gestion.inventory.application.ProductLinkService;

/** Vinculación de un producto del menú con un artículo de inventario. Solo la recibe el administrador. */
public record ProductLinkResponse(Long productId, String productName, Long inventoryItemId,
        String inventoryItemName, int unitsPerSale) {

    public static ProductLinkResponse from(ProductLinkService.LinkView view) {
        return new ProductLinkResponse(view.product().getId(), view.product().getName(), view.item().getId(),
                view.item().getName(), view.product().getUnitsPerSale());
    }
}
