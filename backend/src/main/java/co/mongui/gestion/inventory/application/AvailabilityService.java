package co.mongui.gestion.inventory.application;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.inventory.application.AvailabilityCalculator.Ingredient;
import co.mongui.gestion.inventory.application.AvailabilityCalculator.Result;
import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.domain.RecipeLine;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.inventory.infrastructure.RecipeLineRepository;
import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.domain.StockMode;
import co.mongui.gestion.menu.infrastructure.ProductRepository;

/**
 * Disponibilidad de los productos publicados (activos y en una categoría activa), calculada al vuelo con la
 * existencia teórica: nada se guarda ni se cachea. La cuenta vive en {@link AvailabilityCalculator}.
 */
@Service
public class AvailabilityService {

    /** Producto publicado con su resultado. */
    public record ProductAvailability(Product product, Result result) {
    }

    private final ProductRepository products;
    private final InventoryItemRepository items;
    private final RecipeLineRepository recipeLines;

    public AvailabilityService(ProductRepository products, InventoryItemRepository items,
            RecipeLineRepository recipeLines) {
        this.products = products;
        this.items = items;
        this.recipeLines = recipeLines;
    }

    @Transactional(readOnly = true)
    public List<ProductAvailability> published() {
        List<Product> published = products.findPublished();
        if (published.isEmpty()) {
            return List.of();
        }
        List<Long> recipeProducts = published.stream().filter(p -> p.getStockMode() == StockMode.RECIPE)
                .map(Product::getId).toList();
        Map<Long, List<RecipeLine>> linesByProduct = recipeProducts.isEmpty() ? Map.of()
                : recipeLines.findByProducts(recipeProducts).stream()
                        .collect(Collectors.groupingBy(RecipeLine::getProductId));

        List<Long> itemIds = new ArrayList<>();
        published.stream().filter(p -> p.getStockMode() == StockMode.ITEM).forEach(p -> itemIds.add(p.getInventoryItemId()));
        linesByProduct.values().forEach(ls -> ls.forEach(l -> itemIds.add(l.getInventoryItemId())));
        Map<Long, InventoryItem> byId = items.findAllById(itemIds.stream().distinct().toList()).stream()
                .collect(Collectors.toMap(InventoryItem::getId, Function.identity()));

        return published.stream().map(p -> new ProductAvailability(p, calculate(p, linesByProduct, byId))).toList();
    }

    private static Result calculate(Product product, Map<Long, List<RecipeLine>> linesByProduct,
            Map<Long, InventoryItem> byId) {
        return switch (product.getStockMode()) {
            case NONE -> AvailabilityCalculator.calculate(StockMode.NONE, List.of());
            case ITEM -> {
                InventoryItem item = byId.get(product.getInventoryItemId());
                yield AvailabilityCalculator.calculate(StockMode.ITEM,
                        List.of(ingredient(item, BigDecimal.valueOf(product.getUnitsPerSale()))));
            }
            case RECIPE -> AvailabilityCalculator.calculate(StockMode.RECIPE,
                    linesByProduct.getOrDefault(product.getId(), List.of()).stream()
                            .map(l -> ingredient(byId.get(l.getInventoryItemId()), l.getQuantity())).toList());
        };
    }

    private static Ingredient ingredient(InventoryItem item, BigDecimal perPortion) {
        return new Ingredient(item.getId(), item.getName(), item.getQuantityOnHand(), perPortion, item.isActive());
    }
}
