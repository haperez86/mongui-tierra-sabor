package co.mongui.gestion.inventory.application;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.domain.StockMode;
import co.mongui.gestion.menu.infrastructure.ProductRepository;
import co.mongui.gestion.shared.error.BusinessException;

/**
 * Vinculación opcional de un producto del menú con un artículo de inventario y las unidades base que se descuentan
 * por venta. Un producto sin vinculación es "no controlado". El descuento al vender llega con los pedidos; aquí solo
 * se guarda la relación.
 *
 * <p>Orden de bloqueos: producto y luego artículo, el mismo de todo el módulo. Desvincular conserva el artículo y su
 * historial.
 */
@Service
public class ProductLinkService {

    public static final int MAX_UNITS_PER_SALE = 1_000_000;

    public static final String PRODUCT_NOT_FOUND = "El producto no existe.";
    public static final String MODE_CONFLICT_RECIPE =
            "El producto usa una receta: quita la receta antes de vincularlo a un artículo.";
    public static final String NOT_LINKED = "El producto no está vinculado a un artículo.";
    public static final String ITEM_INACTIVE = "El artículo está inactivo: actívalo antes de vincularlo a un producto.";

    /** Vinculación con los nombres que la respuesta necesita. */
    public record LinkView(Product product, InventoryItem item) {
    }

    private final InventoryItemRepository items;
    private final ProductRepository products;

    public ProductLinkService(InventoryItemRepository items, ProductRepository products) {
        this.items = items;
        this.products = products;
    }

    @Transactional(readOnly = true)
    public List<LinkView> list() {
        List<Product> linked = products.findLinked();
        Map<Long, InventoryItem> byId = items
                .findAllById(linked.stream().map(Product::getInventoryItemId).distinct().toList()).stream()
                .collect(Collectors.toMap(InventoryItem::getId, Function.identity()));
        return linked.stream().map(p -> new LinkView(p, byId.get(p.getInventoryItemId()))).toList();
    }

    /** Modo de inventario real de todos los productos, publicados o no. Solo lo expone el endpoint del administrador. */
    @Transactional(readOnly = true)
    public List<Product> modes() {
        return products.findAll(org.springframework.data.domain.Sort.by("id"));
    }

    /**
     * Vincula (o cambia la vinculación de) un producto. Solo a artículos activos; si el producto ya usa ese mismo
     * artículo, se puede ajustar {@code unitsPerSale} aunque el artículo se haya desactivado después.
     */
    @Transactional
    public LinkView link(long productId, long itemId, Integer unitsPerSale) {
        if (unitsPerSale == null || unitsPerSale < 1 || unitsPerSale > MAX_UNITS_PER_SALE) {
            throw BusinessException.rule(
                    "Las unidades por venta deben ser un entero entre 1 y " + MAX_UNITS_PER_SALE + ".");
        }
        Product product = products.lockById(productId)
                .orElseThrow(() -> BusinessException.notFound(PRODUCT_NOT_FOUND));
        InventoryItem item = items.lockById(itemId)
                .orElseThrow(() -> BusinessException.notFound(InventoryService.ITEM_NOT_FOUND));
        if (product.getStockMode() == StockMode.RECIPE) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "MODE_CONFLICT", MODE_CONFLICT_RECIPE);
        }
        boolean sameItem = Long.valueOf(itemId).equals(product.getInventoryItemId());
        if (!item.isActive() && !sameItem) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ITEM_INACTIVE", ITEM_INACTIVE);
        }
        product.linkInventory(itemId, unitsPerSale);
        return new LinkView(product, item);
    }

    /** Deja el producto como no controlado. Solo desvincula un producto en modo ITEM: con receta, 409 MODE_CONFLICT. */
    @Transactional
    public void unlink(long productId) {
        Product product = products.lockById(productId)
                .orElseThrow(() -> BusinessException.notFound(PRODUCT_NOT_FOUND));
        if (product.getStockMode() == StockMode.RECIPE) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "MODE_CONFLICT", RecipeService.UNLINK_RECIPE);
        }
        product.unlinkInventory();
    }
}
