package co.mongui.gestion.inventory.api;

import co.mongui.gestion.menu.domain.Product;

/** Modo de inventario real de un producto (NONE, ITEM o RECIPE). Solo lo recibe el administrador. */
public record ProductModeResponse(Long productId, String stockMode) {

    public static ProductModeResponse from(Product product) {
        return new ProductModeResponse(product.getId(), product.getStockMode().name());
    }
}
