package co.mongui.gestion.costing.application;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.inventory.application.UnitConversion;
import co.mongui.gestion.costing.application.CostQueries.PurchaseCost;
import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.domain.RecipeLine;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.inventory.infrastructure.RecipeLineRepository;
import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.domain.StockMode;
import co.mongui.gestion.menu.infrastructure.ProductRepository;
import co.mongui.gestion.shared.error.BusinessException;

/**
 * Costo teórico de preparación y margen bruto <b>estimado</b> de los productos del menú. Solo lectura.
 *
 * <p>Costo del insumo = el de su última compra recibida, por unidad base ({@code unit_cost * quantity /
 * base_quantity}). Costo del producto = suma de {@code cantidad de la receta * costo por unidad base} (en modo ITEM,
 * {@code unidades por venta * costo del artículo}). No usa promedios, no guarda nada y no inventa costos: si a un
 * insumo le falta costo, el del producto es un mínimo y no hay margen.
 */
@Service
public class CostingService {

    public static final int MAX_PAGE_SIZE = 100;
    public static final int MAX_QUERY = 60;
    private static final MathContext MC = MathContext.DECIMAL128;

    public enum Status {
        /** Todos los insumos tienen costo: hay costo, margen y margen %. */
        COMPLETE,
        /** Falta costo en uno o más insumos: el costo es un mínimo y no hay margen. */
        INCOMPLETE,
        /** Producto en modo receta sin líneas: no hay qué calcular. */
        NO_RECIPE,
        /** Producto sin control de inventario ni receta: no hay con qué calcular. */
        NOT_TRACKED
    }

    public enum SortKey { NAME, PRICE, COST, MARGIN, MARGIN_PERCENT }

    /**
     * Un insumo del producto. {@code unitCost} (por unidad base) y {@code lineCost} son nulos cuando el artículo no
     * tiene compras recibidas.
     */
    public record Ingredient(long itemId, String itemName, BigDecimal quantity, String unit, BigDecimal unitCost,
            BigDecimal lineCost, Long purchaseId, Instant receivedAt) {

        /** Atajo para una cantidad base entera. */
        public Ingredient(long itemId, String itemName, long quantity, String unit, BigDecimal unitCost,
                BigDecimal lineCost, Long purchaseId, Instant receivedAt) {
            this(itemId, itemName, BigDecimal.valueOf(quantity), unit, unitCost, lineCost, purchaseId, receivedAt);
        }

        public boolean hasCost() {
            return unitCost != null;
        }
    }

    /**
     * Resultado de un producto. {@code cost} es el costo completo si {@code status == COMPLETE}, el costo mínimo
     * (parcial) si es {@code INCOMPLETE} y nulo en los demás casos. {@code margin} y {@code marginPercent} solo existen
     * con {@code COMPLETE}.
     */
    public record ProductCost(long productId, String name, String category, boolean active, StockMode stockMode,
            long price, Status status, BigDecimal cost, BigDecimal margin, BigDecimal marginPercent,
            List<Ingredient> ingredients) {

        public long missingCount() {
            return ingredients.stream().filter(i -> !i.hasCost()).count();
        }
    }

    public record Filter(String q, Status status, Boolean active) {
    }

    private final ProductRepository products;
    private final RecipeLineRepository recipes;
    private final InventoryItemRepository items;
    private final CostQueries costs;

    public CostingService(ProductRepository products, RecipeLineRepository recipes, InventoryItemRepository items,
            CostQueries costs) {
        this.products = products;
        this.recipes = recipes;
        this.items = items;
        this.costs = costs;
    }

    /** Productos con su costo estimado, filtrados, ordenados (los que no tienen el dato, al final) y paginados. */
    @Transactional(readOnly = true)
    public Page<ProductCost> list(Filter filter, SortKey sort, boolean descending, int page, int size) {
        if (page < 0 || size < 1) {
            throw BusinessException.rule("La página o su tamaño no son válidos.");
        }
        String q = query(filter.q());
        List<ProductCost> all = calculate(products.search(false, false, false, 0L, false)).stream()
                .filter(p -> filter.status() == null || p.status() == filter.status())
                .filter(p -> filter.active() == null || p.active() == filter.active())
                .filter(p -> q == null || p.name().toLowerCase().contains(q.toLowerCase()))
                .sorted(comparator(sort == null ? SortKey.NAME : sort, descending))
                .toList();
        int pageSize = Math.min(size, MAX_PAGE_SIZE);
        int from = (int) Math.min((long) page * pageSize, all.size());
        int to = Math.min(from + pageSize, all.size());
        return new PageImpl<>(all.subList(from, to), PageRequest.of(page, pageSize), all.size());
    }

    @Transactional(readOnly = true)
    public ProductCost get(long productId) {
        Product product = products.findDetailed(productId)
                .orElseThrow(() -> BusinessException.notFound("El producto no existe."));
        return calculate(List.of(product)).get(0);
    }

