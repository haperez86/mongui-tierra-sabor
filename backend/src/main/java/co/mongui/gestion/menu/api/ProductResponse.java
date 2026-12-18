package co.mongui.gestion.menu.api;

import java.util.List;

import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.domain.ProductKind;
import co.mongui.gestion.options.application.OptionViews.GroupView;

/**
 * Producto con precio (ADMIN, WAITER y CASHIER). {@code optionGroups}: grupos de opciones activos con sus opciones
 * activas, en el orden asignado (vacío si el producto no tiene opciones).
 */
public record ProductResponse(Long id, String name, String description, Long categoryId, String categoryName,
        long price, ProductKind kind, boolean active, List<GroupView> optionGroups) implements ProductView {

    public static ProductResponse from(Product product) {
        return from(product, List.of());
    }

    public static ProductResponse from(Product product, List<GroupView> optionGroups) {
        return new ProductResponse(product.getId(), product.getName(), product.getDescription(),
                product.getCategory().getId(), product.getCategory().getName(), product.getPrice(),
                product.getKind(), product.isActive(), optionGroups == null ? List.of() : optionGroups);
    }
}
