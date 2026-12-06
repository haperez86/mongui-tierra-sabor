package co.mongui.gestion.menu.api;

import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.domain.ProductKind;

/** Producto para la cocina: este tipo NO tiene campo de precio, así que no puede serializarse. */
public record KitchenProductResponse(Long id, String name, String description, Long categoryId,
        String categoryName, ProductKind kind, boolean active) implements ProductView {

    public static KitchenProductResponse from(Product product) {
        return new KitchenProductResponse(product.getId(), product.getName(), product.getDescription(),
                product.getCategory().getId(), product.getCategory().getName(), product.getKind(),
                product.isActive());
    }
}
