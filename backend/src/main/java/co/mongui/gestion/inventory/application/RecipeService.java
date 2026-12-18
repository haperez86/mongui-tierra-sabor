package co.mongui.gestion.inventory.application;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.inventory.domain.InputUnit;
import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.domain.RecipeLine;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.inventory.infrastructure.RecipeLineRepository;
import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.domain.StockMode;
import co.mongui.gestion.menu.infrastructure.ProductRepository;
import co.mongui.gestion.shared.error.BusinessException;

/**
 * Recetas: los ingredientes (artículos del inventario maestro) y la cantidad base de cada uno por porción de un
 * producto en modo RECIPE. Editar la receta reemplaza sus líneas y nunca toca movimientos ya registrados.
 *
 * <p>Orden de bloqueos, el de todo el módulo: producto primero y luego los artículos por id ascendente, así dos
 * recetas simultáneas con ingredientes en común no se bloquean entre sí.
 */
@Service
public class RecipeService {

    public static final int MIN_LINES = 1;
    public static final int MAX_LINES = 30;
    public static final long MAX_LINE_QUANTITY = 1_000_000L;

    public static final String PRODUCT_NOT_FOUND = "El producto no existe.";
    public static final String RECIPE_NOT_FOUND = "El producto no tiene receta.";
    public static final String MODE_CONFLICT_ITEM =
            "El producto descuenta un artículo: desvincúlalo antes de definir una receta.";
    public static final String UNLINK_RECIPE =
            "El producto usa una receta: quita la receta en vez de desvincular un artículo.";
    public static final String ITEM_INACTIVE = "Un ingrediente está inactivo: actívalo o quítalo de la receta.";

    /** Línea pedida: artículo, cantidad por porción y su unidad (nula = unidad base del artículo). */
    public record LineInput(Long inventoryItemId, BigDecimal quantity, InputUnit unit) {
    }

    public record LineView(RecipeLine line, InventoryItem item) {
    }

    public record RecipeView(Product product, List<LineView> lines) {
    }

    private final ProductRepository products;
    private final InventoryItemRepository items;
    private final RecipeLineRepository lines;
    private final UnitConversion conversion;

    public RecipeService(ProductRepository products, InventoryItemRepository items, RecipeLineRepository lines,
            UnitConversion conversion) {
        this.products = products;
        this.items = items;
        this.lines = lines;
        this.conversion = conversion;
    }

    @Transactional(readOnly = true)
    public List<RecipeView> list() {
        List<Product> withRecipe = products.findWithRecipe();
        if (withRecipe.isEmpty()) {
            return List.of();
        }
        List<RecipeLine> all = lines.findByProducts(withRecipe.stream().map(Product::getId).toList());
        Map<Long, InventoryItem> byId = itemsById(all);
        Map<Long, List<RecipeLine>> byProduct = all.stream()
                .collect(Collectors.groupingBy(RecipeLine::getProductId));
        return withRecipe.stream().map(p -> new RecipeView(p, views(byProduct.getOrDefault(p.getId(), List.of()), byId)))
                .toList();
    }

    @Transactional(readOnly = true)
    public RecipeView get(long productId) {
        Product product = products.findById(productId)
                .orElseThrow(() -> BusinessException.notFound(PRODUCT_NOT_FOUND));
        if (product.getStockMode() != StockMode.RECIPE) {
            throw BusinessException.notFound(RECIPE_NOT_FOUND);
        }
        return view(product);
    }

    /** Crea o reemplaza la receta completa del producto. */
    @Transactional
    public RecipeView put(long productId, List<LineInput> input) {
        if (input == null || input.size() < MIN_LINES || input.size() > MAX_LINES) {
            throw BusinessException.rule(
                    "La receta lleva entre " + MIN_LINES + " y " + MAX_LINES + " ingredientes.");
        }
        Set<Long> distinct = new HashSet<>();
        for (LineInput line : input) {
            if (line == null || line.inventoryItemId() == null) {
                throw BusinessException.rule("Cada ingrediente necesita su artículo.");
            }
            if (line.quantity() == null) {
                throw BusinessException.rule("Cada ingrediente necesita su cantidad por porción.");
            }
            if (!distinct.add(line.inventoryItemId())) {
                throw BusinessException.rule("Un artículo no puede repetirse en la receta.");
            }
            UnitConversion.checkFormat(line.quantity());
        }

        Product product = products.lockById(productId)
                .orElseThrow(() -> BusinessException.notFound(PRODUCT_NOT_FOUND));
        if (product.getStockMode() == StockMode.ITEM) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "MODE_CONFLICT", MODE_CONFLICT_ITEM);
        }

        List<Long> ascending = distinct.stream().sorted().toList();
        Map<Long, InventoryItem> locked = new java.util.HashMap<>();
        for (Long itemId : ascending) {
            InventoryItem item = items.lockById(itemId)
                    .orElseThrow(() -> BusinessException.notFound(InventoryService.ITEM_NOT_FOUND));
            if (!item.isActive()) {
                throw BusinessException.coded(HttpStatus.CONFLICT, "ITEM_INACTIVE", ITEM_INACTIVE);
            }
            locked.put(itemId, item);
        }

        List<RecipeLine> built = new ArrayList<>();
        int position = 0;
        for (LineInput line : input) {
            InventoryItem item = locked.get(line.inventoryItemId());
            BigDecimal base = conversion.toBase(item.getUnitType(), line.quantity(), line.unit(), MAX_LINE_QUANTITY, false);
            built.add(new RecipeLine(productId, item.getId(), base, position++));
        }

        // El FK compuesto exige que el producto ya esté en modo RECIPE cuando entran las líneas.
        lines.deleteByProduct(productId);
        // El borrado limpia el contexto de persistencia: se vuelve a leer el producto (ya bloqueado por esta
        // transacción) para modificar una entidad administrada.
        Product managed = products.lockById(productId)
                .orElseThrow(() -> BusinessException.notFound(PRODUCT_NOT_FOUND));
        managed.useRecipe();
        products.saveAndFlush(managed);
        lines.saveAllAndFlush(built);
        return view(managed);
    }

    /** Quita la receta: borra sus líneas y deja el producto en modo NONE. */
    @Transactional
    public void delete(long productId) {
        Product product = products.lockById(productId)
                .orElseThrow(() -> BusinessException.notFound(PRODUCT_NOT_FOUND));
        if (product.getStockMode() != StockMode.RECIPE) {
            throw BusinessException.notFound(RECIPE_NOT_FOUND);
        }
        lines.deleteByProduct(productId);
        Product managed = products.lockById(productId)
                .orElseThrow(() -> BusinessException.notFound(PRODUCT_NOT_FOUND));
        managed.clearRecipe();
        products.saveAndFlush(managed);
    }

    private RecipeView view(Product product) {
        List<RecipeLine> own = lines.findByProduct(product.getId());
        return new RecipeView(product, views(own, itemsById(own)));
    }

    private Map<Long, InventoryItem> itemsById(List<RecipeLine> recipeLines) {
        return items.findAllById(recipeLines.stream().map(RecipeLine::getInventoryItemId).distinct().toList())
                .stream().collect(Collectors.toMap(InventoryItem::getId, Function.identity()));
    }

    private static List<LineView> views(List<RecipeLine> own, Map<Long, InventoryItem> byId) {
        return own.stream().map(l -> new LineView(l, byId.get(l.getInventoryItemId()))).toList();
    }
}