    private List<ProductCost> calculate(List<Product> menu) {
        List<Long> recipeProducts = menu.stream().filter(p -> p.getStockMode() == StockMode.RECIPE)
                .map(Product::getId).toList();
        Map<Long, List<RecipeLine>> lines = new HashMap<>();
        if (!recipeProducts.isEmpty()) {
            recipes.findByProducts(recipeProducts)
                    .forEach(l -> lines.computeIfAbsent(l.getProductId(), k -> new ArrayList<>()).add(l));
        }
        Set<Long> itemIds = new HashSet<>();
        for (Product p : menu) {
            if (p.getStockMode() == StockMode.ITEM && p.getInventoryItemId() != null) {
                itemIds.add(p.getInventoryItemId());
            }
            lines.getOrDefault(p.getId(), List.of()).forEach(l -> itemIds.add(l.getInventoryItemId()));
        }
        Map<Long, InventoryItem> catalog = new HashMap<>();
        Map<Long, PurchaseCost> purchased = Map.of();
        if (!itemIds.isEmpty()) {
            items.findAllById(itemIds).forEach(i -> catalog.put(i.getId(), i));
            purchased = costs.lastReceivedCosts();
        }
        List<ProductCost> result = new ArrayList<>();
        for (Product p : menu) {
            result.add(cost(p, lines.getOrDefault(p.getId(), List.of()), catalog, purchased));
        }
        return result;
    }

    private record Need(long itemId, BigDecimal quantity) {
    }

    private ProductCost cost(Product p, List<RecipeLine> recipe, Map<Long, InventoryItem> catalog,
            Map<Long, PurchaseCost> purchased) {
        List<Need> needs = new ArrayList<>(); // artículo y cantidad base por porción
        if (p.getStockMode() == StockMode.ITEM && p.getInventoryItemId() != null) {
            needs.add(new Need(p.getInventoryItemId(), BigDecimal.valueOf(p.getUnitsPerSale())));
        } else if (p.getStockMode() == StockMode.RECIPE) {
            recipe.forEach(l -> needs.add(new Need(l.getInventoryItemId(), l.getQuantity())));
        }
        if (needs.isEmpty()) {
            Status status = p.getStockMode() == StockMode.RECIPE ? Status.NO_RECIPE : Status.NOT_TRACKED;
            return result(p, status, null, List.of());
        }
        BigDecimal total = BigDecimal.ZERO;
        boolean missing = false;
        List<Ingredient> ingredients = new ArrayList<>();
        for (Need need : needs) {
            InventoryItem item = catalog.get(need.itemId());
            PurchaseCost source = purchased.get(need.itemId());
            String name = item == null ? "Artículo #" + need.itemId() : item.getName();
            String unit = item == null ? "" : item.getUnit();
            if (source == null) {
                missing = true;
                ingredients.add(new Ingredient(need.itemId(), name, UnitConversion.normalized(need.quantity()), unit, null, null, null, null));
                continue;
            }
            BigDecimal perBase = source.costPerBase();
            BigDecimal line = perBase.multiply(need.quantity(), MC);
            total = total.add(line, MC);
            ingredients.add(new Ingredient(need.itemId(), name, UnitConversion.normalized(need.quantity()), unit, perBase.setScale(4, RoundingMode.HALF_UP),
                    money(line), source.purchaseId(), source.receivedAt()));
        }
        return result(p, missing ? Status.INCOMPLETE : Status.COMPLETE, total, ingredients);
    }

    private static ProductCost result(Product p, Status status, BigDecimal rawCost, List<Ingredient> ingredients) {
        BigDecimal margin = null;
        BigDecimal percent = null;
        if (status == Status.COMPLETE) {
            BigDecimal price = BigDecimal.valueOf(p.getPrice());
            BigDecimal gross = price.subtract(rawCost, MC);
            margin = money(gross);
            percent = gross.multiply(BigDecimal.valueOf(100), MC).divide(price, MC).setScale(2, RoundingMode.HALF_UP);
        }
        return new ProductCost(p.getId(), p.getName(), p.getCategory().getName(), p.isActive(), p.getStockMode(),
                p.getPrice(), status, rawCost == null ? null : money(rawCost), margin, percent, ingredients);
    }

    private static BigDecimal money(BigDecimal value) {
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    private static Comparator<ProductCost> comparator(SortKey key, boolean descending) {
        Comparator<ProductCost> byName = Comparator.comparing((ProductCost p) -> p.name().toLowerCase())
                .thenComparingLong(ProductCost::productId);
        if (key == SortKey.NAME) {
            return descending ? byName.reversed() : byName;
        }
        Comparator<BigDecimal> order = descending ? Comparator.<BigDecimal>reverseOrder() : Comparator.<BigDecimal>naturalOrder();
        // Sin dato (nulo) siempre al final, sea cual sea el sentido.
        return Comparator.comparing((ProductCost p) -> value(p, key), Comparator.nullsLast(order)).thenComparing(byName);
    }

    private static BigDecimal value(ProductCost p, SortKey key) {
        return switch (key) {
            case PRICE -> BigDecimal.valueOf(p.price());
            case COST -> p.cost();
            case MARGIN -> p.margin();
            case MARGIN_PERCENT -> p.marginPercent();
            case NAME -> null;
        };
    }

    private static String query(String q) {
        String trimmed = q == null ? "" : q.trim();
        if (trimmed.length() > MAX_QUERY) {
            throw BusinessException.rule("La búsqueda admite máximo " + MAX_QUERY + " caracteres.");
        }
        return trimmed.isEmpty() ? null : trimmed;
    }
}
