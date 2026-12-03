package co.mongui.gestion.menu.api;

import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.domain.ProductKind;

/** Producto con precio (ADMIN, WAITER y CASHIER). */
public record ProductResponse(Long id, String name, String description, Long categoryId, String categoryName,
        long price, ProductKind kind, boolean active) implements ProductView {

    public static ProductResponse from(Product product) {
        return new ProductResponse(product.getId(), product.getName(), product.getDescription(),
                product.getCategory().getId(), product.getCategory().getName(), product.getPrice(),
                product.getKind(), product.isActive());
    }
}
